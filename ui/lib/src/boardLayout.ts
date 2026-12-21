// Only siblings of the board reserve vertical space. Analysis side panels and
// history cards have independent widths, so counting their trays would feed
// each board resize back into the page's aspect ratio.
const captureRowSelector = '.jieqi-captures, .jieqi-captures-top, .jieqi-captures-bottom';
const extraChromeSelector = '.banqi-turn, .kingdom-balance, .learn-board-caption';

function outerHeight(element: HTMLElement): number {
  if (!element.offsetHeight) return 0;
  // Use the resolved border-box height. At fractional zoom, moving a caption can change its
  // DOMRect by a tiny fraction of a pixel, toggling Math.ceil and resizing the board again.
  const style = window.getComputedStyle(element);
  return (
    Number.parseFloat(style.height) +
    (Number.parseFloat(style.marginTop) || 0) +
    (Number.parseFloat(style.marginBottom) || 0)
  );
}

/** Include rendered capture rows and frame-owned chrome in a full-size board's viewport budget.
 * Measuring their owner also covers wrapped replay groups and rows added after mount.
 * Mini boards never publish page dimensions, and the playing grid keeps its own ratio.
 */
export function observeCaptureFrame(element: HTMLElement, target: HTMLElement): () => void {
  const grid = element.closest<HTMLElement>('.main-board');
  const frame = grid?.parentElement;
  if (!grid || !frame) return () => {};
  const ratioProperty = '--board-layout-aspect-ratio';
  const extraHeightProperty = '--board-layout-extra-height';
  let publishedRatio: number | undefined;
  let publishedExtraHeight: number | undefined;
  const clearRatio = () => {
    if (publishedRatio !== undefined) target.style.removeProperty(ratioProperty);
    publishedRatio = undefined;
  };
  const clearExtraHeight = () => {
    if (publishedExtraHeight !== undefined) target.style.removeProperty(extraHeightProperty);
    publishedExtraHeight = undefined;
  };
  const update = () => {
    let rowHeight = 0;
    for (const child of frame.children)
      if (child.matches(captureRowSelector)) rowHeight += child.getBoundingClientRect().height;
    const bounds = rowHeight ? grid.getBoundingClientRect() : undefined;
    if (!bounds?.width || !bounds.height) {
      clearRatio();
    } else {
      const ratio = bounds.width / (bounds.height + rowHeight);
      // Ignore subpixel layout noise so observing the frame cannot start a resize loop.
      if (publishedRatio === undefined || Math.abs(ratio - publishedRatio) > 0.0005) {
        publishedRatio = ratio;
        target.style.setProperty(ratioProperty, ratio.toFixed(4));
      }
    }

    const extraChrome = [...frame.querySelectorAll<HTMLElement>(extraChromeSelector)];
    const extraHeight = extraChrome.reduce((sum, node) => sum + outerHeight(node), 0);
    if (!extraHeight) {
      clearExtraHeight();
    } else {
      const rounded = Math.ceil(extraHeight);
      if (publishedExtraHeight === undefined || Math.abs(rounded - publishedExtraHeight) >= 1) {
        publishedExtraHeight = rounded;
        target.style.setProperty(extraHeightProperty, `${rounded}px`);
      }
    }
  };
  update();
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    observer.observe(grid);
    return () => {
      observer.disconnect();
      clearRatio();
      clearExtraHeight();
    };
  }
  window.addEventListener('resize', update);
  return () => {
    window.removeEventListener('resize', update);
    clearRatio();
    clearExtraHeight();
  };
}
