import { debounce } from './async';
import { ShowResizeHandle } from './prefs';
import { pubsub } from './pubsub';
import * as xhr from './xhr';

type MouchEvent = Event & Partial<MouseEvent & TouchEvent>;

type Visible = (ply: Ply) => boolean;
type Preview = { active(): boolean; finish(): void };

let boundChessgroundResize = false;

export const bindChessgroundResizeOnce = (f: () => void): void => {
  if (!boundChessgroundResize) {
    boundChessgroundResize = true;
    bindChessgroundResize(f);
  }
};

export const dispatchChessgroundResize = (): boolean =>
  document.body.dispatchEvent(new Event('chessground.resize'));

export const bindChessgroundResize = (f: () => void): void =>
  document.body.addEventListener('chessground.resize', f);

export default function resizeHandle(
  els: { container: HTMLElement; preview?: (handle: HTMLElement) => Preview | undefined },
  pref: ShowResizeHandle,
  ply: number,
  visible?: Visible,
): () => void {
  if (pref === ShowResizeHandle.Never) return () => {};

  const el = document.createElement('cg-resize');
  els.container.appendChild(el);
  const cleanups: Array<() => void> = [];
  const saveZoom = debounce((zoom: number) => xhr.text(`/pref/zoom?v=${zoom}`, { method: 'post' }), 700);
  let finishResize: (() => void) | undefined;

  const startResize = (start: MouchEvent) => {
    const startPos = eventPosition(start);
    if (!startPos) return;
    start.preventDefault();
    finishResize?.();

    const mousemoveEvent = start.type === 'touchstart' ? 'touchmove' : 'mousemove',
      mouseupEvent = start.type === 'touchstart' ? 'touchend' : 'mouseup',
      initialZoom = parseInt(window.getComputedStyle(document.body).getPropertyValue('---zoom'));
    let zoom = initialZoom,
      pending = initialZoom,
      frame: number | undefined,
      preview: Preview | undefined,
      settle: number | undefined;

    const settleZoom = () => {
      window.clearTimeout(settle);
      if (!preview) return;
      preview.finish();
      preview = undefined;
      // The frame has followed CSS throughout the drag. Reconcile the rest
      // of the page once, including consumers that redraw the whole room.
      window.dispatchEvent(new window.Event('resize'));
    };

    const applyZoom = () => {
      frame = undefined;
      if (zoom === pending) return;
      zoom = pending;
      // The renderer can return to native resolution mid-drag, for example
      // after a large enlargement or a live move. Start from that new size.
      if (preview && !preview.active()) {
        preview.finish();
        preview = undefined;
      }
      if (finishResize) preview ??= els.preview?.(el);
      document.body.style.setProperty('---zoom', zoom.toString());
      if (preview) {
        window.clearTimeout(settle);
        settle = window.setTimeout(settleZoom, 100);
      } else window.dispatchEvent(new window.Event('resize'));
      saveZoom(Math.round(zoom));
    };

    const resize = (move: MouchEvent) => {
      const pos = eventPosition(move);
      if (!pos) return;
      const delta = pos[0] - startPos[0] + pos[1] - startPos[1];
      pending = Math.min(100, Math.max(0, initialZoom + delta / 10));
      if (pending !== zoom && frame === undefined) frame = requestAnimationFrame(applyZoom);
    };

    document.body.classList.add('resizing');

    document.addEventListener(mousemoveEvent, resize);

    const endResize = () => {
      finishResize = undefined;
      document.removeEventListener(mousemoveEvent, resize);
      document.removeEventListener(mouseupEvent, endResize);
      document.removeEventListener('touchcancel', endResize);
      window.removeEventListener('blur', endResize);
      document.body.classList.remove('resizing');
      if (frame !== undefined) cancelAnimationFrame(frame);
      pending = Math.round(pending);
      applyZoom();
      settleZoom();
    };
    finishResize = endResize;
    document.addEventListener(mouseupEvent, endResize, { once: true });
    if (start.type === 'touchstart') document.addEventListener('touchcancel', endResize);
    window.addEventListener('blur', endResize);
  };

  el.addEventListener('touchstart', startResize, { passive: false });
  el.addEventListener('mousedown', startResize, { passive: false });

  if (pref === ShowResizeHandle.OnlyAtStart) {
    const toggle = (ply: number) => el.classList.toggle('none', visible ? !visible(ply) : ply >= 2);
    toggle(ply);
    pubsub.on('ply', toggle);
    cleanups.push(() => pubsub.off('ply', toggle));
  }
  return () => {
    el.removeEventListener('touchstart', startResize);
    el.removeEventListener('mousedown', startResize);
    finishResize?.();
    cleanups.forEach(cleanup => cleanup());
    el.remove();
  };
}

function eventPosition(e: MouchEvent) {
  if (e.clientX || e.clientX === 0) return [e.clientX, e.clientY!];
  if (e.targetTouches?.[0]) return [e.targetTouches[0].clientX, e.targetTouches[0].clientY];
  return undefined;
}
