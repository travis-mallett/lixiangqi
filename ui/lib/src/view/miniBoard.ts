// no side effects allowed due to re-export by index.ts

import {
  boardDefinitionForFen,
  boardLayout,
  boardPresentation,
  coordinateMove,
  recordedPosition,
  type BoardView,
  type BoardServices,
} from '@lixiangqi/board';
import { h, init, attributesModule, type VNode } from 'snabbdom';

import { createXiangqiBoard, xiangqiPosition } from '@/board';
import * as domData from '@/data';
import { formatMs, lichessClockIsRunning, setClockWidget } from '@/game/clock/clockWidget';

const COLORS: readonly Color[] = ['white', 'black'];
const fenColor = (fen: string): Color => (fen.includes(' w') ? 'white' : 'black');
import {
  isRecordedClockTimeline,
  playbackRateForMaxAverageMoveMillis,
  RecordedClockPlayback,
  scaledMoveDelayMillis,
  type RecordedClockFrame,
  type RecordedClockTimeline,
} from '@/game/replay/recordedClockPlayback';
import { capturedPieces } from '@/game/view/captures';
import { pubsub } from '@/pubsub';
import { wsSend } from '@/socket';

const MAX_AVG_REPLAY_MOVE_MILLIS = 1000;
const MIN_REPLAY_MOVE_MILLIS = 750;
const REPLAY_LOOP_PAUSE_MILLIS = 5000;

interface MiniGameReplay {
  animationMillis: number;
  initialFen: FEN;
  moves: Uci[];
  positions?: FEN[];
  delays?: number[];
  recordedClock?: RecordedClockTimeline;
}

const readMiniGameReplay = (node: Element): MiniGameReplay | undefined => {
  const initialFen = node.getAttribute('data-replay-initial-fen'),
    moves = node.getAttribute('data-replay-moves')?.split(' ').filter(Boolean);
  if (!initialFen || !moves?.length) return;

  let recordedClock: RecordedClockTimeline | undefined;
  const rawRecordedClock = node.getAttribute('data-recorded-clock');
  if (rawRecordedClock) {
    try {
      const parsed: unknown = JSON.parse(rawRecordedClock);
      if (isRecordedClockTimeline(parsed) && parsed.delays.length === moves.length) recordedClock = parsed;
    } catch {
      // Fall back to move delays or fixed-rate looping replay when recorded clock data is unavailable.
    }
  }
  let delays: number[] | undefined;
  const rawDelays = node.getAttribute('data-replay-delays');
  if (!recordedClock && rawDelays) {
    const parsed = rawDelays.split(',').map(v => Number.parseInt(v, 10));
    if (parsed.length === moves.length && parsed.every(v => Number.isInteger(v) && v >= 0)) delays = parsed;
  }
  return {
    animationMillis: Number.parseInt(
      node.getAttribute('data-replay-animation') ||
        node.closest('[data-mini-game-animation]')?.getAttribute('data-mini-game-animation') ||
        '200',
      10,
    ),
    initialFen,
    moves,
    positions: node.getAttribute('data-replay-positions')?.split('|'),
    delays,
    recordedClock,
  };
};

const startMiniGameReplay = (
  node: Element,
  board: BoardView,
  replay: MiniGameReplay,
  showFen?: (fen: string) => void,
): void => {
  let repeatTimer: ReturnType<typeof setTimeout> | undefined;
  const resetBoard = () => {
    board.display(xiangqiPosition(replay.initialFen), { kind: 'jump' });
    showFen?.(replay.initialFen);
  };
  const goToPosition = (position: number) => {
    if (position === 0) {
      resetBoard();
      return;
    }
    const current = board.position();
    const fen = replay.positions?.[position - 1];
    const next =
      fen && fen !== '-'
        ? xiangqiPosition(fen, replay.moves[position - 1])
        : recordedPosition(current, replay.moves[position - 1], current.active === 'red' ? 'black' : 'red');
    board.display(next, { kind: 'forward' });
    if (fen && fen !== '-') showFen?.(fen);
  };

  if (replay.recordedClock) {
    const playback: { controller?: RecordedClockPlayback } = {};
    const labels: Partial<Record<Color, HTMLElement | null>> = {};
    const renderClock = (frame: RecordedClockFrame) => {
      if (!node.isConnected) {
        playback.controller?.destroy();
        return;
      }
      COLORS.forEach(color => {
        let element = labels[color];
        if (!element || !node.contains(element))
          element = labels[color] = node.querySelector<HTMLElement>(`.mini-game__clock--${color}`);
        if (!element) return;
        const time = formatMs(frame[color]);
        if (element.textContent !== time) element.textContent = time;
        const running = frame.activeColor === color;
        if (element.classList.contains('clock--run') !== running)
          element.classList.toggle('clock--run', running);
      });
    };
    const playbackRate = playbackRateForMaxAverageMoveMillis(
      replay.recordedClock.delays,
      MAX_AVG_REPLAY_MOVE_MILLIS,
    );
    const controller = new RecordedClockPlayback(
      replay.recordedClock,
      {
        currentPosition: () => 0,
        goToPosition,
        renderClock,
        ended: () => {
          repeatTimer = setTimeout(() => {
            if (node.isConnected && !document.hidden) controller.start();
            else if (!node.isConnected) controller.destroy();
          }, REPLAY_LOOP_PAUSE_MILLIS);
        },
      },
      { playbackRate, minMoveMillis: MIN_REPLAY_MOVE_MILLIS },
    );
    playback.controller = controller;
    const onVisibilityChange = () => {
      if (!document.hidden && node.isConnected && !controller.isPlaying()) controller.start();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    board.onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      controller.destroy();
      if (repeatTimer !== undefined) clearTimeout(repeatTimer);
    });
    controller.start();
    return;
  }

  const delayRate = replay.delays
    ? playbackRateForMaxAverageMoveMillis(replay.delays, MAX_AVG_REPLAY_MOVE_MILLIS)
    : 1;
  const nextMoveDelayMillis = (moveIndex: number): number =>
    replay.delays
      ? Math.round(scaledMoveDelayMillis(replay.delays[moveIndex], delayRate, MIN_REPLAY_MOVE_MILLIS))
      : MAX_AVG_REPLAY_MOVE_MILLIS;

  let position = 0;
  let destroyed = false;
  const schedule = (delay: number) => {
    if (destroyed || document.hidden) return;
    repeatTimer = setTimeout(step, delay);
  };
  const step = () => {
    if (destroyed || !node.isConnected) return;
    if (position >= replay.moves.length) {
      position = 0;
      goToPosition(0);
      schedule(nextMoveDelayMillis(0));
      return;
    }
    position += 1;
    goToPosition(position);
    schedule(position >= replay.moves.length ? REPLAY_LOOP_PAUSE_MILLIS : nextMoveDelayMillis(position));
  };
  const onVisibilityChange = () => {
    if (document.hidden) {
      if (repeatTimer !== undefined) {
        clearTimeout(repeatTimer);
        repeatTimer = undefined;
      }
    } else if (!destroyed && node.isConnected && repeatTimer === undefined) {
      schedule(position >= replay.moves.length ? REPLAY_LOOP_PAUSE_MILLIS : nextMoveDelayMillis(position));
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  board.onDestroy(() => {
    destroyed = true;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (repeatTimer !== undefined) clearTimeout(repeatTimer);
  });
  schedule(nextMoveDelayMillis(0));
};

function miniBoardOptions(node: HTMLElement): MiniBoardOptions {
  const [fen, orientation, lm] = node.getAttribute('data-state')!.split(',');
  return {
    fen,
    orientation: orientation === 'black' ? 'black' : 'red',
    lastMove: lm ? coordinateMove(lm) : undefined,
  };
}

export const initMiniBoard = (node: HTMLElement): void => initMiniBoardWith(node, miniBoardOptions(node));

export interface MiniBoardOptions {
  fen: string;
  orientation?: 'red' | 'black';
  lastMove?: readonly string[];
  coordinates?: boolean;
  purpose?: 'thumbnail' | 'preview';
}

export const initMiniBoardWith = (node: HTMLElement, options: MiniBoardOptions): void => {
  cancelDeferred(node);
  domData.get(node, 'board')?.destroy();
  const position = xiangqiPosition(options.fen, options.lastMove?.join(''));
  const presentation = {
    ...boardPresentation(options.purpose ?? 'thumbnail', options.orientation === 'black' ? 'black' : 'red'),
    coordinates: options.coordinates ?? false,
  };
  domData.set(node, 'board', createXiangqiBoard(node, position, presentation));
};

// Only independent diagrams can defer their first mount. Live games and
// recorded clocks start immediately and keep their original event timeline.
interface DeferredBoard {
  observer: IntersectionObserver;
  mount: () => void;
  queue?: Set<HTMLElement>;
}
const deferred = new WeakMap<HTMLElement, DeferredBoard>();
const tracks = new WeakMap<HTMLElement, ReturnType<typeof diagramTrack>>();
let nearViewport: IntersectionObserver | undefined;

function cancelDeferred(node: HTMLElement): void {
  const pending = deferred.get(node);
  if (!pending) return;
  deferred.delete(node);
  pending.queue?.delete(node);
  pending.observer.unobserve(node);
  node.classList.remove('board-pending');
}

function mountDeferred(node: HTMLElement): void {
  const pending = deferred.get(node);
  if (!pending) return;
  cancelDeferred(node);
  pending.mount();
}

function mountNearby(entries: IntersectionObserverEntry[]): void {
  for (const entry of entries) {
    const node = entry.target as HTMLElement;
    if (entry.isIntersecting && node.isConnected) mountDeferred(node);
  }
}

function diagramTrack(root: HTMLElement) {
  // A viewport margin cannot see through an overflow clip. Prioritize a
  // screenful either side of this strip, regardless of the scroll direction.
  const observer = new IntersectionObserver(mountNearby, { root, rootMargin: '0px 100%' });
  const queue = new Set<HTMLElement>();
  let scheduled = false;
  // Prepare one further diagram per idle period. A fast flick can otherwise
  // outpace the first decode of a different variant or the Three Kingdoms module.
  function warm(deadline: IdleDeadline) {
    scheduled = false;
    if (!root.isConnected) return;
    const node = queue.values().next().value;
    if (node && deadline.timeRemaining() > 3) mountDeferred(node);
    schedule();
  }
  function schedule() {
    if (queue.size && !scheduled && typeof window.requestIdleCallback === 'function') {
      scheduled = true;
      window.requestIdleCallback(warm);
    }
  }
  return { observer, queue, schedule };
}

export function deferMiniBoard(node: HTMLElement, mount: () => void, track?: HTMLElement): void {
  cancelDeferred(node);
  if (typeof IntersectionObserver === 'undefined' || domData.get(node, 'board')) return mount();
  let strip = track && tracks.get(track);
  if (track && !strip) {
    strip = diagramTrack(track);
    tracks.set(track, strip);
  }
  const observer =
    strip?.observer ?? (nearViewport ??= new IntersectionObserver(mountNearby, { rootMargin: '1600px 0px' }));
  deferred.set(node, { observer, mount, queue: strip?.queue });
  node.classList.add('board-pending');
  observer.observe(node);
  strip?.queue.add(node);
  strip?.schedule();
}

export function initMiniBoardWhenNear(
  node: HTMLElement,
  options: MiniBoardOptions = miniBoardOptions(node),
  track?: HTMLElement,
): void {
  const layout = boardLayout(boardDefinitionForFen(options.fen).geometry);
  node.style.setProperty('--board-aspect-ratio', String(layout.canvasWidth / layout.canvasHeight));
  deferMiniBoard(node, () => initMiniBoardWith(node, options), track);
}

export function destroyMiniBoard(node: HTMLElement): void {
  cancelDeferred(node);
  const board: BoardView | undefined = domData.get(node, 'board');
  if (board) {
    board.destroy();
    domData.set(node, 'board', undefined);
  }
}

export function destroyMiniBoards(container: Element): void {
  for (const el of container.querySelectorAll<HTMLElement>(
    '.cg-wrap, .board-pending, [data-three-kingdoms-position]',
  ))
    destroyMiniBoard(el);
}

export const initMiniBoards = (parent?: HTMLElement): void => {
  const nodes = Array.from((parent || document).getElementsByClassName('mini-board--init'));
  nodes.forEach((el: HTMLElement, index) => {
    el.classList.remove('mini-board--init');
    if (index < 8) initMiniBoard(el);
    else initMiniBoardWhenNear(el);
  });
};

export const renderClock = (color: Color, time: number): VNode =>
  h(`span.mini-game__clock.mini-game__clock--${color}`, {
    attrs: { 'data-time': time, 'data-managed': 1 },
  });

export const initMiniGame = (
  node: Element,
  services?: BoardServices,
  showFen?: (fen: string) => void,
): string | null => {
  const [fen, color, lm] = node.getAttribute('data-state')!.split(','),
    replay = readMiniGameReplay(node),
    $el = $(node).removeClass('mini-game--init'),
    $cg = $el.find('.cg-wrap'),
    turnColor = fenColor(fen);

  const element = $cg[0] as HTMLElement;
  getBoard(element)?.destroy();
  const position = xiangqiPosition(replay?.initialFen || fen, replay ? undefined : lm || undefined);
  const presentation = {
    ...boardPresentation('thumbnail', color === 'black' ? 'black' : 'red'),
    motion: { duration: replay?.animationMillis ?? 200 },
  };
  const board = createXiangqiBoard(element, position, presentation, { mode: 'display' }, services);
  if (
    !node.closest('[data-omit-captures]') &&
    (fen.split(' ')[2] === 'j' ||
      /[xX]/.test(fen.split(' ')[0]) ||
      node.getAttribute('data-variant') === 'jieqi')
  ) {
    // Miniature feeds contain the public board, not the private capture ledger.
    // Show the shared empty slots without inferring hidden identities from material.
    const patch = init([attributesModule]);
    const bottom = presentation.perspective === 'red' ? 'red' : 'black';
    const rails = [bottom, bottom === 'red' ? 'black' : 'red'].map(
      (side, index) =>
        patch(
          document.createElement('div'),
          capturedPieces(
            [],
            side as 'red' | 'black',
            0,
            index === 0 ? 'top' : 'bottom',
            { capturedPieces: '', concealedPiece: '', roles: {} },
            services?.assetUrl,
          ),
        ).elm as HTMLElement,
    );
    rails.forEach(rail => rail.setAttribute('aria-hidden', 'true'));
    element.before(rails[0]);
    element.after(rails[1]);
    board.onDestroy(() => rails.forEach(rail => rail.remove()));
  }
  domData.set(element, 'board', board);
  showFen?.(replay?.initialFen ?? fen);
  if (replay) startMiniGameReplay(node, board, replay, showFen);

  if (!replay)
    COLORS.forEach(color =>
      $el.find('.mini-game__clock--' + color).each(function (this: HTMLElement) {
        setClockWidget(this, {
          time: parseInt(this.getAttribute('data-time')!),
          pause: !node.hasAttribute('data-live') || color !== turnColor || !lichessClockIsRunning(fen, color),
        });
      }),
    );
  return node.getAttribute('data-live');
};

export function getBoard(node: HTMLElement): BoardView | undefined {
  mountDeferred(node);
  return domData.get(node, 'board');
}

export const initMiniGames = (parent?: HTMLElement): void => {
  const nodes = Array.from((parent || document).getElementsByClassName('mini-game--init')),
    ids = nodes.map(x => initMiniGame(x)).filter(id => id);
  if (ids.length) pubsub.after('socket.hasConnected').then(() => wsSend('startWatching', ids.join(' ')));
};

export const updateMiniGame = (node: HTMLElement, data: MiniGameUpdateData): void => {
  const lm = data.lm,
    board = getBoard(node.querySelector('.cg-wrap')!);
  if (board && !node.hasAttribute('data-blindfold'))
    board.display(xiangqiPosition(data.fen, lm || undefined), { kind: 'forward' });
  const turnColor = fenColor(data.fen);
  const updateClock = (time: number | undefined, color: Color) => {
    const clockEl = node?.querySelector('.mini-game__clock--' + color) as HTMLElement;
    if (clockEl && !isNaN(time!))
      setClockWidget(clockEl, {
        time: time!,
        pause:
          !node.hasAttribute('data-live') || color !== turnColor || !lichessClockIsRunning(data.fen, color),
      });
  };
  updateClock(data.wc, 'white');
  updateClock(data.bc, 'black');
};

export const finishMiniGame = (node: HTMLElement, win?: 'b' | 'w'): void =>
  COLORS.forEach(color => {
    const clock: HTMLElement | null = node.querySelector('.mini-game__clock--' + color);
    // don't interfere with snabbdom clocks
    if (clock && !clock.dataset['managed'])
      $(clock).replaceWith(
        `<span class="mini-game__result">${win ? (win === color[0] ? 1 : 0) : '½'}</span>`,
      );
  });

interface MiniGameUpdateData {
  fen: FEN;
  lm: Uci;
  wc?: number;
  bc?: number;
}
