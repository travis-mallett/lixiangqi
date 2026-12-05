// Four exposed pieces, with a short no-progress clock. Every capture
// resolves to an existing exact table and every all-quiet line reaches a
// repetition or the clock. Compare the live decision with every legal root.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { engineFiles, fixedHorizonEngine, random } from './engine.mjs';

const samples = Number(process.argv[2] || 256),
  seed = Number(process.argv[3] || 9152000);
const timed = process.argv[5] === 'timing';
assert(Number.isInteger(samples) && samples > 0 && Number.isSafeInteger(seed));
const [directory, worker, wasm] = engineFiles('fish');
const { search } = await import(new URL(worker, directory));
const module = await WebAssembly.compile(await readFile(new URL(wasm, directory)));
const bot = new WebAssembly.Instance(module).exports;
const comparison = process.argv[4];
const [archive, oldWorker, oldWasm] = engineFiles(comparison || 'fish');
const oldModule = comparison ? await WebAssembly.compile(await readFile(new URL(oldWasm, archive))) : module;
const reference = new WebAssembly.Instance(oldModule).exports;
const opponent = comparison && new WebAssembly.Instance(oldModule).exports;
const { search: oldSearch } = await import(new URL(oldWorker, archive));
const stock = 'KAABBRRNNCCPPPPP';
const rng = random(seed);
function take(items) {
  return items.splice(Math.floor((rng() / 2 ** 32) * items.length), 1)[0];
}

function diagram(index, remaining) {
  const cells = Array(32).fill('.');
  const squares = Array.from(cells.keys());
  const redCount = index % 2 === 0 ? 2 : index % 4 === 1 ? 1 : 3;
  for (const [count, ranks] of [
    [redCount, stock],
    [4 - redCount, stock.toLowerCase()],
  ]) {
    const pieces = [...ranks];
    for (let n = 0; n < count; ++n) cells[take(squares)] = take(pieces);
  }
  const rows = Array.from({ length: 8 }, (_, i) => cells.slice(4 * i, 4 * i + 4).join('')).reverse();
  return (
    rows.join('/').replace(/\.+/g, m => m.length) +
    ' ' +
    (rng() % 2 ? 'w' : 'b') +
    ' banqi r ' +
    (30 - remaining) +
    ' 61 -'
  );
}

function timeDecisions() {
  assert(opponent, 'Timing needs a frozen comparison engine');
  const setups = [
    { name: 'candidate', search, bot },
    { name: 'previous', search: oldSearch, bot: opponent },
  ];
  const results = [];
  for (const remaining of [4, 8, 12]) {
    const positions = Array.from({ length: samples }, (_, i) => diagram(i, remaining));
    const times = [[], []],
      cpu = [0, 0];
    for (let pass = 0; pass <= 12; ++pass) {
      for (const side of pass % 2 ? [0, 1] : [1, 0]) {
        const engine = setups[side];
        const startCpu = process.threadCpuUsage();
        for (const fen of positions) {
          const start = performance.now();
          engine.search(engine.bot, [fen], 10);
          if (pass) times[side].push(performance.now() - start);
        }
        const delta = process.threadCpuUsage(startCpu);
        if (pass) cpu[side] += delta.user + delta.system;
      }
    }
    for (const [side, engine] of setups.entries()) {
      const values = times[side].sort((a, b) => a - b);
      const percentile = q => values[Math.ceil(q * values.length) - 1];
      results.push({
        remaining,
        engine: engine.name,
        decisions: values.length,
        cpuMs: cpu[side] / (1000 * values.length),
        medianMs: percentile(0.5),
        p95Ms: percentile(0.95),
      });
    }
  }
  return results;
}

function compareDecisions() {
  const report = [];
  for (const remaining of [4, 8, 12]) {
    const allRoots = fixedHorizonEngine(reference, remaining, 0, 10000000);
    const outcomes = {},
      failures = {};
    let tested = 0,
      forced = 0,
      errors = 0,
      improved = 0,
      regressed = 0,
      previousErrors = 0,
      nodes = 0,
      oldNodes = 0;
    const examples = [];
    for (let i = 0; i < samples; ++i) {
      const fen = diagram(i, remaining);
      const played = search(bot, [fen], 10);
      const solved = oldSearch(allRoots, [fen], 10);
      assert.deepEqual(played.lines.map(l => l.move).sort(), solved.lines.map(l => l.move).sort());
      if (!played.move) continue;
      ++tested;
      assert(
        solved.lines.every(l => !l.score || Math.abs(l.score) > 11000),
        'heuristic leaf reached',
      );
      const actual = Math.sign(solved.lines.find(l => l.move === played.move).score);
      assert(played.nodes > 0 && played.nodes <= 5000);
      if (played.lines[0].depth === remaining) {
        assert.equal(Math.sign(played.lines[0].score), actual, 'incorrect completed clock score: ' + fen);
      }
      const optimal = Math.max(...solved.lines.map(l => Math.sign(l.score)));
      nodes += played.nodes;
      if (opponent) {
        const old = oldSearch(opponent, [fen], 10);
        const previous = Math.sign(solved.lines.find(l => l.move === old.move).score);
        previousErrors += Number(previous < optimal);
        improved += Number(actual > previous);
        regressed += Number(actual < previous);
        oldNodes += old.nodes;
      }
      const name = v => ['loss', 'draw', 'win'][v + 1];
      outcomes[name(optimal)] = (outcomes[name(optimal)] || 0) + 1;
      if (solved.lines.every(l => Math.sign(l.score) === optimal)) ++forced;
      if (actual < optimal) {
        ++errors;
        const key = name(optimal) + ' to ' + name(actual);
        failures[key] = (failures[key] || 0) + 1;
        if (examples.length < 8)
          examples.push({
            fen,
            played: played.move,
            optimal: solved.lines.filter(l => Math.sign(l.score) === optimal).map(l => l.move),
            change: key,
          });
      }
    }
    report.push({
      remaining,
      tested,
      allMovesSameResult: forced,
      outcomes,
      errors,
      failures,
      examples,
      meanVisits: nodes / tested,
      comparison: opponent
        ? { errors: previousErrors, improved, regressed, meanVisits: oldNodes / tested }
        : undefined,
    });
  }
  return report;
}
console.log(
  JSON.stringify(
    { seed, samplesPerClock: samples, report: timed ? timeDecisions() : compareDecisions() },
    null,
    2,
  ),
);
