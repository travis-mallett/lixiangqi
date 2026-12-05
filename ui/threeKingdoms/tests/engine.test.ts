import assert from 'node:assert/strict';
import { test } from 'node:test';

import { balanceShares, terminalShares } from '../src/evaluation';
import { Engine } from '../src/runtime';
import { Tree } from '../src/tree';
import type { EngineResult, Rules } from '../src/types';

const rules: Rules = (
  await import(new URL('../../../public/three-kingdoms-engine/main.js', import.meta.url).href)
).ThreeKingdoms;

test('each army keeps its engine utility share, including eliminations and final draws', () => {
  assert.deepEqual(balanceShares({ utility: [0.75, 0, 0.25] }), [75, 0, 25]);
  assert.throws(() => balanceShares({ utility: [0, 0, 0] }));
  const duel = rules.event(rules.initial(), 'green', 'resign');
  const draw = rules.inspect(rules.event(duel, 'red', 'draw'));
  assert.deepEqual(terminalShares(draw), [50, 0, 50]);
});

test('evaluations survive tab export/import and corrupt shares fail without being trusted', () => {
  const tree = new Tree(rules, rules.initial());
  tree.current.evaluation = { shares: [25, 25, 50], depth: 3 };
  assert.deepEqual(
    Tree.import(rules, JSON.stringify(tree.export())).current.evaluation,
    tree.current.evaluation,
  );
  tree.current.evaluation.shares = [100, 100, 100];
  assert.throws(() => Tree.import(rules, JSON.stringify(tree.export())), /Invalid evaluation/);
});

test('worker snapshots keep the worker alive; replacement and stop reject obsolete searches', async () => {
  const originalWorker = globalThis.Worker;
  const originalSite = globalThis.site;
  const workers: FakeWorker[] = [];
  class FakeWorker {
    onmessage?: (event: { data: unknown }) => void;
    onerror?: (event: { message: string }) => void;
    terminated = false;
    request: unknown;
    constructor() {
      workers.push(this);
    }
    postMessage(request: unknown) {
      this.request = request;
    }
    terminate() {
      this.terminated = true;
    }
  }
  Object.assign(globalThis, { Worker: FakeWorker, site: { asset: { url: (path: string) => path } } });
  const engine = new Engine();
  try {
    const updates: boolean[] = [];
    const pending = engine.analyze('one', {
      depth: 3,
      nodes: 500,
      multiPv: 5,
      emit: (_, final) => updates.push(final),
    });
    const result: EngineResult = { depth: 1, nodes: 10, lines: [] };
    workers[0].onmessage!({ data: { result, final: false } });
    assert.equal(workers[0].terminated, false);
    assert.deepEqual(updates, [false]);
    workers[0].onmessage!({ data: { result, final: true } });
    assert.deepEqual(await pending, result);
    assert.equal(workers[0].terminated, true);
    assert.deepEqual(updates, [false, true]);
    const first = engine.play('two', 1);
    const firstRejected = assert.rejects(first, { name: 'AbortError' });
    const next = engine.play('three', 1);
    const nextRejected = assert.rejects(next, { name: 'AbortError' });
    assert.equal(workers[1].terminated, true);
    engine.stop();
    await Promise.all([firstRejected, nextRejected]);
    assert.equal(workers[2].terminated, true);
  } finally {
    engine.stop();
    Object.assign(globalThis, { Worker: originalWorker, site: originalSite });
  }
});
