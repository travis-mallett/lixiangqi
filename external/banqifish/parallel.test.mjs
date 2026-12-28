import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Worker, parentPort, workerData, isMainThread } from 'node:worker_threads';

import incidentMoves from '../../scripts/kingdomfish/fixtures/0g30k6YQ.json' with { type: 'json' };

const publicUrl = path => new URL('../../public/' + path, import.meta.url).href;

// Avoid forcing dozens of Node workers sharing compiled Wasm to stop at once.
// Drain their handlers and wait for each exit, including the coordinator.
class EngineWorker extends Worker {
  #failure;
  #closing = false;

  constructor(url) {
    super(new URL(import.meta.url), { workerData: url });
    this.exited = new Promise(resolve => this.once('exit', resolve));
    this.once('error', error => {
      this.#failure = error;
    });
    this.once('exit', code => {
      if (!this.#closing && !this.#failure)
        this.emit('error', Error('Unexpected engine worker exit: ' + code));
    });
  }

  async close() {
    this.#closing = true;
    this.postMessage(null);
    const code = await this.exited;
    if (this.#failure) throw this.#failure;
    assert.equal(code, 0);
  }
}

if (!isMainThread) {
  // searchRoots closes all lanes at once. Each caller sees its own failure,
  // and the next close still runs after the previous worker exits.
  let shutdown = Promise.resolve();
  function queueClose(close) {
    shutdown = shutdown.then(close, close);
    return shutdown;
  }

  globalThis.self = globalThis;
  globalThis.postMessage = data => parentPort.postMessage(data);
  globalThis.onmessage = undefined;
  globalThis.Worker = class {
    constructor(url) {
      this.worker = new EngineWorker(url);
      this.worker.on('message', data => this.onmessage?.({ data }));
      this.worker.on('error', error => this.onerror?.(error));
      this.worker.once('exit', () => parentPort.postMessage({ parallelTestChild: 'exit' }));
      parentPort.postMessage({ parallelTestChild: 'start' });
    }
    postMessage(data) {
      this.worker.postMessage(data);
    }
    terminate() {
      return queueClose(() => {
        parentPort.postMessage({ parallelTestChild: 'close' });
        return this.worker.close();
      });
    }
  };
  globalThis.fetch = async url => new Response(await readFile(new URL(url)));
  await import(workerData);
  const pending = new Set();
  parentPort.on('message', async data => {
    if (data === null) {
      await Promise.all(pending);
      await queueClose(() => parentPort.close());
      return;
    }
    const work = globalThis.onmessage({ data });
    pending.add(work);
    await work;
    pending.delete(work);
  });
} else {
  async function run(url, request) {
    const worker = new EngineWorker(publicUrl(url));
    const shutdown = [];
    const snapshots = [];
    let children = 0;
    try {
      const response = await new Promise((resolve, reject) => {
        worker.on('error', reject);
        worker.on('message', data => {
          if (data.error) return reject(Error(data.error));
          if (data.parallelTestChild) {
            if (data.parallelTestChild === 'start') children++;
            else shutdown.push(data.parallelTestChild);
            return;
          }
          if (data.progress || data.final === false) {
            snapshots.push(data.progress ?? data.result);
            return;
          }
          resolve({ result: data.result ?? data, snapshots, children });
        });
        worker.postMessage({ ...request, poolUrl: publicUrl('variant-engine/root-search.js') });
      });
      assert.deepEqual(shutdown, Array(children).fill(['close', 'exit']).flat());
      return response;
    } finally {
      await worker.close();
    }
  }
  test('KingdomFish returns a playable decision even before it has a scored variation', async () => {
    const { ThreeKingdoms: rules } = await import(publicUrl('three-kingdoms-engine/main.js'));
    // Game 0g30k6YQ. Red checks Black, Green moves, and all five evasions
    // previously disappeared from the level-one result at the 100-node limit.
    const checked = incidentMoves.reduce((p, m) => rules.play(p, m), rules.initial());
    assert.deepEqual(rules.inspect(checked).checked, ['black']);
    assert.equal(rules.inspect(checked).moves.length, 5);
    for (const [position, depth, nodes] of [
      [rules.initial(), 2, 1],
      [rules.event(rules.initial(), 'green', 'resign'), 2, 100],
      ...[
        [2, 100],
        [2, 400],
        [3, 1600],
        [3, 5000],
        [4, 12000],
      ].map(limits => [checked, ...limits]),
    ]) {
      const { result } = await run('three-kingdoms-engine/worker.js', {
        position,
        play: true,
        threads: 1,
        depth,
        nodes,
        multiPv: 1,
        moduleUrl: publicUrl('three-kingdoms-engine/main.js'),
        engineUrl: publicUrl('three-kingdoms-engine/kingdomfish.js'),
        wasmUrl: publicUrl('three-kingdoms-engine/kingdomfish.wasm'),
      });
      assert(rules.inspect(position).moves.includes(result));
      const next = rules.inspect(rules.play(position, result));
      if (position === checked) {
        assert.equal(next.turn, 'red');
        assert(!next.checked.includes('black'));
      }
    }
  });
  test('KingdomFish default on a 32-core device finishes a common depth within its total node allowance', async () => {
    const { ThreeKingdoms: rules } = await import(publicUrl('three-kingdoms-engine/main.js'));
    const { result, children } = await run('three-kingdoms-engine/worker.js', {
      position: rules.initial(),
      threads: 31,
      depth: 3,
      nodes: 12000,
      multiPv: 1,
      moduleUrl: publicUrl('three-kingdoms-engine/main.js'),
      engineUrl: publicUrl('three-kingdoms-engine/kingdomfish.js'),
      wasmUrl: publicUrl('three-kingdoms-engine/kingdomfish.wasm'),
    });
    assert.equal(children, 31);
    assert(result.depth >= 1 && result.nodes <= 12000 && result.lines.length === 1);
  });
  test('restricted Banqi book and table positions need no subordinate workers', async () => {
    for (const [position, rootMoves, expected] of [
      [
        Array(8).fill('****').join('/') + ' w banqi - 0 1 KAABBRRNNCCPPPPPkaabbrrnnccppppp',
        ['b2b2', 'd8d8'],
        ['b2b2', 'd8d8'],
      ],
      ['4/4/4/4/4/4/4/K1Rp w banqi r 0 16 -', ['c1d1'], ['c1d1']],
      ['4/2r1/1*1k/4/2R1/1P*1/1C2/2pK w banqi r 0 16 Np', ['b2b3'], []],
    ]) {
      // The last restriction deliberately names an occupied, illegal step.
      const { result, children } = await run('banqi-engine/banqifish-worker-v1.js', {
        history: [position],
        rootMoves,
        threads: 8,
        level: 10,
        multiPv: 3,
        module: await WebAssembly.compile(
          await readFile(new URL(publicUrl('banqi-engine/banqifish-v1.wasm'))),
        ),
      });
      assert.equal(children, 0);
      assert.deepEqual(result.lines.map(l => l.move).sort(), expected);
    }
  });
  for (const threads of [1, 4]) {
    test('BanqiFish public analysis on ' + threads + ' search threads', async () => {
      const { result, snapshots, children } = await run('banqi-engine/banqifish-worker-v1.js', {
        threads,
        level: 10,
        multiPv: 3,
        history: ['4/2r1/1*1k/4/2R1/1P*1/1C2/2pK w banqi r 0 16 Np'],
        module: await WebAssembly.compile(
          await readFile(new URL(publicUrl('banqi-engine/banqifish-v1.wasm'))),
        ),
      });
      assert.equal(children, threads === 1 ? 0 : threads);
      assert(snapshots.length > 1 && result.depth > 0 && result.nodes <= 27000);
      assert.equal(new Set(result.lines.map(l => l.move)).size, 3);
      assert(result.lines.every(l => l.depth === result.depth));
    });
    test('KingdomFish TK1 analysis on ' + threads + ' search threads', async () => {
      const { ThreeKingdoms: rules } = await import(publicUrl('three-kingdoms-engine/main.js'));
      const position = rules.initial();
      const { result, snapshots, children } = await run('three-kingdoms-engine/worker.js', {
        position,
        threads,
        depth: 2,
        nodes: 12000,
        multiPv: 3,
        moduleUrl: publicUrl('three-kingdoms-engine/main.js'),
        engineUrl: publicUrl('three-kingdoms-engine/kingdomfish.js'),
        wasmUrl: publicUrl('three-kingdoms-engine/kingdomfish.wasm'),
      });
      assert.equal(children, threads === 1 ? 0 : threads);
      assert(snapshots.length && result.depth >= 1 && result.nodes <= 12000);
      assert.equal(new Set(result.lines.map(l => l.pvMoves[0])).size, 3);
      for (const line of result.lines) {
        assert(Math.abs(line.utility.reduce((a, b) => a + b, 0) - 1) < 0.00001);
        line.pvMoves.reduce((p, m) => rules.play(p, m), position);
      }
    });
  }
}
