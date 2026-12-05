import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [folder = 'public/junglefish', depthArg = '20', suite, traceFile] = process.argv.slice(2);
const dir = pathToFileURL(resolve(folder, 'engine.js'));
const { createEngine, createUci, startFen } = await import(dir);
const bytes = await readFile(new URL('junglefish.wasm', dir));
const positions = [
  ['Opening', startFen],
  ['River middlegame', '5l1/1w4d/t2p3/3L3/7/1R5/T3E2/1D3c1/7 b jungle - 18 40'],
  ['Rat vs elephant', '7/1e5/7/7/3R3/7/7/7/7 w jungle - 0 1'],
];
if (suite === '--loss-positions')
  positions.push(
    ['Tiger at the open flank', '7/3cw2/4te1/3d3/3p3/C6/2T1P1l/2EWRL1/1r5 b jungle - 3 49'],
    ['Elephant approaching the den', '7/3c3/1lpdw2/3tR2/3P3/2rL2e/E1CWD2/2T4/7 w jungle - 56 29'],
  );
if (suite === '--replay-midpoints') {
  positions.length = 0;
  const records = (await readFile(traceFile, 'utf8')).trim().split(/\r?\n/);
  for (const line of records) {
    const { pair, side, opening, trace } = JSON.parse(line);
    const halfway = trace.slice(0, Math.floor(trace.length / 2)).map(ply => ply.move);
    positions.push([`Opening ${pair}, side ${side}`, startFen, [...opening.split(' '), ...halfway]]);
  }
}
for (const [position, fen, history = []] of positions) {
  const engine = await createEngine(bytes);
  let last,
    nodes = 0,
    searchMs = 0;
  const measured = {
    ...engine,
    iteration(...args) {
      const start = performance.now();
      const result = engine.iteration(...args);
      searchMs += performance.now() - start;
      nodes += result.nodes;
      return result;
    },
  };
  const t = performance.now();
  await new Promise(resolve => {
    const command = createUci(measured, line => {
      if (line.startsWith('info ')) last = line;
      if (line.startsWith('bestmove')) {
        console.log(
          JSON.stringify({ position, ms: Math.round(performance.now() - t), searchMs, nodes, last }),
        );
        resolve();
      }
    });
    command('position fen ' + fen + (history.length ? ' moves ' + history.join(' ') : ''));
    command('go depth ' + Number(depthArg));
  });
}
