/**
 * Center an active item in an overflowable horizontal move list.
 *
 * Round replay (including LiXiangQiTV) and the analysis board use this same
 * mobile interaction. Keeping the calculation here prevents their scroll
 * behavior from drifting apart.
 */
export function horizontalMoveListScrollPosition(container: HTMLElement, active: HTMLElement): number {
  // RTL scrollers use negative scrollLeft. Measure the delta in viewport
  // coordinates so nested moves need not share the scroller's offset parent.
  const move = active.getBoundingClientRect();
  const center = container.getBoundingClientRect().left + container.clientLeft + container.clientWidth / 2;
  return container.scrollLeft + (move.left + move.right) / 2 - center;
}
