import type { EngineScore } from '../tree/native';

export interface ChessDbScore {
  score?: number;
  dtm?: number;
  outcome?: 'win' | 'loss' | 'draw';
}

/** ChessDB gives scores for the mover and distances in plies. */
export function chessDbEvaluation(move: ChessDbScore, fen: string): EngineScore | undefined {
  const side = fen.split(' ')[1] === 'b' ? -1 : 1;
  if (move.outcome === 'draw') return { redCp: 0 };
  if (move.dtm !== undefined && (move.outcome === 'win' || move.outcome === 'loss'))
    return { redMate: side * (move.outcome === 'win' ? 1 : -1) * Math.max(1, Math.ceil(move.dtm / 2)) };
  if (move.score === undefined) return;
  const magnitude = Math.abs(move.score);
  // The provider reserves 11 bits for DTM steps. Other decisive score bands
  // can encode conversion distance and cannot supply a mate distance.
  if (magnitude >= 30000 - 0x7ff && magnitude <= 30000)
    return { redMate: side * Math.sign(move.score) * Math.max(1, Math.ceil((30000 - magnitude) / 2)) };
  if (magnitude > 10000) return;
  return { redCp: side * move.score };
}
