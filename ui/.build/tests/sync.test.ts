import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('sync repairs a shorter file with the same timestamp and skips an unchanged file', async t => {
  const root = await mkdtemp(join(tmpdir(), 'lixiangqi-sync-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const src = join(root, 'asset.txt');
  const dest = join(root, 'out', 'asset.txt');
  await mkdir(join(root, 'out'));
  await writeFile(src, 'complete');
  await writeFile(dest, 'comp');
  const time = new Date('2025-01-01T00:00:00Z');
  for (const file of [src, dest]) await utimes(file, time, time);

  const env = {
    rootDir: root,
    begin: () => true,
    tasks: () => [[{ name: 'fixture' }, { src: 'asset.txt', dest: 'out' }]],
    log() {},
  };
  t.mock.module(new URL('../src/env.ts', import.meta.url).href, {
    namedExports: { env, c: { grey: String, cyan: String } },
  });
  t.mock.module(new URL('../src/task.ts', import.meta.url).href, {
    namedExports: {
      makeTask: (task: { execute: (files: string[], all: string[]) => Promise<void> }) =>
        task.execute([src], [src]),
    },
  });
  const { sync } = await import('../src/sync.ts');
  const copy = t.mock.method(fs.promises, 'copyFile');
  await sync();
  assert.equal(await readFile(dest, 'utf8'), 'complete');
  await sync();
  assert.equal(copy.mock.callCount(), 1);
});
