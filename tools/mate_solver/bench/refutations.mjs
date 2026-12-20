// SPDX-License-Identifier: GPL-3.0-or-later
// Run the independent full-move referee on a frozen cohort, or require
// the precise defense a timed client actually selected. A miss is unknown.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    corpus: { type: 'string' },
    engine: { type: 'string' },
    output: { type: 'string' },
    observations: { type: 'string', multiple: true },
    jobs: { type: 'string', default: '2' },
    nodes: { type: 'string', default: '200000' },
    resume: { type: 'boolean' },
  },
});
const { corpus, engine, output, observations } = values;
const jobs = Number(values.jobs),
  nodes = Number(values.nodes);
if (
  !corpus ||
  !engine ||
  !output ||
  !Number.isInteger(jobs) ||
  jobs < 1 ||
  jobs > 16 ||
  !Number.isSafeInteger(nodes) ||
  nodes < 1
)
  throw Error('Expected --corpus, --engine, --output, a positive node cap and 1..16 jobs');
const read = path => readFileSync(path, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const ui = move => move.replace(/\d/g, n => String(Number(n) + 1));
const cases = JSON.parse(readFileSync(corpus, 'utf8'));
const byId = new Map(cases.map(c => [c.id, c]));
if (byId.size !== cases.length) throw Error('Duplicate id');
const work = new Map();
function add(c, defense) {
  if (defense && (!/^[a-i]\d[a-i]\d$/.test(defense) || !c.legal.includes(ui(defense))))
    throw Error('Illegal proposal at ' + c.id);
  const key = c.id + '/' + defense;
  work.set(key, { c, defense, key });
}
if (observations) {
  for (const file of observations) {
    const rows = read(file);
    if (new Set(rows.map(r => r.id)).size !== cases.length || rows.length !== cases.length)
      throw Error('Expected a complete run');
    for (const r of rows) {
      const c = byId.get(r.id);
      if (!c) throw Error('Unrecognised observation');
      if (r.noMate !== undefined) {
        if (!r.best || r.noMate !== c.remaining || r.bound || r.pv.length !== 1 || r.pv[0] !== r.best)
          throw Error('Malformed escape at ' + c.id);
        add(c, r.best);
      }
    }
  }
} else for (const c of cases) add(c, '');
if (values.resume) {
  for (const r of read(output)) {
    const key = r.id + '/' + r.proposal;
    const item = work.get(key);
    if (
      !item ||
      r.limit !== nodes ||
      r.remaining !== item.c.remaining ||
      r.fen !== item.c.fen ||
      r.moves.join() !== item.c.moves.join()
    )
      throw Error('Inconsistent resume at ' + key);
    work.delete(key);
  }
} else writeFileSync(output, '', { flag: 'wx' });
const queue = [...work.values()];
let index = 0,
  completed = 0,
  held = 0,
  failed = false;
async function worker() {
  const process = spawn(engine, [String(nodes)], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const closed = once(process, 'exit');
  const results = createInterface({ input: process.stdout })[Symbol.asyncIterator]();
  let exitCode;
  try {
    while (!failed && index < queue.length) {
      const { c, defense } = queue[index++];
      const fen = c.fen.split(' ').slice(0, 2).join(' ') + ' - - 0 1';
      process.stdin.write([c.id, fen, c.moves.join(' '), c.remaining, defense].join('\t') + '\n');
      const { value } = await results.next();
      if (!value) throw Error('Unexpected end at ' + c.id);
      const [id, turns, move, count] = value.split('\t');
      if (
        id !== c.id ||
        Number(turns) !== c.remaining ||
        !(Number(count) <= nodes) ||
        (move !== '?' && ((defense && move !== defense) || !c.legal.includes(ui(move))))
      )
        throw Error('Invalid referee response at ' + c.id);
      const record = {
        id,
        fen: c.fen,
        moves: c.moves,
        remaining: c.remaining,
        proposal: defense,
        defense: move === '?' ? null : move,
        nodes: Number(count),
        limit: nodes,
      };
      appendFileSync(output, JSON.stringify(record) + '\n');
      held += Number(move !== '?');
      if (++completed % 250 === 0) console.log({ completed, held, total: queue.length });
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    process.stdin.end();
    [exitCode] = await closed;
  }
  if (exitCode !== 0) throw Error('Referee failed');
}
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, worker));
console.log({ completed, held, unknown: completed - held });
