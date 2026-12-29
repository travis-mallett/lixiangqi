import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Load the browser bundle so constructor parameters are available to ES2021
// field initializers and the sparkline dependency uses its browser exports.
const { build } = createRequire(new URL('../../.build/package.json', import.meta.url))('esbuild');
const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../src/ctrl.ts', import.meta.url))],
  conditions: ['source'],
  alias: { '@': fileURLToPath(new URL('../../lib/src', import.meta.url)) },
  bundle: true,
  format: 'esm',
  write: false,
});
const { default: Trainer }: typeof import('../src/ctrl.ts') = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);

test('confirming Chinese input leaves the exercise open until an ordinary Enter scores it once', t => {
  const input = document.createElement('input');
  window.location.hash = '#write';
  Object.assign(globalThis, { $: () => ({ on() {} }) });
  Object.assign(site, { mousetrap: { bind() {} } });
  const config = {
    notationSystem: 'chinese' as const,
    scores: {
      moveFromNotation: { red: [], black: [], both: [] },
      writeNotation: { red: [], black: [], both: [] },
    },
  };
  const ctrl = new Trainer(config, () => {});
  ctrl.keyboardInput = input;
  input.addEventListener('keydown', ctrl.onKeyboardInputKeyDown);
  const enter = (options: KeyboardEventInit = {}) =>
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', cancelable: true, ...options }));
  const next = t.mock.method(window, 'setTimeout', () => 1);
  ctrl.exercise = {
    fen: '4k4/9/9/9/9/9/1C7/9/9/5K3 w - - 0 1',
    turn: 'red',
    legalMoves: ['b4e4'],
    move: 'b4e4',
    resultFen: '4k4/9/9/9/9/9/4C4/9/9/5K3 b - - 1 1',
    wxf: 'C8=5',
    chinese: '炮八平五',
  };
  ctrl.playing = ctrl.answerReady = true;
  input.value = '炮八平wu';
  assert.equal(enter({ isComposing: true }), true);
  assert.equal(ctrl.wrong, false);
  assert.equal(input.value, '炮八平wu');

  // Some keyboards have already inserted the last character and cleared
  // isComposing before the confirmation keydown.
  input.value = '炮八平五';
  assert.equal(enter({ keyCode: 229 }), true);
  assert.equal(ctrl.answerReady, true);
  assert.equal(ctrl.score, 0);
  assert.equal(next.mock.callCount(), 0);

  assert.equal(enter(), false);
  assert.equal(input.value, '');
  assert.equal(ctrl.answerReady, false);
  enter();
  assert.equal(ctrl.score, 1);
  assert.equal(ctrl.wrong, false);
  assert.equal(next.mock.callCount(), 1);
});
