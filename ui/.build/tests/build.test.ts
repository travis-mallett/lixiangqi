import assert from 'node:assert/strict';
import { test } from 'node:test';

import { env } from '../src/env.ts';

test('full builds wait for fresh declarations and a new type check before reporting success', async t => {
  const original = process.cwd();
  t.after(() => process.chdir(original));
  const events: string[] = [];
  env.install = false;
  env.onSuccess.add(() => events.push('ready'));
  const mock = (name: string, namedExports: Record<string, unknown>) =>
    t.mock.module(new URL(`../src/${name}.ts`, import.meta.url).href, { namedExports });
  const noop = () => undefined;
  mock('boardAssets', { checkBoardAssets: noop });
  mock('threeKingdomsEngine', { checkThreeKingdomsEngine: noop });
  mock('parse', { parsePackages: noop });
  mock('task', { makeTask: noop, stopTask: noop, taskOk: () => true });
  const updateManifest = t.mock.fn();
  mock('manifest', { stopManifest: noop, updateManifest });
  mock('sync', { sync: () => Promise.resolve() });
  mock('hash', { hash: noop });
  mock('sass', { sass: () => env.done('sass', 0), stopSass: noop });
  mock('esbuild', { esbuild: () => env.done('esbuild', 0), stopEsbuild: noop });
  mock('i18n', {
    i18n: async () => {
      env.begin('i18n');
      await new Promise<void>(resolve => setImmediate(resolve));
      events.push('declarations');
      env.done('i18n', 0);
    },
  });
  mock('tsc', {
    tsc() {
      env.begin('tsc');
      events.push('typecheck');
      env.done('tsc', 0);
    },
    stopTsc: noop,
  });
  const { build, stopBuild } = await import('../src/build.ts');
  for (let run = 0; run < 4; run++) {
    await build([]);
    await stopBuild();
    assert.equal(updateManifest.mock.callCount(), run + 1);
    assert.deepEqual(events.splice(0), ['declarations', 'typecheck', 'ready']);
  }
});
