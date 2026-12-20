// SPDX-License-Identifier: GPL-3.0-or-later
// Prepare Android fixture rows, or decode lq_poll snapshots. Check observed
// positives with cohort.mjs replay and PlaybackVerifier before reporting.
import { readFileSync, writeFileSync } from 'node:fs';
const [file, output, results, threadCount, budget, option] = process.argv.slice(2);
const standard = option === '--standard';
if (option && !standard) throw Error('Unexpected option ' + option);
const cases = JSON.parse(readFileSync(file, 'utf8'));
const engine = m => m.replace(/\d+/g, r => String(Number(r) - 1));
if (!results) {
  const lines = cases.map(c =>
    [
      c.id,
      c.fen.replace(/\s+\d+\s+(\d+)\s*$/, ' 0 $1'),
      c.moves.join(' '),
      c.legal.map(engine).join(' '),
      c.remaining,
    ].join('\t'),
  );
  writeFileSync(output, lines.join('\n') + '\n');
} else {
  const rows = readFileSync(results, 'utf8')
    .split(/\r?\n/)
    .filter(s => s.includes('\t'));
  if (rows.length !== cases.length) throw Error('Incomplete observations');
  const records = rows.map((line, i) => {
    const [id, elapsed, best, info] = line.split('\t'),
      c = cases[i];
    const score = info.match(/score (mate|cp|nomate) (-?\d+)/),
      pv = info.split(' pv ')[1]?.trim().split(' ');
    if (c.id !== id) throw Error('Unexpected case ' + id);
    const usable =
      score && pv?.length && c.legal.map(engine).includes(best) && pv[0] === best && !info.includes('bound');
    const details = {
      id,
      group: c.group,
      mode: standard ? 'android-standard' : 'android',
      run: 1,
      threads: Number(threadCount),
      budget: Number(budget),
      ms: Number(elapsed) / 1000,
    };
    if (!usable) {
      // The stock search can finish on an unmatched bound. Count that
      // observation in its denominator. Require a valid hybrid response.
      if (standard) return { ...details, ok: false, best, pv, unusable: true };
      throw Error('Unusable result ' + line);
    }
    const value = Number(score[2]);
    const proof = info.includes(' proved ');
    if (score[1] === 'nomate' && (!proof || value !== c.remaining)) throw Error('Invalid escape ' + id);
    const ok =
      score[1] === 'mate' &&
      value < 0 &&
      -value <= c.remaining &&
      pv.length % 2 === 0 &&
      pv.length <= 2 * c.remaining;
    return {
      ...details,
      depth: Number(info.match(/depth (\d+)/)[1]),
      nodes: Number(info.match(/nodes (\d+)/)[1]),
      [score[1] === 'nomate' ? 'noMate' : score[1]]: value,
      proof,
      ok,
      pv,
      best,
    };
  });
  writeFileSync(output, records.map(r => JSON.stringify(r)).join('\n') + '\n', { flag: 'wx' });
  console.log(records.filter(r => r.ok).length, 'of', records.length, 'within allowance');
}
