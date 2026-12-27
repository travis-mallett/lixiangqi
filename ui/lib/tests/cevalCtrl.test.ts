import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { CevalState, type Step } from '../src/ceval/types';

Object.assign(globalThis, { AbortController: window.AbortController });
mock.module(new URL('../src/ceval/util.ts', import.meta.url).href, {
  namedExports: { showEngineError() {} },
});
const { CevalCtrl } = await import('../src/ceval/ctrl');

function controller(redraw = () => {}) {
  return new CevalCtrl({
    variant: { key: 'xiangqi', name: 'Xiangqi', short: 'XQ' },
    emit() {},
    onUciHover() {},
    redraw,
    ruleset: 'unrestricted-v1',
  });
}

test('unloading a failed engine keeps the failure visible until reset', () => {
  const states: CevalState[] = [];
  const ctrl = controller(() => states.push(ctrl.state));
  const step = { state: { legalMoves: [] }, ply: 0, fen: 'position' } as unknown as Step;
  let releases = 0;
  ctrl.engines.makeEngine = () => ({
    getInfo: () => ctrl.engines.active(),
    getState: () => CevalState.Loading,
    start() {},
    stop() {},
    destroy() {
      releases++;
    },
  });
  try {
    assert.ok(ctrl.start('', [step], undefined));
    assert.equal(ctrl.state, CevalState.Loading);
    ctrl.download = { bytes: 10, total: 20 };
    ctrl.engineFailed('unavailable');
    assert.equal(releases, 1);
    assert.equal(ctrl.download, undefined);
    assert.equal(ctrl.state, CevalState.Failed);
    assert.equal(ctrl.wasUnloaded, false);
    assert.equal(states.at(-1), CevalState.Failed);
    ctrl.reset();
    assert.equal(ctrl.state, CevalState.Initial);
  } finally {
    ctrl.destroy();
  }
});
