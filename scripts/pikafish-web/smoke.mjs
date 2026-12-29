import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.argv[2]
  ? resolve(process.argv[2])
  : resolve(import.meta.dirname, '..', '..', 'public', 'pikafish-web');
const release = JSON.parse(await readFile(resolve(import.meta.dirname, '..', 'pikafish', 'release.json')));
const network = await readFile(resolve(root, 'pikafish.nnue'));
if (createHash('sha256').update(network).digest('hex') !== release.files['pikafish.nnue'].sha256)
  throw new Error('Browser NNUE does not match the pinned official release');
for (const notice of [
  'AUTHORS',
  'COPYING.txt',
  'NNUE-License.md',
  'NOTICE.html',
  'SOURCE.txt',
  'pikafish-source.tar.gz',
])
  if (!(await readFile(resolve(root, notice))).length)
    throw new Error(`Missing redistribution file: ${notice}`);
const createPikafish = await import(pathToFileURL(resolve(root, 'pikafish.js')).href);
const engine = await createPikafish.default();
const output = [];
let resolveBestMove;
async function search(command) {
  const offset = output.length;
  const bestMove = new Promise(resolve => (resolveBestMove = resolve));
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out waiting for ${command}`)), 30000);
  });
  try {
    engine.uci(command);
    await Promise.race([bestMove, timeout]);
    return output.slice(offset);
  } finally {
    clearTimeout(timer);
  }
}

engine.listen = line => {
  output.push(line);
  if (line.startsWith('bestmove ')) resolveBestMove(line);
};
engine.onError = message => {
  throw new Error(message);
};
engine.setNnueBuffer(network);
engine.uci('uci');
engine.uci('setoption name Threads value 2');
engine.uci('setoption name MultiPV value 2');
// Red is missing the left rook. A correctly loaded NNUE must score this as a
// substantial disadvantage; a zero-filled evaluator returns only 0/1 cp.
engine.uci('position fen rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/1NBAKABNR w - - 0 1');
await search('go depth 5');
if (!output.some(line => line.startsWith('info ') && line.includes('depth 5') && line.includes('multipv 2')))
  throw new Error(`Pikafish did not stream a complete MultiPV depth:\n${output.join('\n')}`);
if (!output.includes(`id name Pikafish ${release.tag.slice('Pikafish-'.length)} LiXiangQi Web`))
  throw new Error(`Unexpected browser engine version:\n${output.join('\n')}`);
const primary = output.findLast(line => line.startsWith('info depth 5 ') && line.includes(' multipv 1 '));
const centipawns = Number.parseInt(primary?.match(/ score cp (-?\d+)/)?.[1] ?? '', 10);
if (!Number.isFinite(centipawns) || centipawns > -100)
  throw new Error(`Browser Pikafish NNUE did not evaluate the missing rook:\n${output.join('\n')}`);
const heapMiB = engine.HEAPU8.buffer.byteLength / 1048576;
if (heapMiB >= 384)
  throw new Error(`Network loading exceeded the browser memory regression ceiling: ${heapMiB} MiB`);
console.log(
  output
    .filter(line => line.startsWith('info ') || line.startsWith('bestmove '))
    .slice(-5)
    .join('\n'),
);
console.log(`WASM heap after NNUE load and two-thread search: ${heapMiB.toFixed(2)} MiB`);

// A real deviation from Q40Cz. After e9e8 the attacker wins immediately.
// After e9d9 there are two further defenses and the longest takes three turns.
engine.uci('setoption name MultiPV value 1');
// 7Zi0d, Black i4e4. The old bridge could pair g5g6's score with d2d6.
for (const threads of [1, 2, 4]) {
  engine.uci('setoption name Threads value ' + threads);
  for (const budget of [500, 1000, 1000]) {
    engine.uci('position fen 4k4/9/9/p7p/4P1C2/P8/2n5c/3CBK3/4A4/3A2B2 b - - 7 44 moves i3e3');
    const result = await search('go movetime ' + budget + ' puzzleexact');
    const last = result.at(-2);
    if (
      !last?.includes(' score ') ||
      last.includes('bound') ||
      last.split(' pv ')[1]?.split(' ')[0] !== result.at(-1)?.split(' ')[1]
    )
      throw new Error('Incoherent final result for 7Zi0d: ' + result.slice(-2).join(' / '));
  }
}
engine.uci('setoption name Threads value 2');
const puzzle =
  'position fen 2baka1N1/9/4b2c1/6p1p/3R5/2PN2P2/4P3P/4C4/5R3/rpBAKAB2 b - - 2 19 moves a0a9 d5d9';
for (const [turns, expected, line] of [
  [3, 'mate -3', 'e9d9 f1f9 d9d8 d4c6 d8d7 h9f8'],
  [2, 'nomate 2', 'e9d9'],
]) {
  engine.uci(puzzle);
  const result = await search(`go puzzlemate ${turns} movetime 1000 searchmoves e9e8 e9d9`);
  if (
    !result.some(s => s.includes(` score ${expected} proved `) && s.endsWith(` pv ${line}`)) ||
    result.some(s => s.startsWith('info string NNUE evaluation using')) ||
    !result.at(-1).startsWith('bestmove e9d9')
  )
    throw new Error(`Unexpected puzzle decision for ${turns} turns:\n${result.join('\n')}`);
}
// Searching only e9e8 would turn a real escape into a false mate in one.
for (const moves of ['e9e8', 'e9e8 e9e8', 'e0e1 e0f0']) {
  engine.uci(puzzle);
  const rejected = await search(`go movetime 1000 puzzlemate 2 searchmoves ${moves}`);
  if (rejected.some(s => s.includes(' score ')) || rejected.at(-1) !== 'bestmove (none)')
    throw new Error(`Scored an incomplete set of defenses:\n${rejected.join('\n')}`);
}
// In unrestricted playback the player cannot win by waiting for a ban on
// perpetual checking. Ordinary tournament rules can score this as a mate.
engine.uci(
  'position fen 4knb2/4a4/2P1bP3/5R2p/9/6p2/P3c4/4B4/r8/3n1KB2 w - - 0 45 moves f7f8 a1e1 f8e8 e9e8 f6f8 e8e9 f8f9 e9e8 f9f8 e8e9 f8f9 e9e8 f9f8 e8e9 e2c0 g4g3',
);
const perpetual = await search('go movetime 1000 puzzlemate 28');
if (!perpetual.some(s => s.includes(' score nomate 28 proved ') && s.endsWith(' pv f8f9')))
  throw new Error(`Missed a perpetual check:\n${perpetual.join('\n')}`);

// oam4K-0, reflected files, and reversed colors. The only legal reply
// reaches a checked safety invariant. A score on a repeated PV is insufficient.
const sparse = 'position fen 3k5/5P3/3a5/3r5/9/9/9/4B4/1R2K4/2B6 b - - 0 68 moves d6d5';
for (const [position, defense] of [
  [sparse + ' b1b9', 'd9d8'],
  ['position fen 5k3/3P5/5a3/5r3/9/9/9/4B4/4K2R1/6B2 b - - 0 68 moves f6f5 h1h9', 'f9f8'],
  ['position fen 2b6/1r2k4/4b4/9/9/9/3R5/3A5/5p3/3K5 w - - 0 68 moves d3d4 b8b0', 'd0d1'],
]) {
  engine.uci(position);
  const proof = await search(`go movetime 2000 puzzlemate 14 searchmoves ${defense}`);
  if (
    !proof.some(s => s.includes(' score nomate 14 proved ') && s.endsWith(' pv ' + defense)) ||
    proof.at(-1) !== 'bestmove ' + defense
  )
    throw new Error(`Missing fortress defense:\n${proof.join('\n')}`);
}

async function expectWin(position, turns, minimum = 1) {
  engine.uci(position);
  const continuation = await search(`go movetime 1000 puzzlemate ${turns}`);
  const result = continuation.findLast(s => s.startsWith('info depth '));
  const distance = Number(result?.match(/ score mate -(\d+) /)?.[1]);
  const pv = result?.split(' pv ')[1]?.trim().split(/\s+/);
  if (
    !pv ||
    !(distance >= minimum && distance <= turns) ||
    /bound/.test(result) ||
    pv.length !== 2 * distance ||
    continuation.at(-1).split(' ')[1] !== pv[0]
  )
    throw new Error(`Missing a quiet mate:\n${continuation.join('\n')}`);
  engine.uci(position + ' ' + pv.join(' '));
  const terminal = await search('go depth 1');
  if (terminal.at(-1) !== 'bestmove (none)')
    throw new Error(`Nonterminal mating line:\n${terminal.join('\n')}`);
}

// Same material and setup, but the published attack wins.
await expectWin(sparse + ' b1d1', 14);

// A later departure in LHacL. The rules verifier covered all 20 defenses
// and exhaustive search ruled out a win in five. Reuse the same table.
engine.uci('setoption name Threads value 3');
const atLimit =
  'position fen 2b1ka1r1/4a4/4b4/p3p1R1p/7R1/8P/P8/B3K2cN/2r6/1c1A1AB2 w - - 0 26 moves h5h9 c1c2 e2e1 h2a2 h9f9 e9f9';
engine.uci(atLimit);
const short = await search('go movetime 1000 puzzlemate 5');
const final = short.findLast(s => s.startsWith('info depth '));
if (!final || / score mate -[1-5] |bound/.test(final) || short.at(-1) === 'bestmove (none)')
  throw new Error(`Invalid five-turn result:\n${short.join('\n')}`);
await expectWin(atLimit, 6, 6);
engine.uci('setoption name Threads value 1');
// Unpublished 5t8kP deviation. The reference mate in six includes four
// quiet attacks. Any terminal strategy inside the real allowance qualifies.
const quiet = 'position fen 3k1ab2/4a4/9/9/2b3p2/C1B5P/1R1rP1P2/c3BK3/1p7/9 w - - 38 55 moves b3b2 d3d5';
await expectWin(quiet, 14);
// FDpbx used to reach the engine's maximum iteration with a short
// counter-mate. It can stop early once the counterattack is verified.
engine.uci(
  'position fen C8/5k3/4b4/p8/4PNn2/9/Pr2c4/4B4/4A4/2R1KAB2 b - - 0 55 moves g5f3 c0c8 f8f9 c8c9 f9f8 c9c8 f8f9 f5g7 f9e9 c8e8',
);
const counter = await search('go movetime 2000 puzzlemate 4');
const escape = counter.findLast(s => s.startsWith('info depth '));
if (!escape?.includes(' score nomate 4 proved ') || counter.at(-1) !== 'bestmove ' + escape.split(' pv ')[1])
  throw new Error(`Unverified counter-mate:\n${counter.join('\n')}`);

// On an unresolved position the same search must continue past one
// second. The engine reserves 60 ms to deliver its move to the caller.
engine.uci(
  'position fen 3k1ab2/4a4/4c3b/p4N2p/9/PN7/8P/3nB4/2C1K2n1/2BA1A3 w - - 0 39 moves e1f1 h1g3 f1f2 e7f7 f6d5 d2e4 d5e3 e4f6 e3f5 g3f5 f2f1 f6d5',
);
const started = performance.now();
const extended = await search('go movetime 2000 puzzlemate 6');
const elapsed = performance.now() - started;
const answer = extended.findLast(s => s.startsWith('info depth '));
if (
  !answer ||
  answer.includes('bound') ||
  extended.at(-1).split(' ')[1] !== answer.split(' pv ')[1]?.split(' ')[0] ||
  (elapsed < 1900 && !/ score (mate -[1-6] |nomate 6 proved )/.test(answer))
)
  throw new Error(`Unexpected extended search after ${elapsed} ms:\n${extended.join('\n')}`);
console.log('Confirmed counterattack and continuous search', Math.round(elapsed), 'ms');
engine.uci('position startpos');
const regular = await search('go depth 5');
if (
  !regular.some(s => s.startsWith('info depth 5 ') && s.includes(' score cp ')) ||
  !regular.some(s => s.startsWith('info string NNUE evaluation using')) ||
  regular.some(s => s.includes(' proved '))
)
  throw new Error(`Puzzle results leaked into normal analysis:\n${regular.join('\n')}`);
console.log('Bounded search proves both the mate and the shorter escape, then returns to normal analysis');
engine.uci('quit');

// Exercise the native streaming decoder, independently of the adapter's SHA-256
// check. A prefix that parses correctly but lacks the end of its frame must fail.
for (const broken of [network.subarray(0, 100), network.subarray(0, network.length - 1)]) {
  const rejected = await createPikafish.default();
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      rejected.uci('quit');
      reject(new Error('Truncated network was not rejected'));
    }, 10000);
    rejected.listen = () => {};
    rejected.onError = message => {
      clearTimeout(timer);
      if (message === 'Pikafish could not initialize the NNUE network') resolve();
      else reject(new Error(message));
    };
    rejected.setNnueBuffer(broken);
    rejected.uci('isready');
  });
}
console.log('Native decoder rejects both early and late truncated NNUE frames');
