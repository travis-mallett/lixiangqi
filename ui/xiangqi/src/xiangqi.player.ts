import { ExplorerCtrl, type ExplorerColor, type ExplorerGame } from '@lixiangqi/explorer';

import {
  makeBoardResizable,
  createXiangqiBoard,
  websiteBoardPresentation,
  xiangqiPosition,
  xiangqiPlay,
  type BoardPreferences,
} from 'lib/board';
import { requestXiangqi } from 'lib/game/xiangqiApi';

import { sourceLabels } from './catalogSourceLabels';
import {
  analysisGameUrl,
  catalogSources,
  databaseEventUrl,
  databasePlayerUrl,
  formatRecordedDate,
  resultLabel,
  type CatalogDirection,
  type CatalogGame,
  type CatalogPlayer,
  type CatalogSort,
  type CatalogSource,
  type CatalogTimelineUnit,
  type PlayerDatabaseResult,
  type PlayerDatabaseSummary,
  type PlayerOutcome,
} from './gameCatalog';
import { playXiangqiMoveSound, XIANGQI_START_FEN, type RulesState } from './index';

interface PlayerPageBootstrap extends BoardPreferences {
  explorerEndpoint?: string;
  player?: string;
}

interface MoveResponse extends RulesState {
  notation?: string;
  chineseNotation?: string;
}

interface ExploredPosition {
  state: RulesState;
  move?: string;
  notation?: string;
}

const PAGE_SIZE = 100;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const validSorts = new Set<CatalogSort>([
  'source',
  'date',
  'red',
  'black',
  'result',
  'event',
  'round',
  'moves',
]);

const required = <T extends HTMLElement = HTMLElement>(
  selector: string,
  parent: ParentNode = document,
): T => {
  const element = parent.querySelector<T>(selector);
  if (!element) throw new Error(`Missing player page element: ${selector}`);
  return element;
};

const pageContent = required('#player-database-content');
const pageStatus = required('#player-database-status');
const playerNameElement = required('#player-database-name');
const playerRangeElement = required('#player-database-range');
const sourceInputs = [...document.querySelectorAll<HTMLInputElement>('[data-player-sources]')];
const sourceLabelsElements = [...document.querySelectorAll<HTMLElement>('[data-player-source-count]')];
const timelineUnitInput = required<HTMLSelectElement>('#player-timeline-unit');
const timelineChart = required('#player-timeline-chart');
const timelineSummary = required('#player-timeline-summary');
const timelineEmpty = required('#player-timeline-empty');
const gameRows = required<HTMLTableSectionElement>('#player-games-rows');
const gamesSummary = required('#player-games-summary');
const previousButton = required<HTMLButtonElement>('#player-games-previous');
const nextButton = required<HTMLButtonElement>('#player-games-next');
const pageLabel = required('#player-games-page');
const sortButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-player-sort]')];
const redSideButton = required<HTMLButtonElement>('#player-side-red');
const blackSideButton = required<HTMLButtonElement>('#player-side-black');
const explorerBackButton = required<HTMLButtonElement>('#player-explorer-back');
const explorerResetButton = required<HTMLButtonElement>('#player-explorer-reset');
const explorerMoves = required<HTMLOListElement>('#player-explorer-moves');

let endpoint = '';
let requestedPlayer = '';
let page = 1;
let sort: CatalogSort = 'date';
let direction: CatalogDirection = 'desc';
let timelineUnit: CatalogTimelineUnit = 'year';
let total = 0;
let profileController: AbortController | undefined;
let resizeTimer: ReturnType<typeof setTimeout> | undefined;
let currentTimeline: PlayerDatabaseResult['timeline'] | undefined;
let openingExplorer: ExplorerCtrl | undefined;

function selectedSources(): CatalogSource[] {
  return sourceInputs.flatMap(input =>
    input.checked ? (input.dataset.playerSources?.split(',') as CatalogSource[]) : [],
  );
}

function restoreUrlState(): ExplorerColor {
  const params = new URLSearchParams(location.search);
  const selected = params.get('sources')?.split(',');
  if (selected?.length) {
    sourceInputs.forEach(input => {
      const values = input.dataset.playerSources?.split(',') ?? [];
      input.checked = values.some(value => selected.includes(value));
    });
  }
  const requestedSort = params.get('sort') as CatalogSort | null;
  if (requestedSort && validSorts.has(requestedSort)) sort = requestedSort;
  direction = params.get('dir') === 'asc' ? 'asc' : 'desc';
  const requestedTime = params.get('time') as CatalogTimelineUnit | null;
  if (requestedTime && ['month', 'year', 'decade'].includes(requestedTime)) timelineUnit = requestedTime;
  timelineUnitInput.value = timelineUnit;
  const requestedPage = Number(params.get('page'));
  if (Number.isSafeInteger(requestedPage) && requestedPage > 0) page = requestedPage;
  return params.get('side') === 'black' ? 'black' : 'red';
}

function saveUrlState(side?: ExplorerColor): void {
  const url = new URL(location.href);
  const sources = selectedSources();
  if (sources.length === catalogSources.length) url.searchParams.delete('sources');
  else url.searchParams.set('sources', sources.join(','));
  if (sort === 'date') url.searchParams.delete('sort');
  else url.searchParams.set('sort', sort);
  if (direction === 'desc') url.searchParams.delete('dir');
  else url.searchParams.set('dir', direction);
  if (timelineUnit === 'year') url.searchParams.delete('time');
  else url.searchParams.set('time', timelineUnit);
  if (page === 1) url.searchParams.delete('page');
  else url.searchParams.set('page', String(page));
  if (side === 'black') url.searchParams.set('side', side);
  else if (side === 'red') url.searchParams.delete('side');
  history.replaceState(null, '', url);
}

function percentage(value: number, totalValue: number): number {
  return totalValue ? Math.round((value * 1000) / totalValue) / 10 : 0;
}

function formatPercent(value: number): string {
  return `${value.toFixed(value % 1 ? 1 : 0)}%`;
}

function renderOutcome(id: 'red' | 'black', outcome: PlayerOutcome): void {
  required(`#player-${id}-games`).textContent = `${outcome.games.toLocaleString()} games`;
  const values: Array<['wins' | 'draws' | 'losses', number]> = [
    ['wins', outcome.wins],
    ['draws', outcome.draws],
    ['losses', outcome.losses],
  ];
  const bar = required(`#player-${id}-bar`);
  values.forEach(([kind, count]) => {
    const percent = percentage(count, outcome.games);
    const segment = required(`.${kind}`, bar);
    segment.style.width = `${percent}%`;
    segment.textContent = percent >= 12 ? formatPercent(percent) : '';
    segment.title = `${formatPercent(percent)} (${count.toLocaleString()} games)`;
    required(`#player-${id}-${kind}`).textContent = formatPercent(percent);
  });
  bar.setAttribute(
    'aria-label',
    `${formatPercent(percentage(outcome.wins, outcome.games))} wins, ${formatPercent(
      percentage(outcome.draws, outcome.games),
    )} draws, ${formatPercent(percentage(outcome.losses, outcome.games))} losses`,
  );
}

function renderMetrics(summary: PlayerDatabaseSummary): void {
  required('#player-metric-games').textContent = summary.totalGames.toLocaleString();
  const points = summary.overall.wins + summary.overall.draws / 2;
  required('#player-metric-score').textContent = formatPercent(percentage(points, summary.overall.games));
  required('#player-metric-opponents').textContent = summary.opponents.toLocaleString();
  required('#player-metric-rating').textContent = summary.averageRating?.toLocaleString() ?? '—';
  required('#player-metric-moves').textContent = summary.averageMoves?.toLocaleString() ?? '—';
  renderOutcome('red', summary.red);
  renderOutcome('black', summary.black);
}

function rankedRow(name: string, games: number, detail: string, href?: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'player-database__ranked-row';
  const identity = href ? document.createElement('a') : document.createElement('span');
  identity.textContent = name;
  if (identity instanceof HTMLAnchorElement && href) identity.href = href;
  const record = document.createElement('span');
  record.textContent = detail;
  const count = document.createElement('strong');
  count.textContent = games.toLocaleString();
  const maximum = document.createElement('i');
  maximum.style.setProperty('--rank-size', String(games));
  row.append(maximum, identity, record, count);
  return row;
}

function renderInsights(summary: PlayerDatabaseSummary): void {
  const opponents = required('#player-opponents');
  opponents.replaceChildren(
    ...summary.topOpponents.map(opponent =>
      rankedRow(
        opponent.name,
        opponent.games,
        `${opponent.wins}–${opponent.draws}–${opponent.losses}`,
        databasePlayerUrl(opponent.romanizedName || opponent.nativeName || opponent.name),
      ),
    ),
  );
  if (!summary.topOpponents.length) opponents.textContent = i18n.gameCatalog.gameCatalogNoOpponents;

  const openings = required('#player-openings');
  openings.replaceChildren(
    ...summary.topOpenings.map(opening =>
      rankedRow(opening.name, opening.games, `${percentage(opening.games, summary.totalGames)}%`),
    ),
  );
  if (!summary.topOpenings.length) openings.textContent = i18n.gameCatalog.gameCatalogNoOpenings;

  for (const list of [opponents, openings]) {
    const counts = [...list.querySelectorAll<HTMLElement>('.player-database__ranked-row strong')].map(
      element => Number(element.textContent?.replaceAll(',', '') || 0),
    );
    const maximum = Math.max(1, ...counts);
    list.querySelectorAll<HTMLElement>('.player-database__ranked-row i').forEach((bar, index) => {
      bar.style.width = `${(counts[index] / maximum) * 100}%`;
    });
  }
}

function renderEmptySummary(): void {
  const emptyOutcome: PlayerOutcome = { games: 0, wins: 0, draws: 0, losses: 0 };
  renderMetrics({
    totalGames: 0,
    opponents: 0,
    events: 0,
    overall: emptyOutcome,
    red: emptyOutcome,
    black: emptyOutcome,
    topOpponents: [],
    topOpenings: [],
  });
  renderInsights({
    totalGames: 0,
    opponents: 0,
    events: 0,
    overall: emptyOutcome,
    red: emptyOutcome,
    black: emptyOutcome,
    topOpponents: [],
    topOpenings: [],
  });
}

function timelineOrdinal(start: string, unit: CatalogTimelineUnit): number {
  if (unit === 'month') {
    const [year, month] = start.split('-').map(Number);
    return Number.isInteger(year) && month >= 1 && month <= 12 ? year * 12 + month - 1 : Number.NaN;
  }
  const year = Number(start);
  return Number.isInteger(year) ? (unit === 'decade' ? Math.floor(year / 10) : year) : Number.NaN;
}

function timelineLabel(ordinal: number, unit: CatalogTimelineUnit): string {
  if (unit === 'month') {
    const year = Math.floor(ordinal / 12);
    const month = ordinal % 12;
    return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
      new Date(Date.UTC(year, month, 1)),
    );
  }
  return unit === 'decade' ? `${ordinal * 10}s` : String(ordinal);
}

function svgElement<K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NAMESPACE, name);
  Object.entries(attributes).forEach(([attribute, value]) => element.setAttribute(attribute, String(value)));
  return element;
}

function niceMaximum(value: number): number {
  if (value <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  return (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
}

function renderTimeline(timeline: PlayerDatabaseResult['timeline']): void {
  currentTimeline = timeline;
  const points = timeline.buckets
    .map(bucket => ({ ...bucket, ordinal: timelineOrdinal(bucket.start, timeline.unit) }))
    .filter(point => Number.isFinite(point.ordinal) && point.count > 0);
  timelineEmpty.hidden = points.length > 0;
  timelineChart.hidden = points.length === 0;
  if (!points.length) {
    timelineChart.replaceChildren();
    timelineSummary.textContent = timeline.undated
      ? i18n.gameCatalog.gameCatalogUndatedGames(timeline.undated.toLocaleString())
      : i18n.gameCatalog.gameCatalogNoDatedGames;
    return;
  }

  const first = points[0].ordinal;
  const last = points[points.length - 1].ordinal;
  const span = Math.max(1, last - first + 1);
  const minimumStep = timeline.unit === 'month' ? 7 : timeline.unit === 'year' ? 16 : 40;
  const left = 58;
  const right = 18;
  const top = 14;
  const bottom = 36;
  const height = 230;
  const plotHeight = height - top - bottom;
  const availableWidth = Math.max(timelineChart.clientWidth || 720, 480);
  const width = Math.min(12_000, Math.max(availableWidth, left + right + span * minimumStep));
  const plotWidth = width - left - right;
  const step = span === 1 ? plotWidth : plotWidth / (span - 1);
  const maximum = niceMaximum(Math.max(...points.map(point => point.count)));
  const barWidth = Math.max(3, Math.min(32, step * 0.72));
  const svg = svgElement('svg', { viewBox: `0 0 ${width} ${height}`, width, height });
  svg.classList.add('player-database__timeline-svg');
  const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

  [maximum, maximum / 2, 0].forEach(value => {
    const y = top + plotHeight - (value / maximum) * plotHeight;
    const line = svgElement('line', { x1: left, x2: width - right, y1: y, y2: y });
    line.classList.add('grid');
    const label = svgElement('text', { x: left - 9, y: y + 4, 'text-anchor': 'end' });
    label.textContent = compact.format(value);
    svg.append(line, label);
  });
  points.forEach(point => {
    const x = span === 1 ? left + plotWidth / 2 : left + (point.ordinal - first) * step;
    const barHeight = Math.max(2, (point.count / maximum) * plotHeight);
    const bar = svgElement('rect', {
      x: x - barWidth / 2,
      y: top + plotHeight - barHeight,
      width: barWidth,
      height: barHeight,
      rx: 2,
    });
    const title = svgElement('title');
    title.textContent = `${timelineLabel(point.ordinal, timeline.unit)}: ${point.count.toLocaleString()} games`;
    bar.append(title);
    svg.append(bar);
  });
  const targetTicks = Math.max(2, Math.min(9, Math.floor(plotWidth / 90)));
  const tickStep = Math.max(1, Math.ceil((span - 1) / (targetTicks - 1)));
  const ticks = new Set<number>();
  for (let ordinal = first; ordinal <= last; ordinal += tickStep) ticks.add(ordinal);
  ticks.add(last);
  ticks.forEach(ordinal => {
    const x = span === 1 ? left + plotWidth / 2 : left + (ordinal - first) * step;
    const label = svgElement('text', {
      x,
      y: height - 10,
      'text-anchor': ordinal === first ? 'start' : ordinal === last ? 'end' : 'middle',
    });
    label.textContent = timelineLabel(ordinal, timeline.unit);
    svg.append(label);
  });
  timelineChart.replaceChildren(svg);
  timelineChart.scrollLeft = timelineChart.scrollWidth;
  const dated = points.reduce((sum, point) => sum + point.count, 0);
  const undated = timeline.undated
    ? ' · ' + i18n.gameCatalog.gameCatalogUndatedSuffix(timeline.undated.toLocaleString())
    : '';
  timelineSummary.textContent = i18n.gameCatalog.gameCatalogPlayerDatedSummary(
    dated.toLocaleString(),
    timelineLabel(first, timeline.unit),
    timelineLabel(last, timeline.unit),
    undated,
  );
}

function playerSearchTerm(player: CatalogPlayer): string {
  return player.romanizedName || player.nativeName || player.name;
}

function playerCell(game: CatalogGame, color: 'red' | 'black'): HTMLTableCellElement {
  const player = game[color];
  const cell = document.createElement('td');
  if (game.playerColor === color) cell.classList.add('player-database__selected-player');
  const link = document.createElement('a');
  link.className = 'games-database__player';
  link.textContent = player.name || i18n.site.unknown;
  link.href = databasePlayerUrl(playerSearchTerm(player));
  cell.append(link);
  if (player.rating) {
    const rating = document.createElement('small');
    rating.textContent = String(player.rating);
    cell.append(rating);
  }
  return cell;
}

function textCell(value?: string, className?: string): HTMLTableCellElement {
  const cell = document.createElement('td');
  if (className) cell.className = className;
  cell.textContent = value || '—';
  return cell;
}

function eventCell(event?: string): HTMLTableCellElement {
  const cell = document.createElement('td');
  if (!event) {
    cell.textContent = '—';
    return cell;
  }
  const link = document.createElement('a');
  link.className = 'games-database__event';
  link.textContent = event;
  link.href = databaseEventUrl(event);
  cell.append(link);
  return cell;
}

function sourceCell(game: CatalogGame): HTMLTableCellElement {
  const cell = document.createElement('td');
  cell.className = 'games-database__sources';
  game.sources.forEach(source => {
    const badge = document.createElement('span');
    badge.textContent = sourceLabels[source.id] ?? source.name;
    cell.append(badge);
  });
  return cell;
}

function renderGames(games: CatalogGame[]): void {
  if (!games.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 8;
    cell.className = 'games-database__empty';
    cell.textContent = i18n.gameCatalog.gameCatalogNoGamesAvailable;
    row.append(cell);
    gameRows.replaceChildren(row);
    return;
  }
  gameRows.replaceChildren(
    ...games.map(game => {
      const row = document.createElement('tr');
      row.tabIndex = 0;
      row.setAttribute(
        'aria-label',
        i18n.gameCatalog.gameCatalogOpenGameAnalysis(game.red.name, game.black.name),
      );
      row.append(
        sourceCell(game),
        textCell(game.playedAt ?? (game.year ? String(game.year) : undefined)),
        playerCell(game, 'red'),
        playerCell(game, 'black'),
        textCell(resultLabel(game.result), 'games-database__result'),
        eventCell(game.event),
        textCell(game.round, 'games-database__optional'),
        textCell(String(game.moves), 'games-database__optional games-database__moves'),
      );
      row.addEventListener('click', event => {
        if (!(event.target instanceof HTMLAnchorElement)) location.assign(analysisGameUrl(game.id));
      });
      row.addEventListener('keydown', event => {
        if (event.target === row && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          location.assign(analysisGameUrl(game.id));
        }
      });
      return row;
    }),
  );
}

function renderSort(): void {
  sortButtons.forEach(button => {
    const active = button.dataset.playerSort === sort;
    button.classList.toggle('active', active);
    button.dataset.direction = active ? direction : '';
    button.setAttribute('aria-sort', active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none');
  });
}

function renderSourceCounts(result: PlayerDatabaseResult): void {
  sourceLabelsElements.forEach(label => {
    const source = label.dataset.playerSourceCount as keyof PlayerDatabaseResult['sourceCounts'];
    const count = result.sourceCounts[source];
    const base = label.dataset.playerSourceLabel ?? label.textContent ?? '';
    const clean = base.replace(/\s+\([\d,]+\)$/, '');
    label.textContent = `${clean} (${(count ?? 0).toLocaleString()})`;
  });
}

function renderProfile(result: PlayerDatabaseResult): void {
  if (!result.available) throw new Error(result.error || i18n.gameCatalog.gameCatalogUnavailable);
  if (!result.player) throw new Error(i18n.gameCatalog.gameCatalogPlayerNotFound(requestedPlayer));
  playerNameElement.textContent = result.player.name;
  if (!document.querySelector('.pro-player-profile'))
    document.title = i18n.gameCatalog.gameCatalogTitleWithName(result.player.name);
  renderSourceCounts(result);
  renderGames(result.games);
  renderSort();
  total = result.total;
  const first = total ? (page - 1) * result.pageSize + 1 : 0;
  const last = Math.min(page * result.pageSize, total);
  gamesSummary.textContent = total
    ? i18n.gameCatalog.gameCatalogShowingGames(
        first.toLocaleString(),
        last.toLocaleString(),
        total.toLocaleString(),
      )
    : i18n.gameCatalog.gameCatalogNoGamesForSources;
  pageLabel.textContent = i18n.gameCatalog.gameCatalogPageOf(
    page,
    Math.max(1, Math.ceil(total / result.pageSize)),
  );
  previousButton.disabled = page <= 1;
  nextButton.disabled = page * result.pageSize >= total;

  if (result.summary?.totalGames) {
    renderMetrics(result.summary);
    renderInsights(result.summary);
    const firstDate = formatRecordedDate(result.summary.firstPlayedAt);
    const lastDate = formatRecordedDate(result.summary.lastPlayedAt);
    playerRangeElement.textContent = i18n.gameCatalog.gameCatalogPlayerRecordSummary(
      result.summary.totalGames.toLocaleString(),
      firstDate,
      lastDate,
      i18n.gameCatalog.gameCatalogEventCount(result.summary.events, result.summary.events.toLocaleString()),
    );
  } else {
    renderEmptySummary();
    playerRangeElement.textContent = i18n.gameCatalog.gameCatalogNoGamesForSources;
  }
  pageStatus.textContent = i18n.gameCatalog.gameCatalogPlayerLoaded;
  pageStatus.classList.remove('error');
  pageContent.hidden = false;
  renderTimeline(result.timeline);
}

async function loadProfile(): Promise<void> {
  profileController?.abort();
  const controller = new AbortController();
  profileController = controller;
  saveUrlState();
  pageStatus.textContent = i18n.gameCatalog.gameCatalogUpdatingPlayer;
  pageStatus.classList.remove('error');
  gameRows.setAttribute('aria-busy', 'true');
  try {
    const result = await requestXiangqi<PlayerDatabaseResult>(
      `${endpoint.replace(/\/$/, '')}/games/player`,
      {
        player: requestedPlayer,
        sources: selectedSources(),
        timelineUnit,
        sort,
        direction,
        page,
        pageSize: PAGE_SIZE,
      },
      controller.signal,
    );
    if (result.total && page > Math.ceil(result.total / result.pageSize)) {
      page = Math.ceil(result.total / result.pageSize);
      await loadProfile();
      return;
    }
    renderProfile(result);
  } catch (error) {
    if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return;
    pageStatus.textContent = error instanceof Error ? error.message : String(error);
    pageStatus.classList.add('error');
  } finally {
    if (!controller.signal.aborted) gameRows.removeAttribute('aria-busy');
  }
}

function loadExplorerGame(game: ExplorerGame): void {
  location.assign(analysisGameUrl(game.id));
}

async function initializeExplorer(initialSide: ExplorerColor, bootstrap: PlayerPageBootstrap): Promise<void> {
  const initialState = await requestXiangqi<RulesState>('/api/analysis/position', {
    initialFen: XIANGQI_START_FEN,
    moves: [],
  });
  const positions: ExploredPosition[] = [{ state: initialState }];
  let pending = false;
  const boardElement = required('#player-xiangqi-board');
  const ground = createXiangqiBoard(
    boardElement,
    xiangqiPosition(initialState.fen),
    websiteBoardPresentation(bootstrap, 'interactive', initialSide === 'black' ? 'black' : 'red'),
  );
  makeBoardResizable(ground);
  const explorer = new ExplorerCtrl(
    required('#player-opening-explorer'),
    required<HTMLButtonElement>('#player-opening-explorer-toggle'),
    move => void play(move),
    loadExplorerGame,
    endpoint,
    {
      lockedPlayer: requestedPlayer,
      lockedPlayerName: playerNameElement.textContent || requestedPlayer,
      initialColor: initialSide,
      initiallyEnabled: true,
      configurationEnabled: false,
      sources: selectedSources(),
    },
  );

  openingExplorer = explorer;

  const current = () => positions[positions.length - 1].state;

  function update(syncPosition = true, slide = false): void {
    const position = positions[positions.length - 1];
    if (syncPosition) {
      ground.display(xiangqiPosition(position.state.fen, position.move, position.state.check), {
        kind: slide ? 'backward' : 'forward',
      });
      ground.setInteraction(
        xiangqiPlay(
          ground,
          position.state.turn,
          position.state.legalMoves,
          move => void play(move),
          bootstrap,
          !pending && position.state.gameResult === '*',
        ),
      );
    }
    explorer.setPosition({
      fen: position.state.fen,
      initialFen: positions[0].state.fen,
      moves: positions.slice(1).map(position => position.move!),
      ruleset: positions[0].state.ruleset ?? 'unrestricted-v1',
    });
    explorerBackButton.disabled = positions.length === 1 || pending;
    explorerResetButton.disabled = positions.length === 1 || pending;
    explorerMoves.replaceChildren(
      ...positions.slice(1).map((entry, index) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = entry.notation || entry.move || '';
        button.title = i18n.gameCatalog.gameCatalogReturnToPositionAfter(button.textContent);
        button.addEventListener('click', () => {
          if (pending) return;
          positions.splice(index + 2);
          update(true, true);
        });
        item.append(button);
        return item;
      }),
    );
  }

  async function play(move: string): Promise<void> {
    if (pending) return;
    pending = true;
    ground.setInteraction({ mode: 'display' });
    update(false);
    let completedState: RulesState | undefined;
    try {
      const response = await requestXiangqi<MoveResponse>('/api/analysis/move', {
        initialFen: positions[0].state.fen,
        moves: positions.slice(1).map(position => position.move!),
        ruleset: positions[0].state.ruleset ?? 'unrestricted-v1',
        move,
      });
      positions.push({ state: response, move, notation: response.notation || move });
      completedState = response;
    } catch (error) {
      ground.display(xiangqiPosition(current().fen), { kind: 'correction' });
      pageStatus.textContent = error instanceof Error ? error.message : String(error);
      pageStatus.classList.add('error');
    } finally {
      pending = false;
      update();
    }
    if (completedState) playXiangqiMoveSound(ground, completedState);
  }

  function selectSide(side: ExplorerColor): void {
    explorer.selectColor(side);
    if (side === 'red' || side === 'black')
      ground.setPresentation({ ...ground.getPresentation(), perspective: side });
    redSideButton.classList.toggle('active', side === 'red');
    blackSideButton.classList.toggle('active', side === 'black');
    redSideButton.setAttribute('aria-pressed', String(side === 'red'));
    blackSideButton.setAttribute('aria-pressed', String(side === 'black'));
    const actor = side === 'red' ? i18n.site.red : i18n.site.black;
    required('#player-repertoire-explanation').textContent =
      i18n.gameCatalog.gameCatalogSideFilterHelp(actor);
    saveUrlState(side);
  }

  redSideButton.addEventListener('click', () => selectSide('red'));
  blackSideButton.addEventListener('click', () => selectSide('black'));
  explorerBackButton.addEventListener('click', () => {
    if (pending || positions.length === 1) return;
    positions.pop();
    update(true, true);
  });
  explorerResetButton.addEventListener('click', () => {
    if (pending || positions.length === 1) return;
    positions.splice(1);
    update(true, true);
  });
  selectSide(initialSide);
  update();
  Object.assign(window, { lixiangqiPlayerGround: ground });
}

export default function init(bootstrap: PlayerPageBootstrap = {}): void {
  endpoint = bootstrap.explorerEndpoint || '';
  requestedPlayer = bootstrap.player?.trim() || '';
  if (!requestedPlayer) {
    pageStatus.textContent = i18n.gameCatalog.gameCatalogNoPlayerSelected;
    pageStatus.classList.add('error');
    return;
  }
  const initialSide = restoreUrlState();
  sourceInputs.forEach(input =>
    input.addEventListener('change', () => {
      page = 1;
      openingExplorer?.setSources(selectedSources());
      void loadProfile();
    }),
  );
  timelineUnitInput.addEventListener('change', () => {
    timelineUnit = timelineUnitInput.value as CatalogTimelineUnit;
    void loadProfile();
  });
  sortButtons.forEach(button => {
    button.addEventListener('focus', () => button.scrollIntoView({ block: 'nearest', inline: 'center' }));
    button.addEventListener('click', () => {
      const selected = button.dataset.playerSort as CatalogSort;
      direction =
        sort === selected ? (direction === 'asc' ? 'desc' : 'asc') : selected === 'date' ? 'desc' : 'asc';
      sort = selected;
      page = 1;
      void loadProfile();
    });
  });
  previousButton.addEventListener('click', () => {
    if (page <= 1) return;
    page -= 1;
    void loadProfile();
  });
  nextButton.addEventListener('click', () => {
    if (page * PAGE_SIZE >= total) return;
    page += 1;
    void loadProfile();
  });
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (currentTimeline) renderTimeline(currentTimeline);
    }, 120);
  });
  void loadProfile();
  void initializeExplorer(initialSide, bootstrap).catch(error => {
    pageStatus.textContent = error instanceof Error ? error.message : String(error);
    pageStatus.classList.add('error');
  });
}

if (!('site' in window)) init();
