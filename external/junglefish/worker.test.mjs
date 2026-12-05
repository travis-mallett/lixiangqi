import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

// Run the actual module worker and its nested workers on separate Node threads.
// Only the browser message transport needs adapting for this test.
if (!isMainThread) {
  globalThis.Worker = class {
    constructor(url) {
      this.worker = new Worker(new URL(import.meta.url), { workerData: url });
      this.worker.on('message', data => this.onmessage?.({ data }));
      this.worker.on('error', error => this.onerror?.(error));
    }
    postMessage(data) {
      this.worker.postMessage(data);
    }
    terminate() {
      return this.worker.terminate();
    }
  };
  globalThis.postMessage = message => parentPort.postMessage(message);
  globalThis.onmessage = undefined;
  await import(workerData);
  parentPort.on('message', data => globalThis.onmessage({ data }));
} else {
  test(
    'parallel search cancels, accepts a replacement position and returns distinct restricted PVs',
    { timeout: 15000 },
    async t => {
      const worker = new Worker(new URL(import.meta.url), {
        workerData: new URL('../../public/junglefish/worker.js', import.meta.url).href,
      });
      t.after(() => worker.terminate());
      const waitFor = predicate =>
        new Promise((resolve, reject) => {
          const receive = data => {
            if (data.type === 'error' || predicate(data)) {
              worker.off('message', receive);
              worker.off('error', reject);
              if (data.type === 'error') reject(Error(data.error));
              else resolve(data);
            }
          };
          worker.on('message', receive);
          worker.once('error', reject);
        });
      const send = command => worker.postMessage({ type: 'command', command });
      const wasm = readFileSync(
        process.env.JUNGLEFISH_TEST_WASM ||
          new URL('../../public/junglefish/junglefish.wasm', import.meta.url),
      );
      const ready = once(worker, 'message');
      worker.postMessage({
        type: 'init',
        moduleUrl: new URL('../../public/junglefish/engine.js', import.meta.url).href,
        wasmUrl: 'data:application/wasm;base64,' + wasm.toString('base64'),
      });
      assert.equal((await ready)[0].type, 'ready');
      send('setoption name Threads value 2');
      send('position startpos');
      const busy = waitFor(d => d.line?.startsWith('info depth 7 '));
      send('go depth 30');
      await busy;
      const stopped = waitFor(d => d.line?.startsWith('bestmove'));
      send('stop');
      await stopped;
      send('position startpos moves g3g4');
      send('setoption name MultiPV value 2');
      const roots = [];
      const finished = waitFor(d => {
        if (d.line?.startsWith('info depth 8 ')) roots.push(d.line.split(' pv ')[1].split(' ')[0]);
        return d.line?.startsWith('bestmove');
      });
      send('go depth 8 searchmoves a7a6 a7b7');
      await finished;
      assert.deepEqual(roots.sort(), ['a7a6', 'a7b7']);
    },
  );
}
