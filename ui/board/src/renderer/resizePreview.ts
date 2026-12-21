import { pinBoardResize } from './resize';

const previews = new WeakMap<HTMLElement, () => void>();

export function endResizePreview(element: HTMLElement): void {
  previews.get(element)?.();
}

/**
 * Keep the live artwork and its layers in one coordinate system during a
 * continuous handle drag. The page still sizes the frame. A pause, release
 * or new position restores native resolution before the next paint.
 */
export function beginResizePreview(element: HTMLElement, handle?: HTMLElement): (() => void) | undefined {
  // A graph or a game card supplies its own aspect ratio in normal flow.
  // Leave that box and its siblings in layout and scale the inset surface.
  const graph = element.classList.contains('graph-board');
  const surface = graph
    ? element.querySelector<HTMLElement>(':scope > .graph-board__surface')
    : handle
      ? element
      : element.querySelector<HTMLElement>(':scope > cg-container');
  const frame = surface === element ? element.parentElement : element;
  const grid = graph ? surface : element.querySelector('cg-board');
  if (
    !surface ||
    !grid ||
    !frame ||
    (surface === element && !frame.classList.contains('main-board')) ||
    previews.has(element) ||
    typeof ResizeObserver === 'undefined' ||
    !element.classList.contains('board-assets-ready') ||
    element.querySelector('.dragging, .anim, .fading, .xiangqi-motion-piece, .banqi-capture-flight')
  )
    return;
  const style = window.getComputedStyle(surface);
  if (
    style.position !== 'absolute' ||
    style.transform !== 'none' ||
    style.scale !== 'none' ||
    style.translate !== 'none'
  )
    return;
  const { width, height, left, top } = surface.getBoundingClientRect();
  const box = frame.getBoundingClientRect();
  if (!width || !height || !box.width || !box.height) return;
  if (surface === element && (Math.abs(width - box.width) > 0.5 || Math.abs(height - box.height) > 0.5))
    return;

  const unpin = pinBoardResize(graph ? surface : element, grid);
  const observer = new ResizeObserver(([entry]) => {
    if (previews.get(element) !== finish) return;
    const size = entry.borderBoxSize?.[0];
    if (!size?.inlineSize || !size.blockSize) return finish();
    const x = size.inlineSize / box.width;
    const y = size.blockSize / box.height;
    // Return to native rendering if the frame changes shape or a large
    // enlargement would magnify the original texture too far.
    if (Math.abs(x - y) > 0.002 || x > 1.25) return finish();
    // Moving a percentage inset with layout can repaint the entire surface.
    // Keep that inset in the same transform as the rest of the artwork.
    if (surface !== element) surface.style.translate = `${(left - box.left) * x}px ${(top - box.top) * y}px`;
    surface.style.scale = `${x} ${y}`;
    // On rectangular boards the grip is inside the transformed artwork.
    if (!graph) handle?.style.setProperty('--resize-grip-scale', `${1 / x}, ${1 / y}`);
  });
  const finish = () => {
    if (previews.get(element) !== finish) return;
    previews.delete(element);
    observer.disconnect();
    window.removeEventListener('resize', finish);
    document.removeEventListener('pointerdown', finish, true);
    element.style.removeProperty('--resize-width');
    element.style.removeProperty('--resize-height');
    element.classList.remove('board-resize-preview');
    surface.style.removeProperty('scale');
    surface.style.removeProperty('translate');
    handle?.style.removeProperty('--resize-grip-scale');
    unpin();
  };
  previews.set(element, finish);
  element.style.setProperty('--resize-width', width + 'px');
  element.style.setProperty('--resize-height', height + 'px');
  element.classList.add('board-resize-preview');
  observer.observe(frame, { box: 'border-box' });
  window.addEventListener('resize', finish);
  document.addEventListener('pointerdown', finish, true);
  return finish;
}
