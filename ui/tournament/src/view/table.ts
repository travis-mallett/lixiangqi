import { opposite } from '@lichess-org/chessground/util';

import { licon } from 'lib/licon';
import { pubsub } from 'lib/pubsub';
import { type VNode, bind, onInsert, hl, initMiniGames, icon } from 'lib/view';

import type TournamentController from '../ctrl';
import type { Duel, DuelPlayer, FeaturedGame } from '../interfaces';
import { teamName } from './battle';
import { player as renderPlayer } from './util';

function featuredPlayer(game: FeaturedGame, color: Color) {
  const player = game[color];
  return hl('span.mini-game__player', [
    hl('span.mini-game__user', [
      hl('strong', '#' + player.rank),
      renderPlayer(player, true, false),
      player.berserk && icon(licon.Berserk)('.berserk', { title: i18n.site.arenaBerserkLabel }),
    ]),
    game.c
      ? hl(`span.mini-game__clock.mini-game__clock--${color}`, {
          attrs: { 'data-time': game.c[color], 'data-managed': 1 },
        })
      : hl('span.mini-game__result', game.winner ? (game.winner === color ? '1' : '0') : '½'),
  ]);
}

function featured(game: FeaturedGame): VNode {
  return hl(
    `div.tour__featured.mini-game.mini-game-${game.id}.mini-game--init.is2d`,
    {
      attrs: { 'data-state': `${game.fen},${game.orientation},${game.lastMove}`, 'data-live': game.id },
      hook: onInsert(site.powertip.manualUserIn),
    },
    [
      featuredPlayer(game, opposite(game.orientation)),
      hl('a.cg-wrap', { attrs: { href: `/${game.id}/${game.orientation}` } }),
      featuredPlayer(game, game.orientation),
    ],
  );
}

const duelPlayerMeta = (p: DuelPlayer) => [
  hl('em.rank', '#' + p.k),
  p.t && hl('em.utitle', p.t),
  hl('em.rank-title', p.c),
];

function renderDuel(ctrl: TournamentController) {
  const battle = ctrl.data.teamBattle,
    duelTeams = ctrl.data.duelTeams;
  return (d: Duel) =>
    hl('a.glpt.force-ltr', { key: d.id, attrs: { href: '/' + d.id } }, [
      battle &&
        duelTeams &&
        hl(
          'line.t',
          d.p.map(p => {
            const teamId = duelTeams[p.n.toLowerCase()];
            return teamId && teamName(battle, teamId);
          }),
        ),
      hl('line.a', [hl('strong', d.p[0].n), hl('span', duelPlayerMeta(d.p[1]).reverse())]),
      hl('line.b', [hl('span', duelPlayerMeta(d.p[0])), hl('strong', d.p[1].n)]),
    ]);
}

const initMiniGame = (node: VNode) => {
  const element = node.elm as HTMLElement;
  initMiniGames(element);
  if (element.querySelector('[data-three-kingdoms-position]')) {
    void site.asset.loadEsm('threeKingdoms.mini').then(() => pubsub.emit('content-loaded', element));
  }
};

export default function (ctrl: TournamentController): VNode {
  return hl('div.tour__table', { hook: { insert: initMiniGame, postpatch: initMiniGame } }, [
    ctrl.data.featured && featured(ctrl.data.featured),
    ctrl.data.kingdomsGames &&
      hl('section.tour__duels', [
        hl('h2', i18n.site.topGames),
        ...ctrl.data.kingdomsGames.map(game =>
          hl(
            'a.tour__kingdoms-game',
            {
              key: game.id,
              attrs: { href: `/three-kingdoms/game/${game.id}` },
            },
            [
              hl('div.three-kingdoms__mini', { attrs: { 'data-three-kingdoms-position': game.position } }),
              hl('span', game.players.map(p => p.name).join(' · ')),
            ],
          ),
        ),
      ]),
    ctrl.data.duels.length > 0 &&
      hl(
        'section.tour__duels',
        { hook: bind('click', _ => !ctrl.disableClicks) },
        [hl('h2', i18n.site.topGames)].concat(ctrl.data.duels.map(renderDuel(ctrl))),
      ),
  ]);
}
