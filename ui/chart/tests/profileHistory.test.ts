import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';

import { pubsub } from 'lib/pubsub';

type Config = {
  data: { datasets: { label: string; data: { x: number; y: number }[]; borderDash: number[] }[] };
  options: { plugins: { legend: { display: boolean; labels: { color: string } } } };
};
class FakeChart {
  static instances: FakeChart[] = [];
  static register() {}
  destroyed = false;
  constructor(
    _canvas: unknown,
    readonly config: Config,
  ) {
    FakeChart.instances.push(this);
  }
  destroy() {
    this.destroyed = true;
  }
  setActiveElements() {}
  update() {}
}
mock.module('chartjs-adapter-dayjs-4', { namedExports: {} });
mock.module('chart.js', {
  namedExports: {
    Chart: FakeChart,
    LinearScale: {},
    TimeScale: {},
    LineController: {},
    LineElement: {},
    PointElement: {},
    Tooltip: {},
    Legend: {},
  },
});
const { initModule } = await import('../src/chart.history');

afterEach(() => {
  document.body.replaceChildren();
  mock.timers.reset();
  FakeChart.instances.length = 0;
});

test('Puzzle Themes renders Overall, Checkmate, and Tactic lines with clickable legend soloing', () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2024-03-31T15:00:00Z') });
  Object.assign(window, { matchMedia: globalThis.matchMedia });
  document.body.innerHTML = `<section class="correspondence-history" data-history-variant="puzzle">
    <h2 class="history-title">Puzzles</h2><div class="history-chart">
      <button data-range="1m">1M</button><button data-range="all">All</button>
      <div class="history-legend" role="group" hidden></div>
      <div
        data-puzzle='[["2024-01-01",1800,""],["2024-03-01",1900,""]]'
        data-puzzle-mate='[["2024-01-01",1850,""],["2024-03-01",1950,""]]'
        data-puzzle-tactic='[["2024-02-01",1720,""]]'
      ><canvas></canvas><span class="history-empty"></span></div>
      <div class="correspondence-history__value"></div>
    </div></section>`;
  initModule();
  const latest = () => FakeChart.instances.at(-1)!;
  assert.equal(latest().config.options.plugins.legend.display, false);
  assert.deepEqual(
    latest().config.data.datasets.map(s => s.data.map(p => p.y)),
    [[1800, 1900], [1850, 1950], [1720]],
  );
  const legendButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-legend-series]')];
  assert.deepEqual(
    legendButtons.map(b => b.dataset.legendSeries),
    ['overall', 'mate', 'tactic'],
  );
  // Same-day points default the active readout to Overall Puzzles rather than Checkmate/Tactic
  assert.match(
    document.querySelector('.correspondence-history__value')!.textContent ?? '',
    /site\.puzzles.*1900/,
  );

  // Clicking Checkmate isolates only the Checkmate series
  document.querySelector<HTMLButtonElement>('[data-legend-series="mate"]')!.click();
  assert.match(
    document.querySelector('.correspondence-history__value')!.textContent ?? '',
    /site\.checkmate.*1950/,
  );
  assert.deepEqual(
    latest().config.data.datasets.map(s => s.data.map(p => p.y)),
    [[1850, 1950]],
  );
  assert.equal(
    document.querySelector<HTMLButtonElement>('[data-legend-series="mate"]')!.getAttribute('aria-pressed'),
    'true',
  );
  assert(
    document
      .querySelector<HTMLButtonElement>('[data-legend-series="overall"]')!
      .classList.contains('history-legend__item--dimmed'),
  );

  // Clicking Checkmate again restores all three lines
  document.querySelector<HTMLButtonElement>('[data-legend-series="mate"]')!.click();
  assert.deepEqual(
    latest().config.data.datasets.map(s => s.data.map(p => p.y)),
    [[1800, 1900], [1850, 1950], [1720]],
  );

  // Date range filters across all three lines and keeps legend visible when a soloed line is empty
  document.querySelector<HTMLButtonElement>('[data-range="1m"]')!.click();
  assert.deepEqual(
    latest().config.data.datasets.map(s => s.data.map(p => p.y)),
    [[1900], [1950], []],
  );
  document.querySelector<HTMLButtonElement>('[data-legend-series="tactic"]')!.click();
  assert.equal(document.querySelector('canvas')!.hidden, true);
  assert.equal(document.querySelector<HTMLElement>('.history-empty')!.hidden, false);
  assert.equal(document.querySelector<HTMLElement>('.history-legend')!.hidden, false);
  assert.equal(document.querySelector('canvas')!.getAttribute('aria-label'), 'Puzzles');
});

test('the left rail selects one overlay, calendar ranges clamp, and Other Variants has no chart', () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2024-03-31T15:00:00Z') });
  Object.assign(globalThis, { location: window.location, history: window.history });
  Object.assign(window, { matchMedia: globalThis.matchMedia });
  window.history.replaceState(null, '', '/@/player');
  document.body.innerHTML = `
    ${['xiangqi', 'jieqi', 'banqi', 'minixiangqi', 'other', 'puzzle']
      .map(
        key =>
          `<a href="#rating-${key}" id="rating-tab-${key}" data-profile-tab="${key}"><h3>${key}</h3></a>`,
      )
      .join('')}
    <section class="correspondence-history">
      <h2 class="history-title"></h2><div class="history-chart">
        ${['1m', '3m', '6m', 'ytd', '1y', 'all'].map(key => `<button data-range="${key}">${key}</button>`).join('')}
        <div class="history-legend" role="group" hidden></div>
        <div
          data-puzzle='[["2024-03-01",1900,""]]'
          data-puzzle-mate='[["2024-03-01",1940,""]]'
          data-puzzle-tactic='[["2024-03-01",1820,""]]'
        ><canvas></canvas><span class="history-empty"></span></div>
        <div class="correspondence-history__value"></div>
      </div><div class="history-other" hidden>Played variants</div>
    </section>`;
  const root = document.querySelector('.correspondence-history')!;
  for (const variant of ['xiangqi', 'jieqi', 'banqi', 'minixiangqi'])
    for (const mode of ['live', 'correspondence']) {
      const record = document.createElement('span');
      Object.assign(record.dataset, {
        variant,
        series: mode,
        points: JSON.stringify(
          variant !== 'xiangqi'
            ? []
            : mode === 'live'
              ? [
                  ['2024-02-28', 10, 'A'],
                  ['2024-02-29', 20, 'B'],
                  ['2024-03-31', 30, 'C'],
                ]
              : [['2024-03-10', 25, 'D']],
        ),
      });
      root.append(record);
    }
  initModule();
  const latest = () => FakeChart.instances.at(-1)!;
  assert.deepEqual(
    latest().config.data.datasets.map(s => s.data.length),
    [3, 1],
  );
  assert.deepEqual(
    latest().config.data.datasets.map(s => s.borderDash),
    [[], [6, 4]],
  );
  assert.equal(latest().config.options.plugins.legend.display, true);
  assert.equal(document.querySelector<HTMLElement>('.history-legend')!.hidden, true);
  const initial = latest();
  (root as HTMLElement).style.color = 'rgb(200, 200, 200)';
  pubsub.emit('theme', 'dark');
  assert(initial.destroyed);
  assert.equal(latest().config.options.plugins.legend.labels.color, 'rgb(200, 200, 200)');
  document.querySelector<HTMLButtonElement>('[data-range="1m"]')!.click();
  assert.deepEqual(
    latest().config.data.datasets[0].data.map(p => p.y),
    [20, 30],
  );
  const canvas = document.querySelector('canvas')!;
  canvas.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Home' }));
  assert.match(document.querySelector('.correspondence-history__value')!.textContent, /20/);
  const before = latest();
  document.querySelector<HTMLAnchorElement>('[data-profile-tab="other"]')!.click();
  assert(before.destroyed);
  assert.equal(document.querySelector<HTMLElement>('.history-chart')!.hidden, true);
  assert.equal(document.querySelector<HTMLElement>('.history-other')!.hidden, false);
  assert.equal(window.location.hash, '#rating-other');
  document
    .querySelector<HTMLAnchorElement>('[data-profile-tab="other"]')!
    .dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown' }));
  assert.equal(document.activeElement?.getAttribute('data-profile-tab'), 'puzzle');
  assert.equal(latest().config.data.datasets.length, 3);
  assert.equal(document.querySelector<HTMLElement>('.history-legend')!.hidden, false);
  document.querySelector<HTMLButtonElement>('[data-legend-series="tactic"]')!.click();
  assert.equal(latest().config.data.datasets.length, 1);
  document.querySelector<HTMLAnchorElement>('[data-profile-tab="banqi"]')!.click();
  assert.equal(canvas.hidden, true);
  assert.equal(document.querySelector<HTMLElement>('.history-empty')!.hidden, false);
  assert.equal(document.querySelector<HTMLElement>('.history-legend')!.hidden, true);
});
