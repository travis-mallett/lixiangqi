import { usesJungleMoveSquares } from '../catalog';
import { janggiOctagonPoints, janggiOctagonRayDistance } from '../layout';
import { janggiPieceLetter, span } from './appearance';
import type { MotionHost } from './types';

const namespace = 'http://www.w3.org/2000/svg';
// Ring centerline sits 2.6 units outside the piece silhouette in its 92x92 canvas;
// with a 6.2-unit cyan stroke, its outer edge sits at 5.7 units (+0.8 gap = 6.5).
const JANGGI_HALO_OUTSET = 2.6;
const JANGGI_HALO_CONNECTOR_OUTSET = 6.5;

const isJanggiBoard = (surface: HTMLElement): boolean =>
  !!surface.closest('[data-board-definition="janggi"]');

export function syncJanggiHalo(container: HTMLElement, piece: HTMLElement | undefined): void {
  const letter = janggiPieceLetter(piece) ?? 'n';
  let svg = container.querySelector<SVGSVGElement>(':scope > .janggi-last-move-halo');
  if (!svg) {
    svg = document.createElementNS(namespace, 'svg');
    svg.classList.add('janggi-last-move-halo');
    svg.setAttribute('viewBox', '0 0 92 92');
    svg.setAttribute('aria-hidden', 'true');
    const ring = document.createElementNS(namespace, 'polygon');
    ring.classList.add('janggi-last-move-halo__ring');
    const core = document.createElementNS(namespace, 'polygon');
    core.classList.add('janggi-last-move-halo__core');
    svg.append(ring, core);
    container.append(svg);
  }
  if (svg.dataset.janggiRole === letter) return;
  svg.dataset.janggiRole = letter;
  const points = janggiOctagonPoints(letter, JANGGI_HALO_OUTSET);
  for (const polygon of svg.querySelectorAll('polygon')) polygon.setAttribute('points', points);
}

/** Check belongs to the visible piece, including its lifted face, never a board square. */
export function syncCheckPresentation(host: MotionHost): void {
  for (const element of host.pieces.children) {
    const root = element as HTMLElement;
    let halo = root.querySelector<HTMLElement>('.xiangqi-check-halo');
    const key = host.key(root);
    if (!host.checked?.includes(key) || host.findPiece(key) !== root) {
      halo?.remove();
      continue;
    }
    if (!halo) {
      halo = span('xiangqi-check-halo');
      halo.setAttribute('aria-hidden', 'true');
    }
    const face = root.querySelector('.xiangqi-motion-stack') ?? root;
    if (halo.parentElement !== face) face.prepend(halo);
  }
}

/** One origin, destination and connector implementation for every board topology. */
export function syncIndicators(host: MotionHost): void {
  const surface = host.surface;
  const janggi = isJanggiBoard(surface);
  const move = host.highlight ? host.lastMove : undefined;
  const origin = move?.[0],
    destination = move?.[move.length - 1];
  const destPiece =
    janggi && destination
      ? (host.findPiece(destination) ?? (origin ? host.findPiece(origin) : undefined))
      : undefined;
  const size = host.size();
  for (const [kind, location] of [
    ['origin', origin],
    ['destination', destination],
  ] as const) {
    let marker = surface.querySelector<HTMLElement>(`.board-marker.last-move-${kind}`);
    if (!location) {
      marker?.remove();
      continue;
    }
    if (!marker) {
      marker = document.createElement('span');
      marker.className = `board-marker last-move-${kind}`;
      marker.setAttribute('aria-hidden', 'true');
      surface.prepend(marker);
    }
    if (marker.dataset.location !== location) marker.dataset.location = location;
    const point = host.point(location);
    marker.style.transform = `translate(${point[0]}px,${point[1]}px)`;
    marker.style.width = `${size[0]}px`;
    marker.style.height = `${size[1]}px`;
    if (!host.animating) marker.classList.remove('xiangqi-motion-underlay');
    if (kind === 'destination') {
      if (janggi) syncJanggiHalo(marker, destPiece);
      else marker.querySelector(':scope > .janggi-last-move-halo')?.remove();
    }
  }
  let connector = surface.querySelector<SVGSVGElement>('.xiangqi-last-move-connector');
  if (!origin || !destination || origin === destination || size[0] <= 0 || size[1] <= 0) {
    connector?.remove();
    return;
  }
  if (!connector) {
    connector = document.createElementNS(namespace, 'svg');
    connector.classList.add('xiangqi-last-move-connector');
    connector.setAttribute('aria-hidden', 'true');
    connector.append(document.createElementNS(namespace, 'line'));
    surface.prepend(connector);
  }
  // Cell-normalized units preserve the existing theme's dash and stroke sizes.
  const [columns, rows] = host.cells();
  const viewBox = `0 0 ${columns} ${rows}`;
  if (connector.getAttribute('viewBox') !== viewBox) connector.setAttribute('viewBox', viewBox);
  const from = host.point(origin),
    to = host.point(destination);
  const x1 = from[0] / size[0] + 0.5,
    y1 = from[1] / size[1] + 0.5;
  const x2 = to[0] / size[0] + 0.5,
    y2 = to[1] / size[1] + 0.5;
  const distance = Math.hypot(x2 - x1, y2 - y1);
  const dx = (x2 - x1) / distance,
    dy = (y2 - y1) / distance;
  const startOffset = 0.4;
  const endOffset = janggi
    ? janggiOctagonRayDistance(janggiPieceLetter(destPiece) ?? 'n', -dx, -dy, JANGGI_HALO_CONNECTOR_OUTSET)
    : 0.5;
  const line = connector.firstElementChild!;
  for (const [name, value] of Object.entries({
    x1: x1 + dx * startOffset,
    y1: y1 + dy * startOffset,
    x2: x2 - dx * endOffset,
    y2: y2 - dy * endOffset,
  }))
    if (line.getAttribute(name) !== String(value)) line.setAttribute(name, String(value));
}

export function destinationMarker(host: MotionHost, location: string): HTMLElement | undefined {
  // Only piece halos travel. The printed Jungle themes mark the landing cell.
  if (usesJungleMoveSquares(host.surface.closest<HTMLElement>('.lixiangqi-board')?.dataset.board))
    return undefined;
  const marker = host.surface.querySelector<HTMLElement>('.board-marker.last-move-destination');
  return marker?.dataset.location === location ? marker : undefined;
}

export function syncLastMovePresentation(state: MotionHost): void {
  const janggi = isJanggiBoard(state.surface);
  const destination =
    state.highlight && state.lastMove ? state.lastMove[state.lastMove.length - 1] : undefined;
  const owner = destination ? state.findPiece(destination) : undefined;
  const marker = state.surface.querySelector<HTMLElement>('.board-marker.last-move-destination');
  const previous = highlights.get(state);
  for (const element of state.pieces.children) {
    const root = element as HTMLElement;
    root.classList.toggle('xiangqi-last-move-destination', state.key(root) === destination);
  }
  if (previous && (previous.owner !== owner || !marker || owner?.classList.contains('xiangqi-motion-piece')))
    clearLastMovePresentation(state, previous.owner);
  if (!owner || !marker || owner.classList.contains('xiangqi-motion-piece')) return;

  // An animated child between resting faces splits the browser's paint order.
  // Sliding and dragged pieces carry the highlight. Janggi's unanimated
  // octagon stays with the role-specific silhouette.
  const parent = janggi || state.animating || owner.classList.contains('dragging') ? owner : marker;
  const highlight = highlights.get(state)?.highlight ?? span('xiangqi-last-move-highlight');
  if (highlight.parentElement !== parent) parent.append(highlight);
  if (previous?.owner !== owner) {
    owner.classList.add('xiangqi-last-move-piece');
    highlights.set(state, { owner, highlight });
    pieceHighlights.set(owner, highlight);
  }
  if (janggi) syncJanggiHalo(highlight, owner);
}

const highlights = new WeakMap<MotionHost, { owner: HTMLElement; highlight: HTMLElement }>();
const pieceHighlights = new WeakMap<HTMLElement, HTMLElement>();

// Pointer moves bypass reconciliation in both adapters.
export function followDraggedPiece(root: HTMLElement): void {
  const highlight = pieceHighlights.get(root);
  if (highlight && highlight.parentElement !== root) root.append(highlight);
}

export function clearLastMovePresentation(state: MotionHost, root: HTMLElement): void {
  const current = highlights.get(state);
  if (current?.owner !== root) return;
  root.classList.remove('xiangqi-last-move-piece');
  current.highlight.remove();
  highlights.delete(state);
  pieceHighlights.delete(root);
}
