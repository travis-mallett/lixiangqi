import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from '../../ui/.build/node_modules/esbuild/lib/main.js';
import { jungleMoveSquares } from '../../ui/board/src/catalog.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const outdir = fileURLToPath(new URL('./dist', import.meta.url));
await build({
  absWorkingDir: root,
  entryPoints: ['tools/image_export/server.ts', 'tools/image_export/renderer.ts'],
  outdir,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  external: ['@resvg/resvg-js'],
});
await mkdir(outdir, { recursive: true });
// The deployment's public payload contains only board and piece catalog assets.
// Ship the cell overlays alongside the renderer that consumes them.
for (const path of jungleMoveSquares) {
  const target = join(outdir, path);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(root, 'public', path), target);
}
await writeFile(
  `${outdir}/package.json`,
  JSON.stringify({ private: true, type: 'module', dependencies: { '@resvg/resvg-js': '2.6.2' } }, null, 2) +
    '\n',
);
