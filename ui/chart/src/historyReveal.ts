import type { Plugin } from 'chart.js';

/** Reveal the plotted lines together without animating their values or the axes. */
export function historyReveal(reducedMotion: boolean): Plugin<'line'> {
  const duration = 300;
  let progress = reducedMotion ? 1 : 0;
  let frame: number | undefined;
  return {
    id: 'historyReveal',
    afterInit(chart) {
      if (reducedMotion) return;
      const start = performance.now();
      const draw = (now: number) => {
        progress = Math.min(1, (now - start) / duration);
        chart.draw();
        frame = progress < 1 ? requestAnimationFrame(draw) : undefined;
      };
      frame = requestAnimationFrame(draw);
    },
    beforeDatasetsDraw({ ctx, chartArea }) {
      if (progress === 1) return;
      const { left, top, right, bottom } = chartArea;
      ctx.save();
      ctx.beginPath();
      // Include endpoint markers in the sweep without clipping the axes or legend.
      ctx.rect(left - 8, top - 8, (right - left + 16) * progress, bottom - top + 16);
      ctx.clip();
    },
    afterDatasetsDraw({ ctx }) {
      if (progress < 1) ctx.restore();
    },
    afterDestroy() {
      if (frame !== undefined) cancelAnimationFrame(frame);
    },
  };
}
