import assert from 'node:assert/strict';
import { test } from 'node:test';

import { enter } from '../src/view/controls';

test('chat and search Enter bindings wait until composition has ended', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'KeyboardEvent');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'KeyboardEvent', original);
    else Reflect.deleteProperty(globalThis, 'KeyboardEvent');
  });
  Object.assign(globalThis, { KeyboardEvent: window.KeyboardEvent });
  const input = document.createElement('input');
  const sent: string[] = [];
  input.addEventListener(
    'keydown',
    enter<HTMLInputElement>(el => sent.push(el.value)),
  );
  const key = (opts: KeyboardEventInit) =>
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', ...opts }));
  input.value = 'xiang';
  key({ isComposing: true });
  key({ keyCode: 229 });
  assert.deepEqual(sent, []);
  input.value = '象棋';
  key({});
  assert.deepEqual(sent, ['象棋']);
});
