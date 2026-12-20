// SPDX-License-Identifier: GPL-3.0-or-later
// Every reported success must be paired with its original independent replay.
export function observations(corpus, cases, names, lines) {
  const ids = new Map(cases.map(c => [c.id, c]));
  const verified = lines(corpus + '.replay.checked.tsv');
  const input = lines(corpus + '.replay.tsv');
  let index = 0;
  const moves = a => a.join(' ').replace(/\d/g, r => String(Number(r) + 1));
  const runs = names.map(name => {
    const rows = lines(name + '.jsonl').map(JSON.parse);
    const byId = new Map(rows.map(r => [r.id, r]));
    if (rows.length !== cases.length || byId.size !== rows.length)
      throw Error('Incomplete or duplicate run ' + name);
    for (const r of rows) {
      const c = ids.get(r.id);
      if (!c || !Number.isFinite(r.ms) || !(r.ms >= 0) || !(r.budget > 0 && r.budget <= 4000) || r.run !== 1)
        throw Error('Invalid result ' + r.id);
      if (!r.ok) continue;
      if (!(r.mate < 0 && -r.mate <= c.remaining) || r.bound || !r.pv.length || r.pv[0] !== r.best)
        throw Error('Inconsistent score');
      const tsv = [r.id, c.fen, moves(c.moves), c.remaining, moves(r.pv)].join('\t');
      if (input[index] !== tsv || verified[index]?.split('\t')[0] !== r.id)
        throw Error('Run the independent replay in the same order first. Mismatch at ' + r.id);
      index++;
    }
    return { name, byId };
  });
  if (index !== input.length || index !== verified.length) throw Error('Extra or missing replays');
  return { ids, runs };
}

export function wilson(k, n) {
  const z = 1.959963984540054,
    p = k / n,
    w = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / w;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / w;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}
