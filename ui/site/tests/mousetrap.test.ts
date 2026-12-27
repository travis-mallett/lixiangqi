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
  const press = (key: string) =>
    button.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  try {
    new Mousetrap(document, abort.signal).bind('f9', () => calls.push('page'));
    new Mousetrap(dialog, abort.signal).bind('f8', () => calls.push('dialog'));
    assert.equal(press('F9'), false);
    mask.className = 'snab-modal-mask';
    assert.equal(press('F9'), true);
    assert.equal(press('F8'), false);
    mask.className = '';
    dialog.insertAdjacentHTML('afterend', '<div class="backdrop"></div>');
    assert.equal(press('F9'), true);
    dialog.nextElementSibling!.remove();
    assert.equal(press('F9'), false);
    assert.deepEqual(calls, ['page', 'dialog', 'page']);
  } finally {
    abort.abort();
    mask.remove();
  }
});
