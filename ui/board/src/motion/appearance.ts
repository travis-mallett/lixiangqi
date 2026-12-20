import { boardImage, boardImageUrl } from '../appearance';
import { janggiShadowScale } from '../layout';
import { sidewallColors, sidewallMaterial, silhouetteSidewall } from './material';
import type { MotionHost } from './types';

const materialCache = new Map<string, Promise<ReturnType<typeof sidewallMaterial>>>();
const contactShadows = new WeakMap<HTMLElement, HTMLElement>();
const shadowPieces = new WeakMap<Element, HTMLElement>();
const shadowLayers = new WeakMap<HTMLElement, HTMLElement>();

// Contact shadows belong to the board plane, outside each transformed piece's
// stacking context. Keep one companion per DOM piece, including fading pieces.
export function contactShadowFor(state: MotionHost, root: HTMLElement): HTMLElement {
  let shadow = contactShadows.get(root);
  if (!shadow) {
    shadow = span('xiangqi-piece-shadow');
    shadow.append(span('xiangqi-motion-shadow-contact'));
    shadow.setAttribute('aria-hidden', 'true');
    contactShadows.set(root, shadow);
    shadowPieces.set(shadow, root);
  }
  const board = state.surface;
  if (shadow.parentElement?.parentElement !== board) {
    let layer = shadowLayers.get(board);
    if (!layer) {
      layer = span('xiangqi-shadow-layer');
      layer.setAttribute('aria-hidden', 'true');
      shadowLayers.set(board, layer);
      board.append(layer);
    }
    if (shadow.parentElement !== layer) layer.append(shadow);
  }
  if (board.closest('[data-board-definition="janggi"]')) {
    const letter = janggiPieceLetter(root);
    if (letter) {
      const size = janggiShadowScale(letter) * 100 + '%';
      for (const element of [root, shadow])
        if (element.style.getPropertyValue('--piece-shadow-size') !== size)
          element.style.setProperty('--piece-shadow-size', size);
    }
  }
  syncXiangqiShadowPosition(root);
  return shadow;
}

export function syncXiangqiShadowPosition(root: HTMLElement): void {
  const shadow = contactShadows.get(root);
  if (!shadow) return;
  shadow.style.transform = root.style.transform;
  shadow.style.visibility = root.style.visibility;
  shadow.style.opacity = root.style.opacity;
  shadow.classList.toggle('fading', root.classList.contains('fading'));
  shadow.classList.toggle(
    'xiangqi-last-move-destination',
    root.classList.contains('xiangqi-last-move-destination'),
  );
}

export function syncXiangqiShadows(state: MotionHost): void {
  const board = state.surface;
  for (const child of state.pieces.children) {
    const root = child as HTMLElement;
    const shadow = contactShadowFor(state, root);
    const key = state.key(root);
    if (shadow.dataset.key !== key) shadow.dataset.key = key;
  }
  const layer = shadowLayers.get(board);
  if (layer)
    for (let i = layer.children.length - 1; i >= 0; i--) {
      const child = layer.children[i];
      if (shadowPieces.get(child)?.parentElement !== state.pieces) child.remove();
    }
}

export function janggiPieceLetter(piece: HTMLElement | undefined): string | undefined {
  return piece ? /\b([kabnrcp])-piece\b/.exec(piece.className)?.[1] : undefined;
}

export function sidewallScaleFor(piece: HTMLElement): number {
  if (!piece.closest('[data-board-definition="janggi"]')) return 1;
  const letter = janggiPieceLetter(piece);
  return letter ? 0.55 * janggiShadowScale(letter) : 0.55;
}

const materialOwners = new WeakMap<HTMLElement, object>();

export function releaseMaterial(root: HTMLElement): void {
  materialOwners.delete(root);
  root.style.removeProperty('--xiangqi-piece-depth-color');
  root.style.removeProperty('--xiangqi-piece-depth-image');
}

export async function applyMaterial(root: HTMLElement): Promise<void> {
  const owner = {};
  materialOwners.set(root, owner);
  const back = root.querySelector<HTMLElement>('[data-reveal-back]')?.dataset.revealBack;
  const source = back
    ? root.ownerDocument.defaultView!.getComputedStyle(root).getPropertyValue(back).trim()
    : computedBackgroundImage(root);
  const { color, image } = await pieceMaterial(source, root);
  if (root.isConnected && materialOwners.get(root) === owner) {
    root.style.setProperty('--xiangqi-piece-depth-color', color);
    root.style.setProperty('--xiangqi-piece-depth-image', image);
  }
}

export function pieceMaterial(
  backgroundImage: string,
  piece: HTMLElement,
): Promise<ReturnType<typeof sidewallMaterial>> {
  const url = boardImageUrl(piece.ownerDocument, backgroundImage);
  const janggi = !!piece.closest('[data-board-definition="janggi"]');
  const fallback = () =>
    janggi ? { color: '#cecac8', image: 'none' } : sidewallMaterial([fallbackDepthColor(piece)]);
  if (!url) return Promise.resolve(fallback());
  const rotation = parseFloat(piece.style.getPropertyValue('--board-face-rotation')) || 0;
  const key = `${url}/${rotation}/${janggi ? 'silhouette' : 'circle'}`;
  const cached = materialCache.get(key);
  if (cached) return cached;
  const result = boardImage(piece.ownerDocument, url, true)
    .then(image => sampleMaterial(image, rotation, janggi))
    .catch(() => {
      if (materialCache.get(key) === result) materialCache.delete(key);
      return fallback();
    });
  if (materialCache.size >= 256) materialCache.delete(materialCache.keys().next().value!);
  materialCache.set(key, result);
  return result;
}

function sampleMaterial(image: HTMLImageElement, rotation: number, janggi: boolean) {
  const size = 256;
  const canvas = image.ownerDocument.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas rendering context unavailable');
  context.translate(size / 2, size / 2);
  context.rotate((rotation * Math.PI) / 180);
  context.drawImage(image, -size / 2, -size / 2, size, size);
  const pixels = context.getImageData(0, 0, size, size).data;
  if (janggi) return silhouetteSidewall(pixels, size);
  try {
    return sidewallMaterial(sidewallColors(pixels, size));
  } catch {
    return silhouetteSidewall(pixels, size);
  }
}

export function computedBackgroundImage(piece: HTMLElement): string {
  const style = piece.ownerDocument.defaultView?.getComputedStyle(piece);
  return style?.getPropertyValue('--xiangqi-piece-image').trim() || style?.backgroundImage || '';
}

function fallbackDepthColor(piece: HTMLElement): string {
  const pieceSet = document.body.dataset.pieceSet;
  const red = piece.classList.contains('white');
  if (pieceSet === 'xiangqi-wudang') return red ? '#99554c' : '#313a3a';
  return '#8f5b3d';
}

export function span(className: string): HTMLElement {
  const element = document.createElement('span');
  element.className = className;
  return element;
}

export function contactShadow(root: HTMLElement): HTMLElement | undefined {
  return contactShadows.get(root);
}
