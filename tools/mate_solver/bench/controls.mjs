// SPDX-License-Identifier: GPL-3.0-or-later
// Independent negative controls for longer puzzles. The referee picks an
// off-tree move and retains it only if it can demonstrate a counter or loop.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { boardKey, excludedBoards, reservedGames } from './holdout.mjs';

const {
  values,
  positionals: [action],
} = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: 'string', default: '.tools/mate-quality' },
    name: { type: 'string', default: 'controls' },
    split: { type: 'string', default: 'validation' },
    holdout: { type: 'boolean' },
    'exclude-boards': { type: 'string', multiple: true, default: [] },
    observations: { type: 'string', multiple: true, default: [] },
  },
});
const { dir, name, split } = values;
const file = ext => dir + '/' + name + ext;
const rows = path => readFileSync(path, 'utf8').trim().split(/\r?\n/).filter(Boolean);
const ui = moves => moves.join(' ').replace(/\d/g, x => String(Number(x) + 1));
const engine = m => m.replace(/\d+/g, x => String(Number(x) - 1));

if (action === 'select') {
  if (!['train', 'validation', 'test'].includes(split)) throw Error('Select a split');
  if (values.holdout && split !== 'test') throw Error('A holdout must use the test split');
  const seen = new Set(),
    samples = [],
    input = [];
  const all = rows(dir + '/screen.jsonl')
    .map(JSON.parse)
    .sort((a, b) => a.order.localeCompare(b.order));
  const reserved = values.holdout ? reservedGames(all) : new Set();
  for (const c of all) {
    if (reserved.has(c.game)) continue;
    if (c.split !== split || c.remaining <= 3 || c.skipped || seen.has(c.game)) continue;
    seen.add(c.game);
    const { id, fen, game, turn, remaining, n, puzzle } = c;
    const moves = c.moves.slice(0, -1);
    samples.push({ id, fen, game, turn, remaining, n, puzzle, moves });
    input.push([id, fen, ui(moves), remaining, ui(c.published), parseInt(c.order.slice(-7), 16)].join('\t'));
  }
  writeFileSync(file('.input.json'), JSON.stringify(samples));
  writeFileSync(file('.tsv'), input.join('\n'));
  console.log('Sampling', samples.length, 'different games');
} else if (action === 'assemble') {
  const cases = new Map(JSON.parse(readFileSync(file('.input.json'), 'utf8')).map(c => [c.id, c]));
  const boards = excludedBoards(values['exclude-boards']),
    controls = [];
  for (const row of rows(file('.checked.tsv'))) {
    const [id, fen, legal, played] = row.split('\t'),
      key = boardKey(fen);
    if (boards.has(key)) continue;
    boards.add(key);
    const c = cases.get(id);
    if (!c || !legal || !played) throw Error('Invalid control ' + id);
    controls.push({ ...c, moves: [...c.moves, engine(played)], legal: legal.split(' '), group: 'escape' });
  }
  if (!controls.length) throw Error('No controls');
  writeFileSync(file('.json'), JSON.stringify(controls));
  console.log(controls.length, 'distinct refuted positions');
} else if (action === 'compare') {
  const controls = new Map(JSON.parse(readFileSync(file('.json'), 'utf8')).map(c => [c.id, c]));
  for (const path of values.observations) {
    const results = rows(path).map(JSON.parse);
    const seen = new Set();
    let falsePass = 0,
      uncovered = 0,
      proved = 0,
      late = 0;
    for (const r of results) {
      const c = controls.get(r.id);
      if (!c || seen.has(r.id)) throw Error('Unexpected control ' + r.id);
      seen.add(r.id);
      if (r.ms > r.budget) ++late;
      if (r.ok) ++falsePass;
      else if (
        !r.bound &&
        r.noMate === c.remaining &&
        r.proof &&
        r.pv?.length === 1 &&
        r.pv[0] === r.best &&
        c.legal.includes(ui([r.best]))
      )
        ++proved;
      else if (
        r.bound ||
        !(Number.isFinite(r.cp) || r.mate > 0 || -r.mate > c.remaining) ||
        r.pv?.[0] !== r.best ||
        !r.best ||
        !c.legal.includes(ui([r.best]))
      )
        ++uncovered;
    }
    if (seen.size !== controls.size) throw Error('Missing controls');
    console.log(path, seen.size, { falsePass, uncovered, proved, late });
    if (falsePass || uncovered) process.exitCode = 1;
  }
} else throw Error('Expected select, assemble or compare');
