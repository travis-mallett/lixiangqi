import { importXiangqiNotation } from 'lib/game/xiangqiNotation';
import { importedTree } from 'lib/tree/native';
import { variantLabel } from 'lib/view/variantChoices';

import { type Player, type AnalyseData, type Game } from './interfaces';

/** Parse through the native rules and canonical tree boundary. */
export default async function (pgn: string): Promise<Partial<AnalyseData>> {
  const imported = await importXiangqiNotation(pgn);
  const root = importedTree(imported);
  const key = imported.state.variant ?? 'xiangqi';
  if (
    key !== 'xiangqi' &&
    key !== 'banqi' &&
    key !== 'jieqi' &&
    key !== 'minixiangqi' &&
    key !== 'manchu' &&
    key !== 'janggi' &&
    key !== 'jungle'
  )
    throw new Error(`Unsupported analysis variant: ${key}`);
  const name = variantLabel(key);
  return {
    game: {
      fen: root.fen,
      initialFen: root.fen,
      id: 'synthetic',
      player: imported.state.turn === 'red' ? 'red' : 'black',
      status: { id: 20, name: 'started' },
      turns: root.ply,
      variant: { key, name, short: name },
    } as Game,
    player: { color: 'red' } as Player,
    opponent: { color: 'black' } as Player,
    tree: root,
    userAnalysis: true,
  };
}

export const renderNotationError = (error = '') => error;
