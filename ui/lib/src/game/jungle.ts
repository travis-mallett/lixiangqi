import type { BoardPosition } from '@lixiangqi/board';

export const JUNGLE_START_FEN = 'l5t/1d3c1/r1p1w1e/7/7/7/E1W1P1R/1C3D1/T5L w jungle - 0 1';

// Geometric premoves ignore occupants. The authoritative next position validates execution.
export function junglePremoveTargets(position: BoardPosition, from: string): string[] {
  const piece = position.pieces.get(from);
  if (piece?.face !== 'up') return [];
  const water = (file: number, rank: number) =>
    rank >= 4 && rank <= 6 && (file === 1 || file === 2 || file === 4 || file === 5);
  const targets: string[] = [];
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    let file = from.charCodeAt(0) - 97 + dx,
      rank = Number(from.slice(1)) + dy;
    if (water(file, rank) && piece.role !== 'rat') {
      if (piece.role !== 'tiger' && piece.role !== 'lion') continue;
      do {
        file += dx;
        rank += dy;
      } while (water(file, rank));
    }
    if (
      file < 0 ||
      file >= 7 ||
      rank < 1 ||
      rank > 9 ||
      (file === 3 && rank === (piece.participant === 'red' ? 1 : 9))
    )
      continue;
    targets.push(String.fromCharCode(97 + file) + rank);
  }
  return targets;
}
