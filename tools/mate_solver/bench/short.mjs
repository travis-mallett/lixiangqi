// SPDX-License-Identifier: GPL-3.0-or-later
// Exhaust the game trees of sampled deviations with few turns left.
// Never load the reference or the catalog into the browser or Android runner.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

import { reservedGames } from './holdout.mjs';

const {
  values,
  positionals: [stage],
} = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: 'string', default: '.tools/mate-quality' },
    name: { type: 'string', default: 'allshort' },
    source: { type: 'string', default: 'screen' },
    engine: { type: 'string' },
    jobs: { type: 'string', default: '2' },
    horizon: { type: 'string' },
    shorter: { type: 'string' },
    nodes: { type: 'string' },
    split: { type: 'string' },
    holdout: { type: 'boolean' },
    observations: { type: 'string', multiple: true, default: [] },
  },
});
const { dir, name } = values;
const path = ext => dir + '/' + name + ext;
const read = file => readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const convert = a => a.join(' ').replace(/\d/g, r => String(Number(r) + 1));
const stringify = x => x.map(r => JSON.stringify(r) + '\n').join('');
const reference = path('-oracle.jsonl');
const horizon = Number(values.horizon);
const shorter = Number(values.shorter);
const nodes = Number(values.nodes);
if (
  values.nodes !== undefined &&
  (!Number.isSafeInteger(nodes) || nodes < 1 || !(shorter >= 5 || horizon >= 4))
)
  throw Error('An explicit node limit requires a search of four or more turns');
if (
  values.shorter !== undefined &&
  (stage !== 'reference' ||
    !Number.isInteger(shorter) ||
    shorter < 2 ||
    shorter > 7 ||
    values.horizon ||
    values.split ||
    values.holdout ||
    name === 'allshort' ||
    name === values.source)
)
  throw Error('Use reference --shorter 2..7 with an assembled cohort and a distinct audit name');
if (values.horizon && !(Number.isInteger(horizon) && horizon >= 1 && horizon <= 48))
  throw Error('Set a horizon of 1..48 turns');
const subset = () => {
  // Verify a lower bound for the measured distance separately. Playback
  // and the timed benchmark always use the unmodified allowance.
  if (shorter)
    return JSON.parse(readFileSync(dir + '/' + values.source + '.json', 'utf8')).filter(
      c => c.group === 'M' + shorter && c.remaining >= shorter,
    );
  const rows = read(dir + '/' + values.source + '.jsonl').filter(
    c =>
      c.defenses > 0 &&
      (!values.split || c.split === values.split) &&
      (values.horizon ? c.remaining === horizon : c.remaining <= 3),
  );
  if (!values.holdout) return rows;
  if (values.split !== 'test' || !(values.source === 'follow' || (values.source === 'six' && horizon === 6)))
    throw Error('A short holdout must use subsequent moves from the test split');
  const seen = reservedGames(read(dir + '/screen.jsonl'));
  return rows
    .sort((a, b) => a.order.localeCompare(b.order))
    .filter(c => {
      if (seen.has(c.game)) return false;
      seen.add(c.game);
      return true;
    });
};
const checkUnique = list => {
  if (new Set(list.map(c => c.id)).size !== list.length) throw Error('Duplicate id');
};

if (stage === 'reference') {
  const data = subset();
  checkUnique(data);
  const jobs = Number(values.jobs);
  if (!values.engine || !Number.isInteger(jobs) || jobs < 1 || jobs > 16)
    throw Error('Expected executable and worker count');
  const existing = existsSync(reference) ? read(reference) : [];
  checkUnique(existing);
  const ids = new Set(data.map(c => c.id));
  if (
    existing.some(
      r => !ids.has(r.id) || r.shorter !== (shorter || undefined) || r.nodeLimit !== (nodes || undefined),
    )
  )
    throw Error('Existing reference covers a different set or horizon');
  const done = new Set(existing.map(r => r.id));
  const queue = data.filter(c => !done.has(c.id));
  let index = 0,
    count = 0;
  async function worker() {
    const child = spawn(values.engine, nodes ? [String(nodes)] : [], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    const closed = new Promise(resolve => child.once('exit', resolve));
    const input = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    try {
      for (;;) {
        const c = queue[index++];
        if (!c) break;
        const fen = c.fen.split(' ').slice(0, 2).join(' ') + ' - - 0 1';
        const limit = shorter ? shorter - 1 : c.remaining;
        child.stdin.write([c.id, fen, c.moves.join(' '), limit].join('\t') + '\n');
        const result = await input.next();
        if (result.done || JSON.parse(result.value).id !== c.id) throw Error('Invalid result at ' + c.id);
        const record =
          shorter || nodes
            ? JSON.stringify({
                ...JSON.parse(result.value),
                shorter: shorter || undefined,
                nodeLimit: nodes || undefined,
              })
            : result.value;
        appendFileSync(reference, record + '\n');
        if (++count % 500 === 0) console.log('Completed', done.size + count, 'of', data.length);
      }
    } finally {
      child.stdin.end();
    }
    if ((await closed) !== 0) throw Error('Exhaustive verifier failed');
  }
  await Promise.all(Array.from({ length: Math.min(queue.length, jobs) }, worker));
  if (!data.length) throw Error('No qualifying reference positions');
  const results = read(reference);
  if (results.length !== data.length) throw Error('Incomplete reference');
  const undecided = results.filter(r => r.status === 'unknown').length;
  console.log('Exhaustive decisions', results.length - undecided, 'inconclusive', undecided);
} else if (stage === 'prepare') {
  const rows = subset();
  checkUnique(rows);
  const cases = rows.map(({ id, puzzle, game, split, fen, moves, n, turn, remaining, defenses }) => ({
    id,
    puzzle,
    game,
    split,
    fen,
    moves,
    n,
    turn,
    remaining,
    defenses,
    group: 'R' + remaining,
  }));
  const tsv = cases.map(c => [c.id, c.fen, convert(c.moves), c.remaining, ''].join('\t'));
  writeFileSync(path('.input.json'), JSON.stringify(cases));
  writeFileSync(path('.tsv'), tsv.join('\n'));
  console.log(cases.length, 'short positions to replay');
} else if (stage === 'compare') {
  const references = read(reference);
  checkUnique(references);
  const truth = new Map(references.map(r => [r.id, r.status]));
  const cases = JSON.parse(readFileSync(path('.json'), 'utf8'));
  if (!values.observations.length) throw Error('Provide observations');
  for (const file of values.observations) {
    const results = read(file);
    checkUnique(results);
    const map = new Map(results.map(r => [r.id, r]));
    if (map.size !== cases.length) throw Error('Incomplete run ' + file);
    for (const [left, group] of Map.groupBy(cases, c => c.remaining)) {
      const counts = {
        wins: 0,
        losses: 0,
        falsePass: 0,
        falseFail: 0,
        unknown: 0,
        missedWins: 0,
        late: 0,
        detected: 0,
        lateWins: 0,
        provedWins: 0,
        provedEscapes: 0,
        missingReference: 0,
      };
      const elapsed = [];
      for (const c of group) {
        const gold = truth.get(c.id),
          r = map.get(c.id);
        if (!r) throw Error('Missing row ' + c.id);
        if (gold === 'unknown' && left > 3) {
          ++counts.missingReference;
          continue;
        }
        if (!['win', 'loss'].includes(gold)) throw Error('Missing reference ' + c.id);
        const verdict = r.status ?? (r.ok ? 'win' : r.noMate === left ? 'loss' : 'unknown');
        if (verdict === 'win' && gold === 'win') {
          ++counts.detected;
          if (r.proof) ++counts.provedWins;
          if (r.ms > (r.budget ?? 1000)) ++counts.lateWins;
        }
        if (gold === 'win' && verdict !== 'win') ++counts.missedWins;
        if (r.noMate === left) ++counts.provedEscapes;
        if (gold === 'win') ++counts.wins;
        else ++counts.losses;
        if (verdict === 'unknown') ++counts.unknown;
        else if (verdict !== gold) ++counts[gold === 'win' ? 'falseFail' : 'falsePass'];
        if (r.ms > (r.budget ?? 1000)) ++counts.late;
        elapsed.push(r.ms);
      }
      elapsed.sort((a, b) => a - b);
      console.log(
        file,
        left,
        counts,
        'median, p99, max ms',
        [0.5, 0.99, 1].map(p => elapsed[Math.ceil(p * elapsed.length) - 1]),
      );
      if (counts.falsePass || counts.falseFail || (left <= 3 && (counts.missedWins || counts.unknown)))
        process.exitCode = 1;
    }
  }
} else if (stage === 'merge') {
  if (values.source !== 'screen' || values.split || values.horizon)
    throw Error('Only merge the primary study');
  // Include all short distances, with the exhaustive reference taking precedence.
  const refs = read(reference),
    rows = subset();
  checkUnique(refs);
  const byId = new Map(rows.map(c => [c.id, c]));
  if (refs.length !== byId.size) throw Error('Incomplete short reference');
  const assembled = read(dir + '/oracle.jsonl').filter(c => c.remaining > 3);
  for (const r of refs) {
    const c = byId.get(r.id);
    if (!c || !['win', 'loss'].includes(r.status)) throw Error('Invalid row ' + r.id);
    if (r.status === 'win')
      assembled.push({ ...c, suite: { terminal: true, mate: -r.pv.length / 2, pv: r.pv } });
  }
  checkUnique(assembled);
  writeFileSync(
    dir + '/suite.jsonl',
    stringify(
      assembled.map(c => {
        const { oracle, ...row } = c;
        return oracle ? { ...row, suite: oracle } : row;
      }),
    ),
  );
  console.log(assembled.length, 'positions in combined reference');
} else throw Error('Expected reference, prepare, compare or merge');
