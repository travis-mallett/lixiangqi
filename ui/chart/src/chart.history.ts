import 'chartjs-adapter-dayjs-4';
import {
  Chart,
  LinearScale,
  TimeScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  Legend,
} from 'chart.js';

import { reducedMotion } from 'lib/device';
import { pubsub } from 'lib/pubsub';

import { historyReveal } from './historyReveal';

type Point = [string, number, string];
type PuzzleSeriesKey = 'overall' | 'mate' | 'tactic';
type Series = { key?: PuzzleSeriesKey; label: string; points: Point[]; color?: string; dashed?: boolean };

export function initModule(): void {
  const root = document.querySelector<HTMLElement>('.correspondence-history');
  if (!root) return;
  const tabs = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-profile-tab]'));
  const records = Array.from(root.querySelectorAll<HTMLElement>('[data-series]'));
  const ranges = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-range]'));
  const canvas = root.querySelector('canvas')!;
  const plot = canvas.parentElement!;
  const legendHost =
    root.querySelector<HTMLElement>('.history-legend') ??
    (() => {
      const el = document.createElement('div');
      el.className = 'history-legend';
      el.setAttribute('role', 'group');
      el.hidden = true;
      plot.before(el);
      return el;
    })();
  const empty = root.querySelector<HTMLElement>('.history-empty')!;
  const value = root.querySelector<HTMLElement>('.correspondence-history__value')!;
  const title = root.querySelector<HTMLElement>('.history-title')!;
  const format = new Intl.DateTimeFormat(site.displayLocale, { dateStyle: 'medium', timeZone: 'UTC' });
  Chart.register(LinearScale, TimeScale, LineController, LineElement, PointElement, Tooltip, Legend);
  let chart: Chart<'line', { x: number; y: number }[]> | undefined;
  let selected = tabs.some(t => '#rating-' + t.dataset.profileTab === location.hash)
    ? location.hash.slice(8)
    : (root.dataset.historyVariant ?? 'xiangqi');
  let range = 'all';
  let isolatedPuzzleSeries: PuzzleSeriesKey | undefined;

  function cutoff(): number {
    const now = new Date();
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    if (range === 'all') return 0;
    if (range === 'ytd') return Date.UTC(now.getUTCFullYear(), 0, 1);
    const months = range === '1y' ? 12 : Number.parseInt(range);
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - months);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, last));
    return date.getTime();
  }

  function render(focusLegendKey?: PuzzleSeriesKey) {
    chart?.destroy();
    chart = undefined;
    value.textContent = '';
    const tab = tabs.find(t => t.dataset.profileTab === selected);
    tabs.forEach(t => {
      const active = t === tab;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
      t.tabIndex = active ? 0 : -1;
    });
    if (tab) {
      root!.setAttribute('aria-labelledby', tab.id);
      title.textContent = tab.querySelector('h3')!.textContent;
    }
    const other = selected === 'other';
    root!.querySelector<HTMLElement>('.history-chart')!.hidden = other;
    const otherTable = root!.querySelector<HTMLElement>('.history-other');
    if (otherTable) otherTable.hidden = !other;
    if (other) return;
    ranges.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.range === range)));
    const start = cutoff();
    const parse = (raw: string | undefined): Point[] =>
      raw ? (JSON.parse(raw) as Point[]).filter(p => Date.parse(p[0]) >= start) : [];
    const colors = window.getComputedStyle(plot);
    const overallColor = colors.getPropertyValue('--history-puzzle').trim() || colors.color;
    const mateColor = colors.getPropertyValue('--history-puzzle-mate').trim() || '#629924';
    const tacticColor = colors.getPropertyValue('--history-puzzle-tactic').trim() || '#3893e8';
    const correspondenceColor = colors.getPropertyValue('--history-correspondence').trim() || '#3893e8';

    const isPuzzle = selected === 'puzzle';
    const allSeries: Series[] = isPuzzle
      ? [
          {
            key: 'overall',
            label: i18n.site.puzzles,
            points: parse(plot.dataset.puzzle),
            color: overallColor,
          },
          {
            key: 'mate',
            label: i18n.site.checkmate,
            points: parse(plot.dataset.puzzleMate),
            color: mateColor,
          },
          {
            key: 'tactic',
            label: i18n.site.tactic,
            points: parse(plot.dataset.puzzleTactic),
            color: tacticColor,
          },
        ]
      : ['live', 'correspondence'].map((mode, i) => {
          const record = records.find(r => r.dataset.variant === selected && r.dataset.series === mode)!;
          return {
            label: mode === 'live' ? i18n.site.livePlay : i18n.site.correspondence,
            points: parse(record.dataset.livePoints ?? record.dataset.points),
            color: i ? correspondenceColor : colors.color,
            dashed: Boolean(i),
          };
        });

    const anyAvailable = allSeries.some(s => s.points.length);
    if (isPuzzle && anyAvailable) {
      legendHost.hidden = false;
      legendHost.replaceChildren(
        ...allSeries.map(s => {
          const key = s.key!;
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'history-legend__item';
          button.dataset.legendSeries = key;
          const isSolo = isolatedPuzzleSeries === key;
          const isDimmed = isolatedPuzzleSeries !== undefined && !isSolo;
          button.classList.toggle('history-legend__item--active', isSolo);
          button.classList.toggle('history-legend__item--dimmed', isDimmed);
          button.setAttribute('aria-pressed', String(isSolo));
          const swatch = document.createElement('span');
          swatch.className = 'history-legend__swatch';
          swatch.style.backgroundColor = s.color!;
          swatch.setAttribute('aria-hidden', 'true');
          const text = document.createElement('span');
          text.textContent = s.label;
          button.append(swatch, text);
          button.onclick = () => {
            isolatedPuzzleSeries = isolatedPuzzleSeries === key ? undefined : key;
            render(key);
          };
          return button;
        }),
      );
      if (focusLegendKey) {
        legendHost.querySelector<HTMLButtonElement>(`[data-legend-series="${focusLegendKey}"]`)?.focus();
      }
    } else {
      legendHost.hidden = true;
      legendHost.replaceChildren();
    }

    const series =
      isPuzzle && isolatedPuzzleSeries ? allSeries.filter(s => s.key === isolatedPuzzleSeries) : allSeries;
    const available = series.some(s => s.points.length);
    canvas.hidden = !available;
    empty.hidden = available;
    canvas.setAttribute('aria-label', title.textContent ?? '');
    if (!available) return;
    const fontColor = window.getComputedStyle(root!).color;
    const gridColor = colors.getPropertyValue('--history-grid').trim();
    const describe = (dataset: number, index: number) => {
      const [date, score, rank] = series[dataset].points[index];
      return [series[dataset].label, format.format(Date.parse(date)), rank, score]
        .filter(x => x !== '')
        .join(' · ');
    };
    chart = new Chart(canvas, {
      type: 'line',
      plugins: [historyReveal(reducedMotion())],
      data: {
        datasets: series.map(s => ({
          label: s.label,
          data: s.points.map(([day, y]) => ({ x: Date.parse(day), y })),
          borderColor: s.color,
          backgroundColor: s.color,
          borderDash: s.dashed ? [6, 4] : [],
          stepped: 'before' as const,
          pointRadius: s.points.length > 90 ? 1 : 3,
          pointHoverRadius: 6,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        scales: {
          x: {
            type: 'time',
            time: { minUnit: 'day' },
            ticks: { color: fontColor, maxTicksLimit: 5 },
            grid: { color: gridColor },
          },
          y: { ticks: { color: fontColor, precision: 0 }, grid: { color: gridColor } },
        },
        plugins: {
          legend: { display: !isPuzzle, labels: { color: fontColor }, onClick: () => {} },
          tooltip: {
            callbacks: { title: () => '', label: item => describe(item.datasetIndex, item.dataIndex) },
          },
        },
      },
    });
    const points = series
      .flatMap((s, datasetIndex) => s.points.map((p, index) => ({ datasetIndex, index, day: p[0] })))
      .sort(
        (a, b) =>
          a.day.localeCompare(b.day) ||
          (isPuzzle ? b.datasetIndex - a.datasetIndex : a.datasetIndex - b.datasetIndex),
      );
    let index = points.length - 1;
    const announce = () => {
      const point = points[index];
      value.textContent = describe(point.datasetIndex, point.index);
      chart?.setActiveElements([point]);
      chart?.update('none');
    };
    announce();
    canvas.tabIndex = 0;
    canvas.onkeydown = event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      index =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? points.length - 1
            : Math.max(0, Math.min(points.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)));
      announce();
    };
  }
  const select = (tab: HTMLAnchorElement) => {
    selected = tab.dataset.profileTab!;
    if (selected !== 'puzzle') isolatedPuzzleSeries = undefined;
    history.replaceState(null, '', '#rating-' + selected);
    render();
  };
  tabs.forEach((tab, index) => {
    tab.onclick = event => {
      event.preventDefault();
      select(tab);
    };
    tab.onkeydown = event => {
      const direction = ['ArrowRight', 'ArrowDown'].includes(event.key)
        ? 1
        : ['ArrowLeft', 'ArrowUp'].includes(event.key)
          ? -1
          : 0;
      if (!direction && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      const next =
        tabs[
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : (index + direction + tabs.length) % tabs.length
        ];
      select(next);
      next.focus();
    };
  });
  ranges.forEach(b => {
    b.onclick = () => {
      range = b.dataset.range!;
      render();
    };
  });
  pubsub.on('theme', () => render());
  render();
}
