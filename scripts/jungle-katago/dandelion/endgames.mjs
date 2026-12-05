import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

import { createEngine } from '../../../public/junglefish/engine.js';

// Split entire unordered material matchups. Color reversal and mirrored positions
// from a training matchup cannot appear on development or test.
const e = await createEngine(
  readFileSync(new URL('../../../public/junglefish/junglefish.wasm', import.meta.url)),
);
const hash = s =>
  createHash('sha256')
    .update('dandelion-pilot-wdl/' + s)
    .digest('hex');
const roles = 'rcdwptle',
  pairs = [];
for (let a = 0; a < 8; a++) for (let b = a; b < 8; b++) pairs.push(roles[a] + roles[b]);
pairs.sort((a, b) => hash(a).localeCompare(hash(b)));
const cases = [];
const allowed = (p, q) =>
  q !== 3 && q !== 59 && (p === 'r' || !(q >= 21 && q < 42 && [1, 2, 4, 5].includes(q % 7)));
for (const [i, material] of pairs.entries()) {
  const split = i < 20 ? 'train' : i < 28 ? 'dev' : 'test';
  let seed = parseInt(hash(material).slice(0, 8), 16);
  const rand = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 2 ** 32);
  };
  const seen = new Set();
  while (seen.size < 48) {
    const swap = rand(2),
      a = material[swap],
      b = material[1 - swap];
    const r = rand(63),
      k = rand(63),
      side = rand(2) ? 'b' : 'w';
    if (r === k || !allowed(a, r) || !allowed(b, k)) continue;
    const board = Array(63).fill('.');
    board[r] = a.toUpperCase();
    board[k] = b;
    const fen =
      board
        .join('')
        .match(/.{7}/g)
        .reverse()
        .map(s => s.replace(/\.+/g, m => m.length))
        .join('/') +
      ' ' +
      side +
      ' jungle - 0 1';
    if (seen.has(fen)) continue;
    e.position(fen);
    const legal = e.legal();
    if (!legal.length) continue;
    const solution = e.iteration(1, legal, null, 0, 0);
    assert(solution.solved && solution.complete);
    seen.add(fen);
    cases.push({
      id: hash(fen).slice(0, 16),
      split,
      kind: 'endgame',
      material,
      fen,
      outcome: Math.sign(solution.score),
      distance: solution.score ? 30000 - Math.abs(solution.score) : null,
      best: solution.pv[0],
    });
  }
}
writeFileSync(process.argv[2], JSON.stringify(cases, null, 2) + '\n');
console.log(cases.length + ' legal, tablebase-labelled two-animal diagrams');
