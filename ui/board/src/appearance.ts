import { appearanceAssets, boardAssets, supportsAppearance } from './catalog';
import { supportedBoards } from './definitions';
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
    for (const [role, path] of Object.entries(roles))
      if (role in definition.roles) images[prefix + side + '-' + role] = path;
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
    [...Object.values(images), ...(definition.coordinateImage ? [definition.coordinateImage] : [])].map(
      path => cssImage(assetUrl(path)),
    ),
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
  if (!scopedRoots.has(root)) return;
  releaseScope(root);
  notifyScope(root);
}

function notifyScope(root: HTMLElement): void {
  root.dispatchEvent(new root.ownerDocument.defaultView!.Event(appearanceChanged));
}

function releaseScope(root: HTMLElement): void {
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
  releaseScope(root);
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
  for (const [key, path] of Object.entries(images)) root.style.setProperty(key, cssImage(assetUrl(path)));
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
  notifyScope(root);
}

export const appearanceChanged = 'board-appearance-loaded';

function cssImage(url: string): string {
  return 'url("' + url.replaceAll('"', '%22') + '")';
}

// Keep in-flight requests shared across the document. A timeout evicts only
// that request, so a delayed rejection can never remove a successful retry.
const decoded = new WeakMap<Document, Map<string, Promise<HTMLImageElement>>>();

async function decodeBoardImage(image: HTMLImageElement): Promise<HTMLImageElement> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      image.decode(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Board image timed out')), 15000);
      }),
    ]);
    return image;
  } finally {
    clearTimeout(timer);
  }
}

export function boardImageUrl(doc: Document, value: string): URL | undefined {
  const match = /^url\((['"]?)(.*?)\1\)$/.exec(value.trim());
  if (!match?.[2]) return undefined;
  try {
    return new URL(match[2].replace(/\\(.)/g, '$1'), doc.baseURI);
  } catch {
    return undefined;
  }
}

// A same-origin face supplies both its visible image and its material sample.
// A remote sample needs CORS permission, which the displayed CSS image may lack.
export function boardImage(doc: Document, url: URL, sample = false): Promise<HTMLImageElement> {
  let cache = decoded.get(doc);
  if (!cache) decoded.set(doc, (cache = new Map()));
  const anonymous = sample && url.origin !== doc.location.origin;
  const key = anonymous ? 'anonymous ' + url.href : url.href;
  const current = cache.get(key);
  if (current) return current;
  const image = doc.createElement('img');
  image.decoding = 'async';
  if (anonymous) image.crossOrigin = 'anonymous';
  image.src = url.href;
  const pending = decodeBoardImage(image).catch(error => {
    if (cache.get(key) === pending) cache.delete(key);
    throw error;
  });
  if (cache.size >= 384) cache.delete(cache.keys().next().value!);
  cache.set(key, pending);
  return pending;
}

export async function preloadBoardImages(doc: Document, images: readonly string[]): Promise<void> {
  await Promise.all(
    images.map(value => {
      const url = boardImageUrl(doc, value);
      if (!url) throw new Error('Invalid board image: ' + value);
      return boardImage(doc, url);
    }),
  );
}

const selections = new WeakMap<Document, object>();

// Install every variable, but only wait for the geometries and face families
// currently inheriting these settings. New mounts have their own readiness gate.
function requiredImages(doc: Document, images: Record<string, string>): string[] {
  const roots = doc.querySelectorAll<HTMLElement>('.lixiangqi-board[data-board-definition]');
  if (!roots.length) return Object.values(images);
  const keys = new Set<string>();
  for (const root of roots) {
    if (scopedRoots.has(root)) continue;
    const definition = supportedBoards.find(board => board.id === root.dataset.boardDefinition);
    if (!definition) return Object.values(images);
    const family = definition.pieceFamily ?? definition.id;
    if (family === 'janggi' || family === 'jungle') continue;
    const id = definition.geometry.id;
    keys.add('---board-image-' + id);
    keys.add('---board-texture-' + id);
    const prefix = family === 'xiangqi' ? '---' : '---' + family + '-';
    for (const side of definition.participants)
      for (const role of Object.keys(definition.roles)) keys.add(prefix + side + '-' + role);
    for (const side of [...definition.participants, 'neutral']) keys.add('--board-piece-back-' + side);
  }
  return [...keys].filter(key => key in images).map(key => images[key]);
}

export async function applyBoardAppearance(
  doc: Document,
  images: Record<string, string>,
  board: string,
  pieces: string,
  styles: Record<string, string>,
): Promise<boolean> {
  const selection = {};
  selections.set(doc, selection);
  if (doc.body.dataset.board === board && doc.body.dataset.pieceSet === pieces) return false;
  const loaded = new Set<string>();
  // A live list can gain another geometry during a decode.
  while (true) {
    const pending = requiredImages(doc, images).filter(image => !loaded.has(image));
    if (!pending.length) break;
    await preloadBoardImages(doc, pending);
    if (selections.get(doc) !== selection) return false;
    for (const image of pending) loaded.add(image);
  }
  for (const [key, value] of Object.entries({ ...images, ...styles })) doc.body.style.setProperty(key, value);
  doc.body.dataset.board = board;
  doc.body.dataset.pieceSet = pieces;
  doc.dispatchEvent(new doc.defaultView!.Event(appearanceChanged));
  return true;
}
