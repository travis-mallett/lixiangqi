// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { classify, summarize } from './latency.mjs';

const c = { id: 'example', turn: 2, remaining: 3, legal: ['d10d9'] };
const measure = (ms, score) =>
  classify(c, { ms, budget: 2000, ok: false, best: 'd9d8', pv: ['d9d8'], ...score });
const win = ms => measure(ms, { ok: true, mate: -2, pv: ['d9d8', 'f1f9', 'd8e8', 'f9e9'] });

test('the clock distinguishes survival proofs, exhausted searches and late callbacks', () => {
  const rows = [
    win(40),
    win(1000),
    win(1234),
    win(2000),
    win(2060),
    measure(70, { noMate: 3 }),
    measure(1250, { noMate: 3 }),
    measure(1940, { cp: 800 }),
    measure(1935, { mate: -5 }),
  ];
  assert.deepEqual(
    rows.map(x => x.ms),
    [1000, 1000, 1234, 2000, 2060, 1000, 1250, 2000, 2000],
  );
  const s = summarize(rows);
  assert.equal(s.winAt1, 2);
  assert.equal(s.extendedWins, 2);
  assert.equal(s.winAt2, 4);
  assert.equal(s.over, 1);
  assert.equal(s.inconclusive, 2);
  assert.equal(s.delayed, 6);
  assert.equal(s.extendedEscapes, 1);
  assert.equal(s.replies, 32);
  assert.equal(s.meanMs, 13544 / 9);
  assert.equal(s.oneDeviationMeanMs, 1000 + (13544 - 9000) / 32);
  assert.equal(s.scenarios[1].delayRate, (0.1 * 6) / 9);
});

test('never count bounds, false proof flags or mismatched scores as deadlines', () => {
  for (const bad of [
    { cp: 100, bound: 'upper' },
    { noMate: 2 },
    { noMate: 3, proof: false },
    { mate: -2 },
    { cp: 123, exhausted: false },
    { best: 'f1f9', cp: 0 },
    {},
  ])
    assert.throws(() => measure(1940, bad));
});

test('paced reports distinguish real timer jitter from searches that need more time', () => {
  const normal = measure(43, { noMate: 3, replyMs: 1001.5 });
  const later = measure(1260, { noMate: 3, replyMs: 1261 });
  const expired = measure(1960, { cp: 350, replyMs: 2003 });
  const report = summarize([normal, later, expired]);
  assert.equal(report.delayed, 2);
  assert.equal(report.paced.normalMs.median, 1001.5);
  assert.equal(report.paced.resolvedLaterMs.min, 1261);
  assert.equal(report.paced.exhaustedMs.max, 2003);
  assert.equal(report.paced.schedulingMs.median, 1.5);
  assert.equal(report.paced.afterDeadline, 1);
  assert.equal(report.paced.over50ms, 0);
  assert.equal(report.paced.early, 0);
  assert.equal(summarize([measure(100, { noMate: 3, replyMs: 999 })]).paced.early, 1);
  assert.throws(() => measure(85, { noMate: 3, replyMs: 80 }), /predates/);
  assert.throws(() => summarize([normal, win(100)]), /Mixed paced/);
  assert.equal(summarize([win(60)]).paced, undefined);
});

test('a live board after the last turn requires a defense without an extension', () => {
  const last = { ...c, remaining: 0 };
  const reply = { budget: 2000, best: 'd9d8', pv: ['d9d8'], cp: 400, ms: 955, ok: false, exhausted: false };
  const report = summarize([classify(last, reply)]);
  assert.equal(report.allowanceSpent, 1);
  assert.equal(report.inconclusive, 0);
  assert.equal(report.meanMs, 1000);
  assert.throws(() => classify(last, { ...reply, cp: undefined, noMate: 0 }));
});
