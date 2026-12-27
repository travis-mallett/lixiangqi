import assert from 'node:assert/strict';
import test from 'node:test';

import { isFirstEvalBetter } from '../src/ceval/util';
import type { LocalEval } from '../src/tree/types';

test('a final best move completes its matching sample without downgrading stronger evaluations', () => {
  const line = { moves: ['a4a5'], cp: 24, depth: 14 };
  const partial: LocalEval = { fen: 'position', depth: 14, nodes: 100000, millis: 360, pvs: [line] };
  const final = { ...partial, bestmove: 'a4a5' };
  assert.ok(isFirstEvalBetter(final, partial, 1));
  assert.ok(!isFirstEvalBetter(partial, final, 1));
  assert.ok(!isFirstEvalBetter(final, final, 1));
  assert.ok(!isFirstEvalBetter(partial, partial, 1));
  assert.ok(!isFirstEvalBetter(final, { ...partial, depth: 15 }, 1));
  assert.ok(!isFirstEvalBetter(final, { ...partial, nodes: 100001 }, 1));
  assert.ok(!isFirstEvalBetter(final, { ...partial, pvs: [line, { ...line, moves: ['c4c5'] }] }, 2));
});
