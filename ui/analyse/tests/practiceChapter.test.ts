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

test('a synchronous reply and premove leave the next computer turn playable', () => {
  const moves: string[] = [];
  const ctrl = {
    node: { ceval: { bestmove: 'a4a5', pvs: [{ moves: ['a4a5'] }] } },
    bottomColor: () => 'black',
    turnColor: () => 'red',
    playUci(uci: string) {
      moves.push(uci);
      if (moves.length === 1) {
        // Recorded moves jump immediately. The reply to a premove may still be loading.
        ctrl.node.ceval = undefined;
        ctrl.practice!.onJump();
      }
    },
    redraw() {},
  } as unknown as AnalyseCtrl;
  ctrl.practice = make(ctrl);
  ctrl.practice.onCeval();
  ctrl.node.ceval = { bestmove: 'c4c5', pvs: [{ moves: ['c4c5'] }] } as NonNullable<
    AnalyseCtrl['node']['ceval']
  >;
  ctrl.practice.onCeval();
  ctrl.practice.onCeval();
  assert.deepEqual(moves, ['a4a5', 'c4c5']);
});
