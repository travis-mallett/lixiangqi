import { repeater, blurIfPrimaryClick } from 'lib';
import { renderEval, view as cevalView } from 'lib/ceval';
import { displayColumns, isTouchDevice } from 'lib/device';
import { licon } from 'lib/licon';
import { mainlineChild } from 'lib/tree/ops';
import { type LooseVNode, hl, onInsert, renderReplayControls } from 'lib/view';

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

const branchMenuOpen = new WeakMap<AnalyseCtrl, boolean>();
const branchMenuDismissCleanups = new WeakMap<HTMLElement, () => void>();

const BRANCH_TRIGGER_SVG =
  '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="6" cy="4.5" r="2"/>' +
  '<circle cx="14.5" cy="6.5" r="2"/>' +
  '<circle cx="6" cy="15.5" r="2"/>' +
  '<path d="M6 6.5v7"/>' +
  '<path d="M6 13.5c0-3.2 2.4-4.5 6.5-5.6"/>' +
  '</svg>';

const BRANCH_PREV_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4 8.5V5a1 1 0 0 1 1-1h3.5"/>' +
  '<path d="M4 15.5V19a1 1 0 0 0 1 1h3.5"/>' +
  '<path d="M20 15.5V19a1 1 0 0 1-1 1h-3.5"/>' +
  '<circle cx="17.5" cy="6.5" r="2.75"/>' +
  '<path d="M7.5 16.5L13.5 10.5"/>' +
  '<path d="M9.5 10.5h4v4"/>' +
  '</svg>';

const BRANCH_NEXT_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4 8.5V5a1 1 0 0 1 1-1h3.5"/>' +
  '<path d="M20 8.5V5a1 1 0 0 0-1-1h-3.5"/>' +
  '<path d="M4 15.5V19a1 1 0 0 0 1 1h3.5"/>' +
  '<circle cx="17.5" cy="17.5" r="2.75"/>' +
  '<path d="M7.5 7.5L13.5 13.5"/>' +
  '<path d="M13.5 9.5v4h-4"/>' +
  '</svg>';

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
      displayColumns() > 1 && !ctrl.retro && !ctrl.ongoing && renderPracticeTab(ctrl),
      hl('button.fbt', {
        class: { active: ctrl.activeControlBarTool() === 'action-menu' },
        attrs: { title: i18n.site.menu, 'data-act': 'menu', 'data-icon': licon.Hamburger },
      }),
    ],
  });
}

function renderBranchNav(ctrl: AnalyseCtrl, canPrevBranch: boolean, canNextBranch: boolean): LooseVNode {
  const isOpen = !!branchMenuOpen.get(ctrl);
  const label = `${i18n.site.keyPreviousBranch} / ${i18n.site.keyNextBranch}`;
  return hl(
    'div.analyse__branch-nav',
    {
      class: { open: isOpen },
      hook: {
        ...onInsert<HTMLElement>(container => {
          const onPointerDown = (e: PointerEvent) => {
            if (!branchMenuOpen.get(ctrl)) return;
            if (e.target instanceof Node && container.contains(e.target)) return;
            branchMenuOpen.set(ctrl, false);
            ctrl.redraw();
          };
          const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || !branchMenuOpen.get(ctrl)) return;
            branchMenuOpen.set(ctrl, false);
            ctrl.redraw();
          };
          document.addEventListener('pointerdown', onPointerDown, true);
          document.addEventListener('keydown', onKeyDown);
          branchMenuDismissCleanups.set(container, () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
          });
        }),
        destroy(vnode) {
          const container = vnode.elm as HTMLElement | undefined;
          if (container) {
            branchMenuDismissCleanups.get(container)?.();
            branchMenuDismissCleanups.delete(container);
          }
          branchMenuOpen.delete(ctrl);
        },
      },
    },
    [
      hl('button.fbt.move.analyse__branch-btn', {
        class: { active: isOpen },
        attrs: {
          type: 'button',
          disabled: !canPrevBranch && !canNextBranch,
          'data-act': 'branch-menu',
          title: label,
          'aria-label': label,
          'aria-haspopup': 'true',
          'aria-expanded': String(isOpen),
        },
        props: { innerHTML: BRANCH_TRIGGER_SVG },
      }),
      isOpen &&
        hl(
          'div.analyse__branch-popover',
          {
            attrs: { role: 'menu', 'aria-label': label },
          },
          [
            hl(
              'button.analyse__branch-option',
              {
                attrs: {
                  type: 'button',
                  role: 'menuitem',
                  disabled: !canPrevBranch,
                  'data-act': 'branch-prev',
                  title: i18n.site.keyPreviousBranch,
                },
              },
              [
                hl('span.analyse__branch-option-icon', { props: { innerHTML: BRANCH_PREV_SVG } }),
                hl('span.analyse__branch-option-label', i18n.site.keyPreviousBranch),
              ],
            ),
            hl(
              'button.analyse__branch-option',
              {
                attrs: {
                  type: 'button',
                  role: 'menuitem',
                  disabled: !canNextBranch,
                  'data-act': 'branch-next',
                  title: i18n.site.keyNextBranch,
                },
              },
              [
                hl('span.analyse__branch-option-icon', { props: { innerHTML: BRANCH_NEXT_SVG } }),
                hl('span.analyse__branch-option-label', i18n.site.keyNextBranch),
              ],
            ),
          ],
        ),
    ],
  );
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
  else if (action === 'branch-menu') branchMenuOpen.set(ctrl, !branchMenuOpen.get(ctrl));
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
