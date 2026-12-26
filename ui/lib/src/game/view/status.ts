import type { GameData, StatusName } from '@/game';

import { adjudicationText } from '../adjudication';

export interface StatusData {
  winner?: Color;
  status: StatusName;
  abortedBy?: Color;
  ply: Ply;
  termination?: string | null;
  drawOffers?: number[];
}

export function gameWinnerText(variant: string, first: boolean): string {
  if (variant === 'janggi') return i18n.site.banqiWinner(first ? i18n.site.janggiCho : i18n.site.janggiHan);
  if (variant === 'banqi')
    return i18n.site.banqiWinner(first ? i18n.site.banqiFirstSeat : i18n.site.banqiSecondSeat);
  return first ? i18n.site.redIsVictorious : i18n.site.blackIsVictorious;
}

export default function status(d: GameData): string {
  const janggi = d.game.variant?.key === 'janggi';
  if ((janggi || d.game.variant?.key === 'banqi') && d.game.status.name !== 'started') {
    const end =
      adjudicationText(d.game.termination) ??
      (
        {
          mate: i18n.site.checkmate,
          resign:
            janggi && d.game.winner
              ? i18n.site.sideResigned(d.game.winner === 'white' ? i18n.site.janggiHan : i18n.site.janggiCho)
              : i18n.site.banqiResignation,
          outoftime: i18n.site.banqiTimeout,
          timeout: i18n.site.banqiTimeout,
          aborted: i18n.site.gameAborted,
          draw: i18n.site.drawByMutualAgreement,
        } as Partial<Record<StatusName, string>>
      )[d.game.status.name] ??
      i18n.site.gameOver;
    return d.game.winner ? end + ' · ' + gameWinnerText(d.game.variant.key, d.game.winner === 'white') : end;
  }
  return statusOf({
    winner: d.game.winner,
    status: d.game.status.name,
    abortedBy: d.game.abortedBy,
    ply: d.game.turns,
    termination: d.game.termination,
    drawOffers: d.game.drawOffers,
  });
}
export function statusOf(d: StatusData): string {
  const winnerSuffix = d.winner
    ? ' • ' + i18n.site[d.winner === 'white' ? 'whiteIsVictorious' : 'blackIsVictorious']
    : '';
  const adjudication = adjudicationText(d.termination);
  if (adjudication) return adjudication + winnerSuffix;
  switch (d.status) {
    case 'started':
      return i18n.site.playingRightNow;
    case 'aborted':
      const abortReasonText = d.abortedBy
        ? i18n.site[d.abortedBy === 'white' ? 'whiteAborted' : 'blackAborted']
        : d.ply % 2 === 0
          ? i18n.site.whiteDidntMove
          : i18n.site.blackDidntMove;
      return `${abortReasonText}${winnerSuffix}`;
    case 'mate':
      return i18n.site.checkmate + winnerSuffix;
    case 'resign':
      return i18n.site[d.winner === 'white' ? 'blackResigned' : 'whiteResigned'] + winnerSuffix;
    case 'stalemate':
      return i18n.site.stalemate + winnerSuffix;
    case 'timeout':
      switch (d.winner) {
        case 'white':
          return i18n.site.blackLeftTheGame + winnerSuffix;
        case 'black':
          return i18n.site.whiteLeftTheGame + winnerSuffix;
        default:
          return `${d.ply % 2 === 0 ? i18n.site.whiteLeftTheGame : i18n.site.blackLeftTheGame} • ${i18n.site.draw}`;
      }
    case 'draw': {
      if (d.drawOffers?.some(turn => turn >= d.ply)) return i18n.site.drawByMutualAgreement;
      return i18n.site.draw;
    }
    case 'insufficientMaterialClaim':
      return `${i18n.site.drawClaimed} • ${i18n.site.insufficientMaterial}`;
    case 'outoftime':
      return `${d.ply % 2 === 0 ? i18n.site.whiteTimeOut : i18n.site.blackTimeOut}${
        winnerSuffix || ` • ${i18n.site.draw}`
      }`;
    case 'noStart':
      return (d.winner === 'white' ? i18n.site.blackDidntMove : i18n.site.whiteDidntMove) + winnerSuffix;
    case 'cheat':
      return i18n.site.cheatDetected + winnerSuffix;
    case 'variantEnd':
      return i18n.site.variantEnding + winnerSuffix;
    case 'unknownFinish':
      return d.winner
        ? i18n.site[d.winner === 'white' ? 'whiteIsVictorious' : 'blackIsVictorious']
        : i18n.site.finished;
    default:
      return d.status + winnerSuffix;
  }
}
