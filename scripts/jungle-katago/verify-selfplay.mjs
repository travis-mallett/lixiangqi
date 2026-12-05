import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createEngine, startFen } from '../../public/junglefish/engine.js';

const root = process.argv[2];
if (!root) throw Error('Usage: node scripts/jungle-katago/verify-selfplay.mjs <run or self-play directory>');

const records = readdirSync(root, { recursive: true }).filter(
  path => path.endsWith('.sgfs') && !path.split(/[\\/]/).some(part => part.startsWith('attempt-')),
);
if (!records.length) throw Error(`No self-play SGFs found under ${root}`);
const fish = await createEngine(
  readFileSync(new URL('../../public/junglefish/junglefish.wasm', import.meta.url)),
);
const initial = startFen
  .split(' ')[0]
  .split('/')
  .reverse()
  .join('')
  .replace(/[1-7]/g, n => '.'.repeat(Number(n)));
const native = vertex => vertex[0] + (9 - (vertex.charCodeAt(1) - 97));
const index = square => (Number(square[1]) - 1) * 7 + square.charCodeAt(0) - 97;
const outcomes = { 'B+': 0, 'W+': 0, 0: 0 };
let plies = 0;
let games = 0;

for (const record of records) {
  for (const sgf of readFileSync(join(root, record), 'utf8').split(/\r?\n/).filter(Boolean)) {
    const label = `${record}, game ${games + 1}`;
    assert.match(sgf, /RU\[score0drawjudgeDRAWloopruleLIXIANGQImm0mc100\]/, label);
    const expected = sgf.match(/\bRE\[([^\]]*)\]/)?.[1];
    const vertices = [...sgf.matchAll(/;([BW])\[([^\]]*)\]/g)];
    assert(vertices.length && vertices.length % 2 === 0, `${label} has an incomplete move`);
    fish.position(startFen);
    const board = [...initial];
    for (let step = 0; step < vertices.length; step += 2) {
      const side = step % 4 === 0 ? 'B' : 'W';
      const [, fromSide, fromVertex] = vertices[step];
      const [, toSide, toVertex] = vertices[step + 1];
      assert(fromSide === side && toSide === side, `${label} switches side between origin and destination`);
      assert.match(fromVertex, /^[a-g][a-i]$/, label);
      assert.match(toVertex, /^[a-g][a-i]$/, label);
      const from = native(fromVertex);
      const to = native(toVertex);
      const move = from + to;
      assert(
        fish.legal().includes(move) && fish.play(move),
        `${label} has illegal move ${move} at ply ${step / 2 + 1}`,
      );
      board[index(to)] = board[index(from)];
      board[index(from)] = '.';
      plies++;
    }
    assert.equal(fish.legal().length, 0, `${label} ends before LiXiangQi adjudicates it`);
    const redToMove = vertices.length % 4 === 0;
    const ranks = Array.from({ length: 9 }, (_, row) =>
      board
        .slice((8 - row) * 7, (9 - row) * 7)
        .join('')
        .replace(/\.+/g, empty => String(empty.length)),
    );
    // Reconstruct the terminal diagram without its draw history or quiet counter.
    fish.position(`${ranks.join('/')} ${redToMove ? 'w' : 'b'} jungle - 0 1`);
    const actual = fish.legal().length ? '0' : redToMove ? 'W+' : 'B+';
    assert.equal(actual, expected, `${label} result`);
    outcomes[actual]++;
    games++;
  }
}

assert(games, 'The SGF files were empty');
console.log(
  `${games} games, ${plies} legal plies, ${outcomes['B+']} red wins, ${outcomes['W+']} black wins, ${outcomes['0']} draws`,
);
