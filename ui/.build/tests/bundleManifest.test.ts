import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { env, type Package } from '../src/env.ts';
import { esbuild, stopEsbuild } from '../src/esbuild.ts';
import { stopManifest } from '../src/manifest.ts';
import { taskOk } from '../src/task.ts';

test('a one-shot bundle finishing last can publish the asset manifest', async t => {
  const root = await mkdtemp(join(tmpdir(), 'lixiangqi-bundle-'));
  t.after(async () => {
    stopManifest(true);
    await stopEsbuild();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(join(root, 'public'));
  await writeFile(join(root, 'entry.ts'), 'export const version = 1;');
  const pkg: Package = { root, name: 'entry', bundle: [{ module: 'entry.ts' }], hash: [], sync: [], pkg: {} };
  Object.assign(env, { prod: true, jsOutDir: join(root, 'public/compiled'), building: [pkg] });
  env.packages.set(pkg.name, pkg);
  Object.assign(env.status, { tsc: 0, sass: 0, i18n: 0 });
  env.mustSucceed.add(taskOk);
  let ready = 0;
  env.onSuccess.add(() => ready++);
  await esbuild();
  assert.equal(ready, 1);
});
