import assert from 'node:assert/strict';
import test from 'node:test';

import { continuesLine } from '../src/trainerGuide';

const trail = (...moves: string[]) =>
  moves.map((move, i) => ({ move, ply: i + 1, notation: move, chip: move, fen: '' }));

test('practice skips replay for a second reply or a continuation of the move actually played', () => {
  const position = trail('h3e3', 'h10g8');
  const after = trail('h3e3', 'h10g8', 'c4c5');
  const continued = trail('h3e3', 'h10g8', 'c4c5', 'b10c8');
  const other = trail('h3e3', 'h10g8', 'h1g3', 'b10c8');
  for (const [before, move] of [
    [position, 'c4c5'],
    [after, undefined],
  ] as const) {
    assert(continuesLine(before, move, position));
    assert(continuesLine(before, move, continued));
    assert(!continuesLine(before, move, other));
  }
});

test('practice replays a different move order even if the position is identical', () => {
  const a = trail('h3e3', 'h10g8', 'c4c5', 'b10c8');
  const b = trail('c4c5', 'b10c8', 'h3e3', 'h10g8');
  assert(!continuesLine(a, 'h1g3', b));
});
