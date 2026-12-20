// SPDX-License-Identifier: GPL-3.0-or-later
// First unpublished solver move actually played in the source game. Select
// before any reference search. No players, ratings or game results are used.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';

import { boardKey, excludedBoards } from './holdout.mjs';

const {
  values,
  positionals: [stage],
} = parseArgs({
  allowPositionals: true,
  options: {
    db: { type: 'string', default: 'data/local/puzzle-catalog.sqlite3' },
    dir: { type: 'string', default: '.tools/mate-escape' },
    previous: { type: 'string', default: '.tools/mate-quality' },
    split: { type: 'string', default: 'test' },
    limit: { type: 'string' },
  },
});
const { dir, previous, split } = values;
if (!['train', 'validation', 'test'].includes(split)) throw Error('Use the original source-game split');
const limit = Number(values.limit ?? Number.MAX_SAFE_INTEGER);
if (!Number.isSafeInteger(limit) || limit < 1) throw Error('Invalid limit');
const hash = key =>
  createHash('sha256')
    .update('escape-v1/' + key)
    .digest('hex');
const engine = move => move.replace(/\d+/g, n => String(Number(n) - 1));
const site = moves => moves.join(' ').replace(/\d/g, n => String(Number(n) + 1));
const file = ext => dir + '/recorded-' + split + ext;
const read = file => readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean);
const write = (ext, content) => writeFileSync(file(ext), content, { flag: 'wx' });
const ply = fen => {
  const fields = fen.split(' ');
  return 2 * (Number(fields[5]) - 1) + Number(fields[1] === 'b');
};

function deviation(p) {
  const {
    _id: puzzle,
    gameId: game,
    fen,
    playback: { solutions },
    sourceSnapshot,
  } = p;
  const setup = ply(fen) - ply(sourceSnapshot.initialFen);
  const source = sourceSnapshot.moves;
  if (!Number.isInteger(setup) || setup < 0 || source[setup] !== p.line.split(' ')[0])
    throw Error('Source setup mismatch for ' + puzzle);
  const n = (solutions[0].length + 1) / 2;
  const allowance = n === 2 ? 4 : 3 * n;
  let branches = solutions;
  for (let offset = 0; offset < 2 * n - 1 && setup + offset + 1 < source.length; ++offset) {
    const played = source[setup + offset + 1];
    branches = branches.filter(line => line[offset] === played);
    if (branches.length) continue;
    // A different defensive move leaves the published path differently
    // than a player's departure. Never count the following attack.
    if (offset % 2) return;
    const turn = offset / 2;
    const through = setup + offset + 2;
    const remaining = allowance - turn - 1;
    return {
      id: puzzle + '-' + turn + '-recorded',
      game,
      puzzle,
      n,
      turn,
      remaining,
      group: 'R' + remaining,
      fen,
      moves: source.slice(setup, through).map(engine),
      source: { fen: sourceSnapshot.initialFen, moves: source.slice(0, through).map(engine) },
    };
  }
}

mkdirSync(dir, { recursive: true });
if (stage === 'select') {
  const screened = new Map(
    read(previous + '/screen.jsonl').map(line => {
      const c = JSON.parse(line);
      return [c.puzzle, c];
    }),
  );
  const candidates = [];
  const db = new DatabaseSync(values.db, { readOnly: true });
  let live = 0;
  for (const { document } of db.prepare('SELECT document FROM catalog_live').iterate()) {
    const p = JSON.parse(document);
    if (p.retired || p.playback?.objective !== 'mate') continue;
    ++live;
    const previousCase = screened.get(p._id);
    if (p.gameId !== previousCase?.game || p.fen !== previousCase.fen) throw Error('Stale screen');
    if (previousCase.split !== split) continue;
    const c = deviation(p);
    if (c) candidates.push(c);
  }
  db.close();
  if (live !== screened.size) throw Error('Missing live puzzles');
  candidates.sort((a, b) => hash(a.id).localeCompare(hash(b.id)));
  // Replay both the full game and the puzzle prefix with the independent
  // referee. The final legal-move check rejects any terminal submissions.
  write('.input.json', JSON.stringify(candidates));
  write(
    '.tsv',
    candidates
      .flatMap(c => [
        [c.id, c.fen, site(c.moves)].join('\t'),
        [c.id + '-full', c.source.fen, site(c.source.moves)].join('\t'),
      ])
      .join('\n'),
  );
  console.log({ live, recorded: candidates.length });
} else if (stage === 'assemble') {
  const candidates = JSON.parse(readFileSync(file('.input.json'), 'utf8'));
  const verified = new Map(read(file('.checked.tsv')).map(line => line.split('\t')));
  if (verified.size !== 2 * candidates.length) throw Error('Incomplete replay');
  const seen = excludedBoards(
    [
      'previous',
      'reserved',
      'reservedfollow',
      'reservedsix',
      'controls',
      'heldcontrols',
      'shortrun',
      'catalog24ref',
      'choices',
      'unranked25ref',
      'second',
      'held',
      'heldfollowing',
      'heldbound6',
      'anyother',
      'repeated',
      'heldfive',
      'heldfour',
      'heldshort',
    ].map(name => previous + '/' + name + '.checked.tsv'),
  );
  const games = new Set(JSON.parse(readFileSync(previous + '/choices.json', 'utf8')).map(c => c.game));
  const priorPuzzles = new Set(read(new URL('./previous-puzzles.txt', import.meta.url)));
  for (const line of read(previous + '/screen.jsonl')) {
    const c = JSON.parse(line);
    if (priorPuzzles.has(c.puzzle)) games.add(c.game);
  }
  const kept = [];
  let oldGame = 0,
    oldBoard = 0;
  for (const c of candidates) {
    const key = boardKey(verified.get(c.id));
    if (key !== boardKey(verified.get(c.id + '-full'))) throw Error('Replay mismatch at ' + c.id);
    if (games.has(c.game)) {
      ++oldGame;
      continue;
    }
    if (seen.has(key)) {
      ++oldBoard;
      continue;
    }
    seen.add(key);
    games.add(c.game);
    kept.push(c);
  }
  const sample = kept.slice(0, limit);
  write('.json', JSON.stringify(sample));
  write('.legal.tsv', sample.map(c => [c.id, c.fen, site(c.moves), c.remaining, ''].join('\t')).join('\n'));
  console.log({ oldGame, oldBoard, distinct: kept.length, selected: sample.length });
} else if (stage === 'prepare') {
  const sample = JSON.parse(readFileSync(file('.json'), 'utf8'));
  const legal = read(file('.legal.checked.tsv'));
  if (legal.length !== sample.length) throw Error('Incomplete sample');
  const cases = sample.map((c, i) => {
    const [id, , moves] = legal[i].split('\t');
    if (c.id !== id || !moves) throw Error('Missing defenses for ' + c.id);
    return { ...c, legal: moves.split(' ') };
  });
  const content = JSON.stringify(cases);
  write('.play.json', content);
  const offline = cases.map(({ source: _source, legal, ...c }) =>
    JSON.stringify({ ...c, defenses: legal.length, split, order: hash(c.id) }),
  );
  const audit = file('-audit');
  mkdirSync(audit, { recursive: true });
  writeFileSync(audit + '/screen.jsonl', offline.join('\n') + '\n', { flag: 'wx' });
  console.log({ count: cases.length, sha256: createHash('sha256').update(content).digest('hex') });
} else throw Error('Use select, assemble or prepare');
