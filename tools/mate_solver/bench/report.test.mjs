// SPDX-License-Identifier: GPL-3.0-or-later
// Synthetic rows for the statistical report. The actual timing study
// requires the independent rules verifier for every successful variation.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('pair by game, charge overruns and require both bounds to establish a minimum mate', t => {
  const dir = mkdtempSync(join(tmpdir(), 'mate-report-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const save = (name, value) => writeFileSync(join(dir, name), value);
  const jsonLines = rows => rows.map(r => JSON.stringify(r)).join('\n');
  const cases = Array.from({ length: 20 }, (_, i) => ({
    id: 'case' + i,
    puzzle: 'p' + i,
    game: 'g' + i,
    group: 'M6',
    remaining: 9,
    defenses: 2,
    moves: ['e9e8', 'f1f9'],
    turn: 1,
    n: 4,
    fen: 'test',
  }));
  const row = (id, ms, won) => ({
    id,
    ms,
    budget: 1000,
    run: 1,
    ok: won,
    ...(won ? { mate: -6, best: 'e9e8', pv: Array(6).fill(['e9e8', 'f1f9']).flat() } : { cp: -100 }),
  });
  const before = cases.map(({ id }, i) => row(id, 1001, i < 9));
  const after = cases
    .map(({ id }, i) => row(id, i === 19 ? 1000.01 : i === 18 ? 1000 : 500, i > 0))
    .reverse();
  save('sample.json', JSON.stringify(cases));
  save('before.jsonl', jsonLines(before));
  save('after.jsonl', jsonLines(after));
  const strategies = height => cases.map(c => [c.id, height, 120, 60, 20].join('\t')).join('\n');
  save('strategies.tsv', strategies(6));
  save(
    'shorter.jsonl',
    jsonLines(
      cases.map(({ id }, i) => ({
        id,
        shorter: 6,
        status: i === 17 ? 'unknown' : i === 18 ? 'win' : 'loss',
      })),
    ),
  );
  const proofs = [...before, ...after].filter(r => r.ok);
  const replay = proofs.map(({ id }) =>
    [id, 'test', 'e10e9 f2f10', 9, Array(6).fill('e10e9 f2f10').join(' ')].join('\t'),
  );
  const checked = proofs.map(({ id }) => [id, 'verified'].join('\t'));
  save('sample.replay.tsv', replay.join('\n'));
  save('sample.replay.checked.tsv', checked.join('\n'));
  const run = (...additional) =>
    spawnSync(
      process.execPath,
      [
        join(import.meta.dirname, 'report.mjs'),
        '--dir',
        dir,
        '--corpus',
        'sample',
        '--out',
        'summary',
        '--strategies',
        'strategies.tsv',
        '--shorter',
        'shorter.jsonl',
        ...additional,
        'before',
        'after',
      ],
      { encoding: 'utf8', windowsHide: true },
    );
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8'));
  const stats = summary.All.after;
  assert.equal(summary['Exact minimum M6'].after.n, 18);
  assert.deepEqual([stats.ok, stats.timely, stats.over, stats.within500], [19, 18, 1, 17]);
  assert.deepEqual([stats.gains, stats.losses, stats.rescuedCp], [11, 1, 10]);
  assert.deepEqual([stats.gainedByDeadline, stats.lostByDeadline], [10, 1]);
  assert.equal(stats.timelyGains, 18);
  assert.ok(Math.abs(stats.deadlineVsRawP - 24 / 2048) < 1e-12);
  assert.ok(Math.abs(stats.p - 26 / 4096) < 1e-12);
  assert.deepEqual(
    stats.timelyCI95.map(p => p.toFixed(4)),
    ['0.6990', '0.9721'],
  );
  assert.equal(stats.bySecond, undefined);
  const times = new Map([
    ['case16', 4000],
    ['case17', 4000.01],
    ['case19', 2000],
  ]);
  save('after.jsonl', jsonLines(after.map(r => ({ ...r, ms: times.get(r.id) ?? r.ms, budget: 4000 }))));
  const continuous = run();
  assert.equal(continuous.status, 0, continuous.stderr);
  const { bySecond, timelyCI95, deadlineVsRawP } = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8'))
    .All.after;
  assert.deepEqual(
    bySecond.map(r => r.wins),
    [16, 17, 17, 18],
  );
  assert.deepEqual(
    bySecond.map(r => r.vsBaseline.gained),
    [8, 9, 9, 10],
  );
  assert.ok(bySecond.every(r => r.vsBaseline.lost === 1));
  assert.deepEqual(bySecond.at(-1).ci95, timelyCI95);
  assert.equal(bySecond.at(-1).vsBaseline.p, deadlineVsRawP);
  save('after.jsonl', jsonLines(after));
  assert.match(run('--shorter', 'shorter.jsonl').stderr, /conflicting shorter/);
  const mixed = cases.map((c, i) => (i ? c : { ...c, group: 'M7' }));
  const original = readFileSync(join(dir, 'shorter.jsonl'), 'utf8');
  save('sample.json', JSON.stringify(mixed));
  save('shorter.jsonl', original.split('\n').slice(1).join('\n'));
  save('seventh.jsonl', jsonLines([{ id: cases[0].id, shorter: 7, status: 'loss' }]));
  save('strategies.tsv', strategies(6).replace('case0\t6', 'case0\t7'));
  const multi = run('--shorter', 'seventh.jsonl');
  assert.equal(multi.status, 0, multi.stderr);
  const combined = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8'));
  assert.equal(combined['Exact minimum M6'].after.n, 17);
  assert.equal(combined['Exact minimum M7'].after.n, 1);
  save('sample.json', JSON.stringify(cases));
  save('shorter.jsonl', original);
  save('strategies.tsv', strategies(6));
  save('sample.replay.checked.tsv', checked.slice(1).join('\n'));
  assert.match(run().stderr, /Missing|missing|Mismatch/);
  save('sample.replay.checked.tsv', checked.join('\n'));
  save('strategies.tsv', strategies(5));
  assert.match(run().stderr, /conflicting shorter/);
  save('strategies.tsv', strategies(6));
  save('before.jsonl', jsonLines(before.slice(1)));
  assert.match(run().stderr, /Incomplete/);
});
