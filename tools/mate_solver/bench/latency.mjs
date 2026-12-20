// SPDX-License-Identifier: GPL-3.0-or-later
// Estimate visible reply times from paired, verified on-device measurements.
// Include callbacks that miss the deadline. Never turn a transport error
// or an incomplete result into an ordinary puzzle failure.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { observations, wilson } from './observations.mjs';

const first = 1000,
  deadline = 2000;
const uiMove = move => move.replace(/\d/g, digit => String(Number(digit) + 1));

export function classify(c, r) {
  if (
    r.budget !== deadline ||
    r.unusable ||
    r.bound ||
    !r.best ||
    r.pv?.[0] !== r.best ||
    !c.legal.includes(uiMove(r.best)) ||
    !Number.isFinite(r.ms) ||
    r.ms < 0 ||
    [r.noMate, r.cp, r.mate].filter(Number.isFinite).length !== 1
  )
    throw Error('Missing usable timed result for ' + c.id);
  const spent = c.remaining === 0;
  const escape = r.noMate !== undefined;
  if (escape && (spent || r.noMate !== c.remaining || r.pv.length !== 1 || r.proof === false))
    throw Error('Invalid survival proof for ' + c.id);
  const qualifying = r.mate < 0 && -r.mate <= c.remaining;
  if (r.ok !== qualifying || (r.ok && (r.pv.length % 2 || r.pv.length > 2 * c.remaining)))
    throw Error('Inconsistent mate evidence for ' + c.id);
  const exhausted = !r.ok && !escape && !spent;
  if (r.exhausted !== undefined && r.exhausted !== exhausted)
    throw Error('Inconsistent deadline flag for ' + c.id);
  // Pacing is a floor. Keep scheduler and referee overruns visible.
  const ms = Math.max(exhausted ? deadline : first, r.ms);
  if (r.replyMs !== undefined && (!Number.isFinite(r.replyMs) || r.replyMs < r.ms))
    throw Error('Reply predates readiness for ' + c.id);
  // One deviation after the stored prefix, then the validated continuation.
  // A terminal player move gets no defensive reply. A failure gets exactly one.
  const replies = c.turn + (r.ok ? r.pv.length / 2 : 1);
  return { c, r, escape, spent, exhausted, ms, replies };
}

// Keep timer jitter separate from the fraction of moves requiring extension.
// A reply at 1001 ms can still have been ready well inside the first second.
function paced(rows) {
  if (rows.every(x => x.r.replyMs === undefined)) return;
  if (rows.some(x => x.r.replyMs === undefined)) throw Error('Mixed paced and unpaced observations');
  const describe = values => {
    if (!values.length) return null;
    values.sort((a, b) => a - b);
    const n = values.length;
    return {
      n,
      min: values[0],
      mean: values.reduce((s, v) => s + v, 0) / n,
      median: values[Math.ceil(n / 2) - 1],
      p95: values[Math.ceil(0.95 * n) - 1],
      max: values.at(-1),
    };
  };
  return {
    normalMs: describe(rows.filter(x => x.ms === first).map(x => x.r.replyMs)),
    resolvedLaterMs: describe(rows.filter(x => !x.exhausted && x.ms > first).map(x => x.r.replyMs)),
    exhaustedMs: describe(rows.filter(x => x.exhausted).map(x => x.r.replyMs)),
    schedulingMs: describe(rows.map(x => x.r.replyMs - x.ms)),
    early: rows.filter(x => x.r.replyMs < x.ms).length,
    afterDeadline: rows.filter(x => x.r.replyMs > deadline).length,
    over50ms: rows.filter(x => x.r.replyMs > deadline + 50).length,
  };
}

export function summarize(rows) {
  const n = rows.length;
  if (!n) throw Error('No observations');
  const count = fn => rows.filter(fn).length;
  const sorted = rows.map(x => x.ms).sort((a, b) => a - b);
  const delayed = count(x => x.ms > first);
  const extra = sorted.reduce((sum, ms) => sum + ms - first, 0);
  const replies = rows.reduce((sum, x) => sum + x.replies, 0);
  const meanMs = first + extra / n;
  const variance = sorted.reduce((sum, ms) => sum + (ms - meanMs) ** 2, 0) / Math.max(1, n - 1);
  const margin = 1.96 * Math.sqrt(variance / n);
  return {
    n,
    paced: paced(rows),
    delayed,
    delayRate: delayed / n,
    delayCI95: wilson(delayed, n),
    meanMs,
    meanCI95: n < 2 ? null : [Math.max(first, meanMs - margin), meanMs + margin],
    p50: sorted[Math.ceil(n * 0.5) - 1],
    p95: sorted[Math.ceil(n * 0.95) - 1],
    max: sorted.at(-1),
    winAt1: count(x => x.r.ok && x.ms <= first),
    winAt2: count(x => x.r.ok && x.ms <= deadline),
    extendedWins: count(x => x.r.ok && x.ms > first && x.ms <= deadline),
    winOver: count(x => x.r.ok && x.ms > deadline),
    escapeAt1: count(x => x.escape && x.ms <= first),
    extendedEscapes: count(x => x.escape && x.ms > first && x.ms <= deadline),
    escapeOver: count(x => x.escape && x.ms > deadline),
    allowanceSpent: count(x => x.spent),
    inconclusive: count(x => x.exhausted),
    overlong: count(x => x.exhausted && -x.r.mate > x.c.remaining),
    over: count(x => x.ms > deadline),
    over50ms: count(x => x.ms > deadline + 50),
    replies,
    oneDeviationMeanMs: first + extra / replies,
    oneDeviationDelayRate: delayed / replies,
    // Hypothetical shares of defensive turns requiring a fresh search.
    scenarios: [0.05, 0.1, 0.2, 0.5].map(share => ({
      share,
      meanMs: first + (share * extra) / n,
      delayRate: (share * delayed) / n,
    })),
  };
}

if (import.meta.main) {
  const { values, positionals: names } = parseArgs({
    allowPositionals: true,
    options: {
      dir: { type: 'string', default: '.tools/mate-quality' },
      corpus: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const { dir, corpus, out } = values;
  if (!corpus || !out || !names.length)
    throw Error('Pass --corpus, --out and one or more timed observations');
  const read = f => readFileSync(dir + '/' + f, 'utf8').trim();
  const cases = JSON.parse(read(corpus + '.json'));
  if (new Set(cases.map(c => c.game)).size !== cases.length) throw Error('Use one position per game');
  const { runs } = observations(corpus, cases, names, file => read(file).split(/\r?\n/).filter(Boolean));
  const output = {};
  for (const { name, byId } of runs) {
    const rows = cases.map(c => classify(c, byId.get(c.id)));
    const groups = {
      all: rows,
      wins: rows.filter(x => x.r.ok),
      escapes: rows.filter(x => x.escape),
      'R1–3': rows.filter(x => x.c.remaining <= 3),
      'R4–6': rows.filter(x => x.c.remaining >= 4 && x.c.remaining <= 6),
      'R7+': rows.filter(x => x.c.remaining >= 7),
      ...Object.groupBy(rows, x => x.c.group),
    };
    output[name] = Object.fromEntries(
      Object.entries(groups)
        .filter(([, xs]) => xs.length)
        .map(([key, xs]) => [key, summarize(xs)]),
    );
    console.log(name, JSON.stringify(output[name].all));
  }
  writeFileSync(dir + '/' + out + '.json', JSON.stringify(output, null, 2) + '\n');
}
