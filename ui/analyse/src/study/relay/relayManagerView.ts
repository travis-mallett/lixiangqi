import { memoize } from 'lib';
import { licon } from 'lib/licon';
import { hl, bind, onInsert, dataIcon, type MaybeVNode } from 'lib/view';

import type StudyCtrl from '../studyCtrl';
import { studySideNodes } from '../studyView';
import { broadcasterDeepLink } from './deepLink';
import type { LogEvent } from './interfaces';
import type RelayCtrl from './relayCtrl';

export default function (ctrl: RelayCtrl, study: StudyCtrl): MaybeVNode {
  const contributor = study.members.canContribute(),
    sync = ctrl.data.sync;
  return contributor || study.data.admin
    ? hl('div.relay-admin__container', [
        contributor &&
          hl('div.relay-admin', { hook: onInsert(_ => site.asset.loadCssPath('analyse.relay-admin')) }, [
            hl('h2', [
              hl('span.text', { attrs: dataIcon(licon.RadioTower) }, i18n.broadcast.broadcastManagerHeading),
              hl('a', {
                attrs: { href: `/broadcast/round/${study.data.id}/edit`, 'data-icon': licon.Gear },
              }),
            ]),
            sync?.url || sync?.ids || sync?.urls || sync?.users
              ? (sync.ongoing ? stateOn : stateOff)(ctrl)
              : statePush(ctrl),
            renderLog(ctrl),
          ]),
        (contributor || study.data.admin) && studySideNodes(study, false),
      ])
    : undefined;
}

const logSuccess = (e: LogEvent) =>
  e.moves
    ? i18n.broadcast.broadcastManagerNewMoves.asArray(e.moves, hl('strong', e.moves))
    : [i18n.broadcast.broadcastManagerNothingNew];

function renderLog(ctrl: RelayCtrl) {
  const url = ctrl.data.sync?.url;
  const logLines = (ctrl.data.sync?.log || [])
    .slice(0)
    .reverse()
    .map(e => {
      const err =
        e.error && hl('a', url ? { attrs: { href: url, target: '_blank', rel: 'nofollow' } } : {}, e.error);
      return hl(
        'div' + (err ? '.err' : ''),
        { key: e.at, attrs: dataIcon(err ? licon.CautionCircle : licon.Checkmark) },
        [hl('div', [err ? [err] : logSuccess(e), hl('time', dateFormatter()(new Date(e.at)))])],
      );
    });
  if (ctrl.loading())
    logLines.unshift(hl('div.load', [hl('icon.ddloader'), i18n.broadcast.broadcastManagerPolling]));
  return hl('div.log', logLines);
}

function stateOn(ctrl: RelayCtrl) {
  const sync = ctrl.data.sync;
  return hl(
    'button.state.on.clickable',
    { hook: bind('click', _ => ctrl.setSync(false)), attrs: dataIcon(licon.ChasingArrows) },
    [
      hl('span', [
        i18n.broadcast.broadcastConnected + ' ',
        sync && [
          !!sync.delay && i18n.broadcast.broadcastDelay(sync.delay) + ' ',
          (sync.url || sync.ids || sync.users || sync.urls) &&
            i18n.broadcast.broadcastTarget.asArray<string | MaybeVNode>(
              hl('br'),
              sync.url
                ? i18n.broadcast.broadcastManagerSingleUrl
                : sync.ids
                  ? i18n.broadcast.broadcastGameCount(sync.ids.length)
                  : sync.users
                    ? sync.users.length > 4
                      ? i18n.broadcast.broadcastUserCount(sync.users.length)
                      : sync.users.join(' ')
                    : i18n.broadcast.broadcastSourceCount(sync.urls!.length),
            ),
          !!sync.filter && ' ' + i18n.broadcast.broadcastRoundFilter(sync.filter),
          !!sync.slices && ' ' + i18n.broadcast.broadcastSliceFilter(sync.slices),
        ],
      ]),
    ],
  );
}

const stateOff = (ctrl: RelayCtrl) =>
  hl(
    'button.state.off.clickable',
    { hook: bind('click', _ => ctrl.setSync(true)), attrs: dataIcon(licon.PlayTriangle) },
    [hl('span.fat', i18n.broadcast.broadcastManagerConnect)],
  );

const statePush = (ctrl: RelayCtrl) =>
  hl('div.state.push', { attrs: dataIcon(licon.UploadCloud) }, [
    hl('span', [
      ...i18n.broadcast.broadcastListeningTo.asArray(
        hl('a', { attrs: { href: '/broadcast/app' } }, i18n.broadcast.broadcastAppName),
      ),
      hl('br'),
      hl('small', [
        hl(
          'a',
          { attrs: { href: broadcasterDeepLink(ctrl.round.url) } },
          i18n.broadcast.broadcastOpenRoundInApp,
        ),
      ]),
    ]),
  ]);

const dateFormatter = memoize(
  () =>
    new Intl.DateTimeFormat(site.displayLocale, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }).format,
);
