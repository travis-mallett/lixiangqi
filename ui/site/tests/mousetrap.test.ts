import assert from 'node:assert/strict';
import { test } from 'node:test';

import Mousetrap from '../src/mousetrap';

test('modals suppress document shortcuts but keep local bindings and normal dialogs working', () => {
  const abort = new window.AbortController();
  const mask = document.createElement('div');
  mask.innerHTML = '<dialog open><button>OK</button></dialog>';
  const dialog = mask.querySelector('dialog')!;
  const button = mask.querySelector('button')!;
  document.body.append(mask);
  const calls: string[] = [];
  const press = (key: string, target: HTMLElement = button) =>
    target.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  try {
    new Mousetrap(document, abort.signal).bind('f9', () => calls.push('page'));
    new Mousetrap(dialog, abort.signal).bind('f8', () => calls.push('dialog'));
    assert.equal(press('F9'), false);
    mask.className = 'snab-modal-mask';
    assert.equal(press('F9'), true);
    assert.equal(press('F8'), false);
    dialog.open = false;
    assert.equal(press('F9', document.body), false);
    dialog.open = true;
    assert.equal(press('F9', document.body), true);
    mask.className = '';
    assert.equal(press('F9'), false);
    assert.deepEqual(calls, ['page', 'dialog', 'page', 'page']);
  } finally {
    abort.abort();
    mask.remove();
  }
});

test('cancelling text composition does not also cancel the pending game move', () => {
  const abort = new window.AbortController();
  const input = document.createElement('input');
  document.body.append(input);
  let cancelled = 0;
  try {
    new Mousetrap(document, abort.signal).bind('esc', () => cancelled++);
    const press = (opts: KeyboardEventInit) =>
      input.dispatchEvent(
        new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...opts }),
      );
    assert.equal(press({ isComposing: true }), true);
    assert.equal(press({ keyCode: 229 }), true);
    assert.equal(cancelled, 0);
    assert.equal(press({}), false);
    assert.equal(cancelled, 1);
  } finally {
    abort.abort();
    input.remove();
  }
});
