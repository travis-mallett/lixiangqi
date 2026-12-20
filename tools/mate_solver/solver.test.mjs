// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';

import createSolver from '../../.tools/mate-solver/mate.js';
import cases from './bench/cases.json' with { type: 'json' };

const solver = await createSolver({ poolSize: 3 });
function solve(input, threads = 1, ms = 1000) {
  return JSON.parse(
    solver.ccall(
      'solve',
      'string',
      ['string', 'string', 'number', 'number', 'number'],
      [input.fen, input.moves.join(' '), input.remaining, threads, ms],
    ),
  );
}

function position(id) {
  const row = cases.find(c => c.id === id);
  assert.ok(row);
  return row;
}

test('cover both defenses with separate continuations and return a longest path', () => {
  for (const threads of [1, 4]) {
    const result = solve({ ...position('XqKgQ-checks'), remaining: 5 }, threads);
    assert.equal(result.status, 'win');
    assert.deepEqual(new Set(result.proof.map(line => line.split(' ')[0])), new Set(['e7c9', 'e8d9']));
    assert.ok(result.proof.includes(result.pv.join(' ')));
    assert.equal(result.pv.length, Math.max(...result.proof.map(line => line.split(' ').length)));
    assert.ok(result.pv.length <= 10);
    assert.ok(result.workers >= 1 && result.workers <= threads);
  }
});

test('the last allowed attacker move counts, and earlier searches cannot contaminate it', () => {
  const c = position('PMxzR-alternate');
  for (const threads of [4, 1]) {
    const win = solve({ ...c, remaining: 3 }, threads);
    assert.equal(win.status, 'win');
    assert.equal(win.pv.length, 6);
    assert.equal(solve({ ...c, remaining: 2 }, threads).status, 'loss');
  }
});

test('stalemate wins even with no moves remaining', () => {
  const input = { fen: '4k4/9/3R1R3/4P4/9/9/9/9/9/3K5 w - - 0 1', moves: ['e6e7'], remaining: 0 };
  const result = solve(input);
  assert.equal(result.status, 'win');
  assert.deepEqual(result.proof, ['']);
  assert.equal(solve({ ...input, moves: [] }).status, 'loss');
});

test('an escaping defense refutes the claim even if other defenses fail', () => {
  for (const c of cases.filter(c => ['countermate', 'budget'].includes(c.group))) {
    const result = solve(c, 4);
    assert.equal(result.status, 'loss', c.id);
    assert.equal(result.pv.length, 1);
    assert.deepEqual(result.proof, []);
  }
});

test('quiet moves are included', () => {
  const result = solve(position('7f6GK-stalemate'), 4);
  assert.equal(result.status, 'win');
  assert.ok(result.proof.length > 1);
});

test('unrestricted perpetual rook checks refute the published line within the allowance', () => {
  const result = solve({ ...position('066FK-quiet'), remaining: 4 });
  assert.equal(result.status, 'loss');
  assert.deepEqual(result.pv, ['i0i1']);
});

test('short interruption never produces a partial proof or a false failure', () => {
  const c = position('zalD3-offbook');
  const result = solve(c, 4, 10);
  assert.equal(result.status, 'unknown');
  assert.deepEqual(result.pv, []);
  assert.deepEqual(result.proof, []);
  assert.ok(result.workers <= 4);
  assert.equal(solve(position('FrDfq-checks'), 1).status, 'win');
});

test('reject illegal history, unsupported budgets and malformed positions', () => {
  const c = position('XqKgQ-checks');
  for (const change of [{ fen: 'invalid' }, { moves: ['a0a0'] }, { remaining: -1 }, { remaining: 49 }])
    assert.equal(solve({ ...c, ...change }).status, 'invalid');
  for (const threads of [0, 33]) assert.equal(solve(c, threads).status, 'invalid');
  assert.equal(solve(c, 1, 0).status, 'invalid');
});
