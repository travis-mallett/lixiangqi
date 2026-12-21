import type { BoardView } from './board';

const observers = new WeakMap<Document, IntersectionObserver>();
const nearby = new WeakMap<HTMLElement, boolean>();
const origins = new WeakMap<Animation, CSSNumberish>();

// Only the resting halo and its pseudo-element run indefinitely. The moving
// underlay, piece travel, feedback, private outline and clocks keep their timing.
function collectRunning(halo: Element, pending: Animation[]): void {
  for (const animation of halo.getAnimations({ subtree: true })) {
    if (
      !(animation instanceof halo.ownerDocument.defaultView!.CSSAnimation) ||
      !animation.animationName.startsWith('xiangqi-last-move-') ||
      animation.playState !== 'running'
    )
      continue;
    const origin = animation.startTime ?? halo.ownerDocument.timeline.currentTime;
    if (origin === null) continue;
    origins.set(animation, origin);
    pending.push(animation);
  }
}

function onStart(event: AnimationEvent): void {
  // An offscreen replay can replace its halo without crossing the viewport.
  const target = event.target as Element;
  if (
    event.animationName === 'xiangqi-last-move-breathe' &&
    target.classList.contains('xiangqi-last-move-highlight')
  ) {
    const pending: Animation[] = [];
    collectRunning(target, pending);
    for (const animation of pending) animation.pause();
  }
}

function update(entries: IntersectionObserverEntry[]): void {
  // Querying CSS animations can flush styles. Read the whole row before
  // changing any play state, especially when a grid crosses the margin.
  const pause: Animation[] = [];
  const resume: [Animation, CSSNumberish][] = [];
  // A quick reversal may queue both crossings before this delivery.
  const changes = new Map<HTMLElement, boolean>();
  for (const entry of entries) changes.set(entry.target as HTMLElement, entry.isIntersecting);
  for (const [element, isIntersecting] of changes) {
    // Ignore queued notifications after destroy and the first visible report.
    const previous = nearby.get(element);
    if (previous === undefined || previous === isIntersecting) continue;
    nearby.set(element, isIntersecting);
    const halo = element.querySelector('.xiangqi-last-move-highlight');
    if (!isIntersecting) {
      element.addEventListener('animationstart', onStart);
      if (halo) collectRunning(halo, pause);
    } else {
      element.removeEventListener('animationstart', onStart);
      // Restoring the original start time includes the time spent offscreen.
      // Only resume animation objects still owned by the current halo and theme.
      for (const animation of halo?.getAnimations({ subtree: true }) ?? []) {
        const origin = origins.get(animation);
        if (origin === undefined) continue;
        origins.delete(animation);
        if (animation.playState === 'paused') resume.push([animation, origin]);
      }
    }
  }
  for (const animation of pause) animation.pause();
  for (const [animation, origin] of resume) animation.startTime = origin;
}

export function observeLastMove(board: BoardView): void {
  const { element } = board;
  const doc = element.ownerDocument;
  if (!doc.defaultView?.IntersectionObserver || !doc.defaultView.CSSAnimation || !element.getAnimations)
    return;
  let observer = observers.get(doc);
  if (!observer) {
    // Resume ahead of the viewport in both axes, including horizontal lists.
    observer = new doc.defaultView.IntersectionObserver(update, { rootMargin: '420px' });
    observers.set(doc, observer);
  }
  nearby.set(element, true);
  observer.observe(element);
  board.onDestroy(() => {
    observer.unobserve(element);
    nearby.delete(element);
    element.removeEventListener('animationstart', onStart);
  });
}
