// Independent referee for open endings. Propagate won/lost positions backwards
// from captures and immobilization. The engine's build instead iterates forward
// finite horizons and stores reflected distances in a shared block dictionary.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { engineFiles } from './engine.mjs';

const squares = Array.from({ length: 32 }, (_, i) => i);
const dist = (a, b) => Math.abs((a >> 2) - (b >> 2)) + Math.abs((a % 4) - (b % 4));
const adj = squares.map(a => squares.filter(b => dist(a, b) === 1));
const ranks = 'KABRNCP';
function contact(a, b) {
  if (a === 'C') return false;
  if (a === 'P') return b === 'P' || b === 'K';
  return ranks.indexOf(a) <= ranks.indexOf(b) && !(a === 'K' && b === 'P');
}
function canTake(role, victim, from, to, third) {
  if (role !== 'C') return contact(role, victim) && adj[from].includes(to);
  if (from % 4 !== to % 4 && from >> 2 !== to >> 2) return false;
  return dist(from, third) + dist(third, to) === dist(from, to);
}
const rights = (a, b) => Number(contact(a, b)) + 2 * Number(contact(b, a));

// With two pieces a cannon has no screen and the 30-ply clock starts afresh.
function twoPieceOutcomes() {
  let before = new Int8Array(4096);
  for (let ply = 1; ply <= 30; ++ply) {
    const next = new Int8Array(4096);
    for (let r = 0; r < 4; ++r)
      for (const a of squares)
        for (const b of squares) {
          if (a === b) continue;
          let best = -1;
          for (const to of adj[a]) {
            if (to === b && !(r & 1)) continue;
            const score = to === b ? 1 : -before[(((r & 1) * 2 + (r >> 1)) * 32 + b) * 32 + to];
            best = Math.max(best, score);
          }
          next[(r * 32 + a) * 32 + b] = best;
        }
    before = next;
  }
  return before;
}
const two = twoPieceOutcomes();
const single = 32768;
const index = (s, a, b, turn) => turn * single + s * 1024 + a * 32 + b;
const quiet = new Uint16Array(65536 * 8),
  count = new Uint8Array(65536);
for (const s of squares)
  for (const a of squares)
    for (const b of squares) {
      if (a === b || a === s || b === s) continue;
      const i = index(s, a, b, 0),
        j = i + single;
      for (const to of adj[a]) if (to !== s && to !== b) quiet[8 * i + count[i]++] = index(s, to, b, 1);
      for (const to of adj[b]) if (to !== s && to !== a) quiet[8 * i + count[i]++] = index(s, a, to, 1);
      for (const to of adj[s]) if (to !== a && to !== b) quiet[8 * j + count[j]++] = index(to, a, b, 0);
    }

function solve(first, second, solo) {
  const values = new Int8Array(65536),
    escapes = count.slice();
  const layers = Array.from({ length: 31 }, () => []);
  const mark = (i, d, sign) => {
    values[i] = sign * (d + 1);
    layers[d].push(i);
  };
  const afterCapture = (survivor, sq, dest) => -two[(rights(survivor, solo) * 32 + sq) * 32 + dest];
  for (const s of squares)
    for (const a of squares)
      for (const b of squares) {
        if (s === a || s === b || a === b) continue;
        const i = index(s, a, b, 0),
          j = i + single;
        if (canTake(first, solo, a, s, b) || canTake(second, solo, b, s, a)) mark(i, 1, 1);
        const captures = [];
        if (canTake(solo, first, s, a, b)) captures.push(afterCapture(second, b, a));
        if (canTake(solo, second, s, b, a)) captures.push(afterCapture(first, a, b));
        escapes[j] += captures.filter(v => v === 0).length;
        if (captures.includes(1)) mark(j, 1, 1);
        else if (!escapes[j]) mark(j, captures.length ? 1 : 0, -1);
      }
  for (let d = 0; d < 30; ++d)
    for (const solved of layers[d]) {
      const previousMover = solved ^ single;
      for (let k = 0; k < count[previousMover]; ++k) {
        const previous = quiet[8 * previousMover + k] ^ single;
        if (values[previous]) continue;
        if (values[solved] < 0) mark(previous, d + 1, 1);
        else if (!--escapes[previous]) mark(previous, d + 1, -1);
      }
    }
  function outcome(i, remaining) {
    const v = values[i];
    return Math.abs(v) <= remaining + 1 ? Math.sign(v) : 0;
  }
  function action(s, a, b, t, from, to, remaining) {
    if (t && to === a) return afterCapture(second, b, a);
    if (t && to === b) return afterCapture(first, a, b);
    if (!t && to === s) return 1;
    return -outcome(index(t ? to : s, from === a ? to : a, from === b ? to : b, 1 - t), remaining - 1);
  }
  return { outcome, action, values };
}

export async function verifyEndings({ stride = 113, id = 'fish', exhaustive = false } = {}) {
  const [dir, , wasm] = engineFiles(id);
  const bytes = await readFile((id === 'fish' && process.env.BANQIFISH_WASM) || new URL(wasm, dir));
  const engine = (await WebAssembly.instantiate(bytes)).instance.exports;
  const f = new Int16Array(engine.memory.buffer, engine.input(), 48);
  const lines = new Int32Array(engine.memory.buffer, engine.lines());
  const classes = new Set();
  let tested = 0,
    preserved = 0,
    signs = 0,
    nodes = 0,
    ms = 0;
  const mode = (r, v) => (r === 'C' ? 2 : Number(contact(r, v)));
  const duel = (r, v) => mode(r, v) + 3 * mode(v, r);
  for (const solo of ranks)
    for (const first of ranks)
      for (const second of ranks) {
        const key = [duel(first, solo), duel(second, solo)].sort().join('/');
        if ((first === 'K' && second === 'K') || classes.has(key)) continue;
        classes.add(key);
        const oracle = solve(first, second, solo);
        for (let i = 0; i < 65536; i += exhaustive ? 1 : stride) {
          const s = (i >> 10) & 31,
            a = (i >> 5) & 31,
            b = i & 31,
            t = i >> 15;
          if (s === a || s === b || a === b) continue;
          const swap = (s + a + b) % 2;
          f.fill(14, 0, 32);
          f[s] = ranks.indexOf(solo) + 7 * (1 - swap);
          f[a] = ranks.indexOf(first) + 7 * swap;
          f[b] = ranks.indexOf(second) + 7 * swap;
          f[46] = t ^ swap;
          // Probe the fresh clock and the exact last clock at which the
          // theoretical result changes. Include draws and short deadlines.
          const dtz = Math.abs(oracle.values[i]) - 1;
          for (const remaining of [30, dtz > 1 ? dtz - (i & 1) : 1]) {
            f[47] = 30 - remaining;
            const start = performance.now();
            const n = engine.analyse(1, 27000, 16, 6, 1);
            ms += performance.now() - start;
            if (oracle.values[i] === -1) {
              assert.equal(n, 0);
              continue;
            }
            assert(n > 0);
            const expected = oracle.outcome(i, remaining);
            const actual = oracle.action(s, a, b, t, lines[0], lines[1], remaining);
            preserved += Number(actual === expected);
            signs += Number(Math.sign(lines[2]) === expected);
            if (id === 'fish' && (actual !== expected || Math.sign(lines[2]) !== expected))
              assert.fail(
                JSON.stringify({
                  first,
                  second,
                  solo,
                  s,
                  a,
                  b,
                  t,
                  remaining,
                  actual,
                  expected,
                  line: Array.from(lines.subarray(0, 4)),
                }),
              );
            nodes += engine.nodes();
            ++tested;
          }
        }
      }
  assert.equal(classes.size, 20);
  return {
    classes: classes.size,
    tested,
    optimalMoves: preserved,
    correctScoreSigns: signs,
    meanNodes: nodes / tested,
    microseconds: (1000 * ms) / tested,
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  console.log(
    JSON.stringify(
      await verifyEndings({ id: process.argv[2] || 'fish', exhaustive: process.argv.includes('--all') }),
      null,
      2,
    ),
  );
