import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

import positions from './browser-positions.json' with { type: 'json' };
import { engineFiles } from './engine.mjs';

// Only these four local files can be served. Start timing after Chromium has
// cached them, so the first measurement captures worker creation and search.
const opponent = process.argv[2] || 'baseline';
const passes = Number(process.argv[3] || 48);
assert(Number.isInteger(passes) && passes > 0);
const setups = [opponent, 'fish'].map(id => [id, ...engineFiles(id)]);
const hostCompiles = Object.fromEntries(
  await Promise.all(
    setups.map(async ([id, dir, js]) => [id, (await import(new URL(js, dir))).workerProtocol === 2]),
  ),
);
const files = new Map();
for (const [id, dir, js, wasm] of setups)
  for (const name of [js, wasm]) files.set('/' + id + '/' + name, await readFile(new URL(name, dir)));
files.set(
  '/pool.js',
  await readFile(new URL('../../../public/variant-engine/root-search.js', import.meta.url)),
);
const server = createServer((req, res) => {
  if (req.url === '/')
    return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Banqi benchmark</title>');
  const body = files.get(req.url);
  if (!body) return res.writeHead(404).end();
  res
    .writeHead(200, {
      'Content-Type': req.url.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
      'Cache-Control': 'public, max-age=3600',
    })
    .end(body);
});
await new Promise((res, rej) => server.once('error', rej).listen(0, '127.0.0.1', res));
let browser;
try {
  browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port);
  const samples = { [opponent]: { first: [], warm: [] }, fish: { first: [], warm: [] } };
  const fen = '4/2r1/1*1k/4/2R1/1P*1/1C2/2pK w banqi r 0 16 Np';
  for (let pass = 0; pass <= passes; ++pass) {
    for (const [id, , js, wasm] of pass % 2 ? setups : [...setups].reverse()) {
      const times = await page.evaluate(
        async ({ id, js, wasm, positions, hostCompiles }) => {
          const start = performance.now();
          const worker = new Worker('/' + id + '/' + js, { type: 'module' });
          const url = '/' + id + '/' + wasm;
          const module = hostCompiles ? await WebAssembly.compileStreaming(fetch(url)) : undefined;
          const times = [];
          try {
            for (let i = 0; i <= positions.length; ++i) {
              const began = i ? performance.now() : start;
              const result = await new Promise((res, rej) => {
                worker.onmessage = ({ data }) => res(data);
                worker.onerror = event => rej(Error(event.message || 'Worker failed'));
                worker.postMessage({
                  history: [positions[i ? i - 1 : 0]],
                  level: 10,
                  seed: 0,
                  multiPv: 1,
                  ...(hostCompiles ? (i ? {} : { module }) : { wasm: url }),
                });
              });
              if (result.error || !result.move) throw Error(result.error || 'Missing browser move');
              times.push(performance.now() - began);
            }
          } finally {
            worker.terminate();
          }
          return times;
        },
        { id, js, wasm, positions, hostCompiles: hostCompiles[id] },
      );
      if (pass) {
        samples[id].first.push(times[0]);
        samples[id].warm.push(...times.slice(1));
      }
    }
  }
  const report = series => {
    const sorted = series.toSorted((a, b) => a - b);
    return {
      samples: sorted.length,
      medianMs: sorted[Math.ceil(sorted.length * 0.5) - 1],
      p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
    };
  };
  const analysis = await page.evaluate(
    async ({ fen, hostCompiles }) => {
      const url = location.origin + '/fish/banqifish-v1.wasm';
      const boot = hostCompiles ? { module: await WebAssembly.compileStreaming(fetch(url)) } : { wasm: url };
      const perform = (history, threads, stopEarly, rootMoves) =>
        new Promise((resolve, reject) => {
          const worker = new Worker('/fish/banqifish-worker-v1.js', { type: 'module' });
          const progress = [];
          const timer = setTimeout(() => finish(Error('No browser response')), 15000);
          function finish(error, result) {
            clearTimeout(timer);
            worker.terminate();
            if (error) reject(error);
            else resolve({ progress, result });
          }
          worker.onerror = e => finish(Error(e.message));
          worker.onmessage = ({ data }) => {
            if (data.error) return finish(Error(data.error));
            if (!data.progress) return finish(undefined, data);
            progress.push(data.progress.depth);
            if (stopEarly) finish(undefined, data.progress);
          };
          worker.postMessage({
            history,
            threads,
            rootMoves,
            multiPv: 3,
            poolUrl: location.origin + '/pool.js',
            ...boot,
          });
        });
      const one = await perform([fen], 1),
        four = await perform([fen], 4);
      const stopped = await perform([fen], 4, true);
      const replacement = await perform(
        [Array(8).fill('****').join('/') + ' w banqi - 0 1 KAABBRRNNCCPPPPPkaabbrrnnccppppp'],
        1,
        false,
        ['b1b1', 'd8d8', 'a5a5'],
      );
      return { one, four, stopped, replacement };
    },
    { fen, hostCompiles: hostCompiles.fish },
  );
  for (const { result, progress } of Object.values(analysis)) {
    assert(progress.length && result.depth > 0 && result.nodes <= 27000);
    assert.equal(new Set(result.lines.map(l => l.move)).size, 3);
  }
  assert.equal(analysis.stopped.progress.length, 1);
  assert.equal(analysis.replacement.result.nodes, 1);
  assert.deepEqual(analysis.replacement.result.lines.map(l => l.move).sort(), ['a5a5', 'b1b1', 'd8d8']);
  console.log(
    JSON.stringify(
      {
        browser: browser.version(),
        positions: positions.length,
        fen,
        analysis,
        engines: Object.fromEntries(
          Object.entries(samples).map(([id, s]) => [id, { first: report(s.first), warm: report(s.warm) }]),
        ),
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  server.close();
}
