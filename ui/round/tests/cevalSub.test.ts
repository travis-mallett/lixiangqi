import assert from 'node:assert/strict';
import test from 'node:test';

import { subscribe } from '../src/cevalSub';
import type RoundController from '../src/ctrl';

test('entering a human game pauses other analysis tabs without announcing a position', t => {
  const enter = (ai?: number, title?: string) =>
    subscribe({ data: { opponent: { ai }, player: { user: { title } } } } as RoundController);
  const key = 'ceval.fen';
  localStorage.removeItem(key);
  t.after(() => localStorage.removeItem(key));
  enter(1);
  enter(undefined, 'BOT');
  assert.equal(localStorage.getItem(key), null);

  enter();
  const signal = localStorage.getItem(key);
  assert.ok(signal);
  const message = JSON.parse(signal);
  assert.equal(message.sri, site.sri);
  assert.equal(message.value, undefined);
});
