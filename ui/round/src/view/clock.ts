import {
  aborted,
  berserkableBy,
  bothPlayersHavePlayed,
  finished,
  playable,
  type TopOrBottom,
  type TournamentRanks,
} from 'lib/game';
import { armyOfSeat, type Army } from 'lib/game/banqi';
import { renderClock } from 'lib/game/clock/clockView';
import { janggiPointsFromFen } from 'lib/game/janggi';
import { renderJanggiPoints } from 'lib/game/view/material';
import { licon } from 'lib/licon';
import { type LooseVNode, hl, bind, dataIcon } from 'lib/view';

import renderCorresClock from '../corresClock/corresClockView';
import type RoundController from '../ctrl';
import { moretime } from './button';

export const anyClockView = (ctrl: RoundController, position: TopOrBottom): LooseVNode => {
  const player = ctrl.playerAt(position);
  if (ctrl.clock) return renderClock(ctrl.clock, player.color, position, onTheSide(ctrl));
  else if (
    ctrl.data.correspondence &&
    (ctrl.data.game.turns > 1 || (ctrl.data.janggiSetup && playable(ctrl.data)))
  )
    return renderCorresClock(ctrl.corresClock!, player.color, position);
  else return whosTurn(ctrl, player.color, position);
};

const onTheSide = (round: RoundController) => (color: Color, position: TopOrBottom) => {
  const isPlayer = !round.data.player.spectator && round.data.player.color === color;
  const ranks = round.data.tournament?.ranks || round.data.swiss?.ranks;
  return [
    renderBerserk(round, color, position) || (isPlayer ? goBerserk(round, color) : moretime(round)),
    clockSide(round, color, position, ranks),
  ];
};

export function banqiPlayerArmy(ctrl: RoundController): Army | undefined {
  const d = ctrl.data;
  if (d.game.variant.key !== 'banqi' || d.player.spectator) return undefined;
  const fen = d.steps[d.steps.length - 1]?.fen;
  if (!fen || fen.split(' ')[3] === '-') return undefined;
  const seat: Army = d.player.color === 'white' ? 'red' : 'black';
  return armyOfSeat(fen, seat);
}

const hasActiveClock = (ctrl: RoundController): boolean =>
  !!ctrl.clock || (!!ctrl.data.correspondence && ctrl.data.game.turns > 1);

function renderBanqiArmyIndicator(army: Army, isMyTurn: boolean) {
  const pieceColor = army === 'red' ? 'white' : 'black';
  const sideLabel = army === 'red' ? i18n.site.youPlayTheWhitePieces : i18n.site.youPlayTheBlackPieces;
  return hl('div.rclock-banqi-army__inner', [
    hl(`piece.k-piece.${pieceColor}.rclock-banqi-army__piece`, { attrs: { 'aria-hidden': 'true' } }),
    hl('div.rclock-banqi-army__text', [
      hl('span.rclock-banqi-army__side', sideLabel),
      isMyTurn && hl('strong.rclock-banqi-army__turn', i18n.site.yourTurn),
    ]),
  ]);
}

export const banqiTimedArmyView = (ctrl: RoundController): LooseVNode => {
  const d = ctrl.data;
  if (finished(d) || aborted(d) || !hasActiveClock(ctrl)) return undefined;
  const army = banqiPlayerArmy(ctrl);
  if (!army) return undefined;
  const position: TopOrBottom = ctrl.flip ? 'top' : 'bottom';
  return hl(
    `div.material-${position}.rclock-banqi-army.rclock-banqi-army--timed`,
    renderBanqiArmyIndicator(army, d.game.player === d.player.color),
  );
};

export const janggiPointsView = (ctrl: RoundController, position: TopOrBottom): LooseVNode => {
  const d = ctrl.data;
  if (d.game.variant.key !== 'janggi') return undefined;
  const fen = ctrl.stepAt(ctrl.ply)?.fen ?? d.steps[d.steps.length - 1]?.fen;
  const player = ctrl.playerAt(position);
  const side: 'cho' | 'han' = player.color === 'white' ? 'cho' : 'han';
  const points = janggiPointsFromFen(fen)[side];
  return renderJanggiPoints(position, side, points);
};

function whosTurn(ctrl: RoundController, color: Color, position: TopOrBottom) {
  const d = ctrl.data;
  if (finished(d) || aborted(d) || d.janggiSetup) return;
  const isPlayerSlot = !d.player.spectator && color === d.player.color;
  const banqiArmy = isPlayerSlot ? banqiPlayerArmy(ctrl) : undefined;
  if (banqiArmy) {
    return hl(
      `div.rclock.rclock-turn.rclock-${position}.rclock-banqi-army`,
      renderBanqiArmyIndicator(banqiArmy, d.game.player === color),
    );
  }
  return hl(
    'div.rclock.rclock-turn.rclock-' + position,
    d.game.player === color &&
      hl(
        'div.rclock-turn__text',
        d.player.spectator
          ? d.game.variant.key === 'janggi'
            ? i18n.site[d.game.player === 'white' ? 'janggiChoPlays' : 'janggiHanPlays']
            : i18n.site[d.game.player === 'white' ? 'whitePlays' : 'blackPlays']
          : i18n.site[d.game.player === d.player.color ? 'yourTurn' : 'waitingForOpponent'],
      ),
  );
}

const showBerserk = (ctrl: RoundController, color: Color): boolean =>
  ctrl.hasGoneBerserk(color) && !bothPlayersHavePlayed(ctrl.data) && playable(ctrl.data);

const renderBerserk = (ctrl: RoundController, color: Color, position: TopOrBottom) =>
  showBerserk(ctrl, color) ? hl('div.berserked.' + position, { attrs: dataIcon(licon.Berserk) }) : null;

const goBerserk = (ctrl: RoundController, color: Color) =>
  berserkableBy(ctrl.data) &&
  !ctrl.hasGoneBerserk(color) &&
  hl('button.fbt.go-berserk', {
    attrs: { title: 'GO BERSERK! Half the time, no increment, bonus point', ...dataIcon(licon.Berserk) },
    hook: bind('click', ctrl.goBerserk),
  });

const clockSide = (
  ctrl: RoundController,
  color: Color,
  position: TopOrBottom,
  ranks: TournamentRanks | undefined,
) =>
  ranks &&
  !showBerserk(ctrl, color) &&
  hl('div.tour-rank.' + position, { attrs: { title: 'Current tournament rank' } }, '#' + ranks[color]);
