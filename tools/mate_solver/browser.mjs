// SPDX-License-Identifier: GPL-3.0-or-later
// Standalone certificate benchmark. Use bench/playback.mjs for the shipping
// hybrid. This worker exports all terminal branches for independent replay.
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    threads: { type: 'string', default: '1' },
    ms: { type: 'string', default: '955' },
    corpus: { type: 'string' },
    output: { type: 'string' },
    assets: { type: 'string', default: '.tools/mate-solver' },
    channel: { type: 'string', default: 'chrome' },
  },
});
const threads = Number(values.threads),
  ms = Number(values.ms);
if (
  !Number.isSafeInteger(threads) ||
  threads < 1 ||
  threads > 32 ||
  !Number.isSafeInteger(ms) ||
  ms < 1 ||
  ms > 1000
)
  throw Error('Invalid limits');
if (!values.corpus || !values.output) throw Error('Pass --corpus and --output');
const cases = JSON.parse(readFileSync(values.corpus, 'utf8'));
const assets = new Map([
  ['/', ['text/html', '<!doctype html><title>Puzzle proof verifier</title>']],
  ['/solver-worker.mjs', ['text/javascript', readFileSync(new URL('./solver-worker.mjs', import.meta.url))]],
  ['/mate.js', ['text/javascript', readFileSync(resolve(values.assets, 'mate.js'))]],
  ['/mate.wasm', ['application/wasm', readFileSync(resolve(values.assets, 'mate.wasm'))]],
]);
const server = createServer((request, response) => {
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  const asset = assets.get(request.url);
  if (!asset) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': asset[0] }).end(asset[1]);
});
writeFileSync(values.output, '', { flag: 'wx' });

async function prepare({ threads, ms }) {
  if (!crossOriginIsolated) throw Error('Shared browser memory unavailable');
  const worker = new Worker('/solver-worker.mjs', { type: 'module' });
  const call = message => {
    const result = Promise.withResolvers();
    worker.onmessage = ({ data }) => (data.error ? result.reject(Error(data.error)) : result.resolve(data));
    worker.onerror = event => result.reject(Error(event.message));
    worker.postMessage(message);
    return result.promise;
  };
  await call({ threads, ms });
  await call({ fen: '4k4/9/3R1R3/4P4/9/9/9/9/9/3K5 w - - 0 1', moves: ['e6e7'], remaining: 0 });
  window.prove = async input => {
    const start = performance.now();
    const result = await call({ ...input, deadline: performance.timeOrigin + start + ms });
    return { ...result, elapsedMs: performance.now() - start };
  };
}

async function timed(operation) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Worker stalled')), 60000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

let browser;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch({ channel: values.channel });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port);
  await timed(page.evaluate(prepare, { threads, ms }));
  let count = 0,
    wins = 0,
    escapes = 0;
  for (const { id, fen, moves, remaining, ruleset } of cases) {
    if (ruleset && ruleset !== 'unrestricted-v1') throw Error('Unsupported rules ' + id);
    const result = await timed(
      page.evaluate(c => window.prove(c), {
        fen: fen.replace(/\s+\d+\s+(\d+)\s*$/, ' 0 $1'),
        moves,
        remaining,
      }),
    );
    if (!['win', 'loss', 'unknown'].includes(result.status)) throw Error('Unusable position ' + id);
    appendFileSync(values.output, JSON.stringify({ id, threads, budgetMs: ms, ...result }) + '\n');
    wins += Number(result.status === 'win');
    escapes += Number(result.status === 'loss');
    if (++count % 100 === 0) console.log(count, wins, escapes);
  }
  console.log('Finished', count, 'wins', wins, 'escapes', escapes);
} finally {
  await browser?.close();
  server.close();
}
