import { render as renderKeyboardMove } from 'keyboard-move';

import { blurIfPrimaryClick } from 'lib';
import { renderChat } from 'lib/chat/renderChat';
import { displayColumns, shareIcon } from 'lib/device';
import { licon } from 'lib/licon';
import type { TreeNode, TreePath } from 'lib/tree/types';
import { type VNode, bind, dataIcon, type LooseVNodes, onInsert, hl, icon, snabDialog } from 'lib/view';
import { verticalResize } from 'lib/view/verticalResize';
import { watchers } from 'lib/view/watchers';

import { viewContext, renderBoard, renderMain, renderUnderboard } from '@/view/components';
import { renderControls } from '@/view/controls';
import { renderTools } from '@/view/tools';
import { renderXiangqiGauge } from '@/view/xiangqiEngine';
import { analysisBookmarks } from '@/workspace/workspaceView';

import * as commentForm from '../annotations/commentForm';
import { renderAnnotationContextMenu, renderAnnotationContextMenuGlyphs } from '../annotations/contextMenu';
import * as glyphForm from '../annotations/glyphForm';
import type AnalyseCtrl from '../ctrl';
import { view as localAnalysisView } from '../evalChart/localAnalysis';
import { view as keyboardView } from '../keyboard';
import { view as studyShareView } from '../pgn/share';
import { view as tagsView } from '../pgn/tagsForm';
import practiceView from '../practice/practiceView';
import type * as studyDeps from '../study/studyDeps';
import { render as trainingView } from '../view/roundTraining';
import {
  INFO_ICON_SVG,
  SHARE_ICON_SVG,
  SIDEBAR_PANEL_ICON_SVG,
  TAGS_ICON_SVG,
  renderGlyphsModal,
  renderInlineTitleDialog,
  renderLeftPanelRestoreTab,
  renderLeftPanelWidthHandle,
  renderUnderboardResizeHandle,
  renderUnderboardRestoreButton,
  renderWorkspaceRightRail,
} from '../workspace';
import { view as chapterEditFormView } from './chapterEditForm';
import { view as chapterNewFormView } from './chapterNewForm';
import { view as descView, viewPinnedBanner } from './description';
import { playButtons as gbPlayButtons, overrideButton as gbOverrideButton } from './gamebook/gamebookButtons';
import type { Tab, ToolTab } from './interfaces';
import { view as inviteFormView } from './inviteForm';
import { view as multiBoardView } from './multiBoard';
import { view as notifView } from './notif';
import { view as chapterView } from './studyChapters';
import type StudyCtrl from './studyCtrl';
import { view as studyFormView } from './studyForm';
import { view as memberView } from './studyMembers';
import { view as searchView } from './studySearch';
import { view as topicsView, formView as topicsFormView } from './topics';

export function studyView(ctrl: AnalyseCtrl, study: StudyCtrl, deps: typeof studyDeps): VNode {
  const ctx = viewContext(ctrl, deps);
  const { gamebookPlayView, gaugeOn } = ctx;

  if (ctrl.isEmbed) {
    return renderMain(
      ctx,
      ctrl.keyboardHelp && keyboardView(ctrl),
      deps.studyView.overboard(study),
      renderBoard(ctx),
      gaugeOn && renderXiangqiGauge(ctrl),
      gamebookPlayView || renderTools(ctx),
      !gamebookPlayView && renderControls(ctrl),
      renderUnderboard(ctx),
      ctrl.keyboardMove && renderKeyboardMove(ctrl.keyboardMove),
      trainingView(ctrl),
      hl('aside.analyse__side', deps?.studyView.studySideNodes(study, true)),
    );
  }

  const pinnedChapter = viewPinnedBanner(study, true);
  const pinnedStudy = viewPinnedBanner(study, false);
  const hasPinned = !!(pinnedChapter || pinnedStudy);
  const allPinnedCollapsed =
    hasPinned &&
    (!pinnedChapter || study.chapterDesc.collapsed) &&
    (!pinnedStudy || study.studyDesc.collapsed);

  return renderMain(
    ctx,
    ctrl.keyboardHelp && keyboardView(ctrl),
    deps.studyView.overboard(study),
    hasPinned &&
      hl('div.study__pinned-above', { class: { 'is-collapsed': allPinnedCollapsed } }, [
        pinnedChapter,
        pinnedStudy,
      ]),
    renderBoard(ctx),
    gaugeOn && renderXiangqiGauge(ctrl),
    renderWorkspaceRightRail(ctx, () => study.toggleSideDrawer()),
    renderUnderboard(ctx),
    ctrl.keyboardMove && renderKeyboardMove(ctrl.keyboardMove),
    study.vm.sideDrawerOpen() &&
      hl('div.study__drawer-backdrop', {
        hook: bind('click', () => study.toggleSideDrawer(false)),
      }),
    study.vm.leftPanelCollapsed() && renderLeftPanelRestoreTab(() => study.toggleLeftPanel(false)),
    hl(
      'aside#analysis-sidebar.analyse__side',
      {
        hook: onInsert(elm => {
          if (ctrl.opts.$side?.length) {
            $(elm).replaceWith(ctrl.opts.$side);
          }
        }),
      },
      [
        deps?.studyView.studySideNodes(study, true),
        renderLeftPanelWidthHandle(() => study.toggleLeftPanel(true)),
      ],
    ),
  );
}

function studySideTopBar(ctrl: StudyCtrl): VNode {
  const canContribute = ctrl.members.canContribute(),
    showSticky = ctrl.data.features.sticky && (canContribute || (ctrl.vm.behind && ctrl.isUpdatedRecently()));

  return hl('div.study__side-bar', [
    hl('div.study__side-modes', [
      !!showSticky &&
        hl(
          'a.mode.sync',
          {
            attrs: { title: i18n.study.allSyncMembersRemainOnTheSamePosition },
            class: { on: ctrl.vm.mode.sticky },
            hook: bind('click', ctrl.toggleSticky),
          },
          [ctrl.vm.behind ? hl('span.behind', ctrl.vm.behind) : hl('icon.is'), 'SYNC'],
        ),
      canContribute &&
        hl(
          'a.mode.write',
          {
            attrs: { title: i18n.study.shareChanges },
            class: { on: ctrl.vm.mode.write },
            hook: bind('click', ctrl.toggleWrite),
          },
          [hl('icon.is'), 'REC'],
        ),
    ]),
    hl('div.study__side-actions', [
      hl('button.tags', {
        attrs: { type: 'button', title: i18n.study.pgnTags, 'aria-label': i18n.study.pgnTags },
        props: { innerHTML: TAGS_ICON_SVG },
        hook: bind('click', () => ctrl.openModal('tags')),
      }),
      hl('button.share', {
        attrs: {
          type: 'button',
          title: i18n.study.shareAndExport,
          'aria-label': i18n.study.shareAndExport,
        },
        props: { innerHTML: SHARE_ICON_SVG },
        hook: bind('click', () => ctrl.openModal('share')),
      }),
      !ctrl.data.chapter.gamebook &&
        hl('button.help', {
          attrs: { type: 'button', title: i18n.study.getTheTour, 'aria-label': i18n.study.getTheTour },
          props: { innerHTML: INFO_ICON_SVG },
          hook: bind('click', ctrl.startTour),
        }),
      hl('span.study__side-divider', { attrs: { 'aria-hidden': 'true' } }),
      hl('button.study__side-collapse', {
        attrs: {
          type: 'button',
          title: i18n.study.collapseSidebar,
          'aria-label': i18n.study.collapseSidebar,
        },
        props: { innerHTML: SIDEBAR_PANEL_ICON_SVG },
        hook: bind('click', () => ctrl.toggleLeftPanel(true)),
      }),
      hl('button.study__drawer-close', {
        attrs: { type: 'button', title: i18n.site.close, ...dataIcon(licon.X) },
        hook: bind('click', () => ctrl.toggleSideDrawer(false)),
      }),
    ]),
  ]);
}

export function studySideNodes(ctrl: StudyCtrl, withSearch: boolean): LooseVNodes {
  const activeTab = ctrl.vm.tab();

  const makeTab = (key: Tab, name: string) =>
    hl(
      `button.${key}`,
      {
        class: { active: activeTab === key },
        attrs: { role: 'tab' },
        on: {
          click: e => {
            ctrl.setTab(key);
            blurIfPrimaryClick(e);
          },
        },
      },
      name,
    );

  const chaptersTab =
    (ctrl.chapters.list.looksNew() && !ctrl.members.canContribute()) ||
    makeTab('chapters', i18n.study[ctrl.relay ? 'nbGames' : 'nbChapters'](ctrl.chapters.list.size()));

  const tabs = hl('div.tabs-horiz', { attrs: { role: 'tablist' } }, [
    chaptersTab,
    ctrl.members.size() > 0 && makeTab('members', i18n.study.nbMembers(ctrl.members.size())),
    withSearch &&
      hl('button.search.narrow', {
        attrs: { ...dataIcon(licon.Search) },
        on: {
          click: () => {
            ctrl.vm.sideDrawerOpen(false);
            ctrl.search.open(true);
            ctrl.redraw();
          },
        },
      }),
    ctrl.members.isOwner() &&
      hl('button.more.narrow', {
        attrs: { ...dataIcon(licon.Hamburger), title: i18n.study.editStudy },
        on: {
          click: () => {
            ctrl.vm.sideDrawerOpen(false);
            ctrl.toggleStudyFormIfAllowed();
          },
        },
      }),
  ]);

  const content = (activeTab === 'members' ? memberView : chapterView)(ctrl);
  const trailer = withSearch && sideTrailerNodes(ctrl);
  const topBar = !ctrl.relay && !ctrl.ctrl.isEmbed ? studySideTopBar(ctrl) : undefined;
  return [
    hl('div.study__side', [
      topBar,
      topBar && analysisBookmarks(ctrl.ctrl),
      tabs,
      content,
      (displayColumns() > 2 || !ctrl.relay) && trailer,
    ]),
    displayColumns() < 3 && ctrl.relay && trailer,
  ];
}

export const contextMenu = (ctrl: StudyCtrl, path: TreePath, node: TreeNode): VNode[] =>
  renderAnnotationContextMenu(ctrl.ctrl, path, node);

export const contextMenuGlyphs = (ctrl: StudyCtrl, path: TreePath, node: TreeNode): VNode | false =>
  renderAnnotationContextMenuGlyphs(ctrl.ctrl, path, node);

export const overboard = (ctrl: StudyCtrl) =>
  ctrl.chapters.newForm.isOpen()
    ? chapterNewFormView(ctrl.chapters.newForm)
    : ctrl.chapters.editForm.current()
      ? chapterEditFormView(ctrl.chapters.editForm)
      : ctrl.members.inviteForm.open()
        ? inviteFormView(ctrl.members.inviteForm)
        : ctrl.topics.open()
          ? topicsFormView(ctrl.topics, ctrl.members.opts.myId)
          : ctrl.form.open()
            ? studyFormView(ctrl.form)
            : ctrl.search.open()
              ? searchView(ctrl.search)
              : renderStudyModal(ctrl);

function renderStudyModal(ctrl: StudyCtrl): VNode | undefined {
  const modal = ctrl.vm.activeModal();
  if (!modal) return undefined;
  switch (modal) {
    case 'tags':
      return snabDialog({
        class: 'study-modal study-modal--tags',
        modal: true,
        onClose: ctrl.closeModal,
        vnodes: [metadata(ctrl)],
      });
    case 'share':
      return snabDialog({
        class: 'study-modal study-modal--share',
        modal: true,
        onClose: ctrl.closeModal,
        vnodes: [hl('h2', i18n.study.shareAndExport), studyShareView(ctrl.share)],
      });
    case 'glyphs':
      return renderGlyphsModal(ctrl.ctrl, ctrl.closeModal);
    case 'inlineTitle':
      return ctrl.vm.inlineTitleTarget
        ? renderInlineTitleDialog(ctrl.ctrl, ctrl.vm.inlineTitleTarget, ctrl.closeModal)
        : undefined;
  }
}

export function underboard(ctrl: AnalyseCtrl): LooseVNodes {
  const study = ctrl.study!;

  // Broadcasts (relay) and embeds retain their original underboard tabs untouched.
  if (study.relay || ctrl.isEmbed) return legacyUnderboard(ctrl);

  if (study.gamebookPlay) {
    return [notifView(study.notif), descView(study, true), descView(study, false), gbPlayButtons(ctrl)];
  }

  if (ctrl.practice) {
    return [notifView(study.notif), hl('div.study__underboard-practice', [practiceView(ctrl)])];
  }

  const canContribute = study.members.canContribute();
  const showAnalysis = canShowAnalysis(ctrl) && (canContribute || study.localAnalysis.available());
  if (!showAnalysis) return [notifView(study.notif)];

  if (study.vm.underboardCollapsed()) {
    return [notifView(study.notif), renderUnderboardRestoreButton(() => study.toggleUnderboard(false))];
  }

  return [
    notifView(study.notif),
    renderUnderboardResizeHandle(() => study.toggleUnderboard(true)),
    hl('div.study__underboard-analysis', [
      hl('div.study__underboard-body', [analysisPanel(ctrl), trainingView(ctrl)]),
    ]),
  ];
}

function legacyUnderboard(ctrl: AnalyseCtrl): LooseVNodes {
  const study = ctrl.study!,
    toolTab = study.vm.toolTab();
  if (study.gamebookPlay)
    return [gbPlayButtons(ctrl), descView(study, true), descView(study, false), metadata(study)];
  const showAnalysis = canShowAnalysis(ctrl);
  let panel;
  switch (toolTab) {
    case 'tags':
      panel = metadata(study);
      break;
    case 'comments':
      panel = study.vm.mode.write
        ? commentForm.view(ctrl)
        : commentForm.viewDisabled(
            ctrl,
            study.members.canContribute() ? i18n.site.studyRecordToComment : i18n.site.studyMembersCanComment,
          );
      break;
    case 'glyphs':
      panel = ctrl.path
        ? study.vm.mode.write
          ? glyphForm.view(study.glyphForm)
          : glyphForm.viewDisabled(i18n.site.studyRecordToAnnotate)
        : glyphForm.viewDisabled(i18n.site.studySelectMoveToAnnotate);
      break;
    case 'serverEval':
      if (showAnalysis) panel = analysisPanel(ctrl);
      break;
    case 'share':
      panel = studyShareView(study.share);
      break;
    case 'multiBoard':
      panel = multiBoardView(study.multiBoard, study);
      break;
  }
  return [notifView(study.notif), descView(study, true), descView(study, false), buttons(ctrl), panel];
}

function canShowAnalysis(ctrl: AnalyseCtrl): boolean {
  const study = ctrl.study!;
  const chapter = study.data.chapter;
  return (
    chapter.features.computer &&
    !study.gamebookPlay &&
    !chapter.practice &&
    !ctrl.practice &&
    (chapter.conceal === undefined || study.isChapterOwner() || ctrl.tree.lastPly() <= chapter.conceal)
  );
}

function analysisPanel(ctrl: AnalyseCtrl): VNode {
  const chart = localAnalysisView(ctrl.study!.localAnalysis);
  return ctrl.study!.relay ? hl('div.eval-chart-and-training', [chart, trainingView(ctrl)]) : chart;
}

export const resultTag = (s: string) => (s === '1' ? 'good' : s === '0' ? 'bad' : 'status');

interface ToolButtonOpts {
  ctrl: StudyCtrl;
  tab: ToolTab;
  hint: string;
  icon: VNode;
  onClick?: () => void;
  count?: number | string;
  shouldBlurIfPrimaryClick?: boolean;
}

const toolButton = (opts: ToolButtonOpts): VNode =>
  hl(
    'button.' + opts.tab,
    {
      attrs: { role: 'tab', title: opts.hint },
      class: { active: opts.tab === opts.ctrl.vm.toolTab() },
      hook: bind(
        'click',
        e => {
          if (opts.onClick) opts.onClick();
          opts.ctrl.vm.toolTab(opts.tab);
          if (opts.shouldBlurIfPrimaryClick) blurIfPrimaryClick(e);
        },
        opts.ctrl.redraw,
      ),
    },
    [!!opts.count && hl('count.data-count', { attrs: { 'data-count': opts.count } }), opts.icon],
  );

function buttons(root: AnalyseCtrl): VNode {
  const ctrl: StudyCtrl = root.study!,
    canContribute = ctrl.members.canContribute(),
    showSticky = ctrl.data.features.sticky && (canContribute || (ctrl.vm.behind && ctrl.isUpdatedRecently())),
    gbButton = gbOverrideButton(ctrl);
  return hl('div.study__buttons', [
    hl('div.left-buttons.tabs-horiz', { attrs: { role: 'tablist' } }, [
      !!showSticky &&
        hl(
          'a.mode.sync',
          {
            attrs: { title: i18n.study.allSyncMembersRemainOnTheSamePosition },
            class: { on: ctrl.vm.mode.sticky },
            hook: bind('click', ctrl.toggleSticky),
          },
          [ctrl.vm.behind ? hl('span.behind', ctrl.vm.behind) : hl('icon.is'), 'SYNC'],
        ),
      canContribute &&
        hl(
          'a.mode.write',
          {
            attrs: { title: i18n.study.shareChanges },
            class: { on: ctrl.vm.mode.write },
            hook: bind('click', ctrl.toggleWrite),
          },
          [hl('icon.is'), 'REC'],
        ),
      toolButton({
        ctrl,
        tab: 'tags',
        hint: i18n.study.pgnTags,
        icon: icon(licon.Tag)(),
        shouldBlurIfPrimaryClick: true,
      }),
      canContribute &&
        toolButton({
          ctrl,
          tab: 'comments',
          hint: i18n.study.commentThisPosition,
          icon: icon(licon.BubbleSpeech)(),
          onClick() {
            ctrl.commentForm.start(ctrl.vm.chapterId, root.path, root.node);
          },
          count: (root.node.comments || []).length,
        }),
      canContribute &&
        toolButton({
          ctrl,
          tab: 'glyphs',
          hint: i18n.study.annotateWithGlyphs,
          icon: hl('icon.glyph-icon'),
          count: (root.node.glyphs || []).length,
          shouldBlurIfPrimaryClick: true,
        }),
      canShowAnalysis(root) &&
        (canContribute || ctrl.localAnalysis.available()) &&
        toolButton({
          ctrl,
          tab: 'serverEval',
          hint: i18n.site.computerAnalysis,
          icon: icon(licon.BarChart)(),
          count: ctrl.localAnalysis.available() ? '✓' : undefined,
          shouldBlurIfPrimaryClick: true,
        }),
      toolButton({
        ctrl,
        tab: 'multiBoard',
        hint: 'Multiboard',
        icon: icon(licon.Multiboard)(),
        shouldBlurIfPrimaryClick: true,
      }),
      toolButton({
        ctrl,
        tab: 'share',
        hint: i18n.study.shareAndExport,
        icon: icon(shareIcon())(),
        shouldBlurIfPrimaryClick: true,
      }),
      !ctrl.relay &&
        !ctrl.data.chapter.gamebook &&
        hl('button.help', {
          attrs: { title: i18n.study.getTheTour, ...dataIcon(licon.InfoCircle) },
          hook: bind('click', ctrl.startTour),
        }),
    ]),
    gbButton && hl('div.right', gbButton),
  ]);
}

function metadata(ctrl: StudyCtrl): VNode {
  const d = ctrl.data,
    title = `${d.name}: ${ctrl.currentChapter().name}`;
  return hl('div.study__metadata', [
    hl('h2', [
      hl('span.name', { attrs: { title } }, [
        d.flair && hl('img.icon-flair', { attrs: { src: site.asset.flairSrc(d.flair) } }),
        title,
      ]),
      hl(
        'span.liking.text',
        {
          class: { liked: d.liked },
          attrs: {
            ...dataIcon(d.liked ? licon.Heart : licon.HeartOutline),
            title: d.liked ? i18n.site.liked : i18n.site.like,
          },
          hook: bind('click', ctrl.toggleLike),
        },
        d.likes,
      ),
    ]),
    topicsView(ctrl),
    tagsView(ctrl.ctrl),
  ]);
}

function sideTrailerNodes(study: StudyCtrl): LooseVNodes {
  const showChat = study.ctrl.chatCtrl && study?.data.settings.chat !== 'nobody';
  const resizeId = displayColumns() > 2 && `studySide/${study?.data.id}`;
  return [
    resizeId &&
      verticalResize({
        selector: '.study-list',
        key: 'study-list',
        id: resizeId,
        min: () => 28,
        max: () => 28 * 64,
        initialMaxHeight: () => (study.relay ? 28 * 6 : 28 * 9),
      }),
    showChat && renderChat(study.ctrl.chatCtrl!),
    showChat &&
      resizeId &&
      study.relay &&
      verticalResize({
        key: 'study-chat',
        id: resizeId,
        min: () => 34,
        max: () => window.innerHeight,
        initialMaxHeight: () => window.innerHeight / 3,
      }),
    hl('div.chat__members.none', { hook: onInsert(watchers) }),
  ];
}
