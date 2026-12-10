import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

import { env, type Package } from '../src/env.ts';
import { esbuild, stopEsbuild } from '../src/esbuild.ts';

type ClickHandler = (event: {
  notification: { data: { userData: { threadId: string } } };
  waitUntil: (promise: Promise<unknown>) => Promise<unknown>;
}) => Promise<unknown>;

test('the classic push worker embeds shared inbox routes and opens the notified conversation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lixiangqi-worker-'));
  t.after(async () => {
    await stopEsbuild();
    await rm(dir, { recursive: true, force: true });
  });
  const workerRoot = join(env.uiDir, 'serviceWorker');
  const shared = join(env.uiDir, 'lib/src/inboxUrl.ts');
  // The same import in a page entry would become an ESM chunk if the worker were built with it.
  await writeFile(join(dir, 'site.tvEmbed.ts'), `export { chatPath } from ${JSON.stringify(shared)};`);
  const pkg = (root: string, module: string): Package => ({
    root,
    name: module,
    bundle: [{ module }],
    hash: [],
    sync: [],
    pkg: {},
  });
  Object.assign(env, {
    prod: true,
    jsOutDir: dir,
    building: [pkg(workerRoot, 'src/serviceWorker.ts'), pkg(dir, 'site.tvEmbed.ts')],
  });
  await esbuild();
  const file = (await readdir(dir)).find(f => /^serviceWorker\.[A-Z0-9]+\.js$/.test(f));
  assert.ok(file);
  let click: ClickHandler | undefined;
  const opened: string[] = [];
  runInNewContext(await readFile(join(dir, file), 'utf8'), {
    URL,
    self: {
      location: { href: 'https://example.org/worker.js?asset-url=/' },
      addEventListener: (event: string, handler: ClickHandler) => {
        if (event === 'notificationclick') click = handler;
      },
      registration: { getNotifications: async () => [] },
      clients: { matchAll: async () => [], openWindow: (path: string) => opened.push(path) },
    },
  });
  assert.ok(click);
  for (const threadId of ['test-player', '~group'])
    await click({
      notification: { data: { userData: { threadId } } },
      waitUntil: (promise: Promise<unknown>) => promise,
    });
  assert.deepEqual(opened, ['/inbox/test-player', '/inbox/group/~group']);
});
