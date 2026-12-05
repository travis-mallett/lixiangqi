import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createEngine, createUci, startFen } from '../../public/junglefish/engine.js';

const bytes = readFileSync(
  process.env.JUNGLEFISH_TEST_WASM || new URL('../../public/junglefish/junglefish.wasm', import.meta.url),
);
test('legal tree agrees with the website rules and restores the root after search', async () => {
  const e = await createEngine(bytes);
  function perft(path, depth) {
    e.position(startFen, path);
    const moves = e.legal();
    return depth === 1 ? moves.length : moves.reduce((n, m) => n + perft([...path, m], depth - 1), 0);
  }
  assert.deepEqual(
    [1, 2, 3].map(d => perft([], d)),
    [24, 576, 12240],
  );
  e.position(startFen);
  const legal = e.legal();
  assert(!e.iteration(20, legal, null, 100, 0).complete);
  assert.deepEqual(e.legal(), legal);
});
test('two-animal proof respects the clock, legal PV and prior repetition', async () => {
  const e = await createEngine(bytes);
  const base = '7/1e5/7/7/3R3/7/7/7/7 w jungle - ';
  for (const [clock, expected] of [
    [0, 29993],
    [93, 29993],
    [94, 0],
  ]) {
    e.position(base + clock + ' 1');
    const r = e.iteration(1, e.legal(), null, 0, 0);
    assert(r.solved);
    assert.equal(r.score, expected);
    for (const m of r.pv) assert(e.play(m));
    if (expected) {
      assert.equal(r.pv.length, 7);
      assert.deepEqual(e.legal(), []);
    }
  }
  const cycle = ['d5d4', 'b8a8', 'd4d5', 'a8b8'];
  e.position(base + '0 1', [...cycle, ...cycle]);
  assert.deepEqual(e.legal(), []);
  e.position(base + '0 1', cycle);
  const restricted = e.iteration(1, ['d5d4'], null, 0, 0);
  assert(!restricted.solved);
});
test('UCI solves a forced draw at depth one and respects MultiPV/searchmoves', async () => {
  const e = await createEngine(bytes);
  const infos = [];
  await new Promise((resolve, reject) => {
    const send = createUci(
      e,
      line => {
        if (line.startsWith('info')) infos.push(line);
        else if (line.startsWith('bestmove')) resolve();
      },
      reject,
    );
    send('setoption name MultiPV value 2');
    send('position fen 7/1e5/7/7/3R3/7/7/7/7 w jungle - 99 1');
    send('go depth 20 searchmoves d5d4 d5d6');
  });
  assert.equal(infos.length, 2);
  assert(infos.every(line => line.startsWith('info depth 1 ') && line.includes('score cp 0')));
  assert.deepEqual(infos.map(l => l.split(' pv ')[1]).sort(), ['d5d4', 'd5d6']);
});

test('defends the open flank in the tiger loss at the original 80,000-node budget', async () => {
  const e = await createEngine(bytes);
  e.position('7/3cw2/4te1/3d3/3p3/C6/2T1P1l/2EWRL1/1r5 b jungle - 3 49');
  let chosen;
  await new Promise((resolve, reject) => {
    const send = createUci(
      e,
      line => {
        if (line.startsWith('bestmove ')) {
          chosen = line.slice(9);
          resolve();
        }
      },
      reject,
    );
    send('go nodes 80000');
  });
  assert.notEqual(chosen, 'b1b2');
  const blunder = e.iteration(12, ['b1b2'], null, 0, 0);
  assert(blunder.score < -29980);
  assert.equal(blunder.pv[1], 'c3c7');
  assert(e.validLine(blunder.pv));
  assert(e.iteration(12, [chosen], null, 0, 0).score > -29980);
});

test('a threatened den can be saved by a capture or by reaching the quiet draw', async () => {
  const e = await createEngine(bytes);
  const approach = '6e/7/7/7/7/7/3r3/';
  e.position(approach + '2C4/6D b jungle - 0 1');
  assert.deepEqual(e.iteration(3, ['d3d2'], null, 0, 0).pv.slice(0, 2), ['d3d2', 'c2d2']);
  e.position(approach + '7/C5D b jungle - 0 1');
  assert.equal(e.iteration(3, ['d3d2'], null, 0, 0).score, 29997);
  e.position(approach + '7/C5D b jungle - 98 1');
  assert.equal(e.iteration(3, ['d3d2'], null, 0, 0).score, 0);

  // Black has twice declined den entry. Red can now repeat on the other
  // flank even though it has no animal able to capture the invading rat.
  const cycle = ['g9g8', 'a2a1', 'g8g9', 'a1a2'];
  e.position('6c/7/7/7/7/7/7/D6/4r2 b jungle - 0 1', [...cycle, ...cycle.slice(0, 2)]);
  const repeated = e.iteration(3, ['g8g9'], null, 0, 0);
  assert.equal(repeated.score, 0);
  assert.deepEqual(repeated.pv, ['g8g9', 'a1a2']);
});

test('PV validation preserves the real position across captures, illegal suffixes and repetitions', async () => {
  const e = await createEngine(bytes);
  e.position('6e/7/7/7/7/7/3r3/2C4/6D b jungle - 0 1');
  const legal = e.legal();
  assert(e.validLine(['d3d2', 'c2d2']));
  assert(!e.validLine(['d3d2', 'c2d2', 'd2d1']));
  assert.deepEqual(e.legal(), legal);
  const cycle = ['d5d4', 'b8a8', 'd4d5', 'a8b8'];
  e.position('7/1e5/7/7/3R3/7/7/7/7 w jungle - 0 1', cycle);
  assert(e.validLine(cycle));
  assert(!e.validLine([...cycle, cycle[0]]));
  assert(e.validLine(cycle));
});
