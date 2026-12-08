import { defined } from 'lib';
import { aiLevelName, type Player, type TopOrBottom } from 'lib/game';
import { licon } from 'lib/licon';
import { wsAverageLag } from 'lib/socket';
import { dataIcon, hl, type VNode } from 'lib/view';
import { userLink } from 'lib/view/userLink';

import type RoundController from '../ctrl';

export function userHtml(ctrl: RoundController, player: Player, position: TopOrBottom): VNode {
  const d = ctrl.data,
    user = player.user,
    rank = player.rank || user?.rank || user?.perfs?.xiangqi?.rank,
    showSignals = defined(d.opponentSignal) && defined(user?.id) && ctrl.isPlaying(),
    signal = showSignals
      ? user.id === d.opponent.user?.id
        ? d.opponentSignal
        : user.id === d.player.user?.id
          ? myWsLagAsSignal()
          : undefined
      : undefined;

  if (user) {
    const connecting = !player.onGame && ctrl.firstSeconds && user.online;
    return hl(
      `div.ruser-${position}.ruser.user-link`,
      {
        class: {
          online: player.onGame,
          offline: !player.onGame,
          long: user.username.length > 16,
          connecting,
        },
      },
      [
        hl('icon.line', {
          class: user.patron
            ? {
                patron: true,
                ...(user.patronColor ? { [`paco${user.patronColor}`]: true } : {}),
              }
            : {},
          attrs: {
            title: connecting
              ? i18n.site.roundConnectingToGame
              : player.onGame
                ? i18n.site.roundJoinedGame
                : i18n.site.roundLeftGame,
          },
        }),
        userLink({
          name: user.username,
          ...user,
          // The round layout renders the rank in its dedicated rank element below.
          rank: undefined,
          attrs: { 'data-pt-pos': 's', ...(ctrl.isPlaying() ? { target: '_blank' } : {}) },
          online: false,
          line: false,
        }),
        !!signal && signalBars(signal),
        !!rank && hl('rank', rank),
        player.engine &&
          hl('span', {
            attrs: { ...dataIcon(licon.CautionCircle), title: i18n.site.thisAccountViolatedTos },
          }),
      ],
    );
  }
  const connecting = !player.onGame && ctrl.firstSeconds;
  return hl(
    `div.ruser-${position}.ruser.user-link`,
    { class: { online: player.onGame, offline: !player.onGame, connecting } },
    [
      hl('icon.line', {
        attrs: {
          title: connecting
            ? i18n.site.roundConnectingToGame
            : player.onGame
              ? i18n.site.roundJoinedGame
              : i18n.site.roundLeftGame,
        },
      }),
      hl('name', player.name || i18n.site.anonymous),
    ],
  );
}

const signalBars = (signal: number) => {
  const bars: VNode[] = [];
  for (let i = 1; i <= 4; i++) bars.push(hl(i <= signal ? 'icon' : 'icon.off'));
  return hl('signal.q' + signal, bars);
};

const myWsLagAsSignal = () => {
  const ping = wsAverageLag();
  return !ping ? 0 : ping < 150 ? 4 : ping < 300 ? 3 : ping < 500 ? 2 : 1;
};

export const userTxt = (player: Player, variant?: string): string =>
  player.user
    ? (player.user.title ? player.user.title + ' ' : '') + player.user.username
    : player.ai
      ? aiLevelName(player.ai, variant)
      : i18n.site.anonymous;
