import assert from 'node:assert/strict';
import { test } from 'node:test';

import type AnalyseCtrl from '../src/ctrl';
import { make } from '../src/practice/practiceCtrl';

test('a queued practice evaluation cannot move in a replacement chapter', () => {
  const callbacks: IdleRequestCallback[] = [];
  const original = window.requestIdleCallback;
  window.requestIdleCallback = callback => callbacks.push(callback);
  try {
    const moves: string[] = [];
    const ctrl = {
      node: { ceval: { bestmove: 'a4a5', pvs: [{ moves: ['a4a5'] }] } },
      bottomColor: () => 'black',
      turnColor: () => 'red',
      playUci: (uci: string) => moves.push(uci),
      redraw() {},
    } as unknown as AnalyseCtrl;
    ctrl.practice = make(ctrl);
    ctrl.practice = make(ctrl);
    callbacks[0]({} as IdleDeadline);
    assert.deepEqual(moves, []);
    callbacks[1]({} as IdleDeadline);
    assert.deepEqual(moves, ['a4a5']);
  } finally {
    window.requestIdleCallback = original;
  }
});
