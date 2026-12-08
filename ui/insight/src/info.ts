import { h } from 'snabbdom';

import { numberFormat } from 'lib/i18n';
import { onInsert, spinnerHtml } from 'lib/view';
import { userLink } from 'lib/view/userLink';

import type Ctrl from './ctrl';
import { registerFormHandler } from './insight.refresh';

const shareStates = ['nobody', 'friends only', 'everybody'];

export function tutor() {
  return h(
    'a.tutor-link',
    {
      attrs: { href: '/tutor' },
    },
    [
      h('img', {
        attrs: { src: site.asset.flairSrc('nature.octopus-howard') },
      }),
      h('span', [h('strong', i18n.insight.tryOutTutor), h('em', i18n.insight.compareToYourPeers)]),
    ],
  );
}

export function info(ctrl: Ctrl) {
  const shareText = 'Shared with ' + shareStates[ctrl.user.shareId] + '.';
  return h('div.info.box', [
    h('div.top', userLink(ctrl.user)),
    h('div.content', [
      h('p', ['Insights over ', h('strong', numberFormat(ctrl.user.nbGames)), ' rated games.']),
      h(
        'p.share',
        ctrl.own
          ? h(
              'a',
              {
                attrs: {
                  href: '/account/preferences/privacy#shareYourInsightsData',
                  target: '_blank',
                },
              },
              shareText,
            )
          : shareText,
      ),
    ]),
    h(
      'div.refresh',
      ctrl.env.user.stale
        ? h('div.insight-stale', [
            h('p', i18n.insight.newGamesToLearnFrom),
            h(
              'form.insight-refresh',
              {
                attrs: {
                  action: `/insights/refresh/${ctrl.env.user.id}`,
                  method: 'post',
                },
                hook: onInsert(registerFormHandler),
              },
              [
                h('button.button.button-thin', i18n.insight.updateInsights),
                h(
                  'div.crunching.none',
                  {
                    hook: onInsert(el => el.insertAdjacentHTML('afterbegin', spinnerHtml())),
                  },
                  [h('br'), h('p', h('strong', i18n.insight.insightCrunchingData))],
                ),
              ],
            ),
          ])
        : null,
    ),
  ]);
}
