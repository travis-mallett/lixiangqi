import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
mkdirSync(new URL('../../public/junglefish/', import.meta.url), { recursive: true });
execFileSync(
  process.env.CXX || 'clang++',
  [
    '--target=wasm32',
    '-std=c++17',
    '-O3',
    '-flto',
    '-ffreestanding',
    '-fno-exceptions',
    '-fno-rtti',
    '-nostdlib',
    '-Wall',
    '-Wextra',
    '-Werror',
    '-Wl,--no-entry,--strip-all,--export-memory,-z,stack-size=131072',
    ...['input', 'output', 'setup', 'resizeHash', 'reset', 'legal', 'play', 'validLine', 'iteration'].map(
      s => '-Wl,--export=' + s,
    ),
    'external/junglefish/search.cpp',
    '-o',
    process.argv[2] || 'public/junglefish/junglefish.wasm',
  ],
  { cwd: root, stdio: 'inherit' },
);
