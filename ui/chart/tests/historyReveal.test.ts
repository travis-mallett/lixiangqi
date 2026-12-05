import type { Chart } from 'chart.js';
import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';

import { historyReveal } from '../src/historyReveal';

afterEach(() => mock.restoreAll());

test('history reveals both datasets across the plot and cancels when the tab is replaced', () => {
  let next: FrameRequestCallback | undefined;
  const cancel = mock.fn();
  mock.method(globalThis, 'requestAnimationFrame', (fn: FrameRequestCallback) => {
    next = fn;
    return 42;
  });
  mock.method(globalThis, 'cancelAnimationFrame', cancel);
  mock.method(performance, 'now', () => 0);
  const ctx = { save: mock.fn(), beginPath: mock.fn(), rect: mock.fn(), clip: mock.fn(), restore: mock.fn() };
  const chart = {
    ctx,
    chartArea: { left: 10, top: 10, right: 110, bottom: 110 },
    draw: mock.fn(),
  } as unknown as Chart<'line'>;
  const plugin = historyReveal(false);
  plugin.afterInit!(chart, {}, {});
  next!(150);
  plugin.beforeDatasetsDraw!(chart, { cancelable: true }, {});
  assert.deepEqual(ctx.rect.mock.calls[0].arguments, [2, 2, 58, 116]);
  plugin.afterDatasetsDraw!(chart, {}, {});
  assert.equal(ctx.restore.mock.callCount(), 1);
  plugin.afterDestroy!(chart, {}, {});
  assert.equal(cancel.mock.calls[0].arguments[0], 42);
});

test('reduced motion displays the whole chart immediately without scheduling frames', () => {
  const request = mock.method(globalThis, 'requestAnimationFrame', () => 1);
  const save = mock.fn();
  const chart = { ctx: { save }, chartArea: {} } as unknown as Chart<'line'>;
  const plugin = historyReveal(true);
  plugin.afterInit!(chart, {}, {});
  plugin.beforeDatasetsDraw!(chart, { cancelable: true }, {});
  assert.equal(request.mock.callCount(), 0);
  assert.equal(save.mock.callCount(), 0);
});
