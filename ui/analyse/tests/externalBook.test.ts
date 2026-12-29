import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { h, init } from 'snabbdom';

import { XIANGQI_START_FEN as fen } from 'lib/game/xiangqi';

import type { AnalyseOpts } from '../src/interfaces';

test('a delayed opening book miss reveals the selected external engine result', async t => {
  document.documentElement.lang = 'en';
  Object.assign(globalThis, { location: window.location, AbortController: window.AbortController });
  Object.assign(window, { lichess: site, matchMedia: globalThis.matchMedia });
  Object.assign(site, { redirect: (url: string) => window.history.replaceState(null, '', url) });
  t.mock.module('lib/permalog', { namedExports: { log() {} } });
  t.mock.module('../src/treeView/contextMenu.ts', {
    namedExports: { renderContextMenu() {}, closeContextMenu() {} },
  });
  const { default: AnalyseCtrl } = await import('../src/ctrl');
  const { renderXiangqiEngine, renderXiangqiGauge } = await import('../src/view/xiangqiEngine');
  let finishBook!: (response: Response) => void;
  const book = new Promise<Response>(resolve => {
    finishBook = resolve;
  });
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === '/api/analysis/book') return book;
    assert.equal(url, '/api/external-engine/private1/analyse');
    return Response.json({ depth: 20, time: 1000, nodes: 10000, pvs: [{ cp: 77, moves: ['a4a5'] }] });
  });
  window.history.replaceState(null, '', '/analysis?engine=private1');
  const opts = {
    element: document.body,
    socketSend: () => {},
    explorer: {},
    externalEngineEndpoint: '',
    data: {
      game: { id: 'synthetic', variant: { key: 'xiangqi' }, initialFen: fen, fen },
      tree: {
        id: '',
        ply: 0,
        fen,
        ruleset: 'tiantian-v1',
        children: [],
        state: { variant: 'xiangqi', fen, ply: 0, turn: 'red', legalMoves: ['a4a5'] },
      },
      externalEngines: [
        {
          id: 'private1',
          name: 'Private',
          maxThreads: 2,
          maxHash: 64,
          variants: ['xiangqi'],
          clientSecret: 'fixture',
        },
      ],
      orientation: 'red',
      player: { color: 'red' },
      opponent: { color: 'black' },
      pref: { notationStyle: 'wxf' },
      userAnalysis: true,
    },
  } as unknown as AnalyseOpts;
  const selection = new AnalyseCtrl(opts, () => {});
  assert.equal(location.search, '');
  selection.cancelBook();
  selection.ceval.destroy();
  selection.evalCache.destroy();

  // The redirect to /analysis restores the saved engine on a fresh tree.
  const ctrl = new AnalyseCtrl({ ...opts, data: { ...opts.data, tree: { ...opts.data.tree } } }, () => {});
  t.after(() => {
    ctrl.cancelBook();
    ctrl.ceval.destroy();
    ctrl.evalCache.destroy();
  });
  await setImmediate();
  assert.equal(ctrl.ceval.engines.external?.id, 'private1');
  assert.equal(ctrl.ceval.isComputing, false);
  assert.equal(ctrl.ceval.curEval?.cp, 77);
  assert.equal(ctrl.awaitingBook, true);
  assert.equal(ctrl.node.ceval, undefined);
  finishBook(Response.json({ sourceUrl: 'fixture', moves: [] }));
  await setImmediate();
  assert.equal(ctrl.awaitingBook, false);
  const mount = document.createElement('div');
  document.body.append(mount);
  init([])(mount, h('div', [renderXiangqiGauge(ctrl), ...renderXiangqiEngine(ctrl)]));
  assert.equal(document.querySelector('.xiangqi-eval__score')!.textContent, '+0.77');
  assert.equal(document.querySelectorAll('.xiangqi-engine__lines > .pv:not(.placeholder)').length, 1);
});
