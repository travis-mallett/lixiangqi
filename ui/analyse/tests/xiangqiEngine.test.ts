import assert from 'node:assert/strict';
import test from 'node:test';
import { h, init } from 'snabbdom';

import { loadEngineSettings } from 'lib/ceval';
import type { Outcome } from 'lib/tree/types';

import type AnalyseCtrl from '../src/ctrl';
import { renderXiangqiEngine, renderXiangqiGauge } from '../src/view/xiangqiEngine';

test('shared study engine uses canonical analysis board settings, obeys concealment and permissions, and remounts after disposal', async t => {
  const previous = window.matchMedia;
  const lifetimes: AbortSignal[] = [];
  window.matchMedia = query => ({
    ...globalThis.matchMedia(query),
    addEventListener(_event: string, _listener: unknown, options?: boolean | AddEventListenerOptions) {
      assert.ok(typeof options === 'object' && options.signal);
      lifetimes.push(options.signal);
    },
  });
  const evaluation = {
    cp: -125,
    depth: 15,
    nodes: 2000,
    millis: 1000,
    pvs: [
      { cp: -125, moves: ['a4a5'] },
      { mate: 3, moves: ['c4c5'] },
    ],
  };
  let current: typeof evaluation | undefined = evaluation;
  let outcome: Outcome | undefined;
  let orientation: 'red' | 'black' = 'red';
  let allowed = true;
  let hidden = false;
  let enabled = true;
  let chapter = 'first';
  let settingsOpen = false;
  let multiPv = 2;
  let restarts = 0;
  let requestedScope: string | undefined;
  const engine = { id: 'pikafish', name: 'Pikafish', maxHash: 256 };
  const ctrl = {
    redraw,
    variantKey: 'xiangqi',
    node: {
      fen: 'root w - - 0 1',
      get ceval() {
        return current;
      },
      outcome: () => outcome,
    },
    path: 'h2e2',
    tree: {
      root: { fen: 'root w - - 0 1' },
      positionAt: () => ({ initialFen: 'root w - - 0 1', moves: [], ruleset: 'unrestricted-v1' }),
    },
    getOrientation: () => orientation,
    playUciList: () => undefined,
    cevalEnabled: () => enabled,
    isCevalAllowed: () => allowed,
    allowedEval: () => enabled && current,
    showEvaluation: () => enabled,
    threatMode: () => false,
    cancelBook: () => undefined,
    clearCeval: () => restarts++,
    study: {
      hideMoves: () => hidden,
      currentChapter: () => ({ id: chapter }),
    },
    localAnalysis: {
      canContribute: () => allowed,
      running: false,
      request: (scope: string) => {
        requestedScope = scope;
      },
    },
    ceval: {
      search: { multiPv: 2, by: { depth: 20 } },
      engines: {
        active: () => engine,
      },
      opts: { variant: { key: 'xiangqi' }, redraw: () => undefined },
      showEnginePrefs: Object.assign(
        (next?: boolean) => {
          if (next !== undefined) settingsOpen = next;
          return settingsOpen;
        },
        {
          toggle: () => {
            settingsOpen = !settingsOpen;
          },
        },
      ),
      info: () => ({ threads: 1, hashSize: 64 }),
      storedPv: (value?: number) => {
        if (value !== undefined) multiPv = value;
        return multiPv;
      },
      setThreads: () => undefined,
      setHashSize: () => undefined,
      maxThreads: 4,
      recommendedThreads: 3,
      isComputing: true,
    },
  } as unknown as AnalyseCtrl;
  const patch = init([]);
  const mount = document.createElement('div');
  document.body.append(mount);
  let vnode = patch(mount, h('div', [renderXiangqiGauge(ctrl), ...renderXiangqiEngine(ctrl)]));
  function redraw() {
    vnode = patch(vnode, h('div', [renderXiangqiGauge(ctrl), ...renderXiangqiEngine(ctrl)]));
  }
  try {
    assert.equal(document.querySelectorAll('.xiangqi-engine__lines > .pv:not(.placeholder)').length, 2);
    assert.equal(document.querySelector('.xiangqi-eval__score')!.textContent, '−1.25');
    assert.equal(document.querySelectorAll('.xiangqi-eval').length, 1);

    await t.test('terminal positions replace cached scores and keep the Red perspective when flipped', () => {
      const gauge = document.querySelector<HTMLElement>('.xiangqi-eval')!;
      const check = (score: string, share: number) => {
        redraw();
        assert.equal(gauge.getAttribute('aria-valuetext'), score);
        assert.equal(gauge.getAttribute('aria-valuenow'), share.toFixed(1));
        assert.equal(
          gauge
            .querySelector<HTMLElement>('.xiangqi-eval__red')!
            .style.getPropertyValue('--xiangqi-eval-share'),
          `${share}%`,
        );
        assert.equal(gauge.querySelector('.xiangqi-eval__score')!.textContent, score);
        assert.equal(document.querySelector('.xiangqi-engine__headline-score')!.textContent, score);
        assert.equal(gauge.classList.contains('flipped'), orientation === 'black');
      };

      outcome = { winner: 'red' };
      check('1-0', 100);
      assert.equal(document.querySelectorAll('.xiangqi-engine__lines > .pv').length, 0);
      orientation = 'black';
      check('1-0', 100);
      outcome = { winner: 'black' };
      check('0-1', 0);
      outcome = {};
      check('½-½', 50);
      allowed = false;
      check('—', 50);
      allowed = true;
      outcome = { winner: 'red' };
      hidden = true;
      check('—', 50);
      hidden = false;
      enabled = false;
      check('—', 50);
      enabled = true;
      check('1-0', 100);
      outcome = undefined;
      current = undefined;
      check('—', 50);
      orientation = 'red';
      current = evaluation;
      redraw();
      assert.equal(gauge.getAttribute('aria-valuetext'), '−1.25');
    });

    const gear = document.querySelector<HTMLButtonElement>('.xiangqi-engine__summary button')!;
    gear.click();
    const settings = document.querySelector<HTMLElement>('.xiangqi-engine-settings')!;
    assert.equal(settings.hidden, false);

    // Matches the shared Analysis Board engine settings dropdown
    const settingNames = [...settings.querySelectorAll<HTMLInputElement>('input[data-setting]')].map(
      el => el.dataset.setting,
    );
    assert.deepEqual(settingNames, [
      'use-cloud',
      'lines-preview',
      'depth',
      'arrow-updates',
      'multipv',
      'threads',
      'hash',
    ]);
    assert.equal(settings.querySelector('#select-engine'), null);

    const depthInput = settings.querySelector<HTMLInputElement>('input[data-setting="depth"]')!;
    depthInput.value = '24';
    depthInput.dispatchEvent(new window.Event('change'));
    assert.equal(loadEngineSettings('xiangqi').depth, 24);
    assert.equal(restarts, 1);

    const analyseLineBtn = settings.querySelector<HTMLButtonElement>('button[data-action="analyse-line"]')!;
    assert.ok(analyseLineBtn);
    analyseLineBtn.click();
    assert.equal(requestedScope, 'currentLine');
    assert.equal(settings.hidden, true);

    hidden = true;
    redraw();
    assert.equal(document.querySelector<HTMLElement>('.xiangqi-engine__lines')!.hidden, true);
    assert.equal(document.querySelectorAll('.xiangqi-engine__lines > .pv').length, 0);
    hidden = false;
    allowed = false;
    redraw();
    assert.equal(document.querySelector('.xiangqi-eval__score')!.textContent, '—');
    assert.equal(document.querySelectorAll('.xiangqi-engine__lines > .pv:not(.placeholder)').length, 0);
    allowed = true;
    enabled = false;
    chapter = 'second';
    redraw();
    assert.equal(document.querySelector('.xiangqi-eval__score')!.textContent, '—');
    const lines = document.querySelector<HTMLElement>('.xiangqi-engine__lines')!;
    assert.equal(lines.hidden, true);
    assert.equal(lines.childElementCount, 0);
    enabled = true;
    redraw();
    assert.equal(lines.hidden, false);
    assert.equal(lines.querySelectorAll('.pv:not(.placeholder)').length, 2);
    vnode = patch(vnode, h('div'));
    assert.equal(lifetimes[0].aborted, true);
    redraw();
    assert.equal(document.querySelectorAll('.xiangqi-engine__lines > .pv:not(.placeholder)').length, 2);
    assert.equal(lifetimes.length, 2);
  } finally {
    patch(vnode, h('div'));
    window.matchMedia = previous;
    document.body.replaceChildren();
  }
});
