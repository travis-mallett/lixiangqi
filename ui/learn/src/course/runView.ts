import { h, type VNode, type VNodeData } from 'snabbdom';

import { xiangqiPosition } from 'lib/board';
import { bind } from 'lib/view';

import courseBoard from './board';
import type { CourseCtrl } from './ctrl';
import { mapSideView } from './mapSideView';
import { makeStars, progressView } from './progressView';
import { levelRank } from './score';
import { stageComplete, stageStarting } from './screens';
import { courseToolsView } from './toolsView';

export function readingAction(action: () => void, follow: boolean, ready = true): VNodeData {
  return {
    attrs: ready ? {} : { 'aria-disabled': 'true' },
    on: { click: action },
    hook: {
      insert: vnode => {
        if (follow) (vnode.elm as HTMLElement).focus();
      },
      postpatch: (previous, vnode) => {
        if (!ready || !previous.data?.attrs?.['aria-disabled']) return;
        // Validation inserts the board above the focused button on narrow screens.
        // Wait for the board's insert hook without taking focus back from a reader.
        const button = vnode.elm as HTMLElement;
        requestAnimationFrame(() => {
          if (button === document.activeElement) button.scrollIntoView({ block: 'nearest' });
        });
      },
    },
  };
}

export const runView = (ctrl: CourseCtrl): VNode => {
  const run = ctrl.runCtrl;
  const { course, stage, level, currentStep } = run;
  const { labels } = course;
  // Follow a keyboard reader across the intro, acknowledgement and result.
  // Pointer navigation and direct links should leave the board in view.
  const followReading =
    run.isReadingLevel && !!document.activeElement?.matches('.learn--run button:focus-visible');
  const position = run.validation === 'ready' && run.fen ? xiangqiPosition(run.fen) : undefined;
  const choices =
    currentStep?.kind === 'choice'
      ? h(
          'div.lesson-choices',
          currentStep.choices.map((choice, index) =>
            h(
              'button.button.button-empty.lesson-choice',
              { attrs: { type: 'button' }, hook: bind('click', () => run.onChoice(index)) },
              choice,
            ),
          ),
        )
      : null;

  const goal = h('div.goal', { attrs: { 'aria-live': 'polite' } }, [
    h('h3', level.title),
    h('p', run.currentGoal),
    h('p.explanation', level.explanation),
    level.notation ? h('code.notation', level.notation) : null,
    level.culture ? h('blockquote', [h('strong', labels.cultureHeading), h('p', level.culture)]) : null,
    choices,
    run.isPractice
      ? h('div.lesson-practice', [
          run.hintRevealed ? h('p.lesson-hint', currentStep!.hint) : null,
          !run.hintRevealed
            ? h(
                'button.button.button-empty',
                { key: 'hint', hook: bind('click', run.showHint) },
                labels.hints!.showHint,
              )
            : !run.answerRevealed && currentStep?.kind !== 'choice'
              ? h(
                  'button.button.button-empty',
                  { key: 'answer', hook: bind('click', run.showAnswer) },
                  labels.hints!.showAnswer,
                )
              : null,
        ])
      : currentStep?.kind === 'reading' && !run.starting
        ? h(
            'button.button',
            readingAction(run.completeReading, followReading, run.validation === 'ready'),
            labels.iUnderstand,
          )
        : null,
  ]);

  return h(
    'div.learn.learn--run',
    {
      attrs: { 'data-course': course.id },
      class: { starting: run.starting, completed: run.completed },
    },
    [
      h('div.learn__main', [
        run.starting ? stageStarting(run) : null,
        run.stageFinished ? stageComplete(run) : null,
        run.validation === 'ready'
          ? courseBoard(run)
          : h(
              `section.lesson-validation-state.${run.validation}`,
              { attrs: { 'aria-live': 'polite' } },
              run.validation === 'loading'
                ? [h('strong', labels.validatingHeading)]
                : [
                    h('strong', labels.validationRejectedHeading),
                    h('p', run.validationError),
                    h('button.button', { hook: bind('click', run.retryValidation) }, labels.checkAgain),
                  ],
            ),
      ]),
      h('div.learn__metadata', [
        h('div.learn__side', mapSideView(ctrl)),
        h('aside.learn__table', [
          h('div.wrap', [
            h(
              'div.title',
              {
                class: {
                  done: run.stageCompleted(),
                  ongoing: stage.levels.some(level => !!run.score(level)),
                },
              },
              [
                h('img', { attrs: { src: stage.image, alt: '' } }),
                h('div.text', [h('h2', stage.title), h('p.subtitle', stage.subtitle)]),
              ],
            ),
            run.failed
              ? h('div.result.failed', { attrs: { role: 'status' } }, [
                  h('h2', i18n.learn.puzzleFailed),
                  h('p.result-detail', run.failureMessage),
                  h('button', { hook: bind('click', run.restart) }, i18n.learn.retry),
                ])
              : run.completed
                ? h(
                    'div.result.completed',
                    { attrs: { role: 'status' }, class: { next: !!level.success || run.isReadingLevel } },
                    [
                      h('h2', run.completionText),
                      makeStars(levelRank(run.earnedScore)),
                      level.success ? h('p.result-detail', level.success) : null,
                      h('button', readingAction(run.next, followReading), i18n.learn.next),
                    ],
                  )
                : goal,
            progressView(run),
          ]),
          courseToolsView(run, position),
        ]),
      ]),
    ],
  );
};
