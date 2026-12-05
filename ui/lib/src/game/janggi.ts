import type { BoardPosition } from '@lixiangqi/board';

export const JANGGI_START_FEN =
  'rnba1abnr/4k4/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/4K4/RNBA1ABNR w janggi - 0 1';

/** Official KJA / PyChess / Fairy-Stockfish Janggi material point values. */
export const janggiPiecePoints: Readonly<Record<string, number>> = {
  r: 13,
  c: 7,
  n: 5,
  b: 3,
  a: 3,
  p: 2,
};

/** Compensation (deom) awarded to Han (red, second player) to offset Cho's first-move advantage. */
export const JANGGI_HAN_DEOM = 1.5;

export interface JanggiPoints {
  /** Cho (blue, first player, uppercase FEN / internal 'white' / 'red'). */
  cho: number;
  /** Han (red, second player, lowercase FEN / internal 'black'), including 1.5 deom. */
  han: number;
}

/** Calculate tournament Janggi material points for both sides from a FEN string. */
export function janggiPointsFromFen(fen: string | undefined): JanggiPoints {
  let cho = 0;
  let han = JANGGI_HAN_DEOM;
  if (!fen) return { cho, han };
  const placement = fen.trim().split(/\s+/, 1)[0];
  for (let i = 0; i < placement.length; i++) {
    const ch = placement[i];
    const lower = ch.toLowerCase();
    const value = janggiPiecePoints[lower];
    if (!value) continue;
    if (ch === lower) han += value;
    else cho += value;
  }
  return { cho, han };
}

export const formatJanggiPoints = (points: number): string => String(points);

export function janggiPremoveTargets(position: BoardPosition, from: string): string[] {
  const piece = position.pieces.get(from);
  if (piece?.face !== 'up') return [];
  const x = from.charCodeAt(0) - 97,
    y = Number(from.slice(1)),
    blue = piece.participant === 'red';
  const targets: string[] = [];
  for (let f = 0; f < 9; f++)
    for (let r = 1; r <= 10; r++) {
      const dx = Math.abs(f - x),
        dy = Math.abs(r - y);
      if (!dx && !dy) continue;
      const center = y <= 3 ? 2 : 9;
      const palace =
        Math.abs(x - 4) <= 1 &&
        Math.abs(f - 4) <= 1 &&
        Math.abs(y - center) <= 1 &&
        Math.abs(r - center) <= 1;
      const diagonal = palace && dx === dy && Math.abs(x - 4) === Math.abs(y - center);
      const forward = r - y === (blue ? 1 : -1);
      const possible = {
        horse: dx * dy === 2,
        elephant: dx * dy === 6 && dx + dy === 5,
        soldier: (forward && (dx === 0 || diagonal)) || (dx === 1 && dy === 0),
        general: palace && center === (blue ? 2 : 9) && (dx + dy === 1 || (dx === 1 && diagonal)),
        advisor: palace && center === (blue ? 2 : 9) && (dx + dy === 1 || (dx === 1 && diagonal)),
        chariot: dx === 0 || dy === 0 || diagonal,
        cannon: ((dx === 0 || dy === 0) && dx + dy >= 2) || (diagonal && dx === 2),
      };
      if (possible[piece.role as keyof typeof possible]) targets.push(String.fromCharCode(97 + f) + r);
    }
  return targets;
}
