import { repeater, blurIfPrimaryClick } from 'lib';
import { renderEval, view as cevalView } from 'lib/ceval';
import { displayColumns, isTouchDevice } from 'lib/device';
import { licon } from 'lib/licon';
import { mainlineChild } from 'lib/tree/ops';
import { type LooseVNode, hl, renderReplayControls } from 'lib/view';
import { renderBranchNav, toggleBranchMenu } from 'lib/view/branchNav';

import type AnalyseCtrl from '../ctrl';

type Action =
  | 'first'
  | 'prev'
  | 'next'
  | 'last'
  | 'branch-menu'
  | 'branch-prev'
  | 'branch-next'
  | 'opening-explorer'
  | 'menu'
  | 'engine-mode';

type EngineMode = 'ceval' | 'practice' | 'retro';

export function renderControls(ctrl: AnalyseCtrl) {
  const canJumpPrev = ctrl.path !== '',
    canJumpNext = !!mainlineChild(ctrl.node),
    canNextBranch = canJumpNext || !ctrl.tree.pathIsMainline(ctrl.path);

  return renderReplayControls({
    selector: 'div.analyse__controls',
    enabled: {
      first: canJumpPrev,
      prev: canJumpPrev,
      next: canJumpNext,
      last: ctrl.node !== ctrl.mainline[ctrl.mainline.length - 1],
    },
    onClick: (action, event) => clickControl(ctrl, action as Action, event),
    onHold: (action, event) => holdControl(ctrl, action as Action, event),
    betweenMoves: renderBranchNav(ctrl, canJumpPrev, canNextBranch),
    controls: [
      displayColumns() === 1 && ctrl.isCevalAllowed() && renderMobileCevalTab(ctrl),
      !ctrl.opts.inGame &&
        hl('button.fbt', {
          attrs: {
            title: i18n.site.openingExplorerAndTablebase,
            'data-act': 'opening-explorer',
            'data-icon': licon.Book,
          },
          class: {
            hidden: !ctrl.explorer.allowed() || (!!ctrl.retro && !isMobileUi()),
            active: ctrl.activeControlBarTool() === 'opening-explorer',
          },
        }),
      displayColumns() > 1 && !ctrl.opts.inGame && !ctrl.retro && !ctrl.ongoing && renderPracticeTab(ctrl),
      hl('button.fbt', {
        class: { active: ctrl.activeControlBarTool() === 'action-menu' },
        attrs: { title: i18n.site.menu, 'data-act': 'menu', 'data-icon': licon.Hamburger },
      }),
    ],
  });
}

const renderPracticeTab = (ctrl: AnalyseCtrl): LooseVNode =>
  hl('button.fbt', {
    attrs: {
      title: i18n.site.practiceWithComputer,
      'data-act': 'engine-mode',
      'data-mode': 'practice',
      'data-icon': licon.Bullseye,
    },
    class: {
      active: !!ctrl.practice && !ctrl.activeControlBarTool(),
      latent: !!ctrl.practice && !!ctrl.activeControlBarTool(),
    },
  });

function renderMobileCevalTab(ctrl: AnalyseCtrl): LooseVNode {
  const engineMode = ctrl.activeControlMode() || 'ceval',
    ev = ctrl.allowedEval() || undefined,
    evalstr = ev?.cp !== undefined ? renderEval(ev.cp) : ev?.mate ? '#' + ev.mate : '',
    active = ctrl.activeControlMode() && !ctrl.activeControlBarTool(),
    latent = ctrl.activeControlMode() && !!ctrl.activeControlBarTool();

  return hl(
    'button.fbt',
    {
      key: 'engine-mode',
      attrs: { 'data-act': 'engine-mode', 'data-mode': engineMode },
      class: { active, latent, computing: ctrl.ceval.isComputing },
    },
    [
      engineMode === 'ceval' && [
        hl('div.bar'),
        cevalView.renderCevalSwitch(ctrl),
        evalstr && ctrl.showEvaluation() && !ctrl.isGamebook() && hl('eval', evalstr),
      ],
      engineMode === 'practice' && evalstr && hl('eval', evalstr),
      engineMode === 'retro' && ctrl.retro?.completion().join('/'),
    ],
  );
}

function holdControl(ctrl: AnalyseCtrl, action: Action, e: PointerEvent) {
  if (action === 'prev' || action === 'next') {
    repeater(() => {
      ctrl.navigate[action]();
      ctrl.redraw();
    });
  } else clickControl(ctrl, action, e);
}

function clickControl(ctrl: AnalyseCtrl, action: Action, e: MouseEvent) {
  if (!(e.target instanceof Element)) return;
  if (!action) return;
  if (action === 'prev') ctrl.navigate.prev();
  else if (action === 'next') ctrl.navigate.next();
  else if (action === 'first') ctrl.navigate.first();
  else if (action === 'last') ctrl.navigate.last();
  else if (action === 'branch-menu') toggleBranchMenu(ctrl);
  else if (action === 'branch-prev') ctrl.navigate.previousBranch();
  else if (action === 'branch-next') ctrl.navigate.nextBranch();
  else if (action === 'opening-explorer') ctrl.toggleExplorer();
  else if (action === 'menu') ctrl.toggleActionMenu();
  else if (action === 'engine-mode' && !e.target.closest<HTMLElement>('.cmn-toggle')) {
    const mode = e.target.closest<HTMLElement>('[data-mode]')?.dataset.mode as EngineMode;
    if (ctrl.activeControlBarTool()) {
      ctrl.explorer.disable();
      ctrl.actionMenu(false);
      if (ctrl.showCeval() || mode !== 'ceval') return ctrl.redraw();
    }
    if (mode === 'practice') ctrl.togglePractice();
    else if (mode === 'retro') ctrl.toggleRetro();
    else ctrl.showCeval(!ctrl.showCeval());
  }
  blurIfPrimaryClick(e);
  ctrl.redraw();
}

const isMobileUi = (): boolean => displayColumns() === 1 && isTouchDevice();
