// SPDX-License-Identifier: GPL-3.0-or-later
// Paired comparisons on distinct, positive reference positions. Use only
// after cohort.mjs replay and PlaybackVerifier have checked all positives.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { observations, wilson } from './observations.mjs';

const { values, positionals: names } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: 'string', default: '.tools/mate-quality' },
    corpus: { type: 'string' },
    strategies: { type: 'string' },
    shorter: { type: 'string', multiple: true, default: [] },
    out: { type: 'string' },
  },
});
const { dir, corpus, out } = values;
if (!corpus || !out || !names.length) throw Error('Pass --corpus, --out and one or more run names');
if (values.shorter.length && !values.strategies) throw Error('A distance check requires verified strategies');
const read = file => readFileSync(dir + '/' + file, 'utf8').trim();
const lines = file => read(file).split(/\r?\n/).filter(Boolean);
const cases = JSON.parse(read(corpus + '.json'));
if (
  new Set(cases.map(c => c.game)).size !== cases.length ||
  new Set(cases.map(c => c.puzzle)).size !== cases.length ||
  cases.some(c => !/^M[1-9]\d*$/.test(c.group))
)
  throw Error('Expected distinct positive cases');
const { ids, runs } = observations(corpus, cases, names, lines);

// Exact two-sided McNemar test conditional on the number of discordant pairs.
function pairedP(gains, losses) {
  const n = gains + losses,
    k = Math.min(gains, losses);
  if (k === n / 2) return 1;
  let logTerm = -n * Math.LN2;
  for (let j = 1; j <= k; j++) logTerm += Math.log((n - j + 1) / j);
  let tail = 1,
    term = 1;
  for (let j = k; j > 0; j--) {
    term *= j / (n - j + 1);
    tail += term;
    if (term < tail * Number.EPSILON) break;
  }
  return Math.min(1, 2 * tail * Math.exp(logTerm));
}

function stats(cohort, run) {
  const x = cohort.map(c => run.byId.get(c.id));
  const before = r => runs[0].byId.get(r.id);
  const onTime = r => r.ok && r.ms <= r.budget;
  const n = x.length,
    ok = x.filter(r => r.ok).length,
    timely = x.filter(onTime).length;
  const within = ms => x.filter(r => r.ok && r.ms <= Math.min(ms, r.budget)).length;
  const gains = x.filter(r => r.ok && !before(r).ok).length,
    losses = x.filter(r => !r.ok && before(r).ok).length;
  const timelyGains = x.filter(r => onTime(r) && !onTime(before(r))).length,
    timelyLosses = x.filter(r => !onTime(r) && onTime(before(r))).length;
  // The old engine can take the entire second before delivering its answer.
  // Give it credit for every valid line in this conservative comparison.
  const againstBaseline = ready => {
    const gained = x.filter(r => ready(r) && !before(r).ok).length;
    const lost = x.filter(r => !ready(r) && before(r).ok).length;
    return { gained, lost, p: pairedP(gained, lost) };
  };
  const deadline = againstBaseline(onTime);
  // Use a single continuous search for all four observations. Comparing a
  // separate 1 s run with a 4 s run would mix in search and timing variance.
  const bySecond = x.every(r => r.budget === 4000)
    ? [1000, 2000, 3000, 4000].map(ms => {
        const wins = within(ms);
        return {
          ms,
          wins,
          ci95: wilson(wins, n),
          vsBaseline: againstBaseline(r => r.ok && r.ms <= ms),
        };
      })
    : undefined;
  // The motivating error is a centipawn evaluation on a winning position.
  // Keep it distinct from a longer mate, a bound or an unusable final line.
  const ordinaryScore = r => !r.ok && !r.bound && Number.isFinite(r.cp);
  const beyondLimit = r => !r.ok && !r.bound && -r.mate > ids.get(r.id).remaining;
  const cpMisses = x.filter(r => ordinaryScore(before(r)));
  const lengthMisses = x.filter(r => beyondLimit(before(r)));
  const later = x.filter(r => onTime(r) && r.pv.length / 2 > length(ids.get(r.id)));
  const times = x.map(r => r.ms).sort((a, b) => a - b);
  const quantile = p => times[Math.ceil(times.length * p) - 1];
  return {
    n,
    ok,
    rate: ok / n,
    ci95: wilson(ok, n),
    timely,
    timelyRate: timely / n,
    timelyCI95: wilson(timely, n),
    within250: within(250),
    within500: within(500),
    within750: within(750),
    bySecond,
    over: x.filter(r => r.ms > r.budget).length,
    proved: x.filter(r => r.ok && r.proof).length,
    refuted: x.filter(r => r.noMate).length,
    tooLong: x.filter(beyondLimit).length,
    positional: x.filter(ordinaryScore).length,
    beforeCp: cpMisses.length,
    rescuedCp: cpMisses.filter(onTime).length,
    beforeTooLong: lengthMisses.length,
    rescuedTooLong: lengthMisses.filter(onTime).length,
    longerWin: later.length,
    quickerWin: x.filter(r => onTime(r) && r.pv.length / 2 < length(ids.get(r.id))).length,
    missing: x.filter(r => r.cp == null && r.mate == null && r.noMate == null).length,
    gains,
    losses,
    pp: (100 * (gains - losses)) / n,
    p: pairedP(gains, losses),
    timelyGains,
    timelyLosses,
    timelyP: pairedP(timelyGains, timelyLosses),
    gainedByDeadline: deadline.gained,
    lostByDeadline: deadline.lost,
    deadlineVsRawP: deadline.p,
    medianMs: quantile(0.5),
    p95ms: quantile(0.95),
    p99ms: quantile(0.99),
    maxMs: times.at(-1),
    meanMs: times.reduce((a, b) => a + b, 0) / n,
  };
}

const length = c => Number(c.group.slice(1));
const groups = new Map([
  ['All', cases],
  ['Within six', cases.filter(c => length(c) <= 6)],
  ['M7+', cases.filter(c => length(c) > 6)],
  ['M9+', cases.filter(c => length(c) > 8)],
  ['M1-3', cases.filter(c => length(c) <= 3)],
  ['M4-6', cases.filter(c => length(c) >= 4 && length(c) <= 6)],
  ['M7-9', cases.filter(c => length(c) >= 7 && length(c) <= 9)],
  ['M10-12', cases.filter(c => length(c) >= 10 && length(c) <= 12)],
  ['M13+', cases.filter(c => length(c) > 12)],
  ['Exactly enough turns', cases.filter(c => c.remaining === length(c))],
  ['One spare turn', cases.filter(c => c.remaining === length(c) + 1)],
  ['At least two spare turns', cases.filter(c => c.remaining >= length(c) + 2)],
  ['M6 exactly enough turns', cases.filter(c => length(c) === 6 && c.remaining === 6)],
  ['Longer than stored', cases.filter(c => length(c) + c.turn + 1 > c.n)],
  ['First move', cases.filter(c => c.turn === 0)],
  ['Later', cases.filter(c => c.turn > 0)],
  ['Multiple defenses', cases.filter(c => c.defenses > 1)],
  ['One defense', cases.filter(c => c.defenses === 1)],
  ['Only checks', cases.filter(c => c.quiet === 0)],
  ['One or two quiet', cases.filter(c => c.quiet >= 1 && c.quiet <= 2)],
  ['Three or more quiet', cases.filter(c => c.quiet >= 3)],
  ['Up to three turns left', cases.filter(c => c.remaining <= 3)],
  ['Four or more turns left', cases.filter(c => c.remaining >= 4)],
]);
for (const [k, list] of [...Map.groupBy(cases, length)].sort(([a], [b]) => a - b)) groups.set('M' + k, list);
for (const [k, list] of [...Map.groupBy(cases, c => c.remaining)].sort(([a], [b]) => a - b))
  groups.set('R' + k, list);
if (values.strategies) {
  const independent = new Map();
  let boardCount = 0,
    defenseCount = 0,
    leafCount = 0;
  for (const row of lines(values.strategies)) {
    const [id, ...fields] = row.split('\t');
    const [turns, boards, defenses, leaves] = fields.map(Number);
    const c = ids.get(id);
    if (
      !c ||
      independent.has(id) ||
      fields.length !== 4 ||
      ![turns, boards, defenses, leaves].every(Number.isSafeInteger) ||
      !(turns > 0 && turns <= c.remaining && boards > 0 && defenses >= c.defenses && leaves > 0)
    )
      throw Error('Invalid strategy receipt ' + id);
    independent.set(id, turns);
    boardCount += boards;
    defenseCount += defenses;
    leafCount += leaves;
  }
  const proved = cases.filter(c => independent.has(c.id));
  const height = c => independent.get(c.id);
  // The independent replay can prove a different strategy with a different
  // longest branch. Neither length is necessarily the minimum mate distance.
  console.log(
    proved.length,
    'strategies',
    boardCount,
    'boards',
    defenseCount,
    'defenses',
    leafCount,
    'leaves',
  );
  console.log(proved.filter(c => height(c) !== length(c)).length, 'lengths differ from reference PV');
  groups.set(
    'Only reference line verified',
    cases.filter(c => !independent.has(c.id)),
  );
  groups.set('All defenses verified', proved);
  groups.set(
    'Within six all defenses verified',
    proved.filter(c => length(c) <= 6),
  );
  groups.set(
    'M6 all defenses verified',
    proved.filter(c => length(c) === 6),
  );
  groups.set(
    'M7+ all defenses verified',
    proved.filter(c => length(c) >= 7),
  );
  groups.set(
    'M10+ all defenses verified',
    proved.filter(c => length(c) >= 10),
  );
  groups.set(
    'Proved in up to six',
    proved.filter(c => height(c) <= 6),
  );
  groups.set(
    'Proved in seven to nine',
    proved.filter(c => height(c) >= 7 && height(c) <= 9),
  );
  groups.set(
    'Proved in ten or more',
    proved.filter(c => height(c) >= 10),
  );
  groups.set(
    'Proved at turn limit',
    proved.filter(c => height(c) === c.remaining),
  );
  for (const [k, list] of [...Map.groupBy(proved, height)].sort(([a], [b]) => a - b))
    groups.set('Strategy M' + k, list);
  // The defender has a move on every tested board, so a one-turn proof
  // needs no separate rejection of a zero-turn mate.
  groups.set(
    'Exact minimum M1',
    proved.filter(c => length(c) === 1 && height(c) === 1),
  );
  const distances = new Set();
  for (const file of values.shorter) {
    const rows = lines(file).map(JSON.parse);
    const distance = rows[0]?.shorter;
    const byId = new Map(rows.map(row => [row.id, row]));
    const tested = cases.filter(c => length(c) === distance);
    if (
      !Number.isInteger(distance) ||
      distance < 2 ||
      distance > 7 ||
      distances.has(distance) ||
      byId.size !== rows.length ||
      byId.size !== tested.length ||
      tested.some(c => {
        const r = byId.get(c.id);
        return (
          r?.shorter !== distance ||
          !['win', 'loss', 'unknown'].includes(r.status) ||
          (r.status === 'loss' && height(c) < distance)
        );
      })
    )
      throw Error('Missing or conflicting shorter-strategy checks');
    distances.add(distance);
    // Both halves are essential. An incomplete search for a shorter win
    // cannot establish the distance, even with a verified upper bound.
    groups.set(
      'Exact minimum M' + distance,
      tested.filter(c => height(c) === distance && byId.get(c.id).status === 'loss'),
    );
    for (const status of ['win', 'loss', 'unknown'])
      console.log('M' + distance, 'shorter strategy', status, rows.filter(r => r.status === status).length);
  }
}
const summary = {};
for (const [label, list] of groups)
  if (list.length) summary[label] = Object.fromEntries(runs.map(r => [r.name, stats(list, r)]));
writeFileSync(dir + '/' + out + '.json', JSON.stringify(summary, null, 2) + '\n');
const fields = Object.keys(summary.All[names[0]]);
const csv = [['group', 'run', ...fields].join(',')];
for (const [label, report] of Object.entries(summary))
  for (const [name, result] of Object.entries(report))
    csv.push(
      [label, name, ...fields.map(k => (Array.isArray(result[k]) ? result[k].join(' to ') : result[k]))].join(
        ',',
      ),
    );
writeFileSync(dir + '/' + out + '.csv', csv.join('\n') + '\n');
for (const [label, report] of Object.entries(summary)) {
  if (label.startsWith('R')) continue;
  console.log(label, report[names[0]].n, names.map(n => report[n].ok).join(' '));
}
for (const [name, s] of Object.entries(summary.All))
  console.log(
    name,
    s.ok + ' / ' + s.n,
    (100 * s.rate).toFixed(2) + '%',
    s.ci95.map(v => (100 * v).toFixed(2)),
    'on time',
    s.timely,
    'over',
    s.over,
    'p95',
    s.p95ms,
    'max',
    s.maxMs,
    'paired',
    s.gains,
    s.losses,
    s.p,
  );
