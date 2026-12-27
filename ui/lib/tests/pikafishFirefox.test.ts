import assert from 'node:assert/strict';
import test from 'node:test';

test('Firefox engine startup selects the fallback mailbox and restores Atomics even on failure', async t => {
  function replace(target: object, key: string, value: unknown) {
    const original = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(target, key, original);
      else Reflect.deleteProperty(target, key);
    });
  }
  replace(navigator, 'userAgent', 'Mozilla/5.0 Firefox/162.0');
  replace(globalThis, 'crossOriginIsolated', true);
  const wait = Object.getOwnPropertyDescriptor(Atomics, 'waitAsync');
  assert.ok(wait?.value);
  const { PikafishBrowserEngine } = await import('../src/ceval/engines/pikafishBrowser');
  const source = `export default function () {
    if (Atomics.waitAsync) throw Error('native mailbox');
    throw Error('fallback mailbox');
  }`;
  replace(site, 'asset', { url: () => 'data:text/javascript,' + encodeURIComponent(source) });
  const engine = new PikafishBrowserEngine(() => {});
  try {
    await assert.rejects(engine.prepare(), /fallback mailbox/);
    assert.deepEqual(Object.getOwnPropertyDescriptor(Atomics, 'waitAsync'), wait);
  } finally {
    engine.destroy();
  }
});
