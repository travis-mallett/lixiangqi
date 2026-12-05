// Annotate the older and newer self-play cohorts with the frozen evaluator's
// static prior and a deeper level-10 search on every fourth sampled diagram.
import { readFile, writeFile } from 'node:fs/promises';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

import { search } from '../../../public/banqi-engine/banqifish-worker-v1.js';
import { engineFiles } from './engine.mjs';

if (isMainThread) {
  const [prior, older, newer, output] = process.argv.slice(2);
  if (!output) throw Error('Expected prior.wasm older.jsonl newer.jsonl output.jsonl');
  const inputs = [];
  for (const [cohort, path] of [older, newer].entries()) {
    const games = (await readFile(path, 'utf8'))
      .trim()
      .split('\n')
      .map(line => JSON.parse(line));
    games.forEach((game, index) => inputs.push({ game, cohort, offset: index % 4, order: inputs.length }));
  }
  const chunks = await Promise.all(
    Array.from(
      { length: 8 },
      (_, lane) =>
        new Promise((resolve, reject) => {
          const w = new Worker(new URL(import.meta.url), {
            workerData: { prior, inputs: inputs.filter(item => item.order % 8 === lane) },
          });
          w.once('message', resolve);
          w.on('error', reject);
          w.on('exit', code => {
            if (code) reject(Error('Label worker exited ' + code));
          });
        }),
    ),
  );
  const rows = chunks.flat().sort((a, b) => a.order - b.order);
  await writeFile(output, rows.map(row => JSON.stringify(row)).join('\n') + '\n');
} else {
  const [dir, worker, wasm] = engineFiles('previous');
  const baseline = (await WebAssembly.instantiate(await readFile(new URL(wasm, dir)))).instance.exports;
  const { search: frozenSearch } = await import(new URL(worker, dir));
  const teacher = { ...baseline, analyse: (n, _budget, ...rest) => baseline.analyse(n, 34000, ...rest) };
  const core = (await WebAssembly.instantiate(await readFile(workerData.prior))).instance.exports;
  let prior;
  const staticProbe = {
    ...core,
    analyse() {
      prior = core.priorRedEvaluation();
      return 0;
    },
  };
  parentPort.postMessage(
    workerData.inputs.map(({ game, cohort, offset, order }) => ({
      order,
      cohort,
      seed: game.seed,
      result: game.result,
      positions: game.positions.map((fen, i) => {
        search(staticProbe, [fen], 10);
        const [, seat, , army] = fen.split(' ');
        const sign = (seat === 'w') === (army === 'r') ? 1 : -1;
        const deep = i % 4 === offset ? sign * (frozenSearch(teacher, [fen], 10).lines[0]?.score ?? 0) : null;
        return [fen, prior, deep];
      }),
    })),
  );
}
