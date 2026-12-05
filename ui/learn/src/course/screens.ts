import { h, type VNode } from 'snabbdom';

import { numberSpread } from 'lib/i18n';
import { licon } from 'lib/licon';
import { bind, icon, onInsert } from 'lib/view';

import { hashNavigate } from './routing';
import type { RunCtrl } from './runCtrl';
import { stageRank } from './score';

function stageDialog(key: string, dismiss: () => void, content: VNode[]) {
  return h(
    'dialog.learn__stage-dialog',
    {
      key,
      attrs: { 'aria-labelledby': 'learn-stage-title' },
      hook: {
        insert: vnode => (vnode.elm as HTMLDialogElement).showModal(),
        destroy: vnode => (vnode.elm as HTMLDialogElement).close(),
      },
      on: {
        cancel: event => {
          event.preventDefault();
          dismiss();
        },
        click: event => {
          if (event.target === event.currentTarget) dismiss();
        },
      },
    },
    h('div.learn__screen', content),
  );
}

export function stageStarting(ctrl: RunCtrl) {
  return stageDialog(`start-${ctrl.stage.id}`, ctrl.hideStartingPane, [
    h('h1#learn-stage-title', i18n.learn.stageX(ctrl.stage.id) + ': ' + ctrl.stage.title),
    h('div.round-svg', h('img', { attrs: { src: ctrl.stage.image, alt: '' } })),
    h('p', ctrl.stage.intro),
    h('div.buttons', h('button.button', { hook: bind('click', ctrl.hideStartingPane) }, i18n.learn.letsGo)),
  ]);
}

export function stageComplete(ctrl: RunCtrl) {
  const scores = ctrl.opts.storage.data.stages[ctrl.stage.storageKey]?.scores ?? [];
  const score = scores.reduce((sum, value) => sum + value, 0);
  const rank = stageRank(ctrl.stage, scores);
  const next = ctrl.course.availableStages[ctrl.course.availableStages.indexOf(ctrl.stage) + 1];
  return stageDialog(`complete-${ctrl.stage.id}`, () => hashNavigate(), [
    h(
      'div.stars',
      [3, 2, 1].map(i => h('div.star-wrap', rank <= i ? h('icon.star') : null)),
    ),
    h('h1#learn-stage-title', i18n.learn.stageXComplete(ctrl.stage.id)),
    h(
      'span.score',
      i18n.site.yourScore.asArray(
        h(
          'span',
          {
            hook: onInsert(el => numberSpread(el, 50, 3000, 0)(score)),
          },
          '0',
        ),
      ),
    ),
    h('p', ctrl.stage.complete),
    h('div.buttons', [
      next
        ? h('button.button', { hook: bind('click', () => hashNavigate(next.id)) }, [
            i18n.learn.nextX(next.title),
            icon(licon.GreaterThan)(),
          ])
        : null,
      h('button.button.button-empty', { hook: bind('click', () => hashNavigate()) }, [
        icon(licon.LessThan)(),
        i18n.learn.backToMenu,
      ]),
    ]),
  ]);
}
