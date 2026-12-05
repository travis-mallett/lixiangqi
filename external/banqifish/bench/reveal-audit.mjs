// Compare the production reveal policy to the existing opening generator's
// full-width policy on the same public positions, with identical leaf evaluation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { search } from '../../../public/banqi-engine/banqifish-worker-v1.js';
import { engineFiles, fixedHorizonEngine, random } from './engine.mjs';
import { deal, referee } from './referee.mjs';

const [referencePath, countArg = '64', seedArg = '9121000', mode = 'survey'] = process.argv.slice(2);
if (!referencePath) throw Error('Supply a WASM built with --full-reveal-reference');
assert(['survey', 'continuations'].includes(mode));
const deals = Number(countArg);
const firstSeed = Number(seedArg);
assert(Number.isSafeInteger(deals) && deals > 0 && Number.isSafeInteger(firstSeed));
const [directory, , wasm] = engineFiles('fish');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const release = await readFile(new URL(wasm, directory));
const reference = await readFile(referencePath);
const instance = async bytes => (await WebAssembly.instantiate(bytes)).instance.exports;
const player = await instance(release);

function fixedHorizon(core) {
  // Keep raw bounded utility for comparisons. The cp display can round two
  // distinct expectations to the same printed score.
  const adapter = {
    ...fixedHorizonEngine(core, 2),
    scoreCp: value => value,
  };
  return history => search(adapter, history, 10);
}

const selective = fixedHorizon(await instance(release));
const full = fixedHorizon(await instance(reference));
const isFlip = move => move.slice(0, 2) === move.slice(2);
function best(lines) {
  const score = Math.max(...lines.map(row => row.score));
  return lines.filter(l => l.score === score);
}
function play(history, legal) {
  const result = search(player, history, 10);
  assert.deepEqual(result.lines.map(l => l.move).sort(), legal.split(' ').sort());
  return result.move;
}
function remember(history, fen) {
  if (fen.split(' ')[4] === '0') history.length = 0;
  history.push(fen);
}

// Change one decision on each fresh deal and then freeze both players. A
// tied teacher keeps the bot action. Each independent deal contributes once.
async function continuations(arbiter) {
  const differences = [];
  let changed = 0;
  async function finish(id, state, history, move, seat) {
    while (state[1] === '*') {
      state = await arbiter.request(id + '\t' + move);
      if (state[1] !== '*') break;
      remember(history, state[0]);
      move = play(history, state[3]);
    }
    return state[1] === '1/2-1/2' ? 0.5 : Number((state[1] === '1-0') === (seat === 'w'));
  }
  for (let seed = firstSeed; seed < firstSeed + deals; ++seed) {
    const deck = deal(seed);
    const history = [],
      prefix = [];
    let state = await arbiter.request('base\tdeal\t' + deck);
    let difference = 0;
    while (state[1] === '*') {
      const [fen, , , legal] = state;
      remember(history, fen);
      const move = play(history, legal);
      if (fen.split(' ')[0].split('*').length - 1 === 27) {
        const top = best(full(history).lines);
        if (!top.some(l => l.move === move)) {
          ++changed;
          let copy = await arbiter.request('branch\tdeal\t' + deck);
          for (const action of prefix) copy = await arbiter.request('branch\t' + action);
          assert.deepEqual(copy, state);
          const seat = fen.split(' ')[1];
          const control = await finish('base', state, [...history], move, seat);
          const teacher = await finish('branch', copy, [...history], top[0].move, seat);
          difference = teacher - control;
        }
        break;
      }
      prefix.push(move);
      state = await arbiter.request('base\t' + move);
    }
    differences.push(difference);
  }
  const avg = differences.reduce((a, b) => a + b, 0) / deals;
  const rng = random(0xc23e);
  const draws = Array.from({ length: 10000 }, () => {
    let sum = 0;
    for (let i = 0; i < deals; ++i) sum += differences[Math.floor((rng() / 2 ** 32) * deals)];
    return sum / deals;
  }).sort((a, b) => a - b);
  return {
    firstSeed,
    deals,
    changed,
    meanScoreDifference: avg,
    paired95: [draws[250], draws[9749]],
    countsByDifference: Object.fromEntries(
      [-1, -0.5, 0, 0.5, 1].map(d => [d, differences.filter(v => v === d).length]),
    ),
  };
}
if (mode === 'continuations') {
  const ref = referee();
  try {
    console.log(JSON.stringify(await continuations(ref), null, 2));
  } finally {
    ref.close();
  }
} else await survey();

async function survey() {
  const byCover = new Map([27, 16, 6, 3, 0].map(n => [n, []]));
  const digest = createHash('sha256');
  const endings = {};
  const decisions = { book: 0, manyCovers: 0, lastCovers: 0, openFourOrMore: 0, openThreeOrFewer: 0 };
  const arbiter = referee();
  try {
    for (let seed = firstSeed; seed < firstSeed + deals; ++seed) {
      const seen = new Set();
      let state = await arbiter.request('game\tdeal\t' + deal(seed));
      const history = [];
      while (state[1] === '*') {
        const [fen, , , legal] = state;
        const [placement] = fen.split(' ');
        const covers = placement.split('*').length - 1;
        const faces = (placement.match(/[a-z]/gi) || []).length;
        remember(history, fen);
        const move = play(history, legal);
        const phase =
          covers >= 31
            ? 'book'
            : covers > 3
              ? 'manyCovers'
              : covers
                ? 'lastCovers'
                : faces > 3
                  ? 'openFourOrMore'
                  : 'openThreeOrFewer';
        ++decisions[phase];
        if (byCover.has(covers) && !seen.has(covers)) {
          seen.add(covers);
          digest.update(JSON.stringify([seed, history]) + '\n');
          const approx = selective(history);
          const exhaustive = full(history);
          const byMove = new Map(exhaustive.lines.map(l => [l.move, l.score]));
          assert.deepEqual([...byMove.keys()].sort(), legal.split(' ').sort());
          assert.deepEqual(approx.lines.map(l => l.move).sort(), legal.split(' ').sort());
          if (covers <= 3) assert(approx.lines.every(l => byMove.get(l.move) === l.score));
          const winners = best(exhaustive.lines);
          const choices = best(approx.lines);
          const gap = winners[0].score - Math.max(...choices.map(l => byMove.get(l.move)));
          byCover.get(covers).push({
            seed,
            fen,
            gap,
            selectiveTop: choices.map(l => l.move),
            fullTop: winners.map(l => l.move),
            changesType: !choices.some(a => winners.some(b => isFlip(a.move) === isFlip(b.move))),
            gameMoveGap: winners[0].score - byMove.get(move),
            selectiveNodes: approx.nodes,
            fullNodes: exhaustive.nodes,
          });
        }
        state = await arbiter.request('game\t' + move);
      }
      const [finalFen, , reason] = state;
      const tally = (endings[reason] ??= { games: 0, withCovers: 0 });
      ++tally.games;
      if (finalFen.split(' ')[0].includes('*')) ++tally.withCovers;
    }
  } finally {
    arbiter.close();
  }

  function summarize(rows) {
    if (!rows.length) return { positions: 0 };
    const mean = key => rows.reduce((sum, r) => sum + r[key], 0) / rows.length;
    const largest = rows.reduce((a, b) => (a.gap >= b.gap ? a : b));
    return {
      positions: rows.length,
      disjointBest: rows.filter(r => r.gap > 0).length,
      differentActionType: rows.filter(r => r.changesType).length,
      gameMoveBelowReference: rows.filter(r => r.gameMoveGap > 0).length,
      meanSelectiveNodes: mean('selectiveNodes'),
      meanFullNodes: mean('fullNodes'),
      meanGapInUtility: mean('gap'),
      ...(largest.gap > 0 && { largestDisagreement: largest }),
    };
  }
  console.log(
    JSON.stringify(
      {
        releaseSha256: sha(release),
        referenceSha256: sha(reference),
        firstSeed,
        deals,
        corpusSha256: digest.digest('hex'),
        depth: 2,
        captureExtensions: 2,
        decisions,
        endings,
        byCover: Object.fromEntries([...byCover].map(([n, rows]) => [n, summarize(rows)])),
      },
      null,
      2,
    ),
  );
}
