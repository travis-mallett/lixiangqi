// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';

// Reserve entire source games, including all puzzles from the same game.
// The short minimax comparison covered every split during development.
export function reservedGames(screen, prior = new Set()) {
  const used = new Set(prior);
  const file = new URL('./previous-puzzles.txt', import.meta.url);
  for (const id of readFileSync(file, 'utf8').trim().split(/\r?\n/)) used.add(id);
  return new Set(
    screen.filter(c => used.has(c.puzzle) || (c.defenses > 0 && c.remaining <= 3)).map(c => c.game),
  );
}

export const boardKey = fen => fen.split(/\s+/).slice(0, 2).join(' ');

export function excludedBoards(paths) {
  const result = new Set();
  for (const path of paths)
    for (const row of readFileSync(path, 'utf8').trim().split(/\r?\n/))
      if (row) result.add(boardKey(row.split('\t')[1]));
  return result;
}
