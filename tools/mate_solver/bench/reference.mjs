// SPDX-License-Identifier: GPL-3.0-or-later
// Offline measurement only. Never import the reference results into playback.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual, parseArgs } from 'node:util';

import { reservedGames } from './holdout.mjs';

const { values: args } = parseArgs({
  options: {
    db: { type: 'string', default: 'data/local/puzzle-catalog.sqlite3' },
    dir: { type: 'string', default: '.tools/mate-quality' },
    engine: { type: 'string' },
    network: { type: 'string', default: '.runtime/pikafish/pikafish.nnue' },
    jobs: { type: 'string', default: '6' },
    limit: { type: 'string' },
    step: { type: 'string', default: 'screen' },
    split: { type: 'string' },
    source: { type: 'string' },
    census: { type: 'boolean' },
    stress: { type: 'boolean' },
    'single-pass': { type: 'boolean' },
  },
});
const jobs = Number(args.jobs);
if (args['single-pass'] && (args.step !== 'strategies' || args.stress))
  throw Error('Use --single-pass with an ordinary strategies run');
if (!Number.isInteger(jobs) || jobs < 1 || jobs > 16) throw Error('Expected 1 to 16 jobs');
if (!args.engine && args.step !== 'audit') throw Error('Choose the offline engine explicitly with --engine');
mkdirSync(args.dir, { recursive: true });
const path = name => args.dir + '/' + name + '.jsonl';
const rows = name =>
  existsSync(path(name))
    ? readFileSync(path(name), 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse)
    : [];
const hash = key =>
  createHash('sha256')
    .update('regular-mate-v1/' + key)
    .digest('hex');
const toEngine = m => m.replace(/\d+/g, r => String(Number(r) - 1));
const hashInt = key => Number.parseInt(hash(key).slice(0, 8), 16);
const sort = a => a.sort((x, y) => x.order.localeCompare(y.order));
const normal = 'depth 34 nodes 6000000';
const deep = 'depth 40 nodes 36000000';

function inputs() {
  const db = new DatabaseSync(args.db, { readOnly: true });
  const get = db.prepare('select value from catalog_metadata where key=?');
  const snapshot = JSON.parse(get.get('snapshotId').value);
  const data = [];
  for (const row of db.prepare('SELECT document FROM catalog_live').iterate()) {
    const p = JSON.parse(row.document);
    if (!p.retired && p.playback?.objective === 'mate') data.push(p);
  }
  db.close();
  console.log(snapshot, data.length, 'active mates');
  const list = [];
  for (const { _id: puzzle, line, fen, gameId, playback } of data) {
    const solutions = playback.solutions;
    const n = Math.ceil(solutions[0].length / 2);
    if (solutions.some(s => s.length !== 2 * n - 1)) throw Error('Mixed lengths ' + puzzle);
    const game = gameId || puzzle;
    const bucket = hashInt('split/' + game) % 100;
    const split = bucket < 25 ? 'train' : bucket < 40 ? 'validation' : 'test';
    const sample = solutions[hashInt('line/' + puzzle) % solutions.length];
    const turns = [0];
    if (n > 1) turns.push(1 + (hashInt('turn/' + puzzle) % (n - 1)));
    for (const turn of turns) {
      const id = puzzle + '-' + turn;
      const prefix = sample.slice(0, 2 * turn);
      const published = [
        ...new Set(
          solutions.filter(s => prefix.every((v, i) => s[i] === v)).map(s => toEngine(s[prefix.length])),
        ),
      ];
      list.push({
        id,
        puzzle,
        game,
        split,
        order: hash('order/' + id),
        fen,
        n,
        turn,
        published,
        moves: [line.split(' ')[0], ...prefix].map(toEngine),
        remaining: (n === 2 ? 4 : 3 * n) - turn - 1,
      });
    }
  }
  return sort(list);
}

// Check the whole sampling frame, including puzzles without alternatives.
// This deliberately does not consult any candidate's detection results.
function audit() {
  const expected = inputs();
  const sampled = rows('screen');
  const byId = new Map(sampled.map(c => [c.id, c]));
  if (byId.size !== sampled.length || sampled.length !== expected.length)
    throw Error('Incomplete or duplicate puzzle prefixes');
  for (const { moves, ...fields } of expected) {
    const c = byId.get(fields.id);
    const prefix = c?.skipped ? c.moves : c?.moves.slice(0, -1);
    if (
      !c ||
      !isDeepStrictEqual(prefix, moves) ||
      Object.entries(fields).some(([key, value]) => !isDeepStrictEqual(c[key], value)) ||
      (c.skipped ? c.skipped !== 'forced' : c.published.includes(c.moves.at(-1)))
    )
      throw Error('Catalog or sampled move changed at ' + fields.id);
  }
  const live = sampled.filter(c => c.defenses > 0);
  const counts = list => Object.fromEntries([...Map.groupBy(list, c => c.n)].map(([k, a]) => [k, a.length]));
  console.log('Stored lengths', counts(expected.filter(c => c.turn === 0)));
  console.log('Prefixes', expected.length, 'without an alternative', sampled.filter(c => c.skipped).length);
  console.log(
    'Nonterminal deviations',
    live.length,
    'puzzles',
    new Set(live.map(c => c.puzzle)).size,
    'games',
    new Set(live.map(c => c.game)).size,
  );
  const long = new Map(live.filter(c => c.remaining > 3).map(c => [c.id, c]));
  const refs = rows('oracle').filter(c => c.remaining > 3);
  for (const { oracle, ...c } of refs) {
    if (!oracle || !isDeepStrictEqual(c, long.get(c.id))) throw Error('Invalid reference row ' + c.id);
    long.delete(c.id);
  }
  if (long.size) throw Error(long.size + ' long positions still lack a reference search');
  console.log('Long references', refs.length, 'short positions', live.length - refs.length);
}

function open() {
  const process = spawn(args.engine, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const input = createInterface({ input: process.stdout })[Symbol.asyncIterator]();
  const send = cmd => process.stdin.write(cmd + '\n');
  const call = async (cmd, end) => {
    send(cmd);
    const lines = [];
    for (;;) {
      const { value, done } = await input.next();
      if (done) throw Error('Unexpected engine EOF ' + lines.slice(-3));
      if (value.startsWith(end)) return { lines, result: value };
      lines.push(value);
    }
  };
  async function init() {
    await call('uci', 'uciok');
    send('setoption name EvalFile value ' + args.network);
    await call('isready', 'readyok');
  }
  function position(c, moves = c.moves) {
    // No capture clock in unrestricted puzzles. Keep the original source FEN for referee replay.
    const fen = c.fen.split(' ').slice(0, 2).join(' ') + ' - - 0 1';
    send('position fen ' + fen + ' moves ' + moves.join(' '));
  }
  async function legal() {
    const { lines } = await call('go perft 1', 'Nodes searched:');
    return lines.flatMap(s => (/^([a-i]\d[a-i]\d): 1$/.test(s) ? [s.slice(0, 4)] : []));
  }
  async function search(limits) {
    const { lines, result } = await call('go ' + limits, 'bestmove');
    const best = result.split(' ')[1];
    for (const line of lines.reverse()) {
      const match = line.match(/^info depth (\d+) .*? score (cp|mate) (-?\d+) nodes (\d+) .*? pv (.*)$/);
      if (!match) continue;
      const pv = match[5].trim().split(' ');
      if (pv[0] === best)
        return { depth: Number(match[1]), [match[2]]: Number(match[3]), nodes: Number(match[4]), pv };
    }
    return { best };
  }
  async function screen(c) {
    send('ucinewgame');
    position(c);
    const all = await legal();
    if (c.published.some(m => !all.includes(m))) throw Error('Illegal stored move ' + c.id);
    const alternatives = all.filter(m => !c.published.includes(m));
    if (!alternatives.length) return { ...c, skipped: 'forced' };
    const result = await search('nodes 65000 searchmoves ' + alternatives.join(' '));
    const move = result.pv?.[0] || result.best;
    if (!alternatives.includes(move)) throw Error('Invalid alternative ' + c.id);
    const moves = [...c.moves, move];
    position(c, moves);
    const defenses = (await legal()).length;
    return { ...c, moves, defenses, screen: { ...result, pv: undefined } };
  }
  async function sample(c) {
    // Give every other unpublished move the same chance. No evaluation
    // or reference result is used to choose between these alternatives.
    position(c);
    const available = (await legal()).filter(m => m !== c.screened && !c.published.includes(m)).sort();
    if (!available.length) return { ...c, skipped: 'no other move' };
    const move = available[hashInt('sample/' + c.id) % available.length];
    const moves = [...c.moves, move];
    position(c, moves);
    return { ...c, moves, defenses: (await legal()).length };
  }
  async function reference(c, limits) {
    send('ucinewgame');
    position(c);
    if (args.step === 'strategies') {
      // Extract the original reference first. If it lacks some branches,
      // try a larger table and a deeper search for an independent witness.
      // Never pass these traces to playback or change the sampled cohort.
      // A complete strategy can be longer than the reference PV. Try to
      // certify its reported distance as well, without losing a valid win
      // at the real allowance if the tighter attempts are inconclusive.
      const target = /^M[1-9]\d*$/.test(c.group)
        ? Math.min(c.remaining, Number(c.group.slice(1)))
        : c.remaining;
      const attempts = [
        { hash: 16, early: false, budget: limits },
        { hash: 128, early: false, budget: limits },
        { hash: 128, early: true, budget: deep },
        { hash: 32, early: true, target, budget: 'depth 44 nodes 7000000' },
        { hash: 192, early: false, budget: 'depth 44 nodes 18000000' },
      ];
      let best;
      let hash = 16;
      try {
        for (const attempt of args['single-pass'] ? attempts.slice(0, 1) : attempts) {
          if (hash !== attempt.hash) {
            hash = attempt.hash;
            send('setoption name Hash value ' + hash);
          }
          if (attempt !== attempts[0]) {
            send('ucinewgame');
            position(c);
          }
          const query = attempt.early ? 'go mate ' + (attempt.target ?? c.remaining) : 'go';
          const { lines } = await call(query + ' ' + attempt.budget, 'bestmove');
          const result = lines.find(line => line.startsWith('info string strategy '));
          const [, , , length, boards, moves] = result?.split(' ') ?? [];
          if (Number(length) > 0 && Number(length) <= c.remaining) {
            if (!moves || !/^([a-i]\d[a-i]\d)+$/.test(moves)) throw Error('Invalid strategy at ' + c.id);
            if (!best || Number(length) < best.length)
              best = { id: c.id, length: Number(length), boards: Number(boards), moves, ...attempt };
            if (best.length <= target) return best;
          }
        }
        return best ?? { id: c.id, unknown: 'incomplete' };
      } finally {
        if (hash !== 16) send('setoption name Hash value 16');
      }
    }
    const r = await search(limits);
    if (r.mate < 0 && r.pv.length % 2 === 0) {
      position(c, c.moves.concat(r.pv));
      r.terminal = (await legal()).length === 0;
    }
    return { ...c, [args.step]: r };
  }
  return { init, screen, sample, reference, close: () => send('quit') };
}
const stage = args.step;
let cases;
if (stage === 'audit') {
  audit();
  process.exit(0);
}
if (stage === 'screen') cases = inputs();
else if (stage === 'sample') {
  // One independently selected point per eligible held-out game. Exclude
  // the previously screened move even when it was an immediate win.
  const screened = rows('screen');
  const seen = reservedGames(screened);
  cases = [];
  for (const c of sort(screened)) {
    if (c.split !== 'test' || seen.has(c.game) || c.skipped || c.remaining <= 3) continue;
    seen.add(c.game);
    const { id, puzzle, game, split, order, fen, n, turn, published, remaining, moves } = c;
    cases.push({
      id: id + '-random',
      puzzle,
      game,
      split,
      order,
      fen,
      n,
      turn,
      published,
      remaining,
      moves: moves.slice(0, -1),
      screened: moves.at(-1),
    });
  }
} else if (stage === 'unranked') cases = rows('sample').filter(c => c.defenses > 0);
else if (stage === 'repeat') {
  // The player already deviated once. Follow one certified defense, then
  // exclude the retained continuation just as playback does on a second miss.
  const wins = new Map(
    rows('allshort-oracle')
      .filter(r => r.status === 'win')
      .map(r => [r.id, r.pv]),
  );
  cases = rows('screen').flatMap(c => {
    const pv = wins.get(c.id);
    if (!pv || c.remaining < 2) return [];
    return [
      {
        id: c.id + '-again',
        puzzle: c.puzzle,
        game: c.game,
        split: c.split,
        order: c.order,
        fen: c.fen,
        n: c.n,
        turn: c.turn + 1,
        remaining: c.remaining - 1,
        moves: [...c.moves, pv[0]],
        published: [pv[1]],
      },
    ];
  });
} else if (stage === 'follow' || stage === 'six') {
  // Once the prefix has left the stored tree, playback retains one line.
  // The separate six-turn challenge advances on real retained lines until
  // the next deviation will leave exactly six solver moves. Never shorten
  // an allowance or use a candidate search to decide which boards to test.
  const six = stage === 'six';
  const reserved = six ? reservedGames(rows('screen')) : new Set();
  const sources = rows('oracle');
  if (six) sources.push(...rows('following'));
  cases = sources.flatMap(c => {
    if (six && reserved.has(c.game)) return [];
    const { pv, terminal, mate } = c.following ?? c.oracle;
    if (c.remaining <= 3 || !terminal || !(mate < 0 && -mate <= c.remaining) || pv.length !== -2 * mate)
      return [];
    const scheduled = 1 + (hashInt('follow/' + c.id) % -mate);
    const turns = six ? c.remaining - 6 : scheduled;
    if (turns < 1 || turns > -mate || turns >= c.remaining) return [];
    if (six && !c.following && turns === scheduled) return [];
    return [
      {
        id: c.id + '-' + stage,
        puzzle: c.puzzle,
        game: c.game,
        split: c.split,
        order: six ? hash('six/' + c.id) : c.order,
        fen: c.fen,
        n: c.n,
        turn: c.turn + turns,
        remaining: c.remaining - turns,
        moves: [...c.moves, ...pv.slice(0, turns * 2 - 1)],
        published: [pv[turns * 2 - 1]],
      },
    ];
  });
} else if (stage === 'following') cases = rows('follow').filter(c => c.defenses > 0);
else if (stage === 'atlimit') cases = rows('six').filter(c => c.defenses > 0);
else if (stage === 'reference') {
  // Audit a deterministic sub-sample of the weaker screen scores, too.
  cases = rows('screen').filter(
    c => c.defenses > 0 && (c.screen.mate > 0 || c.screen.cp >= 250 || hashInt('audit/' + c.id) % 32 === 0),
  );
} else if (stage === 'oracle') {
  // Separate, unrestricted, fixed-depth reference. No proof probe or time limit.
  // The complete study runs every longer position regardless of screen score.
  // short.mjs covers the other positions with exhaustive minimax.
  cases = rows('screen').filter(
    c =>
      c.defenses > 0 &&
      (args.census
        ? c.remaining > 3
        : c.screen.mate > 0 || c.screen.cp >= 250 || hashInt('audit/' + c.id) % 32 === 0),
  );
} else if (stage === 'deep') {
  cases = rows('oracle').filter(
    c => c.oracle.cp <= -350 || (c.oracle.mate < 0 && (!c.oracle.terminal || -c.oracle.mate > c.remaining)),
  );
} else if (stage === 'stress') {
  // Additional, deliberately hard sample. Keep its results separate from
  // the main study. Selection does not depend on any candidate's misses.
  cases = rows('oracle').filter(
    c =>
      c.remaining > 3 &&
      c.order.slice(0, 2) < '22' &&
      (c.oracle.cp <= -600 || (c.oracle.mate < 0 && (!c.oracle.terminal || -c.oracle.mate > c.remaining))),
  );
} else if (['review', 'strategies'].includes(stage) && args.source)
  cases = JSON.parse(readFileSync(args.source, 'utf8'));
else throw Error('Invalid step');
const completed = new Set(rows(stage).map(c => c.id));
cases = cases.filter(c => !completed.has(c.id) && (!args.split || c.split === args.split));
if (stage !== 'strategies' && stage !== 'review') sort(cases);
cases = cases.slice(0, args.limit && Number(args.limit));
const start = Date.now();
let done = 0,
  next = 0,
  halted = false;
console.log(stage, 'remaining', cases.length, 'completed', completed.size);
async function worker() {
  const engine = open();
  let c;
  try {
    await engine.init();
    while (!halted && (c = cases[next++])) {
      let result;
      if (stage === 'sample') result = await engine.sample(c);
      else if (['screen', 'repeat', 'follow', 'six'].includes(stage)) result = await engine.screen(c);
      else {
        const ordinary =
          stage === 'oracle' ||
          stage === 'following' ||
          stage === 'atlimit' ||
          stage === 'unranked' ||
          (stage === 'strategies' && !args.stress);
        const limits = stage === 'reference' ? 'depth 32 nodes 5000000' : ordinary ? normal : deep;
        result = await engine.reference(c, limits);
      }
      appendFileSync(path(stage), JSON.stringify(result) + '\n');
      if (++done % 250 === 0) console.log(stage, done, Math.round((Date.now() - start) / 1000), 's');
    }
  } catch (error) {
    halted = true;
    console.error('At', c?.id);
    throw error;
  } finally {
    engine.close();
  }
}
await Promise.all(Array.from({ length: Math.min(jobs, cases.length) }, worker));
console.log(stage, done, 'done');
