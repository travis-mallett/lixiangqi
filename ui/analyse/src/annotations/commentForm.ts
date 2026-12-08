import { h, type VNode } from 'snabbdom';

import { blurOnEscape, prop } from 'lib';
import { throttleWithFlush } from 'lib/async';
import { extractInlineTitles, formatMoveComment, hasCommentBody, parseMoveComment } from 'lib/notation';
import type { TreeComment, TreeNode, TreePath } from 'lib/tree/types';
import { bind, dataIcon } from 'lib/view';

import type AnalyseCtrl from '../ctrl';
import * as gbEdit from '../study/gamebook/gamebookEdit';
import { nodeFullName } from '../view/util';
import { currentComments } from './comments';

export interface CurrentCommentTarget {
  chapterId: string;
  path: TreePath;
  node: TreeNode;
}

interface Update {
  chapterId: string;
  path: TreePath;
  text: string;
  revision: number;
}

interface Draft {
  text: string;
  revision: number;
  sent: number[];
}

const positionKey = (chapterId: string, path: TreePath) => `${chapterId}:${path}`;

export class CommentForm {
  current = prop<CurrentCommentTarget | null>(null);
  opening = prop(false);
  private readonly drafts = new Map<string, Draft>();
  private pending?: Update;
  private revision = 0;

  constructor(readonly root: AnalyseCtrl) {}

  private readonly rawTextFor = (chapterId: string, path: TreePath, node: TreeNode): string =>
    this.drafts.get(positionKey(chapterId, path))?.text ??
    node.comments?.find(c => this.root.persistence.isMyComment(c))?.text ??
    '';

  private readonly sendRaw = (chapterId: string, path: TreePath, rawText: string) => {
    const key = positionKey(chapterId, path);
    const revision = ++this.revision;
    this.drafts.set(key, { text: rawText, revision, sent: this.drafts.get(key)?.sent ?? [] });
    const update = { chapterId, path, text: rawText, revision };
    this.pending = update;
    this.doSubmit(update);
  };

  /** Submit body text for the active position, preserving any inline `[%title ...]` prefix. */
  submit = (bodyText: string) => {
    const current = this.current();
    if (!current) return;
    const existingTitle = parseMoveComment(
      this.rawTextFor(current.chapterId, current.path, current.node),
    ).title;
    this.sendRaw(current.chapterId, current.path, formatMoveComment(existingTitle, bodyText));
  };

  /** Submit an inline title for a specific position, preserving its commentary body. */
  submitTitle = (
    chapterId: string,
    path: TreePath,
    node: TreeNode,
    nextTitle: string,
    commentId?: string,
  ) => {
    this.flush();
    if (commentId !== undefined) {
      const mine = node.comments?.find(c => this.root.persistence.isMyComment(c));
      const res = this.root.persistence.setCommentTitle(chapterId, path, commentId, nextTitle);
      if (res.sent && mine?.id === commentId) {
        const key = positionKey(chapterId, path);
        if (res.immediateAck) {
          this.drafts.delete(key);
        } else {
          const { body } = parseMoveComment(this.rawTextFor(chapterId, path, node));
          const revision = ++this.revision;
          this.drafts.set(key, {
            text: formatMoveComment(nextTitle, body),
            revision,
            sent: [...(this.drafts.get(key)?.sent ?? []), revision],
          });
        }
      }
    } else {
      const { body } = parseMoveComment(this.rawTextFor(chapterId, path, node));
      this.sendRaw(chapterId, path, formatMoveComment(nextTitle, body));
      this.flush();
    }
  };

  clearBody = () => {
    const current = this.current();
    if (!current) return;
    this.submit('');
    this.flush();
  };

  private readonly doSubmit = throttleWithFlush(500, (update: Update) => {
    const { chapterId, path, text, revision } = update;
    const res = this.root.persistence.setComment(chapterId, path, text);
    if (res.sent) {
      const key = positionKey(chapterId, path);
      const draft = this.drafts.get(key);
      draft?.sent.push(revision);
      if (this.pending === update) this.pending = undefined;
      if (res.immediateAck && draft && draft.sent.shift() === draft.revision) {
        this.drafts.delete(key);
      }
    }
  });

  flush = () => {
    if (this.pending) this.doSubmit.flush(this.pending);
    else this.doSubmit.clear();
  };

  /** Commentary body (with `[%title ...]` stripped) shown inside the comment textarea. */
  text = (current: CurrentCommentTarget): string =>
    parseMoveComment(this.rawTextFor(current.chapterId, current.path, current.node)).body;

  /** Inline title for the given position (if any). */
  titleComment = (node: TreeNode): TreeComment | undefined => {
    const titles = extractInlineTitles(node.comments);
    return (titles.find(({ comment }) => this.root.persistence.isMyComment(comment)) ?? titles[0])?.comment;
  };

  titleFor = (chapterId: string, path: TreePath, node: TreeNode, commentId?: string): string => {
    if (commentId !== undefined)
      return parseMoveComment(node.comments?.find(c => c.id === commentId)?.text ?? '').title;
    const myTitle = parseMoveComment(this.rawTextFor(chapterId, path, node)).title;
    if (myTitle || this.drafts.has(positionKey(chapterId, path))) return myTitle;
    return parseMoveComment(this.titleComment(node)?.text ?? '').title;
  };

  acknowledge = (chapterId: string, path: TreePath, sri: string) => {
    if (sri !== site.sri) return;
    const key = positionKey(chapterId, path);
    const draft = this.drafts.get(key);
    // The study socket echoes writes in order. Release a draft only when its latest
    // revision is confirmed, including when the server normalizes its whitespace.
    if (draft && draft.sent.shift() === draft.revision) this.drafts.delete(key);
  };

  ensureCurrent = (): CurrentCommentTarget | null => {
    if (this.root.path === undefined || !this.root.node) return this.current();
    const cur = this.current();
    const chapterId = this.root.persistence.scopeId();
    const path = this.root.path;
    const node = this.root.node;
    if (!cur || cur.chapterId !== chapterId || cur.path !== path || cur.node !== node) {
      if (cur) this.flush();
      this.current({ chapterId, path, node });
    }
    return this.current();
  };

  start = (chapterId: string, path: TreePath, node: TreeNode): void => {
    this.onSetPath(chapterId, path, node);
    this.opening(true);
    this.current({ chapterId, path, node });
    this.root.userJump(path);
  };

  onSetPath = (chapterId: string, path: TreePath, node: TreeNode): void => {
    const cur = this.current();
    if (cur && (path !== cur.path || chapterId !== cur.chapterId || cur.node !== node)) {
      this.flush();
      this.current({ chapterId, path, node });
    }
  };

  delete = (chapterId: string, path: TreePath, id: string) => {
    this.root.persistence.deleteComment(chapterId, path, id);
  };
}

export const viewDisabled = (root: AnalyseCtrl, why: string): VNode =>
  h('div.study__comments', [currentComments(root, true), h('div.study__message', why)]);

/** Standalone comment form view (used by tests and Broadcasts/Relays). */
export function view(root: AnalyseCtrl): VNode {
  const persistence = root.persistence;
  const ctrl = root.commentForm;
  const current = ctrl.current();
  if (!current) return viewDisabled(root, i18n.site.analysisSelectMoveToComment);

  const setupTextarea = (vnode: VNode, old?: VNode) => {
    const el = vnode.elm as HTMLTextAreaElement;
    const newKey = positionKey(current.chapterId, current.path);

    if (old?.data!.path !== newKey) {
      el.value = ctrl.text(current);
    }
    vnode.data!.path = newKey;

    if (ctrl.opening()) {
      requestAnimationFrame(() => el.focus());
      ctrl.opening(false);
    }
  };

  return h('div.study__comments', [
    currentComments(root, !persistence.canContribute()),
    h('form.form3', [
      h('textarea#comment-text.form-control', {
        attrs: { maxlength: 4000 },
        hook: {
          insert(vnode) {
            setupTextarea(vnode);
            const el = vnode.elm as HTMLTextAreaElement;
            el.oninput = () => ctrl.submit(el.value);
            el.onblur = ctrl.flush;
            blurOnEscape(el);
          },
          postpatch: (old, vnode) => setupTextarea(vnode, old),
          destroy: ctrl.flush,
        },
      }),
    ]),
  ]);
}

/**
 * Permanent right-rail workspace comment card (bottom-locked, flex-growing textarea).
 * In Interactive Lesson Edit mode, integrates the guided prompt strip and Comment / Hint / Wrong moves tabs.
 */
export function viewRail(root: AnalyseCtrl): VNode {
  const persistence = root.persistence;
  const study = root.study;
  const ctrl = root.commentForm;
  const current = ctrl.ensureCurrent();
  const canWrite = persistence.canWrite();
  const isLessonEdit = Boolean(study && gbEdit.running(root));
  const lessonField = isLessonEdit ? gbEdit.activeLessonField(root) : undefined;

  let activeTab = study ? study.vm.rightRailTab() : 'comment';
  if (!isLessonEdit || (activeTab !== 'comment' && activeTab !== lessonField)) {
    activeTab = 'comment';
  }

  const moveLabel = root.node.notation ? nodeFullName(root.node) : i18n.study.initialPosition;
  const currentBody = current ? ctrl.text(current) : '';
  const hasAnyComment = currentBody.trim().length > 0 || hasCommentBody(root.node.comments);
  const lessonCtx = isLessonEdit ? gbEdit.lessonCommentContext(root, moveLabel) : undefined;
  const guideOpen = Boolean(isLessonEdit && study?.vm.lessonGuideOpen());

  const setupTextarea = (vnode: VNode, old?: VNode) => {
    if (!current) return;
    const el = vnode.elm as HTMLTextAreaElement;
    const newKey = positionKey(current.chapterId, current.path);

    if (old?.data!.path !== newKey || (document.activeElement !== el && el.value !== ctrl.text(current))) {
      el.value = ctrl.text(current);
    }
    vnode.data!.path = newKey;

    if (ctrl.opening()) {
      requestAnimationFrame(() => el.focus());
      ctrl.opening(false);
    }
  };

  const tabButton = (tab: 'comment' | 'hint' | 'deviation', label: string, filled: boolean) =>
    h(
      'button.study__rail-tab',
      {
        key: tab,
        attrs: { type: 'button', role: 'tab', title: label },
        class: { active: activeTab === tab, filled },
        hook: bind(
          'click',
          () => {
            study?.vm.rightRailTab(tab);
            if (tab === 'comment') ctrl.opening(true);
            else
              requestAnimationFrame(() => {
                document.getElementById('lesson-field-text')?.focus();
              });
          },
          root.redraw,
        ),
      },
      [h('span.study__rail-tab-label', label), filled ? h('span.study__rail-dot') : null],
    );

  const headerTitle =
    isLessonEdit && lessonField && lessonCtx
      ? h('div.study__rail-tabs', { attrs: { role: 'tablist' } }, [
          tabButton('comment', lessonCtx.tabLabel, hasAnyComment),
          tabButton(
            lessonField,
            lessonField === 'hint' ? i18n.study.lessonHint : i18n.study.lessonWrongMoves,
            gbEdit.lessonFieldFilled(root.node, lessonField),
          ),
        ])
      : isLessonEdit && lessonCtx
        ? h('span.study__comment-rail-title.study__comment-rail-title--lesson', [
            lessonCtx.tabLabel,
            hasAnyComment ? h('span.study__rail-dot') : null,
          ])
        : h('span.study__comment-rail-title', i18n.study.commentOnMove(moveLabel));

  const header = h('div.study__comment-rail-header', [
    headerTitle,
    h('div.study__comment-rail-right', [
      !root.opts.inGame && canWrite && (study || root.idbTree.canAutoSave)
        ? h('span.study__comment-rail-status', i18n.study.autoSaves)
        : null,
      isLessonEdit && study
        ? h(
            'button.study__lesson-help',
            {
              class: { active: guideOpen },
              attrs: {
                type: 'button',
                title: i18n.study.lessonGuideTitle,
                'aria-label': i18n.study.lessonGuideTitle,
                'aria-expanded': String(guideOpen),
              },
              hook: bind(
                'click',
                () => {
                  study.vm.lessonGuideOpen(!study.vm.lessonGuideOpen());
                },
                root.redraw,
              ),
            },
            '?',
          )
        : null,
    ]),
  ]);

  const lessonActionButton =
    isLessonEdit && canWrite && lessonCtx?.action
      ? h(
          'button.button.button-empty.study__lesson-action',
          {
            key: lessonCtx.action.key,
            attrs: {
              type: 'button',
              ...(lessonCtx.action.icon ? dataIcon(lessonCtx.action.icon) : {}),
            },
            hook: bind('click', () => {
              const latest = gbEdit.lessonCommentContext(root, moveLabel).action;
              latest?.onClick();
            }),
          },
          lessonCtx.action.label,
        )
      : null;

  let body: VNode;
  if (isLessonEdit && activeTab !== 'comment' && lessonField) {
    body = h('div.study__comment-rail-body', [
      gbEdit.renderLessonField(root, lessonField, canWrite ? lessonCtx?.action : undefined),
    ]);
  } else if (canWrite && current) {
    body = h('div.study__comment-rail-body', [
      currentComments(root, false),
      h('textarea#comment-text.form-control', {
        attrs: {
          maxlength: 4000,
          placeholder: lessonCtx?.placeholder ?? i18n.study.commentThisPosition,
        },
        hook: {
          insert(vnode) {
            setupTextarea(vnode);
            const el = vnode.elm as HTMLTextAreaElement;
            el.oninput = () => ctrl.submit(el.value);
            el.onblur = ctrl.flush;
            blurOnEscape(el);
          },
          postpatch: (old, vnode) => setupTextarea(vnode, old),
          destroy: ctrl.flush,
        },
      }),
      !root.opts.inGame
        ? h('div.study__comment-rail-actions', [
            h(
              'button.button.button-empty.study__clear-comment',
              {
                attrs: {
                  type: 'button',
                  disabled: !currentBody.trim(),
                },
                hook: bind(
                  'click',
                  () => {
                    ctrl.clearBody();
                    const ta = document.getElementById('comment-text') as HTMLTextAreaElement | null;
                    if (ta) ta.value = '';
                  },
                  root.redraw,
                ),
              },
              i18n.study.clearComment,
            ),
            lessonActionButton,
            !lessonActionButton && lessonCtx?.hintNote
              ? h('span.study__lesson-cue', lessonCtx.hintNote)
              : null,
          ])
        : null,
    ]);
  } else {
    const otherComments = currentComments(root, true);
    const reason = persistence.readOnlyCommentReason();
    body = h('div.study__comment-rail-body.readonly', [
      otherComments || h('div.study__message', reason),
      otherComments && persistence.canContribute() && reason ? h('div.study__message.subtle', reason) : null,
    ]);
  }

  return h('section#panel-comments.study__comments-rail', [
    guideOpen ? gbEdit.renderLessonGuidePopover(root) : null,
    root.opts.inGame ? null : header,
    body,
  ]);
}
