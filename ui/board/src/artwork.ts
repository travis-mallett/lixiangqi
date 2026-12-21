import { appearanceChanged, preloadBoardImages } from './appearance';
import type { BoardView } from './board';
import { applyMaterial, bindRims, computedBackgroundImage, pieceMaterial } from './motion/appearance';
import type { MotionHost } from './motion/types';
import type { BoardServices } from './types';

const mounts = new WeakMap<HTMLElement, BoardArtwork>();
const documents = new WeakMap<Document, { pending: Set<BoardArtwork>; observer: MutationObserver }>();

function registry(doc: Document) {
  let entry = documents.get(doc);
  if (entry) return entry;
  const pending = new Set<BoardArtwork>();
  const observer = new doc.defaultView!.MutationObserver(() => {
    for (const board of pending) if (board.element.isConnected) board.refresh();
  });
  // Real global switches cross bundle boundaries. Avoid retaining every board
  // on the document or broadcasting local scope installation to the whole list.
  const refresh = () => {
    for (const root of doc.querySelectorAll<HTMLElement>('.lixiangqi-board')) mounts.get(root)?.refresh();
  };
  doc.addEventListener(appearanceChanged, refresh);
  doc.defaultView!.addEventListener('pageshow', event => {
    if (event.persisted) refresh();
  });
  documents.set(doc, (entry = { pending, observer }));
  return entry;
}

/** Called after placement and shadow reconciliation, including drag-in, flips and fading victims. */
export function syncBoardArtwork(host: MotionHost): void {
  const root = host.surface.closest<HTMLElement>('.lixiangqi-board');
  if (root) mounts.get(root)?.sync(host);
}

/** A single publication decision for the actual foreground, independent of game events. */
export class BoardArtwork {
  private board?: BoardView;
  private host?: MotionHost;
  private readonly faces = new Map<string, string>();
  private generation = 0;
  private retry?: number;
  private attempts = 0;
  private button?: HTMLButtonElement;
  private shape?: string;
  private pending = '';
  private ready = false;

  constructor(
    readonly element: HTMLElement,
    private readonly services: BoardServices,
  ) {
    element.classList.remove('board-assets-ready', 'board-assets-failed');
    mounts.set(element, this);
  }

  connect(board: BoardView): void {
    this.board = board;
    registry(this.element.ownerDocument);
    this.element.addEventListener(appearanceChanged, this.refresh);
    board.onDestroy(() => this.destroy());
    // Let a synchronous list finish attaching its boards first. CSS withholds
    // the entire frame from construction through the winning decode.
    queueMicrotask(() => {
      if (!this.generation && this.board) this.refresh();
    });
  }

  private stopWaiting(): void {
    const { pending, observer } = registry(this.element.ownerDocument);
    if (pending.delete(this) && !pending.size) observer.disconnect();
    this.element.ownerDocument.defaultView!.clearTimeout(this.retry);
    this.retry = undefined;
  }

  refresh = (): void => {
    this.attempts = 0;
    this.prepare();
  };

  private readonly prepare = (): void => {
    this.stopWaiting();
    this.generation++;
    this.faces.clear();
    this.shape = undefined;
    this.pending = '';
    this.ready = false;
    this.button?.remove();
    this.button = undefined;
    this.element.classList.remove('board-assets-failed');
    if (this.host) this.sync(this.host);
  };

  sync(host: MotionHost): void {
    this.host = host;
    if (!this.board) return;
    const root = this.element;
    const doc = root.ownerDocument;
    if (!root.isConnected) {
      root.classList.remove('board-assets-ready');
      this.ready = false;
      const { pending, observer } = registry(doc);
      if (!pending.size) observer.observe(doc, { childList: true, subtree: true });
      pending.add(this);
      return;
    }
    const definition = this.board.getDefinition();
    const presentation = this.board.getPresentation();
    const jungle = definition.id === 'jungle';
    const coordinates = jungle ? root.dataset.jungleCoordinates !== 'false' : presentation.coordinates;
    const moving = presentation.motion.duration > 0 && host.enabled;
    const shape = `${presentation.perspective}/${coordinates}/${moving}`;
    // A change of square alone needs neither a style read nor a new decode.
    // The identity includes the graph's seat/file rotation for sidewall sampling.
    const samples = new Map<string, HTMLElement>();
    let concealed = false;
    for (const child of host.pieces.children) {
      const piece = child as HTMLElement;
      samples.set(host.faceId(piece), piece);
      concealed ||= host.concealed(piece);
    }
    if (this.shape === shape) {
      if (this.ready && [...samples.keys()].every(key => this.faces.has(key))) return;
      if (!this.ready && this.pending === [...samples.keys()].join('|')) return;
    }
    // An interrupted or failed frame may have unresolved face bindings.
    if (!this.ready || this.shape !== shape) this.faces.clear();

    const generation = ++this.generation;
    this.stopWaiting();
    if (moving && this.shape !== shape && (definition.pieceFamily ?? definition.id) === 'xiangqi')
      bindRims(root, this.services.assetUrl);
    this.shape = shape;
    this.pending = [...samples.keys()].join('|');
    const style = doc.defaultView!.getComputedStyle(root);
    const value = (key: string) => style.getPropertyValue(key).trim();
    const geometry = definition.geometry.id;
    const images = new Set([value(`---board-image-${geometry}`)]);
    const texture = value(`---board-texture-${geometry}`);
    if (texture && texture !== 'none') images.add(texture);
    if (jungle && presentation.perspective === 'black' && root.dataset.board === 'jungle-bamboo')
      images.add(value('--jungle-black-board'));
    if (coordinates && definition.coordinateImage)
      images.add(
        value(
          jungle && presentation.perspective === 'black'
            ? '--jungle-black-coordinates'
            : '--board-coordinate-image',
        ),
      );
    if (samples.size) {
      images.add(value('--xiangqi-rest-shadow-image'));
      if (moving) images.add(value('--xiangqi-airborne-shadow-image'));
    }
    if (moving && concealed) {
      // Every possible public result gets the same treatment before an
      // authoritative flip. An unused image cannot block a valid back.
      const candidates = definition.participants.flatMap(side =>
        Object.keys(definition.roles).map(role => value(`---${side}-${role}`)),
      );
      void preloadBoardImages(
        doc,
        candidates.filter(src => src && src !== 'none'),
      ).catch(() => {
        // Publication retries the face if it becomes required.
      });
    }
    for (const [key, piece] of samples) {
      let image = this.faces.get(key);
      if (!image) {
        image = computedBackgroundImage(piece);
        this.faces.set(key, image);
        if (moving && image && image !== 'none') void pieceMaterial(image, piece);
      }
      images.add(image);
    }
    // During turnover the retained identity already has its revealed class.
    // Its outgoing back remains visible until the flip reaches edge-on.
    for (const back of host.pieces.querySelectorAll<HTMLElement>('[data-reveal-back]'))
      images.add(value(back.dataset.revealBack!));

    this.ready = false;
    root.classList.remove('board-assets-ready');
    // Display-only cards have no input bindings. Avoid invalidating their
    // whole subtree between consecutive cards' computed style reads.
    if (root.classList.contains('manipulable')) host.surface.inert = true;
    if (images.has('') || images.has('none')) {
      this.failed();
      return;
    }
    const active = host.pieces.querySelectorAll<HTMLElement>('.xiangqi-motion-piece');
    void Promise.all([preloadBoardImages(doc, [...images]), ...Array.from(active, applyMaterial)]).then(
      () => {
        if (generation !== this.generation) return;
        if (!root.isConnected) return this.prepare();
        this.ready = true;
        if (host.surface.inert) host.surface.inert = false;
        this.attempts = 0;
        this.button?.remove();
        this.button = undefined;
        root.classList.remove('board-assets-failed');
        root.classList.add('board-assets-ready');
      },
      () => {
        if (generation === this.generation) this.failed();
      },
    );
  }

  private failed(): void {
    if (this.host) this.host.surface.inert = true;
    const root = this.element;
    const doc = root.ownerDocument;
    if (this.attempts++ < 2) {
      this.retry = doc.defaultView!.setTimeout(this.prepare, this.attempts * 1000);
      return;
    }
    if (!this.button) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'board-retry button';
      button.textContent = this.services.retryLabel ?? '↻';
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        this.refresh();
      });
      this.button = button;
    }
    root.append(this.button);
    root.classList.add('board-assets-failed');
  }

  private destroy(): void {
    this.generation++;
    this.stopWaiting();
    this.button?.remove();
    this.element.removeEventListener(appearanceChanged, this.refresh);
    if (mounts.get(this.element) === this) {
      mounts.delete(this.element);
      this.element.classList.remove('board-assets-ready', 'board-assets-failed');
    }
    this.board = undefined;
    this.host = undefined;
  }
}
