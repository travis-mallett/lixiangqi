import assert from 'node:assert/strict';
import test from 'node:test';

import { analysisEngineConfig, analysisThreadLimit, engineSettingsKey, loadEngineSettings } from 'lib/ceval';
import { safeThreads } from 'lib/ceval/threads';

test('Jungle uses the selected depth and hardware-aware thread count for single positions and lines', () => {
  assert.deepEqual(
    [1, 4, 16, 64].map(n => analysisThreadLimit('jungle', n)),
    [1, 4, 16, 32],
  );
  localStorage.clear();
  localStorage.setItem('lixiangqi.analysis.engine.jungle.v1', JSON.stringify({ depth: 23, threads: 2 }));
  const settings = loadEngineSettings('jungle');
  const config = analysisEngineConfig('jungle');
  assert.equal(settings.threads, safeThreads(analysisThreadLimit('jungle')));
  assert.deepEqual(config.search(settings, true), { depth: 23 });
  assert.equal(config.threads(settings), settings.threads);
  assert(!config.hiddenSettings.includes('threads'));
  localStorage.setItem(engineSettingsKey('jungle'), JSON.stringify({ threads: 1 }));
  assert.equal(loadEngineSettings('jungle').threads, 1);
  localStorage.clear();
});

test('local thread recommendation respects engine limits, even and odd processors', () => {
  assert.equal(safeThreads(32, 32), 31);
  assert.equal(safeThreads(7, 7), 7);
  assert.equal(safeThreads(8, 32), 8);
  assert.equal(safeThreads(1, 1), 1);
  assert.equal(analysisThreadLimit('jieqi', 32), 1);
  assert.equal(analysisThreadLimit('manchu', 1024), 512);
});
