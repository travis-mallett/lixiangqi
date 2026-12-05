import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BANQI_START_FEN, searchBanqi } from '../src/game/banqi';

test('BanqiFish reuses one idle worker, terminates cancelled work and releases idle memory', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const workers: TestWorker[] = [];
  const wasmUrls: string[] = [];
  const fetches: AbortSignal[] = [];
  const bytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
  const fetched = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    wasmUrls.push(url);
    fetches.push(options.signal!);
    return new Response(bytes, { headers: { 'Content-Type': 'application/wasm' } });
  });
  class TestWorker {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    stopped = false;
    sent?: { module?: WebAssembly.Module; history: string[]; multiPv: number };
    readonly posted = Promise.withResolvers<void>();
    constructor(readonly url: string) {
      workers.push(this);
    }
    postMessage(request: typeof this.sent) {
      this.sent = request;
      this.posted.resolve();
    }
    terminate() {
      this.stopped = true;
    }
    answer() {
      this.onmessage!({ data: { move: 'a1a1', lines: [], nodes: 1 } });
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: TestWorker });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'Worker', original);
    else Reflect.deleteProperty(globalThis, 'Worker');
  });
  const search = (signal: AbortSignal) => searchBanqi([BANQI_START_FEN], 10, signal, 17, 3);
  const first = new AbortController(),
    a = search(first.signal);
  await workers[0].posted.promise;
  assert(workers[0].sent!.module instanceof WebAssembly.Module);
  workers[0].answer();
  assert.equal((await a).move, 'a1a1');
  first.abort();
  assert.equal(workers[0].stopped, false);
  const abort = new AbortController(),
    b = search(abort.signal);
  const c = search(new AbortController().signal);
  assert.equal(workers.length, 2);
  assert.match(workers[0].url, /banqifish-worker-v1\.js$/);
  assert.match(wasmUrls[0], /banqifish-v1\.wasm$/);
  assert.equal(fetched.mock.callCount(), 2);
  assert.equal(workers[0].sent!.module, undefined);
  assert.equal(workers[0].sent!.multiPv, 3);
  abort.abort();
  await assert.rejects(b, { name: 'AbortError' });
  assert(workers[0].stopped);
  await workers[1].posted.promise;
  workers[1].answer();
  await c;
  t.mock.timers.tick(30_000);
  assert(workers[1].stopped);
  await assert.rejects(search(abort.signal), { name: 'AbortError' });
  assert.equal(workers.length, 2);
  const loading = new AbortController();
  const pending = search(loading.signal);
  loading.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert(fetches.at(-1)!.aborted && workers[2].stopped);
  assert.equal(workers[2].sent, undefined);
  fetched.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  await assert.rejects(search(new AbortController().signal), /503/);
  assert(workers[3].stopped);
  fetched.mock.mockImplementationOnce(async () => new Response(bytes));
  const retry = search(new AbortController().signal);
  await workers[4].posted.promise;
  assert(workers[4].sent!.module instanceof WebAssembly.Module);
  workers[4].answer();
  await retry;
  t.mock.timers.tick(30_000);
  assert(workers[4].stopped);
});
