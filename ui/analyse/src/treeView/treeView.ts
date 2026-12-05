import type { VNode, Hooks } from 'snabbdom';

import {
  HANDSCROLL_SVG,
  HINT_SVG,
  VARIATION_SVG,
  extractInlineTitles,
  firstCommentBodyPreview,
  hasCommentBody,
} from 'lib/notation';
import { MoveTreeView, type MoveIndicator, type MoveInlineTitle } from 'lib/treeView';
import { hl } from 'lib/view';

import type AnalyseCtrl from '@/ctrl';
import type { ConcealOf } from '@/interfaces';

import { renderContextMenu } from './contextMenu';

/** Connect study navigation and collaborative commands to the shared move-tree renderer. */
export class TreeView {
  constructor(readonly ctrl: AnalyseCtrl) {}
  private autoScrollRequest: ScrollBehavior | false = false;
  private view?: MoveTreeView;
  private concealOf?: ConcealOf;

  hidden = true;
  mode: 'column' | 'inline' = 'column';

  render(concealOf?: ConcealOf): VNode {
    this.concealOf = concealOf;
    this.mode = concealOf || !this.ctrl.settings.inline ? 'column' : 'inline';
    return hl('div.xiangqi-analysis__moves', {
      class: { hidden: this.hidden, 'two-column-notation': this.mode === 'column' },
      hook: {
        insert: vnode => {
          const { ctrl } = this;
          const isWorkspaceEditor = ctrl.isWorkspace();
          const visibleComments = (node: typeof ctrl.node) =>
            ctrl.showComments
              ? (node.comments ?? []).filter(
                  comment =>
                    ctrl.settings.showStaticAnalysis ||
                    !(comment.by.kind === 'site' && comment.text.endsWith(' was best.')),
                )
              : [];

          this.view = new MoveTreeView({
            element: vnode.elm as HTMLElement,
            verticalScrollContainer:
              (vnode.elm as HTMLElement).closest<HTMLElement>('.analyse__moves') ?? undefined,
            tree: () => ctrl.tree,
            reorderSibling: isWorkspaceEditor
              ? (path, target) => ctrl.reorderSibling(path, target)
              : undefined,
            canReorder: () => ctrl.persistence.canWrite(),
            activePath: () => ctrl.path,
            setActivePath: path => ctrl.userJump(path),
            navigate: path => {
              ctrl.userJump(path);
              ctrl.redraw();
            },
            notationLayout: () => (this.mode === 'column' ? 'two-column' : 'compact'),
            notationStyle: () => ctrl.data.pref.notationStyle ?? 'english',
            commit: () => ctrl.redraw(),
            children: node => ctrl.visibleChildren(node),
            conceal: (node, mainline) => this.concealOf?.(mainline)(node.path, node) ?? null,
            comments: node => (isWorkspaceEditor ? [] : visibleComments(node)),
            inlineTitles: isWorkspaceEditor
              ? (node): MoveInlineTitle[] => {
                  const persistence = ctrl.persistence;
                  const canEdit = persistence.canWrite();
                  const scopeId = persistence.scopeId();
                  return extractInlineTitles(visibleComments(node)).map(({ comment, title }) => ({
                    text: title,
                    onEdit: canEdit ? () => ctrl.openInlineTitle(node.path, comment.id) : undefined,
                    onDelete: canEdit
                      ? () => {
                          ctrl.commentForm.submitTitle(scopeId, node.path, node, '', comment.id);
                          ctrl.redraw();
                        }
                      : undefined,
                  }));
                }
              : undefined,
            moveIndicators: isWorkspaceEditor
              ? (node): MoveIndicator[] => {
                  const study = ctrl.study;
                  const indicators: MoveIndicator[] = [];
                  const comments = visibleComments(node);
                  if (hasCommentBody(comments)) {
                    const preview = firstCommentBodyPreview(comments);
                    indicators.push({
                      kind: 'comment',
                      svg: HANDSCROLL_SVG,
                      title: preview || i18n.study.hasComment,
                      ariaLabel: i18n.study.hasComment,
                      onClick: () => ctrl.focusComment(node.path),
                    });
                  }
                  const hint = study?.data.chapter.gamebook ? node.gamebook?.hint?.trim() : '';
                  if (hint && study) {
                    indicators.push({
                      kind: 'hint',
                      svg: HINT_SVG,
                      title: hint,
                      ariaLabel: i18n.study.hasHint,
                      onClick: () => study.focusLessonHint(node.path),
                    });
                  }
                  const parent = ctrl.tree.parentNode(node.path);
                  const siblings = ctrl.visibleChildren(parent);
                  const hasCollapsedSiblings =
                    siblings[0]?.id === node.id && siblings.length > 1 && Boolean(parent.collapsed);
                  const hiddenChildren = node.collapsed && ctrl.visibleChildren(node)[0]?.forceVariation;
                  if (hasCollapsedSiblings || hiddenChildren) {
                    indicators.push({
                      kind: 'variation',
                      svg: VARIATION_SVG,
                      title: i18n.study.showHiddenVariations,
                      ariaLabel: i18n.study.showHiddenVariations,
                      onClick: () => {
                        ctrl.idbTree.setCollapsed(hiddenChildren ? node.path : parent.path, false);
                        ctrl.redraw();
                      },
                    });
                  }
                  return indicators;
                }
              : undefined,
            hideMoveDisclosure: isWorkspaceEditor,
            glyphs: node => {
              if (!ctrl.showMoveGlyphs()) return [];
              const glyphs = [...(node.glyphs ?? [])];
              const live = ctrl.liveAnnotate?.get(node.path);
              if (live && ctrl.settings.showLiveAnnotations && !glyphs.some(glyph => glyph.id <= 6))
                glyphs.push(live);
              return glyphs;
            },
            evaluation: node => ctrl.allowedEval(node) || undefined,
            moveClasses: node => ({
              'context-menu': node.path === ctrl.contextMenuPath,
              'pending-deletion': node.path.startsWith(ctrl.pendingDeletionPath() || ' '),
              'pending-copy': !!ctrl.pendingCopyPath()?.startsWith(node.path),
              current: node.path === ctrl.study?.data.chapter.relayPath,
            }),
            toggleCollapsed: node => ctrl.idbTree.setCollapsed(node.path, !node.collapsed),
            contextMenu: (path, x, y) => {
              renderContextMenu(new MouseEvent('contextmenu', { clientX: x, clientY: y }), ctrl, path);
              ctrl.redraw();
            },
            emptyText: '',
          });
          this.update(true);
        },
        postpatch: () => this.update(),
        destroy: () => {
          this.view?.closeMenu();
          this.view = undefined;
        },
      },
    });
  }

  private update(initial = false): void {
    this.view?.render({ scrollToActive: initial || !!this.autoScrollRequest });
    this.autoScrollRequest = false;
  }

  requestAutoScroll(request: ScrollBehavior | false) {
    this.autoScrollRequest = request;
  }

  hook(): Hooks {
    return {};
  }
}
