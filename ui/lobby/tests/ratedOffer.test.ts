import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from '../src/interfaces';
import RatedOffer from '../src/ratedOffer';

const xiangqi = { id: '15+0-m90-30x3', ranked: true } as Pool;
const jieqi = { id: 'jieqi-v1-ranked-10+0-m60-30x3', ranked: true } as Pool;

function fixture() {
  const created: { pool: Pool; requestId: string }[] = [];
  const cancelled: string[] = [];
  let resolve!: (result: { hook: { id: string } }) => void;
  let reject!: (reason: Error) => void;
  let failures = 0;
  const state = new RatedOffer(
    (pool, requestId) => {
      created.push({ pool, requestId });
      return new Promise((yes, no) => {
        resolve = yes;
        reject = no;
      });
    },
    id => cancelled.push(id),
    () => {},
    () => failures++,
  );
  return {
    state,
    created,
    cancelled,
    resolve: () => resolve({ hook: { id: 'hook1234' } }),
    reject: () => reject(new Error('offline')),
    failures: () => failures,
  };
}

test('one click immediately creates a rated offer and other buttons cannot replace it', async () => {
  const f = fixture();
  const pending = f.state.toggle(xiangqi);
  assert.equal(f.state.current?.pool.id, xiangqi.id);
  assert.equal(f.created.length, 1);
  await f.state.toggle(jieqi);
  assert.equal(f.created.length, 1);
  f.resolve();
  await pending;
  assert.equal(f.state.current?.hookId, 'hook1234');
  await f.state.toggle(xiangqi);
  assert.equal(f.state.current, undefined);
  assert.deepEqual(f.cancelled, [f.created[0].requestId]);
});

test('a second click or page exit cancels an in-flight creation without resurrecting it', async () => {
  for (const exit of [false, true]) {
    const f = fixture();
    const pending = f.state.toggle(xiangqi);
    if (exit) f.state.cancel();
    else await f.state.toggle(xiangqi);
    assert.equal(f.state.current, undefined);
    assert.deepEqual(f.cancelled, [f.created[0].requestId]);
    f.resolve();
    await pending;
    assert.equal(f.state.current, undefined);
  }
});

test('failed creation resets controls, reports failure and cancels any uncertain server result', async () => {
  const f = fixture();
  const pending = f.state.toggle(xiangqi);
  f.reject();
  await pending;
  assert.equal(f.state.current, undefined);
  assert.equal(f.failures(), 1);
  assert.equal(f.cancelled.length, 1);
});

test('removing a different offer leaves the current request alone', async () => {
  const f = fixture();
  const pending = f.state.toggle(jieqi);
  f.resolve();
  await pending;
  f.state.removed('older123');
  assert.ok(f.state.current);
  f.state.removed('hook1234');
  assert.equal(f.state.current, undefined);
});
