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

test('visibility resumes an interrupted launch but never reclaims a released tab', t => {
  const ctrl = controller();
  const step = { state: { legalMoves: [] }, ply: 0, fen: 'position' } as unknown as Step;
  let starts = 0;
  let stops = 0;
  ctrl.engines.makeEngine = () => ({
    getInfo: () => ctrl.engines.active(),
    getState: () => CevalState.Loading,
    start() {
      starts++;
    },
    stop() {
      stops++;
    },
    destroy() {},
  });
  let hidden = false;
  t.mock.getter(document, 'hidden', () => hidden);
  const visible = (value: boolean) => {
    hidden = !value;
    document.dispatchEvent(new window.Event('visibilitychange'));
  };
  try {
    assert.ok(ctrl.start('', [step], undefined));
    visible(false);
    assert.equal(stops, 1);
    visible(true);
    assert.equal(starts, 2);

    visible(false);
    ctrl.download = { bytes: 10, total: 20 };
    window.dispatchEvent(
      new window.StorageEvent('storage', {
        key: 'ceval.fen',
        storageArea: localStorage,
        newValue: JSON.stringify({ sri: 'another-tab' }),
      }),
    );
    visible(true);
    assert.equal(starts, 2);
    assert.ok(ctrl.wasUnloaded);
    assert.equal(ctrl.download, undefined);
    assert.equal(ctrl.start('', [step], undefined), false);
    ctrl.reset();
    assert.ok(ctrl.start('', [step], undefined));
    assert.equal(starts, 3);
  } finally {
    ctrl.destroy();
  }
});

test('a cached time search with the wrong number of lines still needs work', () => {
  const ctrl = controller();
  let starts = 0;
  ctrl.engines.makeEngine = () => ({
    getInfo: () => ctrl.engines.active(),
    getState: () => CevalState.Idle,
    start() {
      starts++;
    },
    stop() {},
    destroy() {},
  });
  const cached = { millis: ctrl.storedMovetime(), pvs: [{}] };
  const step = { state: { legalMoves: [] }, ply: 0, fen: 'position', ceval: cached } as unknown as Step;
  try {
    ctrl.start('', [step], undefined);
    assert.equal(starts, 0);
    assert.equal(ctrl.wasUnloaded, false);
    ctrl.storedPv(2);
    ctrl.start('', [step], undefined);
    assert.equal(starts, 1);
  } finally {
    ctrl.storedPv(1);
    ctrl.destroy();
  }
});
