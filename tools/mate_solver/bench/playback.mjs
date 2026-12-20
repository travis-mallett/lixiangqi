// SPDX-License-Identifier: GPL-3.0-or-later
// Warm on-device playback benchmark. Reference evaluations never reach the page.
import { chromium, firefox, webkit } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { build } from '../../../ui/.build/node_modules/esbuild/lib/main.js';
import { application, preparePlayer } from './application.mjs';

const { values } = parseArgs({
  options: {
    corpus: { type: 'string' },
    output: { type: 'string' },
    assets: { type: 'string', default: 'public/pikafish-web' },
    threads: { type: 'string' },
    ms: { type: 'string', default: '1000' },
    repeat: { type: 'string', default: '1' },
    channel: { type: 'string', default: 'chrome' },
    android: { type: 'string' },
    responsiveness: { type: 'boolean' },
    paced: { type: 'boolean' },
    mode: { type: 'string', default: 'puzzle' },
    history: { type: 'string', default: 'cold' },
    resume: { type: 'boolean' },
    'prior-protocol': { type: 'string' },
    'prior-output': { type: 'string' },
  },
});
if (!values.corpus || !values.output) throw Error('Please supply --corpus and --output');
if (values.android && !/^emulator-[0-9]+$/.test(values.android))
  throw Error('Use a dedicated Android test emulator');
const { output, mode } = values;
if (!['cold', 'reuse', 'reset'].includes(values.history)) throw Error('Unknown history setting');
const priorOutput = values['prior-output'];
if (Boolean(priorOutput) !== Boolean(values['prior-protocol']) || (priorOutput && mode !== 'standard'))
  throw Error('A prior protocol comparison needs both files and standard mode');
if (!['puzzle', 'standard', 'early', 'application'].includes(mode)) throw Error('Unknown search mode');
const player = mode === 'application';
if (values.paced && !player) throw Error('Use --paced with application mode');
const threads = Number(values.threads ?? 4),
  ms = Number(values.ms),
  repeat = Number(values.repeat);
if (![threads, ms, repeat].every(n => Number.isSafeInteger(n) && n > 0) || ms > 4000 || threads > 32)
  throw Error('Invalid benchmark limits');
if (
  player &&
  (values.threads || ms !== 2000 || values.history !== 'reuse' || values.responsiveness || repeat !== 1)
)
  throw Error('Application mode uses --history reuse and the playback thread and time settings');
const cases = JSON.parse(readFileSync(values.corpus, 'utf8'));
const identity = ({ fen, moves, remaining }) =>
  createHash('sha256')
    .update(`${fen.split(/\s+/).slice(0, 2).join(' ')} - - 0 1 moves ${moves.join(' ')}/${remaining}`)
    .digest('hex');
const observed = new Set();
if (values.resume) {
  const byId = new Map(cases.map(c => [c.id, c]));
  for (const line of readFileSync(output, 'utf8').trim().split('\n').filter(Boolean)) {
    const r = JSON.parse(line);
    if (
      !byId.has(r.id) ||
      r.hash !== identity(byId.get(r.id)) ||
      observed.has(r.id + '/' + r.run) ||
      r.mode !== mode ||
      (!player && r.threads !== threads) ||
      r.budget !== ms ||
      Boolean(values.paced) !== (r.unscored ? r.paced : r.replyMs !== undefined) ||
      (r.history ?? 'cold') !== values.history
    )
      throw Error('Mismatched settings');
    observed.add(r.id + '/' + r.run);
  }
  if (priorOutput) {
    const prior = readFileSync(priorOutput, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
    if (prior.length !== observed.size || prior.some(r => !observed.has(r.id + '/' + r.run)))
      throw Error('Prior results do not match resumed run');
  }
} else {
  writeFileSync(output, '', { flag: 'wx' });
  if (priorOutput) writeFileSync(priorOutput, '', { flag: 'wx' });
}

const assets = new Map([['/', ['text/html', '<!doctype html><title>Local puzzle benchmark</title>']]]);
for (const [name, mime] of [
  ['pikafish.js', 'text/javascript'],
  ['pikafish.wasm', 'application/wasm'],
  ['pikafish.nnue', 'application/octet-stream'],
])
  assets.set((player ? '/pikafish-web/' : '/') + name, [mime, readFileSync(resolve(values.assets, name))]);
const bundle = await build({
  entryPoints: [resolve('ui/lib/src/ceval/engines/pikafishProtocol.ts')],
  bundle: true,
  format: 'esm',
  write: false,
});
assets.set('/protocol.js', ['text/javascript', bundle.outputFiles[0].contents]);
if (priorOutput) {
  const priorProtocol = await build({
    stdin: {
      contents: readFileSync(values['prior-protocol'], 'utf8'),
      resolveDir: resolve('ui/lib/src/ceval/engines'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    write: false,
  });
  assets.set('/prior.js', ['text/javascript', priorProtocol.outputFiles[0].contents]);
}
let app;
const server = createServer((request, response) => {
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  if (app && ['/api/analysis/move', '/api/analysis/variation'].includes(request.url))
    return app.variation(request, response);
  const asset = assets.get(request.url);
  if (request.url === '/favicon.ico') return response.writeHead(204).end();
  if (!asset) return response.writeHead(404).end();
  // The full NNUE file can take longer than Node's default keepalive
  // through a busy emulator's ADB tunnel. Bound the response explicitly.
  response
    .writeHead(200, { 'Content-Type': asset[0], 'Content-Length': Buffer.byteLength(asset[1]) })
    .end(asset[1]);
});
server.keepAliveTimeout = 120_000;

async function prepare({ threads, ms, mode, compare, responsiveness, history }) {
  const { PikafishProtocol, engineMoveToUi } = await import('/protocol.js');
  const PriorProtocol = compare && (await import('/prior.js')).PikafishProtocol;
  const url = location.origin + '/pikafish.js';
  const { default: create } = await import(url);
  const wasmMemory = new WebAssembly.Memory({ initial: 1024, maximum: 32767, shared: true });
  const pikafish = await create({
    wasmMemory,
    locateFile: file => location.origin + '/' + file,
    mainScriptUrlOrBlob: url,
  });
  pikafish.setNnueBuffer(new Uint8Array(await (await fetch('/pikafish.nnue')).arrayBuffer()));
  const ready = Promise.withResolvers();
  const config = { threads, hashSize: 16 };
  let remaining;
  const protocol = new PikafishProtocol(undefined, ready.resolve, config);
  pikafish.listen = line => protocol.received(line);
  protocol.connected(cmd =>
    pikafish.uci(
      mode === 'early' && cmd.startsWith('go ') ? 'go mate ' + remaining + ' ' + cmd.slice(3) : cmd,
    ),
  );
  await ready.promise;
  const command = (cmd, end) =>
    new Promise(resolve => {
      pikafish.listen = data => {
        if (data.startsWith(end)) resolve(data);
      };
      pikafish.uci(cmd);
    });
  const convert = m => m.replace(/\d+/g, r => String(Number(r) - 1));
  window.playback = async ({ fen, moves, legal, left }) => {
    remaining = left;
    // A cold table isolates positions. Reuse mirrors a session. Reset
    // deliberately counts clearing the previous game against the clock.
    if (history === 'cold') {
      pikafish.uci('ucinewgame');
      await command('isready', 'readyok');
    }
    let proof = false;
    const stream = [];
    const done = Promise.withResolvers();
    pikafish.listen = line => {
      if (line.startsWith('info depth')) proof = line.includes(' proved ');
      if (compare) stream.push(line);
      protocol.received(line);
    };
    // Keep the unrestricted capture clock identical across engine builds.
    // In puzzle mode the real protocol performs that normalization.
    const initialFen = mode === 'puzzle' ? fen : fen.replace(/\s+\d+\s+(\d+)\s*$/, ' 0 $1');
    const work = {
      ...config,
      fen,
      history: { ruleset: 'unrestricted-v1', initialFen, moves: moves.map(m => engineMoveToUi(m)) },
      legalMoves: legal,
      search: { movetime: ms, puzzleMate: mode === 'puzzle' ? left : undefined },
      multiPv: 1,
      stopRequested: false,
    };
    let frame, timer, lastFrame, lastTick, sample;
    if (responsiveness) {
      if (document.hidden) throw Error('Run the responsiveness check in a foreground tab');
      sample = { frames: 0, ticks: 0, frameGap: 0, timerGap: 0 };
      lastFrame = lastTick = performance.now();
      const track = () => {
        const now = performance.now();
        sample.frameGap = Math.max(sample.frameGap, now - lastFrame);
        lastFrame = now;
        sample.frames++;
        frame = requestAnimationFrame(track);
      };
      frame = requestAnimationFrame(track);
      timer = setInterval(() => {
        const now = performance.now();
        sample.timerGap = Math.max(sample.timerGap, now - lastTick);
        lastTick = now;
        sample.ticks++;
      }, 16);
    }
    const start = performance.now();
    if (history === 'reset') pikafish.uci('ucinewgame');
    protocol.compute({
      ...work,
      emit(analysis, final) {
        if (final) done.resolve(analysis);
      },
    });
    const result = await done.promise;
    const elapsed = performance.now() - start;
    const heapMiB = wasmMemory.buffer.byteLength / 1048576;
    if (sample) {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      sample.frameGap = Math.max(sample.frameGap, start + elapsed - lastFrame);
      sample.timerGap = Math.max(sample.timerGap, start + elapsed - lastTick);
    }
    const examine = async analysis => {
      const pv = (analysis.lines[0]?.pvMoves ?? []).map(convert);
      const best = analysis.bestMove && convert(analysis.bestMove);
      const { mate, cp, noMate, bound } = analysis.score;
      let ok = false;
      if (
        !bound &&
        mate < 0 &&
        -mate <= left &&
        pv.length > 0 &&
        pv.length % 2 === 0 &&
        pv.length <= left * 2 &&
        pv[0] === best &&
        (!legal || legal.includes(analysis.bestMove))
      ) {
        pikafish.uci(
          'position fen ' +
            fen.replace(/\s+\d+\s+(\d+)\s*$/, ' 0 $1') +
            ' moves ' +
            moves.concat(pv).join(' '),
        );
        ok = (await command('go perft 1', 'Nodes searched:')).trim() === 'Nodes searched: 0';
      }
      return {
        ms: Math.round(elapsed * 100) / 100,
        heapMiB,
        time: analysis.timeMs,
        nodes: analysis.nodes,
        depth: analysis.depth,
        mate,
        cp,
        noMate,
        bound,
        best,
        pv,
        ok,
        proof,
        sample,
      };
    };
    // Feed the identical completed engine output through the old protocol.
    // No second search and no extra parser work on the timed path.
    let prior;
    if (compare) {
      const observer = new PriorProtocol(undefined, undefined, config);
      observer.connected(() => {});
      observer.received('uciok');
      observer.received('readyok');
      observer.compute({
        ...work,
        emit(analysis, final) {
          if (final) prior = analysis;
        },
      });
      for (const line of stream) observer.received(line);
      if (!prior) throw Error('Baseline observer did not finish');
    }
    return { current: await examine(result), prior: prior && (await examine(prior)) };
  };
}
// Chrome must already be running in the isolated test emulator. The
// server remains loopback-only. Remove just the mappings we created.
const adb = (...args) =>
  execFileSync('adb', ['-s', values.android, ...args], { encoding: 'utf8', windowsHide: true }).trim();
let browser, page, debugPort, pagePort;
try {
  if (player) app = await application(assets);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  if (values.android) {
    const port = 'tcp:' + server.address().port;
    adb('reverse', '--no-rebind', port, port);
    pagePort = port;
    debugPort = adb('forward', 'tcp:0', 'localabstract:chrome_devtools_remote');
    browser = await chromium.connectOverCDP('http://127.0.0.1:' + debugPort);
    page = await browser.contexts()[0].newPage();
  } else {
    browser =
      values.channel === 'firefox'
        ? await firefox.launch()
        : values.channel === 'webkit'
          ? await webkit.launch()
          : await chromium.launch({ channel: values.channel });
    page = await browser.newPage();
  }
  page.on('pageerror', e => console.error(e));
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    if (url.hostname === '127.0.0.1')
      console.error('Local fixture request failed', url.pathname, request.failure()?.errorText);
  });
  page.on('console', message => {
    if (message.type() === 'error') console.error(message.text());
  });
  await page.goto('http://127.0.0.1:' + server.address().port);
  if (!(await page.evaluate(() => window.crossOriginIsolated && typeof SharedArrayBuffer === 'function')))
    throw Error('Threaded browser Pikafish unavailable on this runtime');
  if (player) await page.evaluate(preparePlayer, { remaining: cases[0].remaining, paced: values.paced });
  else
    await page.evaluate(prepare, {
      threads,
      ms,
      mode,
      compare: Boolean(priorOutput),
      responsiveness: values.responsiveness,
      history: values.history,
    });
  const browserVersion = browser.version();
  const cpus = await page.evaluate(() => navigator.hardwareConcurrency);
  let n = 0,
    wins = 0,
    proofs = 0;
  for (let run = 1; run <= repeat; ++run) {
    for (const { id, fen, moves, remaining, legal, group, source } of cases) {
      if (observed.has(id + '/' + run)) continue;
      if (moves.length % 2) throw Error('Expected a setup and a submitted player move');
      const history =
        source && app ? { fen: source.fen, moves: source.moves, played: moves.length / 2 } : { fen, moves };
      await app?.position(history.fen, history.moves, legal);
      const meta = {
        id,
        hash: identity({ fen, moves, remaining }),
        group,
        run,
        threads,
        budget: ms,
        cpus,
        browserVersion,
        channel: values.android ? 'chrome-android' : values.channel,
        mode,
        history: values.history,
        android: values.android,
      };
      let timer;
      const { current: result, prior } = await Promise.race([
        page.evaluate(c => window.playback(c), { ...history, legal, left: remaining }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('Engine stalled at ' + id)), 60000);
        }),
      ])
        .catch(error => {
          // Preserve the failed first attempt even if the browser has
          // to be relaunched. A resume starts with the following case.
          if (player)
            appendFileSync(
              output,
              JSON.stringify({
                ...meta,
                threads: undefined,
                unscored: true,
                error: String(error),
                paced: Boolean(values.paced),
              }) + '\n',
            );
          throw error;
        })
        .finally(() => clearTimeout(timer));
      if (app && app.calls > 1) throw Error('Multiple referee calls for a single move');
      appendFileSync(output, JSON.stringify({ ...meta, replays: app?.calls, ...result }) + '\n');
      if (prior) appendFileSync(priorOutput, JSON.stringify({ ...meta, mode: 'prior', ...prior }) + '\n');
      wins += Number(result.ok);
      proofs += Number(!!result.proof);
      if (++n % 100 === 0) console.log(n, wins, proofs);
    }
  }
  if (app) await page.evaluate(() => window.closePlayer());
  console.log('Finished', n, 'wins', wins, 'proofs/escapes', proofs);
} finally {
  if (page && values.android) await page.close().catch(() => {});
  await browser?.close().catch(() => {});
  server.close();
  if (debugPort) adb('forward', '--remove', 'tcp:' + debugPort);
  if (pagePort) adb('reverse', '--remove', pagePort);
  await app?.close();
}
