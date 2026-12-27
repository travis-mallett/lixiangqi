import { boardDefinitionForFen, positionFromFen } from '@lixiangqi/board';
import { h } from 'snabbdom';

import { defined, isComposing } from 'lib';
import { dispatchChessgroundResize } from 'lib/boardResize';
import { renderEval as normalizeEval } from 'lib/ceval';
import { isMobile } from 'lib/device';
import { adjudicationText } from 'lib/game/adjudication';
import { plyToTurn } from 'lib/game/chess';
import { banqiRail } from 'lib/game/view/banqiRail';
import { gameWinnerText } from 'lib/game/view/status';
import { externalFen } from 'lib/game/xiangqiImport';
import { licon } from 'lib/licon';
import * as Prefs from 'lib/prefs';
import { storage } from 'lib/storage';
import { path as treePath } from 'lib/tree/tree';
import type { ClientEval, Glyph, ServerEval, TreeNode, TreePath } from 'lib/tree/types';
import {
  type VNode,
  type LooseVNodes,
  bind,
  bindNonPassive,
  onInsert,
  dataIcon,
  hl,
  spinnerVdom as spinner,
} from 'lib/view';
import stepwiseScroll from 'lib/view/stepwiseScroll';

import * as chessground from '../board';
import type AnalyseCtrl from '../ctrl';
import type { ConcealOf } from '../interfaces';
import * as notationExport from '../notationExport';
import { renderNotationError } from '../notationImport';
import { findTag } from '../pgn/tagsForm';
import type RelayCtrl from '../study/relay/relayCtrl';
import type StudyCtrl from '../study/studyCtrl';
import type * as studyDeps from '../study/studyDeps';
import { renderGamePlayerBars } from '../workspace/gamePlayerBars';
import renderClocks from './clocks';
import { renderMaterialDiffs } from './materialDiffs';

export interface ViewContext {
  ctrl: AnalyseCtrl;
  deps?: typeof studyDeps;
  study?: StudyCtrl;
  relay?: RelayCtrl;
  allowVideo?: boolean;
  concealOf?: ConcealOf;
  showCevalPvs: boolean;
  gamebookPlayView?: VNode;
  playerBars?: VNode[];
  playerStrips?: [VNode, VNode];
  gaugeOn: boolean;
  needsInnerCoords: boolean;
  hasRelayTour: boolean;
}

export interface StudyViewContext extends ViewContext {
  study: StudyCtrl;
  deps: typeof studyDeps;
}

export interface RelayViewContext extends StudyViewContext {
  relay: RelayCtrl;
  allowVideo: boolean;
}

export function viewContext(ctrl: AnalyseCtrl, deps?: typeof studyDeps): ViewContext {
  const isStudyEditor = !!ctrl.study && !ctrl.study.relay && !ctrl.isEmbed;
  const playerBars = isStudyEditor ? undefined : (deps?.renderPlayerBars(ctrl) ?? renderGamePlayerBars(ctrl));
  return {
    ctrl,
    deps,
    study: ctrl.study,
    relay: ctrl.study?.relay,
    concealOf: makeConcealOf(ctrl),
    showCevalPvs: !ctrl.retro?.isSolving() && !ctrl.practice,
    gamebookPlayView: ctrl.study?.gamebookPlay && deps?.gbPlay.render(ctrl.study.gamebookPlay),
    playerBars,
    playerStrips: ctrl.isWorkspace() || isStudyEditor || playerBars ? undefined : renderPlayerStrips(ctrl),
    gaugeOn: ctrl.showEvalGauge(),
    needsInnerCoords: ctrl.data.pref.showCaptured || ctrl.showEvalGauge() || !!playerBars,
    hasRelayTour: ctrl.study?.relay?.tourShow() || false,
  };
}

export function renderMain(
  { ctrl, relay, playerBars, gaugeOn, gamebookPlayView, needsInnerCoords, hasRelayTour }: ViewContext,
  ...kids: LooseVNodes[]
): VNode {
  const isRelay = defined(ctrl.study?.relay);
  const isWorkspace = ctrl.isWorkspace();
  return hl(
    'main.analyse.variant-' + ctrl.data.game.variant.key,
    {
      attrs: {
        'data-active-tool': ctrl.activeControlBarTool(),
        'data-active-mode': ctrl.activeControlMode(),
      },
      hook: {
        insert: () => {
          forceInnerCoords(ctrl, needsInnerCoords);
          if (!relay && !!playerBars !== document.body.classList.contains('header-margin'))
            $('body').toggleClass('header-margin', !!playerBars);
        },
        update(_, _2) {
          forceInnerCoords(ctrl, needsInnerCoords);
        },
        postpatch(old, vnode) {
          if (old.data!.gaugeOn !== gaugeOn) dispatchChessgroundResize();
          vnode.data!.gaugeOn = gaugeOn;
        },
      },
      class: {
        'comp-off': !ctrl.settings.showStaticAnalysis,
        'gauge-on': gaugeOn,
        'has-players': !!playerBars,
        'gamebook-play': !!gamebookPlayView,
        'has-relay-tour': hasRelayTour,
        'is-relay': isRelay,
        'is-workspace': isWorkspace,
        'is-standalone': isWorkspace && !ctrl.study && ctrl.synthetic,
        'is-study': !!ctrl.study && !isRelay && !ctrl.isEmbed,
        'study-drawer-open': isWorkspace && ctrl.sideDrawerOpen(),
        'study-left-collapsed': isWorkspace && ctrl.leftPanelCollapsed(),
        'study-underboard-collapsed': isWorkspace && ctrl.underboardCollapsed(),
        'analyse-hunter': ctrl.opts.hunter,
        'relay-in-variation': !!ctrl.study?.isRelayAndInVariation(),
      },
    },
    kids,
  );
}

export const renderBoard = ({ ctrl, study, playerBars, playerStrips }: ViewContext): VNode => {
  const banqi = ctrl.node.state.variant === 'banqi';
  const orientation = ctrl.bottomIsRed() ? 'red' : 'black';
  return hl(
    addChapterId(
      study,
      `div.analyse__board${banqi ? '.banqi-frame' : '.main-board'}${ctrl.variantKey === 'xiangqi' ? '.xiangqi9x10' : ''}`,
    ),
    {
      hook:
        'ontouchstart' in window || !storage.boolean('scrollMoves').getOrDefault(true)
          ? undefined
          : bindNonPassive(
              'wheel',
              stepwiseScroll(
                e => {
                  if (e.deltaY > 0) ctrl.navigate.next();
                  else if (e.deltaY < 0) ctrl.navigate.prev();
                  ctrl.redraw();
                },
                e =>
                  !!ctrl.gamebookPlay() ||
                  !['PIECE', 'SQUARE', 'CG-BOARD'].includes((e.target as HTMLElement).tagName),
              ),
            ),
    },
    [
      playerStrips,
      playerBars?.[ctrl.bottomIsRed() ? 1 : 0],
      banqi && banqiRail(ctrl.node.fen, orientation, true),
      banqi ? hl('div.main-board', chessground.render(ctrl)) : chessground.render(ctrl),
      banqi && banqiRail(ctrl.node.fen, orientation, false),
      playerBars?.[ctrl.bottomIsRed() ? 0 : 1],
    ],
  );
};

export const renderUnderboard = ({ ctrl, deps, study }: ViewContext, customUnderboard?: LooseVNodes): VNode =>
  hl(
    'div.analyse__underboard',
    study ? deps?.studyView.underboard(ctrl) : (customUnderboard ?? [renderInputs(ctrl)]),
  );

export function renderInputs(ctrl: AnalyseCtrl): VNode | undefined {
  if (ctrl.ongoing || !ctrl.data.userAnalysis) return;
  if (ctrl.redirecting) return spinner();
  return hl('div.copyables', [
    hl('div.pair', [
      hl('label.name', 'FEN'),
      hl('input.copyable', {
        attrs: { spellcheck: 'false', enterkeyhint: 'done' },
        hook: {
          ...onInsert<HTMLInputElement>(el => {
            el.value = defined(ctrl.fenInput) ? ctrl.fenInput : ctrl.node.fen;
            el.addEventListener('change', () => {
              if (el.value !== ctrl.node.fen && el.reportValidity()) ctrl.changeFen(el.value.trim());
            });
            el.addEventListener('input', () => {
              ctrl.fenInput = el.value;
              try {
                const fen = externalFen(el.value);
                positionFromFen(fen, boardDefinitionForFen(fen));
                el.setCustomValidity('');
              } catch {
                el.setCustomValidity(i18n.site.invalidFen);
              }
            });
          }),
          postpatch: (_, vnode) => {
            const el = vnode.elm as HTMLInputElement;
            if (!defined(ctrl.fenInput)) {
              el.value = ctrl.node.fen;
              el.setCustomValidity('');
            } else if (el.value !== ctrl.fenInput) el.value = ctrl.fenInput;
          },
        },
      }),
    ]),
    hl('div.pgn', [
      hl('div.pair', [
        hl('label.name', 'PGN'),
        hl('textarea.copyable', {
          attrs: { spellcheck: 'false' },
          class: { 'is-error': !!ctrl.pgnError },
          hook: {
            ...onInsert<HTMLTextAreaElement>(el => {
              el.value = defined(ctrl.pgnInput) ? ctrl.pgnInput : notationExport.renderFullTxt(ctrl);
              const changePgnIfDifferent = () =>
                el.value !== notationExport.renderFullTxt(ctrl) && ctrl.changePgn(el.value, true);

              el.addEventListener('input', () => (ctrl.pgnInput = el.value));

              el.addEventListener('keypress', (e: KeyboardEvent) => {
                if (
                  e.key !== 'Enter' ||
                  isComposing(e) ||
                  e.shiftKey ||
                  e.ctrlKey ||
                  e.altKey ||
                  e.metaKey ||
                  isMobile()
                )
                  return undefined;
                else if (changePgnIfDifferent()) e.preventDefault();
              });
              if (isMobile()) el.addEventListener('focusout', changePgnIfDifferent);
            }),
            postpatch: (_, vnode) => {
              (vnode.elm as HTMLTextAreaElement).value = defined(ctrl.pgnInput)
                ? ctrl.pgnInput
                : notationExport.renderFullTxt(ctrl);
            },
          },
        }),
        !isMobile() &&
          hl(
            'button.button.button-thin.bottom-item.bottom-action.text',
            {
              attrs: dataIcon(licon.PlayTriangle),
              hook: bind('click', _ => {
                const pgn = $('.copyables .pgn textarea').val() as string;
                if (pgn !== notationExport.renderFullTxt(ctrl)) ctrl.changePgn(pgn, true);
              }),
            },
            i18n.site.importPgn,
          ),
        hl(
          'div.bottom-item.bottom-error',
          { attrs: dataIcon(licon.CautionTriangle), class: { 'is-error': !!ctrl.pgnError } },
          renderNotationError(ctrl.pgnError),
        ),
      ]),
    ]),
  ]);
}

export function renderResult(ctrl: AnalyseCtrl): VNode[] {
  const termination = () => ctrl.study && findTag(ctrl.study.data.chapter.tags, 'termination');
  const render = (result: string, status: string) => [
    hl('div.result', result),
    hl('div.status', [termination() && `${termination()} • `, status]),
  ];
  if (ctrl.data.game.status.id >= 30) {
    const winner = ctrl.data.game.winner;
    const result = winner === 'red' ? '1-0' : winner === 'black' ? '0-1' : '½-½';
    return render(
      result,
      adjudicationText(ctrl.node.state.termination) ??
        (ctrl.node.state.checkmate
          ? i18n.site.checkmate
          : winner
            ? gameWinnerText(ctrl.data.game.variant.key, winner === 'red')
            : i18n.site.draw),
    );
  } else if (ctrl.study?.multiBoard.showResults()) {
    const result = findTag(ctrl.study.data.chapter.tags, 'result')?.replaceAll('1/2', '½');
    if (!result || result === '*') return [];
    if (result === '1-0' || result === '0-1')
      return render(result, gameWinnerText(ctrl.data.game.variant.key, result === '1-0'));
    if (result === '0-0') return render(result, i18n.study.doubleDefeat);
    if (result === '½-0') return render(result, i18n.study.blackDefeatRedCanNotWin);
    if (result === '0-½') return render(result, i18n.study.redDefeatBlackCanNotWin);
    return render(result, result === '½-½' ? i18n.site.draw : i18n.study.recordedResult);
  }
  return [];
}

export const renderIndexAndMove = (node: TreeNode, withEval: boolean, withGlyphs: boolean): VNode[] =>
  node.notation ? [renderIndex(node.ply, true), ...renderMoveNodes(node, withEval, withGlyphs)] : [];

export const renderIndex = (ply: Ply, withDots: boolean): VNode =>
  h('index', plyToTurn(ply) + (withDots ? (ply % 2 === 1 ? '.' : '...') : ''));

export function renderMoveNodes(
  node: TreeNode,
  withEval: boolean,
  withGlyphs: boolean,
  ev?: ClientEval | ServerEval | false,
  glyphs?: Glyph[],
  notationStyle: 'english' | 'chinese' = 'english',
): VNode[] {
  ev ??= node.ceval ?? node.eval; // ev = false will override withEval
  const evalText = !ev
    ? ''
    : ev?.cp !== undefined
      ? normalizeEval(ev.cp)
      : ev?.mate !== undefined
        ? `#${ev.mate}`
        : '';
  const nodes = [
    h('move-text', notationStyle === 'chinese' ? (node.chineseNotation ?? node.notation!) : node.notation!),
  ];
  const relevantGlyphs = glyphs ?? node.glyphs;
  if (withGlyphs && relevantGlyphs)
    relevantGlyphs.forEach(g => nodes.push(h('glyph', { attrs: { title: g.name } }, g.symbol)));
  if (withEval && node.shapes?.length) nodes.push(h('shapes'));
  if (withEval && evalText && ev)
    nodes.push(h('eval', { attrs: { title: evalInfo(ev) } }, evalText.replace('-', '−')));
  return nodes;
}

function evalInfo(ev: ClientEval | ServerEval): string {
  if ('knodes' in ev && ev.knodes !== undefined)
    return i18n.site.analysisServerEvalNodes((ev.knodes * 1000).toLocaleString());
  if (!('nodes' in ev) || ev.nodes === undefined) return i18n.site.analysisUnknownEngineStrength;
  const prelude = 'cloud' in ev && ev.cloud ? i18n.site.analysisCloudEval : i18n.site.analysisLocalEval;
  return i18n.site.analysisEvalNodes(prelude, ev.nodes.toLocaleString());
}

export const addChapterId = (study: StudyCtrl | undefined, cssClass: string) =>
  cssClass + (study?.data.chapter ? '.' + study.data.chapter.id : '');

function makeConcealOf(ctrl: AnalyseCtrl): ConcealOf | undefined {
  if (defined(ctrl.study?.relay)) {
    if (!ctrl.study.multiBoard.showResults()) {
      return _ => (path: TreePath, _) =>
        treePath.contains(ctrl.path, ctrl.onMainline ? path : treePath.init(path)) ? null : 'hide';
    }
    return undefined;
  }

  const conceal =
    ctrl.study?.data.chapter.conceal !== undefined
      ? {
          owner: ctrl.study.isChapterOwner(),
          ply: ctrl.study.data.chapter.conceal,
        }
      : null;
  if (conceal)
    return (isMainline: boolean) => (path: TreePath, node: TreeNode) => {
      if (!conceal || (isMainline && conceal.ply >= node.ply) || treePath.contains(ctrl.path, path))
        return null;
      return conceal.owner ? 'conceal' : 'hide';
    };
  return undefined;
}

let prevForceInnerCoords: boolean;
function forceInnerCoords({ data }: AnalyseCtrl, v: boolean) {
  if (data.pref.coords === Prefs.Coords.Outside) {
    if (prevForceInnerCoords !== v) {
      prevForceInnerCoords = v;
      $('body').toggleClass('coords-in', v).toggleClass('coords-out', !v);
    }
  }
}

function renderPlayerStrips(ctrl: AnalyseCtrl): [VNode, VNode] | undefined {
  const renderPlayerStrip = (cls: string, materialDiff: VNode, clock?: VNode): VNode =>
    hl('div.analyse__player_strip.' + cls, [materialDiff, clock]);

  const clocks = renderClocks(ctrl, ctrl.path),
    redPov = ctrl.bottomIsRed(),
    materialDiffs = renderMaterialDiffs(ctrl);

  return [
    renderPlayerStrip('top', materialDiffs[0], clocks?.[redPov ? 1 : 0]),
    renderPlayerStrip('bottom', materialDiffs[1], clocks?.[redPov ? 0 : 1]),
  ];
}
