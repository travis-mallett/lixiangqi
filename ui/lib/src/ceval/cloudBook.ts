import { positionFromFen, positionToFen, recordedPosition, standardXiangqi } from '@lixiangqi/board';

import { requestXiangqi } from '../game/xiangqiApi';
import { rulesPositionKey, type RulesPosition } from '../game/xiangqiNotation';
import { chessDbEvaluation } from './chessDbScore';
import type { ExplorerMove, ExplorerResult } from './view/suggestions';

interface CloudBookResponse {
  sourceUrl: string;
  moves: Omit<ExplorerMove, 'pvMoves' | 'wxfMoves'>[];
}

/** Session cache includes history: the book API filters moves using native rules. */
export class AnalysisCloud {
  private readonly cache = new Map<string, ExplorerResult>();

  async get(
    position: RulesPosition,
    line: readonly { fen: string }[],
    signal: AbortSignal,
  ): Promise<ExplorerResult | undefined> {
    const key = rulesPositionKey(position);
    const cached = this.cache.get(key);
    if (cached) return cached;
    // A position-only recommendation cannot account for a cycle in this branch.
    const seen = new Set<string>();
    for (const node of line) {
      const identity = node.fen.split(' ', 2).join(' ');
      if (seen.has(identity)) return;
      seen.add(identity);
    }
    const fen = line[line.length - 1].fen;
    try {
      const book = await requestXiangqi<CloudBookResponse>(
        '/api/analysis/book',
        { ...position, metric: 'dtm', endgame: false },
        signal,
      );
      if (signal.aborted) return undefined;
      let moves = book.moves.filter(move => chessDbEvaluation(move, fen) !== undefined);
      // The book service already checks move legality. Project its first move
      // locally so the same history check also catches the move closing a cycle.
      if (moves.length && line.length > 1) {
        const board = positionFromFen(fen, standardXiangqi);
        const next = recordedPosition(board, moves[0].move, board.active === 'red' ? 'black' : 'red');
        if (seen.has(positionToFen(next, standardXiangqi))) moves = [];
      }
      const result: ExplorerResult = {
        available: moves.length > 0,
        source: book.sourceUrl,
        moves: moves.map(move => ({ ...move, pvMoves: [move.move], wxfMoves: [move.notation] })),
      };
      this.cache.set(key, result);
      if (this.cache.size > 128) this.cache.delete(this.cache.keys().next().value!);
      return result;
    } catch {
      // A provider outage must still allow local analysis, and is not a cached miss.
      return undefined;
    }
  }
}
