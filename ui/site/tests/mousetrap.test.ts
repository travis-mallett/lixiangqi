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

test('document shortcuts leave button activation to the browser and local bindings', () => {
  const abort = new window.AbortController();
  const panel = document.createElement('section');
  const button = panel.appendChild(document.createElement('button'));
  document.body.append(panel);
  const calls: string[] = [];
  const press = (target: HTMLElement, key: string, options: KeyboardEventInit = {}) =>
    target.dispatchEvent(
      new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }),
    );
  try {
    new Mousetrap(document, abort.signal)
      .bind('return', () => calls.push('submit'))
      .bind('space', () => calls.push('play'))
      .bind('shift+space', () => calls.push('explorer'))
      .bind('ctrl+enter', () => calls.push('modified'))
      .bind('left', () => calls.push('previous'));
    button.focus();
    assert.equal(press(button, 'Enter'), true);
    assert.equal(press(button, ' '), true);
    assert.equal(calls.length, 0);
    assert.equal(press(button, ' ', { shiftKey: true }), false);
    assert.equal(press(button, 'Enter', { ctrlKey: true }), false);
    assert.equal(press(button, 'ArrowLeft'), false);
    button.blur();
    assert.equal(press(document.body, 'Enter'), false);
    assert.equal(press(document.body, ' '), false);
    assert.deepEqual(calls, ['explorer', 'modified', 'previous', 'submit', 'play']);

    new Mousetrap(panel, abort.signal).bind(['return', 'space'], () => calls.push('local'));
    button.focus();
    assert.equal(press(button, 'Enter'), false);
    assert.equal(press(button, ' '), false);
    assert.deepEqual(calls.slice(5), ['local', 'local']);
  } finally {
    abort.abort();
    panel.remove();
  }
});
