import { licon } from 'lib/licon';
import { bind, dataIcon, hl, type LooseVNode, type VNode } from 'lib/view';

import type AnalyseCtrl from '@/ctrl';
import explorerView from '@/explorer/explorerView';
import { view as forkView } from '@/fork';
import type { ConcealOf } from '@/interfaces';
import practiceView from '@/practice/practiceView';
import retroView from '@/retrospect/retroView';
import { renderNextChapter } from '@/study/nextChapter';
import type * as studyDeps from '@/study/studyDeps';
import { addChapterId, renderResult, type ViewContext } from '@/view/components';

import { view as actionMenu } from './actionMenu';
import { renderXiangqiEngine } from './xiangqiEngine';

export function renderTools(
  { ctrl, deps, concealOf, allowVideo }: ViewContext,
  embeddedVideo?: LooseVNode,
  studyBottom?: LooseVNode[],
) {
  const showCeval = ctrl.isCevalAllowed() && ctrl.showCeval();
  const isWorkspace = ctrl.isWorkspace();
  if (isWorkspace) ctrl.fork.update();
  return hl(addChapterId(ctrl.study, 'div.analyse__tools'), [
    allowVideo && embeddedVideo,
    showCeval && renderXiangqiEngine(ctrl),
    ctrl.motifEnabled() &&
      ctrl.motif.error &&
      hl('div.error', { attrs: { role: 'status' } }, ctrl.motif.error),
    isWorkspace && renderWorkspaceMoveToolbar(ctrl, deps),
    renderMoveList(ctrl, deps, concealOf, isWorkspace),
    !isWorkspace && deps?.gbEdit.running(ctrl) ? deps?.gbEdit.render(ctrl) : undefined,
    renderBackToLiveButton(ctrl),
    !isWorkspace && forkView(ctrl, concealOf),
    retroView(ctrl) || explorerView(ctrl) || (!isWorkspace && practiceView(ctrl)),
    ctrl.actionMenu() &&
      (isWorkspace ? hl('div.study__action-menu-anchor', [actionMenu(ctrl)]) : actionMenu(ctrl)),
    ...(studyBottom ?? []),
  ]);
}

function renderWorkspaceMoveToolbar(ctrl: AnalyseCtrl, deps?: typeof studyDeps): VNode | undefined {
  const study = ctrl.study;
  const canCollapse = ctrl.idbTree.someCollapsedOf(false);
  const canExpand = ctrl.idbTree.someCollapsedOf(true);
  const hasTreeBranches = canCollapse || canExpand;
  const nextCollapsed = !canExpand;
  const gbPreview = study ? deps?.gbButtons.overrideButton(study) : undefined;
  const drawerLabel = study ? i18n.study.studySidebar : i18n.site.analysis;

  return hl(
    'div.study__moves-toolbar',
    { class: { 'study__moves-toolbar--drawer-only': !hasTreeBranches && !gbPreview } },
    [
      hl(
        'button.study__drawer-toggle',
        {
          attrs: {
            type: 'button',
            title: drawerLabel,
            'aria-expanded': String(ctrl.sideDrawerOpen()),
            'aria-controls': 'analysis-sidebar',
            ...dataIcon(licon.List),
          },
          hook: bind('click', () => ctrl.toggleSideDrawer()),
        },
        drawerLabel,
      ),
      (hasTreeBranches || gbPreview) &&
        hl('div.study__moves-toolbar-right', [
          hasTreeBranches &&
            hl(
              'button.study__tree-toggle',
              {
                attrs: {
                  type: 'button',
                  title: nextCollapsed ? i18n.site.collapseVariations : i18n.site.expandVariations,
                  ...dataIcon(nextCollapsed ? licon.MinusButton : licon.PlusButton),
                },
                hook: bind(
                  'click',
                  () => ctrl.idbTree.setCollapsedFrom('', !ctrl.idbTree.someCollapsedOf(true)),
                  ctrl.redraw,
                ),
              },
              nextCollapsed ? i18n.site.collapseVariations : i18n.site.expandVariations,
            ),
          gbPreview,
        ]),
    ],
  );
}

const renderMoveList = (
  ctrl: AnalyseCtrl,
  deps?: typeof studyDeps,
  concealOf?: ConcealOf,
  isStudyEditor = false,
): VNode =>
  hl(
    'div.analyse__moves.areplay',
    { hook: ctrl.treeView.hook() },
    ctrl.study?.hideMoves()
      ? []
      : [
          hl('div', [ctrl.treeView.render(concealOf), renderResult(ctrl)]),
          !ctrl.practice && (isStudyEditor || !deps?.gbEdit.running(ctrl)) && renderNextChapter(ctrl),
        ],
  );

const renderBackToLiveButton = (ctrl: AnalyseCtrl) =>
  ctrl.study?.isRelayAwayFromLive()
    ? hl(
        'button.fbt.relay-back-to-live.text',
        {
          attrs: dataIcon(licon.PlayTriangle),
          hook: bind(
            'click',
            () => {
              const p = ctrl.study?.data.chapter.relayPath;
              if (p) ctrl.userJump(p);
            },
            ctrl.redraw,
          ),
        },
        i18n.broadcast.backToLiveMove,
      )
    : undefined;
