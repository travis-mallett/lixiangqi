import type { VNode } from 'snabbdom';

import type { XiangqiNotationStyle } from 'lib/game';
import { oppositeSide as opposite, type XiangqiSide as Color } from 'lib/game/xiangqi';
import { requestXiangqi } from 'lib/game/xiangqiApi';
import { replayXiangqiVariation, type RulesState } from 'lib/game/xiangqiNotation';
import * as Prefs from 'lib/prefs';
import type { TreeNodeBase } from 'lib/tree/types';
import { bind, hl } from 'lib/view';

import { render as renderBoard } from './board';
import AnalyseCtrl from './ctrl';
import explorerView from './explorer/explorerView';
import { view as forkView } from './fork';
import type { AnalyseData, AnalyseOpts } from './interfaces';
import { bindNotebookKeys } from './keyboard';
import { closeContextMenu } from './treeView/contextMenu';
import { view as actionMenu } from './view/actionMenu';
import { renderControls } from './view/controls';
import { showSettingsDialog } from './view/settingsView';
import { patch } from './view/util';
import { renderXiangqiEngine, renderXiangqiGauge } from './view/xiangqiEngine';

const XIANGQI_START_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const XIANGQI_RULESET = 'tiantian-v1';

export interface TrainerScratchpadOptions {
  boardContainer: HTMLElement;
  panelContainer: HTMLElement;
  rootElement: HTMLElement;
  initialFen?: string;
  trailMoves: string[];
  orientation: Color;
  explorerEndpoint: string;
  pref: {
    destination: boolean;
    highlight: boolean;
    animationDuration?: number;
    moveEvent: number;
    notationStyle?: XiangqiNotationStyle;
  };
  onExit: () => void;
}

export interface TrainerScratchpad {
  destroy(): void;
}

export async function initModule(options: TrainerScratchpadOptions): Promise<TrainerScratchpad> {
  const startFen = options.initialFen || XIANGQI_START_FEN;
  const rootState = await requestXiangqi<RulesState>('/api/analysis/position', {
    initialFen: startFen,
    moves: [],
    ruleset: XIANGQI_RULESET,
  });

  const replayed =
    options.trailMoves.length > 0
      ? await replayXiangqiVariation(startFen, [], XIANGQI_RULESET, options.trailMoves)
      : { moves: [] };

  const rootTree: TreeNodeBase = {
    id: '',
    ply: rootState.ply,
    fen: rootState.fen,
    ruleset: XIANGQI_RULESET,
    state: rootState,
    children: [],
  };

  let cursor = rootTree;
  const entrySegments: string[] = [];
  for (const mv of replayed.moves) {
    const child: TreeNodeBase = {
      id: mv.move,
      uci: mv.move,
      notation: mv.notation,
      chineseNotation: mv.chineseNotation,
      fen: mv.state.fen,
      ply: mv.state.ply,
      state: mv.state,
      children: [],
    };
    cursor.children!.push(child);
    cursor = child;
    entrySegments.push(mv.move);
  }
  const entryPath = entrySegments.join('/');

  const lastState = replayed.moves.length > 0 ? replayed.moves[replayed.moves.length - 1].state : rootState;

  const data: AnalyseData = {
    game: {
      id: 'synthetic',
      variant: { key: 'xiangqi', name: 'Xiangqi', short: 'Xiangqi' },
      speed: 'correspondence',
      perf: 'correspondence',
      rated: false,
      initialFen: startFen,
      fen: lastState.fen,
      player: lastState.turn,
      turns: lastState.ply,
      startedAtTurn: 0,
      source: 'api' as any,
      status: { id: 20, name: 'started' },
    },
    player: { id: '', name: null, onGame: false, isGone: false, version: 0, color: options.orientation },
    opponent: {
      id: '',
      name: null,
      onGame: false,
      isGone: false,
      version: 0,
      color: opposite(options.orientation),
    },
    orientation: options.orientation,
    takebackable: false,
    moretimeable: false,
    userAnalysis: true,
    tree: rootTree,
    pref: {
      coords: Prefs.Coords.Outside,
      destination: options.pref.destination,
      showDests: options.pref.destination,
      highlight: options.pref.highlight,
      animationDuration: options.pref.animationDuration ?? 280,
      keyboardMove: false,
      moveEvent: options.pref.moveEvent,
      notationStyle: options.pref.notationStyle,
    },
  };

  let boardVnode: VNode | HTMLElement = document.createElement('div');
  let panelVnode: VNode | HTMLElement = document.createElement('div');
  options.boardContainer.replaceChildren(boardVnode);
  options.panelContainer.replaceChildren(panelVnode);

  const lifetime = new AbortController();
  let initialized = false;

  const renderStage = (): VNode => {
    const showGauge = Boolean(ctrl.isCevalAllowed() && ctrl.cevalEnabled());
    return hl(
      'div.ot-shared-analysis__stage.ot-analysis-active',
      {
        class: { 'has-gauge': showGauge },
      },
      [
        showGauge && renderXiangqiGauge(ctrl),
        hl('div.ot-shared-analysis__board.main-board.xiangqi9x10', [renderBoard(ctrl)]),
      ],
    );
  };

  const renderPanel = (): VNode => {
    const showCeval = ctrl.isCevalAllowed();
    return hl('div.ot-shared-analysis__panel.analyse__tools', [
      hl('div.ot-shared-analysis__header', [
        hl('div.ot-shared-analysis__title', [
          hl('span.ot-shared-analysis__dot', { attrs: { 'aria-hidden': 'true' } }),
          hl('div.ot-shared-analysis__title-text', [
            hl('strong', i18n.openingTrainer.analysisMode),
            hl('span', i18n.openingTrainer.scratchpadHint),
          ]),
        ]),
        hl(
          'button.ot-mini-btn.ot-shared-analysis__exit',
          {
            attrs: { type: 'button', 'data-action': 'exitAnalysis' },
            hook: bind('click', () => options.onExit()),
          },
          '✕ ' + i18n.openingTrainer.exitScratchpad,
        ),
      ]),
      showCeval && renderXiangqiEngine(ctrl),
      hl('div.analyse__moves.areplay', { hook: ctrl.treeView.hook() }, [hl('div', [ctrl.treeView.render()])]),
      forkView(ctrl),
      explorerView(ctrl),
      ctrl.actionMenu() && actionMenu(ctrl),
      renderControls(ctrl),
    ]);
  };

  const redraw = () => {
    if (!initialized || lifetime.signal.aborted) return;
    boardVnode = patch(boardVnode, renderStage());
    panelVnode = patch(panelVnode, renderPanel());
  };

  const ctrl = new AnalyseCtrl(
    {
      data,
      element: options.rootElement,
      inGame: false,
      embed: true,
      scratchpadLifetime: lifetime.signal,
      hunter: false,
      explorer: { endpoint: options.explorerEndpoint, showRatings: true },
      socketSend: () => {},
      externalEngineEndpoint: '',
    } as AnalyseOpts,
    redraw,
  );

  initialized = true;
  ctrl.treeView.hidden = false;
  if (entryPath) {
    ctrl.jump(entryPath);
  }
  ctrl.treeView.requestAutoScroll('instant');
  const unbindKeys = bindNotebookKeys(ctrl, () => void showSettingsDialog(ctrl));
  redraw();

  return {
    destroy() {
      if (lifetime.signal.aborted) return;
      lifetime.abort();
      unbindKeys?.();
      closeContextMenu();
      ctrl.autoplay.stop();
      ctrl.cancelBook();
      ctrl.ceval.destroy();
      ctrl.evalCache.destroy();
      ctrl.explorer.destroy();
      boardVnode = patch(boardVnode, hl('div'));
      panelVnode = patch(panelVnode, hl('div'));
      options.boardContainer.replaceChildren();
      options.panelContainer.replaceChildren();
    },
  };
}
