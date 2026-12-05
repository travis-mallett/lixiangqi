import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeOpening } from './make-opening.mjs';
import { packEndgames } from './pack-endgames.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const prior = process.argv[2] === '--evaluation-prior';
const reference = prior || process.argv[2] === '--full-reveal-reference';
if (reference && !process.argv[3]) throw Error('Specify a separate output path for the research module');
const live = resolve(root, 'public/banqi-engine/banqifish-v1.wasm');
const destination = resolve(root, (reference ? process.argv[3] : process.argv[2]) || live);
if (reference && destination.toLowerCase() === live.toLowerCase())
  throw Error('Choose a research output outside the live engine path');
const common = [
  '--target=wasm32',
  '-std=c++17',
  '-O3',
  '-flto',
  '-ffreestanding',
  '-fno-exceptions',
  '-fno-rtti',
  '-mbulk-memory',
  '-nostdlib',
  '-fconstexpr-steps=10000000',
  '-Wall',
  '-Wextra',
  '-Werror',
  '-Wl,--no-entry,--strip-all,--export-memory',
];
const compile = (file, output, symbols, flags) =>
  execFileSync(
    process.env.CXX || 'clang++',
    [
      ...common,
      ...flags,
      ...symbols.map(name => '-Wl,--export=' + name),
      'external/banqifish/' + file,
      '-o',
      output,
    ],
    { cwd: root, stdio: 'inherit' },
  );
const temp = mkdtempSync(join(tmpdir(), 'banqifish-'));
try {
  const generator = join(temp, 'endgames.wasm');
  compile('make-endgames.cpp', generator, ['init', 'solve', 'relation'], []);
  const { instance } = await WebAssembly.instantiate(readFileSync(generator));
  writeFileSync(join(temp, 'three-piece.inc'), packEndgames(instance.exports));
  const symbols = [
    ...(prior ? ['priorRedEvaluation'] : []),
    'input',
    'analyse',
    'lines',
    'nodes',
    'prepareRoot',
    'rootInput',
    'rootSolved',
    'searchGroup',
    'openingLines',
    'scoreCp',
  ];
  // Keep memory fixed at the page count required by this toolchain's data layout and stack.
  const flags = ['-I' + temp, '-Wl,-z,stack-size=32768,--no-growable-memory'];
  const opening = join(temp, 'opening.wasm');
  compile('search.cpp', opening, symbols, [
    ...flags,
    '-DBUILD_OPENING',
    ...(prior ? ['-DEXTRACT_PRIOR'] : []),
  ]);
  let compiled = opening;
  if (!reference) {
    const builder = (await WebAssembly.instantiate(readFileSync(opening))).instance.exports;
    writeFileSync(join(temp, 'opening.inc'), makeOpening(builder));
    compiled = join(temp, 'banqifish.wasm');
    compile('search.cpp', compiled, symbols, flags);
  }
  // The asset build may have hardlinked the previous file to its public hash.
  // Replace only the live name after the complete new binary is available.
  const staging = mkdtempSync(join(dirname(destination), '.banqifish-'));
  try {
    const next = join(staging, 'engine.wasm');
    copyFileSync(compiled, next);
    renameSync(next, destination);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
