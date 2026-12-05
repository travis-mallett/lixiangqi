import { h, type Hooks, type VNode } from 'snabbdom';

import { requestIdleCallbackSafe } from 'lib';
import { throttleWithFlush } from 'lib/async';
import { licon } from 'lib/licon';
import { mainlineChild } from 'lib/tree/ops';
import type { Gamebook, TreeNode } from 'lib/tree/types';
import { bind, dataIcon, type MaybeVNodes, onInsert, icon } from 'lib/view';

import type AnalyseCtrl from '@/ctrl';

export const running = (ctrl: AnalyseCtrl): boolean =>
  !!ctrl.study &&
  ctrl.study.data.chapter.gamebook &&
  !ctrl.gamebookPlay() &&
  ctrl.study.vm.gamebookOverride !== 'analyse';

export type LessonField = 'hint' | 'deviation';

export interface LessonCommentAction {
  key: string;
  label: string;
  icon?: Parameters<typeof dataIcon>[0];
  onClick: () => void;
}

export interface LessonCommentContext {
  tabLabel: string;
  placeholder: string;
  action?: LessonCommentAction;
  hintNote?: string;
}

/** Which secondary gamebook text field applies to the current node (if any). */
export function activeLessonField(ctrl: AnalyseCtrl): LessonField | undefined {
  const isMyMove = ctrl.turnColor() === ctrl.data.orientation;
  if (!ctrl.path) return isMyMove ? 'hint' : undefined;
  if (ctrl.onMainline) return isMyMove ? 'hint' : 'deviation';
  return undefined;
}

export function lessonFieldFilled(node: TreeNode, field: LessonField): boolean {
  return nodeGamebookValue(node, field).length > 0;
}

/**
 * Role-named label, dynamic placeholder, and optional direct action for the
 * active node in Interactive Lesson Edit mode (replaces the legacy tutorial cards).
 */
export function lessonCommentContext(ctrl: AnalyseCtrl, moveLabel: string): LessonCommentContext {
  const isMyMove = ctrl.turnColor() === ctrl.data.orientation;
  if (!ctrl.path) {
    if (isMyMove) {
      return {
        tabLabel: i18n.study.lessonPromptLabel,
        placeholder: i18n.study.lessonInitialComment,
      };
    }
    return {
      tabLabel: i18n.study.lessonIntroLabel,
      placeholder: i18n.study.lessonIntroduction,
      hintNote: mainlineChild(ctrl.node) ? undefined : i18n.study.lessonOpponentFirstMove,
    };
  }
  if (ctrl.onMainline) {
    if (isMyMove) {
      return {
        tabLabel: i18n.study.lessonPromptOnMove(moveLabel),
        placeholder: i18n.study.lessonNextMoveComment,
      };
    }
    return {
      tabLabel: i18n.study.lessonFeedbackOnMove(moveLabel),
      placeholder: i18n.study.lessonCorrectMoveComment,
      action: {
        key: 'add-wrong',
        label: i18n.study.lessonAddWrongMove,
        icon: licon.PlusButton,
        onClick: () => {
          ctrl.navigate.prev();
          ctrl.redraw();
        },
      },
    };
  }
  return {
    tabLabel: i18n.study.lessonWrongMoveOnMove(moveLabel),
    placeholder: i18n.study.lessonWrongMoveComment,
    action: {
      key: 'make-correct',
      label: i18n.study.lessonMakeCorrectMove,
      icon: licon.Checkmark,
      onClick: () => {
        ctrl.promote(ctrl.path, true);
        ctrl.redraw();
      },
    },
  };
}

/** Optional reference popover opened from the `?` button in Interactive Lesson Edit mode. */
export function renderLessonGuidePopover(ctrl: AnalyseCtrl): VNode {
  const study = ctrl.study!;
  const close = () => {
    study.vm.lessonGuideOpen(false);
    ctrl.redraw();
  };
  let onKey: ((e: KeyboardEvent) => void) | undefined;
  let onPointerDown: ((e: PointerEvent) => void) | undefined;

  return h(
    'div.study__lesson-popover',
    {
      attrs: { role: 'dialog', 'aria-label': i18n.study.lessonGuideTitle },
      hook: {
        insert(vnode) {
          const el = vnode.elm as HTMLElement;
          onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') close();
          };
          onPointerDown = (e: PointerEvent) => {
            const target = e.target as HTMLElement | null;
            if (!target) return;
            if (el.contains(target) || target.closest('.study__lesson-help')) return;
            close();
          };
          document.addEventListener('keydown', onKey);
          document.addEventListener('pointerdown', onPointerDown, true);
        },
        destroy() {
          if (onKey) document.removeEventListener('keydown', onKey);
          if (onPointerDown) document.removeEventListener('pointerdown', onPointerDown, true);
        },
      },
    },
    [
      h('div.study__lesson-popover-header', [
        h('strong', i18n.study.lessonGuideTitle),
        h('button.study__lesson-popover-close', {
          attrs: { type: 'button', title: i18n.site.close, ...dataIcon(licon.X) },
          hook: bind('click', close),
        }),
      ]),
      h('ul.study__lesson-popover-list', [
        h('li', i18n.study.lessonGuideMainline),
        h('li', i18n.study.lessonGuideVariations),
        h('li', i18n.study.lessonGuideHints),
      ]),
    ],
  );
}

/** Render the Hint or Deviation textarea inside the bottom-locked right-rail card. */
export function renderLessonField(
  ctrl: AnalyseCtrl,
  field: LessonField,
  action?: LessonCommentAction,
): VNode {
  const placeholder =
    field === 'hint' ? i18n.study.lessonHintPlaceholder : i18n.study.lessonExplainOtherMoves;
  const label = field === 'hint' ? i18n.study.lessonOptionalHint : i18n.study.lessonOtherWrongMoves;
  return h('div.study__lesson-field', [
    h('div.study__lesson-field-hint', label),
    h('textarea#lesson-field-text.form-control', {
      key: `${ctrl.study!.data.chapter.id}:${ctrl.path}:${field}`,
      attrs: { placeholder },
      hook: textareaHook(ctrl, field),
    }),
    action
      ? h('div.study__comment-rail-actions', [
          h(
            'button.button.button-empty.study__lesson-action',
            {
              key: action.key,
              attrs: { type: 'button', ...(action.icon ? dataIcon(action.icon) : {}) },
              hook: bind('click', () => action.onClick()),
            },
            action.label,
          ),
        ])
      : null,
  ]);
}

export function render(ctrl: AnalyseCtrl): VNode {
  const study = ctrl.study!,
    isMyMove = ctrl.turnColor() === ctrl.data.orientation,
    isCommented = (ctrl.node.comments || []).some(c => c.text.length > 2),
    hasVariation = ctrl.tree.parentNode(ctrl.path).children.length > 1;

  let content: MaybeVNodes;

  const commentHook: Hooks = bind(
    'click',
    () => {
      study.commentForm.start(study.vm.chapterId, ctrl.path, ctrl.node);
      study.vm.toolTab('comments');
      requestIdleCallbackSafe(
        () =>
          $('#comment-text').each(function (this: HTMLTextAreaElement) {
            this.focus();
          }),
        500,
      );
    },
    ctrl.redraw,
  );

  if (!ctrl.path) {
    if (isMyMove)
      content = [
        h('div.legend.todo.clickable', { hook: commentHook, class: { done: isCommented } }, [
          icon(licon.BubbleSpeech)(),
          h('p', i18n.study.lessonInitialComment),
        ]),
        renderHint(ctrl),
      ];
    else
      content = [
        h('div.legend.clickable', { hook: commentHook }, [
          icon(licon.BubbleSpeech)(),
          h('p', i18n.study.lessonIntroduction),
        ]),
        h('div.legend.todo', { class: { done: !!mainlineChild(ctrl.node) } }, [
          icon(licon.PlayTriangle)(),
          h('p', i18n.study.lessonOpponentFirstMove),
        ]),
      ];
  } else if (ctrl.onMainline) {
    if (isMyMove)
      content = [
        h('div.legend.todo.clickable', { hook: commentHook, class: { done: isCommented } }, [
          icon(licon.BubbleSpeech)(),
          h('p', i18n.study.lessonNextMoveComment),
        ]),
        renderHint(ctrl),
      ];
    else
      content = [
        h('div.legend.clickable', { hook: commentHook }, [
          icon(licon.BubbleSpeech)(),
          h('p', i18n.study.lessonCorrectMoveComment),
        ]),
        hasVariation
          ? null
          : h('div.legend.clickable', { hook: bind('click', ctrl.navigate.prev, ctrl.redraw) }, [
              icon(licon.PlayTriangle)(),
              h('p', i18n.study.lessonAddVariations),
            ]),
        renderDeviation(ctrl),
      ];
  } else
    content = [
      h('div.legend.todo.clickable', { hook: commentHook, class: { done: isCommented } }, [
        icon(licon.BubbleSpeech)(),
        h('p', i18n.study.lessonWrongMoveComment),
      ]),
      h('div.legend', [h('p', i18n.study.lessonPromoteCorrectMove)]),
    ];

  return h(
    'div.gamebook-edit',
    { hook: onInsert(() => site.asset.loadCssPath('analyse.gamebook.edit')) },
    content,
  );
}

function renderDeviation(ctrl: AnalyseCtrl): VNode {
  const field = 'deviation';
  return h('div.deviation', [
    h('div.legend.todo', { class: { done: nodeGamebookValue(ctrl.node, field).length > 2 } }, [
      icon(licon.BubbleSpeech)(),
      h('p', i18n.study.lessonOtherWrongMoves),
    ]),
    h('textarea', {
      key: `${ctrl.study!.data.chapter.id}:${ctrl.path}`,
      attrs: { placeholder: i18n.study.lessonExplainOtherMoves },
      hook: textareaHook(ctrl, field),
    }),
  ]);
}

const renderHint = (ctrl: AnalyseCtrl): VNode =>
  h('div.hint', [
    h('div.legend', [icon(licon.InfoCircle)(), h('p', i18n.study.lessonOptionalHint)]),
    h('textarea', {
      key: `${ctrl.study!.data.chapter.id}:${ctrl.path}`,
      attrs: { placeholder: i18n.study.lessonHintPlaceholder },
      hook: textareaHook(ctrl, 'hint'),
    }),
  ]);

const nodeGamebookValue = (node: TreeNode, field: 'deviation' | 'hint'): string =>
  node.gamebook?.[field] || '';

function textareaHook(ctrl: AnalyseCtrl, field: 'deviation' | 'hint'): Hooks {
  const path = ctrl.path,
    ch = ctrl.study!.data.chapter.id;
  return {
    insert(vnode: VNode) {
      const el = vnode.elm as HTMLTextAreaElement;
      let pending: Gamebook | undefined;
      const save = throttleWithFlush(500, (gamebook: Gamebook) => {
        ctrl.socket.send('setGamebook', {
          path,
          ch,
          gamebook,
        });
        if (pending === gamebook) pending = undefined;
      });
      const flush = () => {
        if (pending) save.flush(pending);
        else save.clear();
      };
      vnode.data!.flush = flush;
      vnode.data!.node = ctrl.node;
      el.value = nodeGamebookValue(ctrl.node, field);
      el.oninput = () => {
        const node = ctrl.tree.nodeAtPath(path);
        node.gamebook = node.gamebook || {};
        node.gamebook[field] = el.value.trim();
        pending = { ...node.gamebook };
        save(pending);
        ctrl.redraw?.();
      };
      el.onblur = flush;
    },
    postpatch(old: VNode, vnode: VNode) {
      vnode.data!.flush = old.data!.flush;
      vnode.data!.node = ctrl.node;
      if (old.data!.node !== ctrl.node && document.activeElement !== vnode.elm)
        (vnode.elm as HTMLTextAreaElement).value = nodeGamebookValue(ctrl.node, field);
    },
    destroy: vnode => vnode.data!.flush?.(),
  };
}
