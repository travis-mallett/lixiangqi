// SPDX-License-Identifier: GPL-3.0-or-later
// Build or check a cohort with the engine labels hidden from the page.
// First 'select', run PlaybackVerifier, then 'assemble'. 'replay' checks
// observed positives. 'strategies' prepares full reference certificates.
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
    name: { type: 'string' },
    split: { type: 'string' },
    limit: { type: 'string' },
    exclude: { type: 'string', multiple: true, default: [] },
    observations: { type: 'string', multiple: true, default: [] },
    minimum: { type: 'string', default: '1' },
    'keep-duplicates': { type: 'boolean' },
    holdout: { type: 'boolean' },
    unresolved: { type: 'boolean' },
    unfiltered: { type: 'boolean' },
    'exclude-boards': { type: 'string', multiple: true, default: [] },
    source: { type: 'string', default: 'oracle' },
  },
});
const { dir, name, split, source } = values;
if (!name) throw Error('Supply a cohort name');
const path = ext => dir + '/' + name + ext;
const lines = file => readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean);
const jsonLines = file => lines(file).map(JSON.parse);
const moves = arr => arr.join(' ').replace(/\d/g, rank => String(Number(rank) + 1));
const tsv = (id, c, pv) => [id, c.fen, moves(c.moves), c.remaining, moves(pv)].join('\t');

if (action === 'select') {
  if (!['train', 'validation', 'test'].includes(split)) throw Error('Select a split');
  if (values.holdout && split !== 'test') throw Error('A holdout must use the test split');
  if (values.unresolved && (source !== 'stress' || values.minimum !== '1'))
    throw Error('Unresolved sampling is only for the full deep reference');
  // Measure latency without selecting for success, a score or a known failure.
  // Only positions actually requiring a defensive reply reach the evaluator.
  if (values.unfiltered && (!['screen', 'sample', 'follow'].includes(source) || values.minimum !== '1'))
    throw Error('Use screen, sample or follow without reference filtering');
  const prior = new Set(
    values.exclude.flatMap(file => {
      const data = file.endsWith('.jsonl') ? jsonLines(file) : JSON.parse(readFileSync(file, 'utf8'));
      return data.map(c => c.puzzle ?? c.id.split('-')[0]);
    }),
  );
  const screen = jsonLines(dir + '/screen.jsonl');
  const exclude = values.holdout
    ? reservedGames(screen, prior)
    : new Set(screen.filter(c => prior.has(c.puzzle)).map(c => c.game));
  const data = jsonLines(dir + '/' + source + '.jsonl')
    .filter(
      c =>
        c.split === split && !exclude.has(c.game) && c.defenses > 0 && (!values.holdout || c.remaining > 3),
    )
    .sort((a, b) => a.order.localeCompare(b.order));
  const games = new Set(),
    cases = [],
    roots = [];
  for (const c of data) {
    if (games.has(c.game)) continue;
    const ref = values.unfiltered ? undefined : c[source];
    const win = ref?.terminal && ref.mate < 0 && -ref.mate <= c.remaining && ref.pv.length === -2 * ref.mate;
    if (!values.unfiltered && (values.unresolved ? win : !win || -ref.mate < Number(values.minimum)))
      continue;
    if (c.published.includes(c.moves.at(-1))) throw Error('Published move in ' + c.id);
    games.add(c.game);
    cases.push({
      id: c.id,
      puzzle: c.puzzle,
      game: c.game,
      n: c.n,
      turn: c.turn,
      group: values.unfiltered ? 'R' + c.remaining : win ? 'M' + -ref.mate : 'unresolved',
      remaining: c.remaining,
      moves: c.moves,
      fen: c.fen,
      defenses: c.defenses,
    });
    roots.push(tsv(c.id, c, win ? ref.pv : []));
  }
  writeFileSync(path('.input.json'), JSON.stringify(cases));
  writeFileSync(path('.tsv'), roots.join('\n'));
  console.log(
    data.length,
    'screened positions',
    cases.length,
    values.unfiltered
      ? 'games without score filtering'
      : values.unresolved
        ? 'unresolved games'
        : 'games with reference wins',
  );
} else if (action === 'reserve') {
  const screen = jsonLines(dir + '/screen.jsonl');
  const exclude = reservedGames(screen);
  const inputs = source === 'screen' ? screen : jsonLines(dir + '/' + source + '.jsonl');
  const keys = inputs
    .filter(c => c.defenses > 0 && (c.split !== 'test' || exclude.has(c.game)))
    .map(c => [c.id, c.fen, moves(c.moves)].join('\t'));
  writeFileSync(path('.tsv'), keys.join('\n'));
  console.log(keys.length, 'non-holdout positions to replay');
} else if (action === 'exclude') {
  const inputs = values.exclude.flatMap(file =>
    file.endsWith('.jsonl') ? jsonLines(file) : JSON.parse(readFileSync(file, 'utf8')),
  );
  const keys = new Set(inputs.map(c => [c.id, c.fen, moves(c.moves)].join('\t')));
  writeFileSync(path('.tsv'), [...keys].join('\n'));
  console.log(keys.size, 'previously used positions for board exclusion');
} else if (action === 'assemble') {
  const cases = JSON.parse(readFileSync(path('.input.json'), 'utf8'));
  const verified = lines(path('.checked.tsv'));
  if (cases.length !== verified.length) throw Error('Missing replay results');
  const seen = excludedBoards(values['exclude-boards']);
  const corpus = [];
  for (const [i, row] of verified.entries()) {
    const [id, fen, moves, quiet] = row.split('\t'),
      legal = moves.split(' ');
    const c = cases[i];
    if (c.id !== id || legal.length !== c.defenses) throw Error('Legal moves disagree at ' + id);
    const board = boardKey(fen);
    if (!values['keep-duplicates'] && seen.has(board)) continue;
    seen.add(board);
    corpus.push({ ...c, legal, quiet: Number(quiet) });
    if (corpus.length === Number(values.limit)) break;
  }
  writeFileSync(path('.json'), JSON.stringify(corpus));
  console.log(
    corpus.length,
    'post-move positions',
    Object.fromEntries([...Map.groupBy(corpus, c => c.group)].map(([k, g]) => [k, g.length])),
  );
} else if (action === 'strategies') {
  const cases = JSON.parse(readFileSync(path('.json'), 'utf8'));
  const byId = new Map(cases.map(c => [c.id, c]));
  const checks = [],
    seen = new Set();
  for (const row of jsonLines(source)) {
    const c = byId.get(row.id);
    if (!c || seen.has(row.id)) throw Error('Unknown or duplicate strategy ' + row.id);
    seen.add(row.id);
    if (row.unknown) continue;
    if (!(row.length > 0 && row.length <= c.remaining) || !/^([a-i]\d[a-i]\d)+$/.test(row.moves))
      throw Error('Invalid strategy ' + row.id);
    checks.push([row.id, c.fen, moves(c.moves), c.remaining, row.length, row.boards, row.moves].join('\t'));
  }
  if (seen.size !== cases.length) throw Error('Incomplete reference run');
  writeFileSync(path('.strategies.tsv'), checks.join('\n'));
  console.log(checks.length, 'of', cases.length, 'strategies for full referee replay');
} else if (action === 'replay') {
  const cases = JSON.parse(readFileSync(path('.json'), 'utf8'));
  const byId = new Map(cases.map(c => [c.id, c]));
  const checks = [];
  for (const file of values.observations) {
    const data = jsonLines(file),
      seen = new Set();
    for (const r of data) {
      const c = byId.get(r.id);
      if (!c || seen.has(r.id + '/' + r.run)) throw Error('Missing or duplicate case ' + r.id);
      seen.add(r.id + '/' + r.run);
      if (r.ok) {
        if (!r.pv.length || r.pv[0] !== r.best || !(r.mate < 0 && -r.mate <= c.remaining))
          throw Error('Unexpected positive ' + r.id);
        checks.push(tsv(r.id, c, r.pv));
      }
    }
    if (new Set(data.map(r => r.id)).size !== cases.length) throw Error('Incomplete benchmark ' + file);
  }
  writeFileSync(path('.replay.tsv'), checks.join('\n'));
  console.log(checks.length, 'positive observations for independent replay');
} else throw Error('Expected select, reserve, exclude, assemble, strategies or replay');
