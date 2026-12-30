import {
  beginResizePreview,
  createBoard,
  boardPresentation,
  positionFromFen,
  coordinateMove,
  boardDefinition,
  boardDefinitionForFen,
  moveDestinations,
  primaryBoardEffect,
  type BoardView,
  type BoardPosition,
  type BoardPresentation,
  type BoardInteraction,
  type BoardPurpose,
  type BoardServices,
} from '@lixiangqi/board';

import { observeCaptureFrame } from './boardLayout';
import resizeHandle from './boardResize';
import { MoveEvent, ShowResizeHandle } from './prefs';
import { scopeVariantAppearance, registerVariantBoard } from './variantAppearance';

export { applyBoardAppearance, boardDefinitionForFen } from '@lixiangqi/board';

export function makeBoardResizable(
  board: BoardView,
  preference: ShowResizeHandle = ShowResizeHandle.Always,
  ply = 0,
  visible?: (ply: number) => boolean,
): void {
  const aspectRatio = board.element.style.getPropertyValue('--board-aspect-ratio');
  if (aspectRatio) document.body.style.setProperty('--board-aspect-ratio', aspectRatio);
  publishBoardDimensions(board, document.body);
  board.onDestroy(observeCaptureFrame(board.element, document.body));
  if (preference === ShowResizeHandle.Never) return;
  const container = document.createElement('span');
  board.mountControl(container);
  board.onDestroy(
    resizeHandle(
      { container, preview: handle => previewBoards(board.element, handle) },
      preference,
      ply,
      visible,
    ),
  );
}

function previewBoards(element: HTMLElement, handle: HTMLElement) {
  const stop = beginResizePreview(element, handle);
  if (!stop) return;
  // Game history shares the main board's column, including on TV. Leave
  // player rows and clocks in flow. A live move releases just its own board.
  const cards = element
    .closest('main')
    ?.querySelectorAll<HTMLElement>('.mini-game .lixiangqi-board:not(.manipulable)');
  const stops = Array.from(cards ?? [], card => beginResizePreview(card));
  return {
    active: () => element.classList.contains('board-resize-preview'),
    finish() {
      stop();
      for (const finish of stops) finish?.();
    },
  };
}

/** Page layout owns the measurement scope; previews never overwrite the main board's sizing. */
export function publishBoardDimensions(board: BoardView, target: HTMLElement): void {
  const update = () => {
    const { width, height } = board.element.getBoundingClientRect();
    target.style.setProperty('--cg-width', `${width}px`);
    target.style.setProperty('--cg-height', `${height}px`);
  };
  update();
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(update);
    observer.observe(board.element);
    board.onDestroy(() => observer.disconnect());
  } else {
    window.addEventListener('resize', update);
    board.onDestroy(() => window.removeEventListener('resize', update));
  }
}

export interface BoardPreferences {
  animationDuration?: number;
  moveEvent?: MoveEvent;
  highlight?: boolean;
  destination?: boolean;
}

export function boardInput(preferences: BoardPreferences = {}): 'drag' | 'click' | 'both' {
  return preferences.moveEvent === MoveEvent.Drag
    ? 'drag'
    : preferences.moveEvent === MoveEvent.ClickOrDrag
      ? 'both'
      : 'click';
}

/** Resolve website preferences once at the boundary; standalone embeds choose their own settings. */
export function websiteBoardPresentation(
  preferences: BoardPreferences = {},
  purpose: BoardPurpose = 'interactive',
  perspective = 'red',
): BoardPresentation {
  const preset = boardPresentation(purpose, perspective);
  const configured = Number.parseInt(document.body.dataset.boardAnimations ?? '', 10);
  const mask = Number.isInteger(configured) ? configured : 15;
  const bits = { capture: 2, check: 4, checkmate: 8, defeat: 8 };
  return {
    ...preset,
    highlight: preferences.highlight ?? preset.highlight,
    motion: {
      duration: purpose === 'preview' ? 0 : (preferences.animationDuration ?? preset.motion.duration),
    },
    feedback: {
      ...preset.feedback,
      effects: preset.feedback.effects.filter(effect => !!(mask & bits[effect])),
    },
  };
}

export function xiangqiPlay(
  board: BoardView,
  participant: string,
  moves: readonly string[],
  onMove: (move: string) => void,
  preferences: BoardPreferences = {},
  enabled = true,
): BoardInteraction {
  if (!enabled) return { mode: 'display' };
  return {
    mode: 'play',
    participant,
    destinations: moveDestinations(moves),
    input: boardInput(preferences),
    showDestinations: preferences.destination ?? true,
    onMove: ({ from, to }) => {
      board.setInteraction({ mode: 'display' });
      onMove(`${from}${to}`);
    },
  };
}

/** The website boundary supplies assets and settings; the board package has no site globals. */
export function createXiangqiBoard(
  element: HTMLElement,
  position: BoardPosition,
  presentation: BoardPresentation = boardPresentation('interactive', 'red'),
  interaction: BoardInteraction = { mode: 'display' },
  services: BoardServices = websiteBoardServices(),
): BoardView {
  const definition = boardDefinition(position.board ?? 'xiangqi');
  scopeVariantAppearance(element, definition);
  if (presentation.feedback.audio) site.sound?.preloadBoardSounds?.();
  const board = createBoard(element, {
    definition,
    position,
    presentation,
    interaction,
    services,
  });
  registerVariantBoard(board);
  // Keep dimensions local: a history page can contain several board geometries.
  const frame = element.parentElement;
  if (frame?.classList.contains('main-board'))
    frame.style.setProperty('--board-aspect-ratio', element.style.getPropertyValue('--board-aspect-ratio'));
  return board;
}

export function websiteBoardServices(): BoardServices {
  return {
    assetUrl: path => site.asset.url(path),
    preloadJungleSounds: calls => site.sound?.preloadJungleSounds?.(calls),
    jungleSound: (...names) => {
      if (names.length === 1) void site.sound.play('jungle-' + names[0]);
      else if (names.length > 1)
        void (site.sound.playSimultaneous
          ? site.sound.playSimultaneous(names.map(name => 'jungle-' + name))
          : Promise.allSettled(names.map(name => site.sound.play('jungle-' + name))));
    },
    inactivePieceLabel: i18n.threeKingdoms?.fallenGeneral,
    retryLabel: i18n.site?.retry,
    reducedMotion: () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    sound: cue => {
      if (cue.move)
        site.sound.move({
          capture: cue.effects.includes('capture'),
          check: cue.effects.includes('check'),
          mate: cue.effects.includes('checkmate'),
        });
      else {
        const effect = primaryBoardEffect(cue.effects);
        if (effect) void site.sound.play(effect);
      }
    },
  };
}

export function xiangqiPosition(fen: string, lastMove?: string, check = false): BoardPosition {
  const position = positionFromFen(fen, boardDefinitionForFen(fen));
  return {
    ...position,
    lastMove: lastMove ? coordinateMove(lastMove) : undefined,
    checked: check
      ? [...position.pieces]
          .filter(
            ([, piece]) =>
              piece.face === 'up' && piece.role === 'general' && piece.participant === position.active,
          )
          .map(([location]) => location)
      : [],
  };
}
