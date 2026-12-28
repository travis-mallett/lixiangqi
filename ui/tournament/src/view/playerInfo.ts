import { status } from 'lib/game';
import { licon } from 'lib/licon';
import {
  spinnerVdom as spinner,
  type VNode,
  activateRow,
  bind,
  bindNonPassive,
  dataIcon,
  hl,
} from 'lib/view';
import { fullName } from 'lib/view/userLink';
import { numberRow } from 'lib/view/util';

import type TournamentController from '../ctrl';
import type { Player } from '../interfaces';
import { teamName } from './battle';
import { player as renderPlayer } from './util';

const playerTitle = (player: Player, tourId: string) =>
  hl('h2', [
    player.rank
      ? hl('a.rank', { attrs: { href: `/tournament/${tourId}?player=${player.id}` } }, `${player.rank}. `)
      : '',
    renderPlayer(player, true, false),
  ]);

function setup(vnode: VNode) {
  const el = vnode.elm as HTMLElement,
    p = site.powertip;
  p.manualUserIn(el);
  p.manualGameIn(el);
}

export default function (ctrl: TournamentController): VNode {
  const data = ctrl.playerInfo.data;
  const tag = 'div.tour__player-info.tour__actor-info';
  if (!data || data.player.id !== ctrl.playerInfo.id)
    return hl(tag, [hl('div.stats', [playerTitle(ctrl.playerInfo.player!, ctrl.data.id), spinner()])]);
  const nb = data.player.nb,
    pairingsLen = data.pairings.length;
  return hl(tag, { hook: { insert: setup, postpatch: (_, vnode) => setup(vnode) } }, [
    hl('button.close', {
      attrs: dataIcon(licon.X),
      hook: bind('click', () => ctrl.showPlayerInfo(data.player), ctrl.redraw),
    }),
    hl('div.stats', [
      playerTitle(data.player, ctrl.data.id),
      data.player.team &&
        hl(
          'button.team',
          {
            key: data.player.team,
            attrs: { type: 'button' },
            hook: bind('click', () => ctrl.showTeamInfo(data.player.team!), ctrl.redraw),
          },
          [teamName(ctrl.data.teamBattle!, data.player.team)],
        ),
      hl('table', [
        numberRow(i18n.site.gamesPlayed, nb.game),
        nb.game > 0 && [
          numberRow(i18n.site.winRate, [nb.win, nb.game], 'percent'),
          ctrl.data.berserkable && numberRow(i18n.arena.berserkRate, [nb.berserk, nb.game], 'percent'),
        ],
      ]),
    ]),
    hl('div', [
      data.kingdomsPairings &&
        hl(
          'table.pairings.sublist',
          data.kingdomsPairings.map(game =>
            hl('tr', { key: game.id }, [
              hl(
                'td',
                hl(
                  'a',
                  { attrs: { href: `/three-kingdoms/game/${game.id}` } },
                  game.players
                    .filter(p => p.id !== data.player.id)
                    .map(p => p.name)
                    .join(' · '),
                ),
              ),
              hl('td.result', game.finished ? String(game.score ?? '—') : '*'),
            ]),
          ),
        ),
      hl(
        'table.pairings.sublist',
        {
          hook: bind('click', e => {
            const href = (e.target as HTMLElement).closest('tr[data-href]')?.getAttribute('data-href');
            if (href) window.open(href, '_blank', 'noopener');
          }),
        },
        data.pairings.map((p, i) => {
          const score = p.status < status.mate ? '*' : p.score;
          const streak = p.win == null ? p.score === 2 : p.win ? p.score > 3 : false;
          const cls = p.win == null ? '' : streak ? 'streak' : !p.win ? 'loss' : 'win';
          return hl(
            'tr.glpt.' + cls,
            {
              key: p.id,
              attrs: { 'data-href': '/' + p.id + '/' + p.color, role: 'link', tabindex: 0 },
              hook: {
                ...bindNonPassive('keydown', activateRow),
                destroy: vnode => $.powerTip.destroy(vnode.elm),
              },
            },
            [
              hl('th', Math.max(nb.game, pairingsLen) - i),
              hl('td', fullName(p.op)),
              hl('td.rank-title', p.op.rankTitle || ''),
              berserkTd(!!p.op.berserk),
              hl('td.is.color-icon.' + p.color),
              hl('td.result', score),
              berserkTd(p.berserk),
            ],
          );
        }),
      ),
    ]),
  ]);
}

const berserkTd = (b: boolean) =>
  b
    ? hl('td.berserk', { attrs: { ...dataIcon(licon.Berserk), title: i18n.site.arenaBerserkLabel } })
    : hl('td.berserk');
