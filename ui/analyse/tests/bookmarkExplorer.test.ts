import assert from 'node:assert/strict';
import { test } from 'node:test';

import type AnalyseCtrl from '../src/ctrl';
import ExplorerCtrl from '../src/explorer/explorerCtrl';

test('an explorer position opens the explorer for this workspace only', t => {
  const key = 'analyse.explorer.enabled';
  const original = window.location.href;
  t.after(() => {
    window.history.replaceState(null, '', original);
    localStorage.removeItem(key);
  });
  window.history.replaceState(null, '', '/analysis?fen=position&explorer=1');
  localStorage.setItem(key, 'false');
  const opts = { endpoint: '/explorer', showRatings: false };
  const root = { synthetic: true, opts: {}, redraw() {} } as AnalyseCtrl;
  const explorer = new ExplorerCtrl(root, opts);
  assert.equal(explorer.enabled(), true);
  assert.equal(localStorage.getItem(key), 'false');
  explorer.toggle();
  assert.equal(new ExplorerCtrl(root, opts, explorer).enabled(), false);
  explorer.toggle();
  assert.equal(localStorage.getItem(key), 'false');
  window.history.replaceState(null, '', '/analysis');
  assert.equal(new ExplorerCtrl(root, opts).enabled(), false);
});
