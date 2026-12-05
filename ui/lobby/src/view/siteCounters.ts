import { numberFormat } from 'lib/i18n';
import { hl } from 'lib/view';

import type LobbyController from '@/ctrl';

export default function siteCounters(ctrl: LobbyController) {
  const { members, rounds } = ctrl.data.counters;
  const stats = ctrl.data.stats;
  const counter = (
    value: number,
    label: I18nPlural,
    options: {
      href?: string;
      online?: boolean;
      wide?: boolean;
    } = {},
  ) => {
    const selector = `${options.href ? 'a' : 'span'}.lobby__site-counter${options.online ? '.lobby__site-counter--online' : ''}${options.wide ? '.lobby__site-counter--wide' : ''}`;
    return hl(
      selector,
      {
        attrs: options.href ? { href: options.href } : {},
      },
      label
        .asArray(value, hl('strong', {}, numberFormat(value)))
        .flatMap(part =>
          typeof part === 'string' ? (part.trim() ? [hl('span.lobby__label-en', part.trim())] : []) : [part],
        ),
    );
  };

  return hl('div.lobby__site-counters', [
    counter(members, i18n.site.nbPlayersOnline, {
      href: '/player',
      online: true,
    }),
    counter(rounds, i18n.site.nbGamesInPlay, {
      href: '/games',
    }),
    ...(stats
      ? [
          counter(stats.gamesPlayedToday, i18n.site.nbGamesPlayedToday),
          counter(stats.registeredUsers, i18n.site.nbRegisteredUsers),
          counter(stats.gamesPlayedAllTime, i18n.site.nbGamesPlayedAllTime, { wide: true }),
        ]
      : []),
  ]);
}
