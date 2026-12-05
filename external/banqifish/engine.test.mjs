import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { search } from '../../public/banqi-engine/banqifish-worker-v1.js';
import { fixedHorizonEngine } from './bench/engine.mjs';

const bytes = await readFile(
  process.env.BANQIFISH_WASM || new URL('../../public/banqi-engine/banqifish-v1.wasm', import.meta.url),
);
const module = await WebAssembly.compile(bytes);
const fresh = async () => (await WebAssembly.instantiate(module)).exports;
const engine = await fresh(),
  stock = 'KAABBRRNNCCPPPPPkaabbrrnnccppppp';
const opening = Array(8).fill('****').join('/') + ' w banqi - 0 1 ' + stock;
const fen = (cells, seat = 'w', quiet = 0, bag = '-', first = 'r') => {
  const rows = Array.from({ length: 8 }, () => Array(4).fill('.'));
  for (const [s, v] of Object.entries(cells)) rows[8 - Number(s[1])][s.charCodeAt(0) - 97] = v;
  return (
    rows.map(row => row.join('').replace(/\.+/g, dots => dots.length)).join('/') +
    ' ' +
    seat +
    ' banqi ' +
    first +
    ' ' +
    quiet +
    ' 16 ' +
    bag
  );
};
const moves = f => search(engine, [f], 1).lines.map(l => l.move);

test('all levels obey their node ceilings and reproduce decisions in a fresh worker', async () => {
  const other = await fresh();
  const mixed = fen(
    { a1: 'C', c1: 'p', d1: 'k', a3: '*', a5: 'a', c3: '*', d6: 'P', b4: '*' },
    'b',
    0,
    'PCp',
  );
  const ceilings = [600, 800, 1100, 1450, 1900, 2450, 3000, 3700, 4600, 5000];
  for (const [i, ceiling] of ceilings.entries()) {
    const level = i + 1;
    for (const pos of [opening, mixed]) {
      const result = search(engine, [pos], level, 42);
      assert.deepEqual(result, search(other, [pos], level, 42));
      assert(result.nodes > 0 && result.nodes <= ceiling);
      assert(result.lines.every(l => l.depth >= 1));
      assert(result.lines.some(l => l.move === result.move));
    }
  }
  const candidates = search(engine, [opening], 10, 987, 5).lines;
  assert.equal(candidates.length, 32);
  for (const l of candidates) {
    assert.equal(l.move.slice(0, 2), l.move.slice(2));
    const mirrored = String.fromCharCode(100 - (l.move.charCodeAt(0) - 97)) + (9 - Number(l.move[1]));
    assert.equal(candidates.find(m => m.move === mirrored + mirrored).score, l.score);
  }
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  assert.throws(() => engine.memory.grow(1), RangeError);
});

test('rank captures, cannon screens and colour assignment match the public contract', () => {
  const roles = 'KABRNCP';
  for (let a = 0; a < 7; ++a)
    for (let v = 0; v < 7; ++v) {
      const allowed = a !== 5 && (a === 6 ? v === 6 || v === 0 : a <= v && !(a === 0 && v === 6));
      for (const [seat, first, red] of [
        ['w', 'r', true],
        ['b', 'r', false],
        ['w', 'b', false],
        ['b', 'b', true],
      ]) {
        const army = (p, ours) => (red === ours ? p : p.toLowerCase());
        const f = fen({ a1: army(roles[a], true), b1: army(roles[v], false) }, seat, 0, '-', first);
        assert.equal(moves(f).includes('a1b1'), allowed, f);
      }
    }
  assert(moves(fen({ a1: 'C', a3: '*', a5: 'k' }, 'w', 0, 'p')).includes('a1a5'));
  assert(!moves(fen({ a1: 'C', a2: 'R', a3: '*', a5: 'k' }, 'w', 0, 'p')).includes('a1a5'));
  assert(!moves(fen({ a1: 'C', a3: 'p', a5: '*' }, 'w', 0, 'k')).includes('a1a5'));
  assert(!moves(fen({ a1: 'K', a3: '*' }, 'w', 0, 'P')).length);
  assert.deepEqual(moves(fen({ a1: 'K', a3: '*' }, 'b', 0, 'p')), ['a3a3']);
});

test('cannons find the second occupied square for every rank and file occupancy', () => {
  for (const length of [4, 8])
    for (let from = 0; from < length; ++from)
      for (let mask = 0; mask < 1 << length; ++mask) {
        if (!(mask & (1 << from))) continue;
        const square = i => (length === 8 ? 'd' + (i + 1) : String.fromCharCode(97 + i) + '8');
        const cells = { a1: 'k', [square(from)]: 'C' };
        let n = 0;
        for (let i = 0; i < length; ++i) if (i !== from && mask & (1 << i)) cells[square(i)] = 'pppppaa'[n++];
        const expected = [];
        for (const step of [-1, 1]) {
          let screen = false;
          for (let i = from + step; i >= 0 && i < length; i += step)
            if (mask & (1 << i)) {
              if (screen) {
                expected.push(square(from) + square(i));
                break;
              }
              screen = true;
            }
        }
        const captures = moves(fen(cells)).filter(
          move => cells[move.slice(2)] && move.startsWith(square(from)),
        );
        assert.deepEqual(captures.sort(), expected.sort());
      }
});

test('win precedence, third repetition, and distinct quiet histories in a reused instance', () => {
  const cycle = [
    fen({ a1: 'K', d1: 'k' }),
    fen({ a2: 'K', d1: 'k' }, 'b', 1),
    fen({ a2: 'K', d2: 'k' }, 'w', 2),
    fen({ a1: 'K', d2: 'k' }, 'b', 3),
    fen({ a1: 'K', d1: 'k' }, 'w', 4),
  ];
  const repeated = [
    ...cycle,
    ...cycle.slice(1).map(f => f.replace(/ r (\d+) /, (_, q) => ' r ' + (Number(q) + 4) + ' ')),
  ];
  assert(search(engine, cycle, 10).move);
  assert.equal(search(engine, repeated.slice(0, -1), 10, 0, 5).lines.find(m => m.move === 'd2d1').score, 0);
  assert.deepEqual(search(engine, repeated, 10).lines, []);
  assert(search(engine, [repeated.at(-1)], 10).move);
  assert(!moves(fen({ a1: 'K', d1: 'k' }, 'w', 30)).length);
  const result = search(engine, [fen({ a1: 'p', b1: 'R', b2: 'R' }, 'w', 29)], 10, 0, 5);
  assert(result.lines.find(l => l.move === 'b2a2').score > 11000);
  assert(result.lines.some(l => l.score === 0));
});

test('two-piece results agree with independent finite-horizon minimax on every ordered square pair', () => {
  const coord = s => String.fromCharCode(97 + (s % 4)) + (1 + Math.floor(s / 4));
  const adj = Array.from({ length: 32 }, (_, s) =>
    [...Array(32).keys()].filter(t => Math.abs((s % 4) - (t % 4)) + Math.abs((s >> 2) - (t >> 2)) === 1),
  );
  const cache = new Map();
  function oracle(a, b, rights, remaining) {
    if (!remaining) return 0;
    if (rights & 1 && adj[a].includes(b)) return 11999;
    const key = ((remaining * 4 + rights) * 32 + a) * 32 + b;
    if (cache.has(key)) return cache.get(key);
    let best = -12000;
    for (const dest of adj[a])
      if (dest !== b) {
        const v = -oracle(b, dest, ((rights & 1) << 1) | (rights >> 1), remaining - 1);
        best = Math.max(best, v - Math.sign(v));
      }
    cache.set(key, best);
    return best;
  }
  for (const [rights, pieces] of ['Cc', 'Ap', 'Pa', 'Rr'].entries())
    for (let a = 0; a < 32; ++a)
      for (let b = 0; b < 32; ++b)
        if (a !== b) {
          const quiet = (a + b) % 3 === 0 ? 26 : 0;
          const f = fen({ [coord(a)]: pieces[0], [coord(b)]: pieces[1] }, 'w', quiet);
          assert.equal(search(engine, [f], 10).lines[0].score, oracle(a, b, rights, 30 - quiet), f);
        }
});

test('rejects malformed public inventories, positions and levels', () => {
  for (const invalid of [
    opening + ' secret',
    opening.replace('KAAB', 'XAAB'),
    opening.replace('KAAB', 'KKAB'),
    opening.replace('****', '4'),
    opening.replace(' w ', ' b '),
  ])
    assert.throws(() => search(engine, [invalid], 10));
  assert.throws(() => search(engine, [opening], 11));
});

test('flip scores weight the public identities by multiplicity', () => {
  const shared = { a4: '*', b4: '*', d2: 'k', a2: 'P', d4: 'p' };
  const score = (cells, bag, move) => {
    const lines = search(engine, [fen(cells, 'w', 0, bag)], 1).lines;
    const i = lines.findIndex(line => line.move === move);
    assert(i >= 0);
    return new Int32Array(engine.memory.buffer, engine.lines() + 16 * i, 4)[2];
  };
  // The quiet chariot step produces the same visible child as the specified
  // reveal, with identical surviving material. The clock is far from a draw.
  const pawn = score({ ...shared, a1: 'P', c2: 'R' }, 'Pc', 'c2c1');
  const cannon = score({ ...shared, a1: 'c', c2: 'R' }, 'PP', 'c2c1');
  assert.notEqual(pawn, cannon);
  assert.equal(score({ ...shared, a1: '*', c1: 'R' }, 'PPc', 'a1a1'), Math.trunc((2 * pawn + cannon) / 3));
});

test('the beginner returns a legal action on the mixed position where the retired worker exhausted its retry', () => {
  const f = 'PNAb/*b*a/**BP/Cc*A/p*na/1*pp/*rRP/*p*K b banqi b 0 12 BRNCPPkrcp';
  const result = search(engine, [f], 1, 123);
  assert.equal(result.lines.length, 15);
  assert(result.lines.some(line => line.move === result.move));
  assert(result.nodes <= 600);
});

test('the opening uses the opponent’s best public reply after each observed rank', () => {
  const openingLines = search(engine, [opening], 10).lines;
  const raw = () => new Int32Array(engine.memory.buffer, engine.lines());
  const initial = new Map(openingLines.map((l, i) => [l.move.slice(0, 2), raw()[4 * i + 2]]));
  const square = i => String.fromCharCode(97 + (i % 4)) + (1 + (i >> 2));
  for (let region = 0; region < 8; ++region) {
    const s = 4 * (region >> 1) + (region % 2);
    let total = 0;
    for (const r of 'KABRNCP') {
      let standard;
      for (const mirror of [0, 3, 28, 31])
        for (const piece of [r, r.toLowerCase()]) {
          const cells = Object.fromEntries(
            Array.from({ length: 32 }, (_, i) => [square(i), i === (s ^ mirror) ? piece : '*']),
          );
          const f = fen(cells, 'b', 0, stock.replace(piece, ''), piece === r ? 'r' : 'b');
          const result = search(engine, [f], 10);
          assert.equal(result.nodes, 1);
          assert.equal(result.lines.length, 31);
          const values = Array(32).fill(null);
          for (let i = 0; i < 31; ++i) values[raw()[4 * i] ^ mirror] = raw()[4 * i + 2];
          if (standard) assert.deepEqual(values, standard);
          else {
            standard = values;
            total -= raw()[2] * [...stock].filter(c => c === r).length;
          }
        }
    }
    assert.equal(initial.get(square(s)), Math.trunc(total / 16));
  }
});

test('weighted window pruning preserves the full-window MultiPV scores with the last covers', () => {
  for (const [seat, bag] of [
    ['w', 'PPc'],
    ['b', 'Pcn'],
    ['w', 'Npp'],
  ]) {
    const f = fen({ a1: 'R', c2: 'C', d3: 'k', b4: 'a', b2: '*', c5: '*', a3: '*', a7: 'P' }, seat, 0, bag);
    search(engine, [f], 1);
    const count = engine.prepareRoot(1);
    const indices = new Int32Array(engine.memory.buffer, engine.rootInput(), count);
    indices.set(Array.from({ length: count }, (_, i) => i));
    assert.equal(engine.searchGroup(count, 3, 1000000, 2), count);
    const raw = new Int32Array(engine.memory.buffer, engine.lines(), count * 4);
    const expected = Array.from({ length: count }, (_, i) => raw[i * 4 + 2]).sort((a, b) => b - a);
    for (const n of [1, 3, 5]) {
      assert.equal(engine.analyse(1, 1000000, 3, 2, n), count);
      assert.deepEqual(
        expected.slice(0, n),
        Array.from({ length: n }, (_, i) => raw[4 * i + 2]),
      );
    }
  }
});

test('a root group that uses its exact allowance completes, and an interrupted flip never enters the cache', () => {
  const f = fen({ a1: 'R', c2: 'C', d3: 'k', b2: '*', c5: '*' }, 'w', 0, 'Pc');
  search(engine, [f], 1);
  const count = engine.prepareRoot(1);
  const raw = new Int32Array(engine.memory.buffer, engine.lines(), count * 4);
  const index = Array.from({ length: count }, (_, i) => i).find(i => raw[4 * i] === raw[4 * i + 1]);
  assert(Number.isInteger(index));
  new Int32Array(engine.memory.buffer, engine.rootInput(), 1)[0] = index;
  assert.equal(engine.searchGroup(1, 1, 1, 0), 0);
  assert.equal(engine.nodes(), 1);
  assert.equal(engine.searchGroup(1, 1, 2, 0), 1);
  assert.equal(engine.nodes(), 2);
});

test('level ten proves the only winning conversion with eight quiet plies left', () => {
  const result = search(engine, ['4/4/4/3b/4/P3/1k2/a3 b banqi r 22 61 -'], 10);
  assert.equal(result.move, 'd5c5');
  assert.equal(result.lines[0].depth, 8);
  assert(result.lines[0].score > 11900);
  assert(result.nodes <= 5000);
});

test('a crowded root publishes a complete static or tactical ranking when the next iteration expires', () => {
  const positions = [
    '****/****/****/p*p*/****/**r*/***C/kA** w banqi b 0 4 KABBRRNNCPPPPPaabbrnnccppp',
    'Pc**/****/*P**/n***/****/p**a/****/**** w banqi b 0 4 KAABBRRNNCCPPPkabbrrncpppp',
  ];
  const byMove = result => Object.fromEntries(result.lines.map(line => [line.move, line.score]));
  for (const pos of positions) {
    const staticScores = byMove(search(fixedHorizonEngine(engine, 1, 0), [pos], 10));
    const tacticalScores = byMove(search(fixedHorizonEngine(engine, 1, 6), [pos], 10));
    const limited = { ...engine, analyse: frames => engine.analyse(frames, 600, 16, 6, 1) };
    const decision = search(limited, [pos], 10);
    assert.equal(decision.nodes, 600);
    assert(decision.lines.every(line => line.depth === 1));
    const scores = byMove(decision);
    const same = reference => Object.keys(reference).every(move => scores[move] === reference[move]);
    assert(same(staticScores) || same(tacticalScores));
  }
});

test('four-piece clock search preserves the three reviewed wins and the defensive draw', () => {
  const cases = [
    ['2p1/4/4/4/4/2P1/1A1N/4 w banqi r 18 61 -', ['c3c4']],
    ['4/4/3n/4/3a/4/P2p/4 b banqi r 18 61 -', ['d4c4']],
    ['4/4/4/n2R/4/4/1C2/1P2 w banqi r 18 61 -', ['d5c5']],
    ['4/4/4/4/1Kb1/A3/4/3P b banqi r 22 61 -', ['c4d4', 'c4c5']],
  ];
  for (const [position, optimal] of cases) {
    const result = search(engine, [position], 10);
    assert(optimal.includes(result.move), position);
    assert(result.nodes > 0 && result.nodes <= 5000);
  }
});

test('a third occurrence can prevent an otherwise forced four-piece conversion', () => {
  const history = Array.from({ length: 8 }, (_, i) => {
    const black = i % 4 === 0 || i % 4 === 3 ? 'c8' : 'd8';
    const red = i % 4 < 2 ? 'c4' : 'c3';
    return fen({ [black]: 'p', [red]: 'P', b2: 'A', d2: 'N' }, i % 2 ? 'w' : 'b', 11 + i);
  });
  assert.equal(search(engine, [history.at(-1)], 10).move, 'c3c4');
  const result = search(engine, history, 10);
  const exact = search(fixedHorizonEngine(engine, 12, 0, 10000000), history, 10);
  assert.equal(Math.max(...exact.lines.map(line => line.score)), 0);
  assert.equal(exact.lines.find(line => line.move === 'c3c4').score, 0);
  assert.equal(exact.lines.find(line => line.move === result.move).score, 0);
  assert(result.lines[0].score < 11900 && result.nodes <= 5000);
});
