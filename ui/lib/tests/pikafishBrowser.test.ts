import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

let download: (options: {
  signal: AbortSignal;
  onProgress: (bytes: number, total: number) => void;
}) => Promise<Uint8Array>;
let evicted = 0;
mock.module(new URL('../src/bigFileStorage.ts', import.meta.url).href, {
  namedExports: {
    bigFileStorage: () => ({
      get: (_url: string, options: Parameters<typeof download>[0]) => download(options),
      delete: async () => {
        evicted++;
      },
    }),
  },
});
const { PikafishBrowserEngine } = await import('../src/ceval/engines/pikafishBrowser.ts');

test('browser analysis validates whole PV history before publishing and reports prohibited final lines', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = moduleHarness();
  download = async () => new Uint8Array(1);
  const statuses: string[] = [],
    emissions: unknown[] = [],
    requests: any[] = [];
  let legal = false;
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    requests.push(body);
    return legal
      ? new Response(JSON.stringify({ moves: body.variation.map((move: string) => ({ move, state: {} })) }))
      : new Response(JSON.stringify({ error: 'prohibited repetition' }), { status: 400 });
  });
  const engine = new PikafishBrowserEngine(status => statuses.push(status.state));
  await setImmediate();
  h.module.listen('uciok');
  h.module.listen('readyok');
  await engine.prepare();
  const work = {
    fen: 'position b - - 0 2',
    history: { initialFen: 'root w - - 0 1', moves: ['i1i2'], ruleset: 'tiantian-v1' },
    legalMoves: ['i10i9'],
    search: { depth: 18 },
    multiPv: 1,
    threads: 1,
    hashSize: 16,
    emit: (analysis: unknown) => emissions.push(analysis),
  };
  engine.start(work);
  h.module.listen('info depth 18 nodes 100 time 10 score cp 100 pv i9i8');
  h.module.listen('bestmove i9i8');
  t.mock.timers.tick(0);
  await setImmediate();
  assert.equal(emissions.length, 0);
  assert.equal(statuses.at(-1), 'error');
  assert.deepEqual(requests[0], {
    initialFen: work.history.initialFen,
    moves: ['i1i2'],
    ruleset: 'tiantian-v1',
    variation: ['i10i9'],
  });
  legal = true;
  engine.start(work);
  h.module.listen('info depth 18 nodes 100 time 10 score cp 100 pv i9i8');
  h.module.listen('bestmove i9i8');
  t.mock.timers.tick(0);
  await setImmediate();
  assert.equal(emissions.length, 1);
  engine.destroy();
});

test('bounded puzzle progress needs no speculative replay and the final line is verified once', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = moduleHarness();
  download = async () => new Uint8Array(1);
  const calls: string[][] = [];
  const output: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/api/analysis/variation');
    const { moves, variation } = JSON.parse(init!.body as string);
    assert.deepEqual(moves, ['i1i2']);
    calls.push(variation);
    return Response.json({ moves: variation.map((move: string) => ({ move, state: {} })) });
  });
  const engine = new PikafishBrowserEngine(() => {});
  await setImmediate();
  h.module.listen('uciok');
  h.module.listen('readyok');
  await engine.prepare();
  engine.start({
    fen: 'defender b - - 0 2',
    history: { initialFen: 'origin w - - 0 1', moves: ['i1i2'], ruleset: 'unrestricted-v1' },
    legalMoves: ['e10f10', 'e10d10'],
    search: { movetime: 4000, puzzleMate: 3 },
    validateFinalOnly: true,
    multiPv: 1,
    threads: 2,
    hashSize: 16,
    emit: ({ depth, score, bestMove, lines, replayed }, final) => {
      assert.deepEqual(
        replayed?.map(step => step.move),
        final ? ['e10d10', 'i2i10'] : undefined,
      );
      output.push([depth, score, bestMove, lines.length, final]);
    },
  });
  assert.equal(h.commands.at(-1), 'isready');
  h.module.listen('readyok');
  h.module.listen('info depth 18 nodes 100 time 10 score cp -750 pv e9f9');
  assert.deepEqual(output, [[18, {}, undefined, 0, false]]);
  t.mock.timers.tick(1100);
  await setImmediate();
  assert.equal(calls.length, 0);
  assert.deepEqual(output, [[18, {}, undefined, 0, false]]);
  assert.equal(h.commands.filter(cmd => cmd.startsWith('go ')).length, 1);
  assert.ok(!h.commands.includes('stop'));
  h.module.listen('info depth 2 nodes 250 time 1135 score mate -1 proved pv e9d9 i1i9');
  h.module.listen('bestmove e9d9');
  await setImmediate();
  assert.deepEqual(calls, [['e10d10', 'i2i10']]);
  assert.deepEqual(output.at(-1), [2, { mate: -1, redMate: 1 }, 'e10d10', 1, true]);
  engine.destroy();
});

function moduleHarness() {
  const commands: string[] = [];
  const module = {
    listen: (_line: string) => {},
    onError: (_message: string) => {},
    uci: (command: string) => commands.push(command),
    getRecommendedNnue: () => 'test.nnue',
    setNnueBuffer: () => {},
  };
  const urls: { path: string; options: AssetUrlOpts }[] = [];
  Object.assign(globalThis, { crossOriginIsolated: true, pikafishTestModule: module });
  Object.assign(site, {
    asset: {
      url: (path: string, options: AssetUrlOpts = {}) => {
        urls.push({ path, options });
        return 'data:text/javascript,export default async () => globalThis.pikafishTestModule';
      },
    },
  });
  return { module, commands, urls };
}

test('upstream critical validation errors fail preparation and dispose the engine immediately', async () => {
  const h = moduleHarness();
  download = async () => new Uint8Array(1);
  const statuses: string[] = [];
  const engine = new PikafishBrowserEngine(s => statuses.push(s.state));
  const failed = assert.rejects(engine.prepare(), /CRITICAL ERROR/);
  await setImmediate();
  h.module.listen('info string CRITICAL ERROR: invalid FEN');
  await failed;
  assert.equal(statuses.at(-1), 'error');
  assert.equal(h.commands.at(-1), 'quit');
  h.module.listen('readyok');
  assert.equal(statuses.includes('ready'), false);
});

test('fatal engine errors cancel pending PV validation and suppress late results', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = moduleHarness();
  download = async () => new Uint8Array(1);
  const statuses: string[] = [],
    emissions: unknown[] = [];
  let signal: AbortSignal | undefined;
  let respond!: (response: Response) => void;
  t.mock.method(globalThis, 'fetch', (_url, init) => {
    signal = init?.signal as AbortSignal;
    return new Promise<Response>(resolve => {
      respond = resolve;
    });
  });
  const engine = new PikafishBrowserEngine(status => statuses.push(status.state));
  await setImmediate();
  h.module.listen('uciok');
  h.module.listen('readyok');
  await engine.prepare();
  engine.start({
    fen: 'position w - - 0 1',
    history: { initialFen: 'position w - - 0 1', moves: [], ruleset: 'tiantian-v1' },
    legalMoves: ['a1a2'],
    search: { depth: 1 },
    multiPv: 1,
    threads: 1,
    hashSize: 16,
    emit: analysis => emissions.push(analysis),
  });
  h.module.listen('info depth 1 nodes 10 time 1 score cp 10 pv a0a1');
  t.mock.timers.tick(700);
  await setImmediate();
  assert(signal);
  h.module.listen('info string CRITICAL ERROR: invalid command');
  assert(signal.aborted);
  respond(new Response(JSON.stringify({ moves: [{ move: 'a1a2', state: {} }] })));
  await setImmediate();
  assert.deepEqual(emissions, []);
  assert.equal(statuses.at(-1), 'error');
});

test('a disposed engine cannot evict the replacement engine cache or announce readiness', async () => {
  const h = moduleHarness();
  evicted = 0;
  download = async () => new Uint8Array(1);
  const statuses: string[] = [];
  const engine = new PikafishBrowserEngine(status => statuses.push(status.state));
  const cancelled = assert.rejects(engine.prepare(), /destroyed/);
  await setImmediate();
  engine.destroy();
  await cancelled;
  h.module.onError('Pikafish could not initialize the NNUE network');
  h.module.listen('uciok');
  h.module.listen('readyok');
  await setImmediate();
  assert.equal(evicted, 0);
  assert.equal(statuses.includes('ready'), false);
});

test('preparation configures native threads and hash, awaits readyok, and performs no search', async () => {
  const h = moduleHarness();
  download = async () => new Uint8Array(1);
  const statuses: string[] = [];
  const engine = new PikafishBrowserEngine(s => statuses.push(s.state), { threads: 4, hashSize: 32 });
  let ready = false;
  const preparation = engine.prepare().then(() => {
    ready = true;
  });
  await setImmediate();
  assert.deepEqual(statuses, ['loading', 'initializing']);
  assert.deepEqual(h.commands, ['uci']);
  assert.equal(ready, false);
  h.module.listen('uciok');
  assert.deepEqual(h.commands, [
    'uci',
    'setoption name Threads value 4',
    'setoption name Hash value 32',
    'ucinewgame',
    'isready',
  ]);
  assert.equal(ready, false);
  h.module.listen('readyok');
  await preparation;
  assert.equal(statuses.at(-1), 'ready');
  assert.ok(!h.commands.some(c => c.startsWith('go')));
  assert.ok(
    h.urls.every(url => !url.options.pathVersion),
    'use the content-hashed asset manifest',
  );
  engine.destroy();
});

test('a progressing download can exceed a minute; startup must still acknowledge readiness', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = moduleHarness();
  let progress!: (bytes: number, total: number) => void;
  let complete!: (bytes: Uint8Array) => void;
  download = options => {
    progress = options.onProgress;
    return new Promise(resolve => {
      complete = resolve;
    });
  };
  const statuses: string[] = [];
  const engine = new PikafishBrowserEngine(s => statuses.push(s.state));
  const prepared = engine.prepare();
  await setImmediate();
  for (let step = 1; step <= 4; step++) {
    t.mock.timers.tick(30_000);
    progress(step, 4);
  }
  assert.equal(statuses.includes('error'), false);
  assert.equal(statuses.includes('ready'), false);
  complete(new Uint8Array(1));
  await setImmediate();
  h.module.listen('uciok');
  assert.equal(statuses.at(-1), 'initializing');
  h.module.listen('readyok');
  await prepared;
  assert.equal(statuses.at(-1), 'ready');
  engine.destroy();
});

test('a stalled download is aborted and late completion cannot publish ready', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = moduleHarness();
  let signal!: AbortSignal;
  let complete!: (bytes: Uint8Array) => void;
  download = options => {
    signal = options.signal;
    return new Promise(resolve => {
      complete = resolve;
    });
  };
  const statuses: string[] = [];
  const engine = new PikafishBrowserEngine(s => statuses.push(s.state));
  const failed = assert.rejects(engine.prepare(), /timed out/);
  await setImmediate();
  t.mock.timers.tick(60_000);
  await failed;
  assert.equal(signal.aborted, true);
  assert.equal(statuses.at(-1), 'error');
  complete(new Uint8Array(1));
  await setImmediate();
  h.module.listen('uciok');
  h.module.listen('readyok');
  assert.equal(statuses.includes('ready'), false);
  assert.deepEqual(h.commands, ['quit']);
  engine.destroy();
});
test('destroy during NNUE download cannot reconnect the disposed engine', async () => {
  const commands: string[] = [];
  let buffers = 0;
  let downloaded!: (buffer: Uint8Array) => void;
  download = () =>
    new Promise(resolve => {
      downloaded = resolve;
    });
  Object.assign(globalThis, {
    crossOriginIsolated: true,
    pikafishTestModule: {
      uci: (command: string) => commands.push(command),
      getRecommendedNnue: () => 'test.nnue',
      setNnueBuffer: () => {
        buffers++;
      },
    },
  });
  Object.assign(site, {
    asset: { url: () => 'data:text/javascript,export default async () => globalThis.pikafishTestModule' },
  });
  const statuses: string[] = [];
  const engine = new PikafishBrowserEngine(status => statuses.push(status.state));
  await setImmediate();
  assert.equal(typeof downloaded, 'function');
  engine.destroy();
  downloaded(new Uint8Array());
  await setImmediate();
  assert.equal(buffers, 0);
  assert.deepEqual(commands, ['quit']);
  assert.equal(statuses.includes('ready'), false);
  assert.throws(
    () => engine.start({ fen: '', search: { depth: 1 }, multiPv: 1, threads: 1, hashSize: 16, emit() {} }),
    /destroyed/,
  );
});

test('destroy while the module is loading disposes it when it arrives', async () => {
  const commands: string[] = [];
  let loaded!: (module: object) => void;
  Object.assign(globalThis, {
    crossOriginIsolated: true,
    pikafishTestFactory: () =>
      new Promise(resolve => {
        loaded = resolve;
      }),
  });
  Object.assign(site, {
    asset: { url: () => 'data:text/javascript,export default () => globalThis.pikafishTestFactory()' },
  });
  const engine = new PikafishBrowserEngine(() => {});
  await setImmediate();
  engine.destroy();
  loaded({ uci: (command: string) => commands.push(command) });
  await setImmediate();
  assert.deepEqual(commands, ['quit']);
});
