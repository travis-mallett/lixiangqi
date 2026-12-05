import type { BoardView } from './board';
import { appearanceAssets, boardAssets, supportsAppearance } from './catalog';
import type { BoardDefinition } from './types';

/** Synchronous scoping lets the renderer decode the exact selected artwork before revealing a board. */
function scopedAppearance(definition: BoardDefinition, boardKey: string, pieceKey: string) {
  if (!supportsAppearance(definition, boardKey, pieceKey)) throw new Error('Unsupported variant appearance');
  const assets = appearanceAssets(definition.id);
  const board = assets.boards.find(b => b.key === boardKey)!;
  const family = definition.pieceFamily ?? definition.id;
  const pieces = assets.pieceSets.find(p => p.key === pieceKey)!.variants[family];
  const texture = board.textures?.[definition.geometry.id];
  const images: Record<string, string> = {
    '---board-image': board.geometries[definition.geometry.id],
    ['---board-image-' + definition.geometry.id]: board.geometries[definition.geometry.id],
    ...(texture
      ? {
          '---board-texture': texture,
          ['---board-texture-' + definition.geometry.id]: texture,
        }
      : {}),
    '--xiangqi-rest-shadow-image': boardAssets.shadows.rest,
    '--xiangqi-airborne-shadow-image': boardAssets.shadows.airborne,
  };
  for (const [side, path] of Object.entries(pieces.back)) images['--board-piece-back-' + side] = path;
  const prefix = family === 'xiangqi' ? '---' : '---' + family + '-';
  for (const [side, roles] of Object.entries(pieces.faces))
    for (const [role, path] of Object.entries(roles)) images[prefix + side + '-' + role] = path;
  return { images, board, hasTexture: !!texture };
}

export async function prepareScopedBoardAppearance(
  doc: Document,
  definition: BoardDefinition,
  assetUrl: (path: string) => string,
  boardKey: string,
  pieceKey: string,
): Promise<void> {
  const { images } = scopedAppearance(definition, boardKey, pieceKey);
  await preloadBoardImages(
    doc,
    Object.values(images).map(path => 'url("' + assetUrl(path).replaceAll('"', '%22') + '")'),
  );
}

const scopedRoots = new WeakMap<
  HTMLElement,
  {
    properties: Map<string, string>;
    board?: string;
    pieceSet?: string;
  }
>();

/** Release only this scope's overrides so a reused board mount inherits its original appearance. */
export function clearScopedBoardAppearance(root: HTMLElement): void {
  const previous = scopedRoots.get(root);
  if (!previous) return;
  for (const [key, value] of previous.properties)
    if (value) root.style.setProperty(key, value);
    else root.style.removeProperty(key);
  if (previous.board === undefined) delete root.dataset.board;
  else root.dataset.board = previous.board;
  if (previous.pieceSet === undefined) delete root.dataset.pieceSet;
  else root.dataset.pieceSet = previous.pieceSet;
  scopedRoots.delete(root);
}

export function scopeBoardAppearance(
  root: HTMLElement,
  definition: BoardDefinition,
  assetUrl: (path: string) => string,
  boardKey: string,
  pieceKey: string,
): void {
  const { images, board, hasTexture } = scopedAppearance(definition, boardKey, pieceKey);
  clearScopedBoardAppearance(root);
  const textureKeys = ['---board-texture', `---board-texture-${definition.geometry.id}`];
  scopedRoots.set(root, {
    properties: new Map(
      [...Object.keys(images), ...textureKeys, '---cg-ccw', '---cg-ccb', '--jungle-black-board'].map(key => [
        key,
        root.style.getPropertyValue(key),
      ]),
    ),
    board: root.dataset.board,
    pieceSet: root.dataset.pieceSet,
  });
  for (const [key, path] of Object.entries(images))
    root.style.setProperty(key, 'url("' + assetUrl(path).replaceAll('"', '%22') + '")');
  if (!hasTexture) for (const key of textureKeys) root.style.setProperty(key, 'none');
  if (boardKey === 'jungle-bamboo')
    root.style.setProperty(
      '--jungle-black-board',
      'url("' + assetUrl(board.geometries[definition.geometry.id]) + '#black")',
    );
  else root.style.removeProperty('--jungle-black-board');
  root.style.setProperty('---cg-ccw', board.coordinateLight);
  root.style.setProperty('---cg-ccb', board.coordinateDark);
  root.dataset.board = boardKey;
  root.dataset.pieceSet = pieceKey;
  root.ownerDocument.dispatchEvent(new root.ownerDocument.defaultView!.Event('board-appearance-loaded'));
}

// Match CSS image requests (including their credentials mode) in the owning
// document. A list of boards using the same theme shares each decode.
const decoded = new WeakMap<Document, Map<string, Promise<HTMLImageElement>>>();

export async function preloadBoardImages(doc: Document, images: readonly string[]): Promise<void> {
  let cache = decoded.get(doc);
  if (!cache) decoded.set(doc, (cache = new Map()));
  await Promise.all(
    images
      .filter(value => value.trim() !== 'none')
      .map(value => {
        const match = /^url\((['"]?)(.*?)\1\)$/.exec(value.trim());
        if (!match) throw new Error(`Invalid board image: ${value}`);
        const url = new URL(match[2].replace(/\\(.)/g, '$1'), doc.baseURI).href;
        let pending = cache.get(url);
        if (!pending) {
          const image = doc.createElement('img');
          image.src = url;
          pending = image.decode().then(
            () => image,
            error => {
              cache.delete(url);
              throw error;
            },
          );
          cache.set(url, pending);
        }
        return pending;
      }),
  );
}

function boardImageVariables(definition: BoardDefinition): string[] {
  const family = definition.pieceFamily ?? definition.id;
  const prefix = family === 'xiangqi' ? '---' : `---${family}-`;
  return [
    `---board-image-${definition.geometry.id}`,
    '--xiangqi-rest-shadow-image',
    '--xiangqi-airborne-shadow-image',
    ...(definition.id === 'banqi' ? ['--board-piece-back-neutral'] : []),
    ...definition.participants.flatMap(side => [
      `--board-piece-back-${side}`,
      ...Object.keys(definition.roles).map(role => `${prefix}${side}-${role}`),
    ]),
  ];
}

// Preferences publish all their decoded URLs together. Notify boards whose
// first appearance is still waiting (including a failed or stalled request).
const appearanceChanged = 'board-appearance-loaded';
const selections = new WeakMap<Document, object>();

export async function applyBoardAppearance(
  doc: Document,
  images: Record<string, string>,
  board: string,
  pieces: string,
  styles: Record<string, string>,
): Promise<boolean> {
  const selection = {};
  selections.set(doc, selection);
  if (doc.body.dataset.board === board && doc.body.dataset.pieceSet === pieces) return true;
  await preloadBoardImages(doc, Object.values(images));
  if (selections.get(doc) !== selection) return false;
  for (const [key, value] of Object.entries({ ...images, ...styles })) doc.body.style.setProperty(key, value);
  doc.body.dataset.board = board;
  doc.body.dataset.pieceSet = pieces;
  doc.dispatchEvent(new doc.defaultView!.Event(appearanceChanged));
  return true;
}

export function revealBoardWhenReady(board: BoardView): void {
  const { element } = board;
  const doc = element.ownerDocument;
  const variables = boardImageVariables(board.getDefinition());
  if (board.getDefinition().coordinateImage) variables.push('--board-coordinate-image');
  let generation = 0;
  let attachment: MutationObserver | undefined;
  const stop = () => {
    generation++;
    attachment?.disconnect();
    doc.removeEventListener(appearanceChanged, prepare);
  };
  const prepare = () => {
    if (!element.isConnected) return;
    attachment?.disconnect();
    const current = ++generation;
    const style = doc.defaultView!.getComputedStyle(element);
    const images = variables.map(key => style.getPropertyValue(key).trim());
    // A missing CSS binding cannot produce a complete position. An appearance
    // change can supply it later, just as it can replace a failed image URL.
    if (images.includes('')) return;
    const texture = style.getPropertyValue(`---board-texture-${board.getDefinition().geometry.id}`).trim();
    if (texture && texture !== 'none') images.push(texture);
    void preloadBoardImages(doc, images).then(
      () => {
        if (current === generation) {
          element.classList.add('board-assets-ready');
          stop();
        }
      },
      error => {
        if (current === generation) console.error('Loading board artwork', error);
      },
    );
  };
  doc.addEventListener(appearanceChanged, prepare);
  board.onDestroy(stop);
  if (element.isConnected) prepare();
  else {
    // Detached viewers and previews acquire their scoped CSS when inserted.
    attachment = new doc.defaultView!.MutationObserver(prepare);
    attachment.observe(doc, { childList: true, subtree: true });
  }
}
