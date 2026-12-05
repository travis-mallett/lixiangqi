import {
  BarController,
  BarElement,
  Chart,
  type ChartDataset,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  type PointStyle,
  Tooltip,
} from 'chart.js';

import { mainlineNodeList } from 'lib/tree/ops';
const COLORS = ['red', 'black'] as const;

import { pubsub } from 'lib/pubsub';

import division from './division';
import {
  type MovePoint,
  blackFill,
  fontColor,
  fontFamily,
  maybeChart,
  orangeAccent,
  plyLine,
  selectPly,
  tooltipBgColor,
  redFill,
  axisOpts,
} from './index';
import type { AnalyseData, Player, PlyChart } from './interface';

Chart.register(LineController, LinearScale, PointElement, LineElement, Tooltip, BarElement, BarController);

export default async function (
  el: HTMLCanvasElement,
  data: AnalyseData,
  hunter: boolean,
  timeControl?: string,
): Promise<PlyChart | undefined> {
  const possibleChart = maybeChart(el);
  if (possibleChart) return possibleChart as PlyChart;
  const moveCentis = data.game.moveCentis;
  type PlotSeries = { red: MovePoint[]; black: MovePoint[] };
  const moveSeries: PlotSeries = {
    red: [],
    black: [],
  };
  const totalSeries: PlotSeries = {
    red: [],
    black: [],
  };
  const labels: { title: string; label: string[] }[] = [];
  const blueLineColor = '#3893e8';
  const pointStyles: { red: PointStyle[]; black: PointStyle[] } = { red: [], black: [] };
  const pointRadius: { red: number[]; black: number[] } = { red: [], black: [] };

  const tree = mainlineNodeList(data.tree);
  const firstPly = tree[0].ply;
  for (let i = 0; i <= firstPly; i++) labels.push({ title: '', label: [''] });
  const showTotal = !hunter;

  const logC = Math.pow(Math.log(3), 2);

  const blurs = [toBlurArray(data.player), toBlurArray(data.opponent)];
  if (data.player.color === 'red') blurs.reverse();

  const control = /^(\d+)(?:\+(\d+))?$/.exec(timeControl ?? '');
  const initial = data.clock?.initial ?? (control ? Number(control[1]) : undefined);
  const increment = data.clock?.increment ?? (control ? Number(control[2] ?? 0) : undefined);
  const times = moveCentis?.length
    ? moveCentis
    : tree.slice(1).map((node, i) => {
        if (node.elapsed !== undefined) return node.elapsed;
        const previous =
          i >= 2 ? tree[i - 1].clock : firstPly === 0 && initial !== undefined ? initial * 100 : undefined;
        if (previous !== undefined && node.clock !== undefined && increment !== undefined)
          return Math.max(0, previous + increment * 100 - node.clock);
        return undefined;
      });
  times.forEach((centis, x) => {
    const node = tree[x + 1];
    if (!tree[x]) return;
    const ply = node ? node.ply : tree[x].ply + 1;
    const notation = node ? node.notation : '-';
    // Current behaviour: Game-ending action is assigned to the next color
    // regardless of whether they made it or not
    // e.g. Red makes a move and then immediately resigns

    const turn = (ply + 1) >> 1;
    const color = ply & 1;
    const colorName = color ? 'red' : 'black';

    const y = Math.pow(Math.log(0.005 * Math.min(centis ?? 0, 12e4) + 3), 2) - logC;
    let title = turn + (color ? '. ' : '... ') + notation;
    const movePoint: MovePoint = {
      x: node ? node.ply : tree[x].ply + 1,
      y: color ? y : -y,
    };

    if (blurs[color].shift() === '1') {
      pointStyles[colorName].push('rect');
      pointRadius[colorName].push(4.5);
      title += ' [blur]';
    } else {
      pointStyles[colorName].push('circle');
      pointRadius[colorName].push(0);
    }

    const label: string[] = [];
    if (centis !== undefined) {
      label.push(i18n.site.nbSeconds(Number((centis / 100).toFixed(centis >= 200 ? 1 : 2))));
      moveSeries[colorName].push(movePoint);
    }

    let clock = node ? node.clock : undefined;
    if (!node && clock === undefined) {
      if (data.game.status.name === 'outoftime') clock = 0;
      else if (data.clock && centis !== undefined) {
        const prevClock = tree[x - 1]?.clock;
        if (prevClock !== undefined) clock = Math.max(0, prevClock + data.clock.increment * 100 - centis);
      }
    }
    if (clock !== undefined) {
      label.push(`${i18n.site.clock}: ${formatClock(clock)}`);
      totalSeries[colorName].push({
        x: node ? node.ply : tree[x].ply + 1,
        y: color ? clock : -clock,
      });
    }
    labels.push({ title, label });
  });

  const colorSeriesMax = (series: PlotSeries) =>
    Math.max(1, ...COLORS.flatMap(color => series[color].map(point => Math.abs(point.y))));
  const totalSeriesMax = colorSeriesMax(totalSeries);
  const moveSeriesMax = colorSeriesMax(moveSeries);

  const lineBuilder = (series: PlotSeries, moveSeries: boolean): ChartDataset[] =>
    COLORS.map(color => ({
      type: 'line',
      data: series[color].map(point => ({
        x: point.x,
        y: point.y / (moveSeries ? moveSeriesMax : totalSeriesMax),
      })),
      backgroundColor: color,
      borderColor: moveSeries && showTotal ? (color === 'red' ? '#838383' : '#3d3d3d') : blueLineColor,
      borderWidth: moveSeries && showTotal ? 1 : 1.5,
      pointHitRadius: moveSeries && showTotal ? 0 : 200,
      pointHoverBorderColor: moveSeries && !showTotal ? orangeAccent : blueLineColor,
      pointRadius: moveSeries && !showTotal ? pointRadius[color] : 0,
      pointHoverRadius: 5,
      pointStyle: moveSeries && !showTotal ? pointStyles[color] : undefined,
      fill: {
        target: 'origin',
        above: moveSeries ? redFill : 'rgb(153 153 153 / 0.3)',
        below: moveSeries ? blackFill : 'rgb(0 0 0 / 0.3)',
      },
      order: moveSeries ? 2 : 1,
      datalabels: { display: false },
    }));

  const moveSeriesSet: ChartDataset[] = showTotal
    ? COLORS.map(color => ({
        type: 'bar',
        data: moveSeries[color].map(point => ({ x: point.x, y: point.y / moveSeriesMax })),
        backgroundColor: color,
        grouped: false,
        categoryPercentage: 2,
        barPercentage: 1,
        order: 2,
        borderColor: color === 'red' ? '#838383' : '#616161',
        borderWidth: 1,
        datalabels: { display: false },
      }))
    : lineBuilder(moveSeries, true);
  const divisionLines = division(data.game.division);
  const datasets: ChartDataset[] = [...moveSeriesSet];
  if (showTotal) datasets.push(...lineBuilder(totalSeries, false));
  datasets.push(plyLine(firstPly), ...divisionLines);

  const config: Chart['config'] = {
    type: 'line' /* Needed for compat. with plyline and divisionlines.
     * Makes the x-axis 'linear' instead of 'category'.
     * Side effect: makes the chart smaller than the canvas area.
     */,
    data: {
      labels,
      datasets,
    },
    options: {
      maintainAspectRatio: false,
      responsive: true,
      animation: false,
      scales: axisOpts(firstPly + 0.5, tree[tree.length - 1].ply + 0.5),
      plugins: {
        tooltip: {
          borderColor: fontColor,
          borderWidth: 1,
          backgroundColor: tooltipBgColor,
          caretPadding: 15,
          bodyColor: fontColor,
          titleColor: fontColor,
          titleFont: fontFamily(14, 'bold'),
          bodyFont: fontFamily(13),
          displayColors: false,
          filter: item => !item.dataset.label,
          callbacks: {
            title: items => labels[items[0]?.parsed.x ?? -1]?.title,
            label: item => labels[item.parsed.x ?? -1]?.label,
          },
        },
      },
      onClick(_event, elements, _chart) {
        const hit = elements[0];
        if (!hit) return;
        const point = datasets[hit.datasetIndex].data[hit.index] as MovePoint | undefined;
        if (point && point.x > firstPly && point.x <= tree[tree.length - 1].ply)
          pubsub.emit('analysis.chart.click', point.x - firstPly - 1);
      },
    },
  };

  if (times.length && times.every((value): value is number => value !== undefined))
    addGameDuration(el, times);

  const movetimeChart = new Chart(el, {
    ...config,
    plugins: [{ id: 'moveTimeLifecycle', afterDestroy: () => pubsub.off('ply', movetimeChart.selectPly) }],
  }) as PlyChart;
  movetimeChart.selectPly = selectPly.bind(movetimeChart);
  pubsub.on('ply', movetimeChart.selectPly);
  pubsub.emit('ply.trigger');
  return movetimeChart;
}

const addGameDuration = (el: HTMLCanvasElement, moveCentis: number[]) => {
  const chart = $(el);
  let label = chart.next('.game-duration');
  if (!label.length) label = $('<div class="game-duration">').insertAfter(chart);
  const duration = moveCentis.reduce((s, v) => s + v, 0);
  label.text(i18n.site.duration + ' ' + formatClock(duration));
};

const toBlurArray = (player: Player) => (player.blurs?.bits ? player.blurs.bits.split('') : []);

const formatClock = (centis: number) => {
  let result = '';
  if (centis >= 60 * 60 * 100) result += Math.floor(centis / 60 / 6000) + ':';
  result +=
    Math.floor((centis % (60 * 6000)) / 6000)
      .toString()
      .padStart(2, '0') + ':';
  const secs = (centis % 6000) / 100;
  if (centis < 6000) result += secs.toFixed(2).padStart(5, '0');
  else result += Math.floor(secs).toString().padStart(2, '0');
  return result;
};
