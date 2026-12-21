import { boardDefinition, boardLayout } from '@lixiangqi/board';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, test } from 'node:test';

import { observeCaptureFrame } from '../src/boardLayout';

const cleanups: (() => void)[] = [];
const originalObserver = globalThis.ResizeObserver;
afterEach(() => {
  cleanups.splice(0).forEach(cleanup => cleanup());
  globalThis.ResizeObserver = originalObserver;
  document.body.replaceChildren();
  document.body.style.removeProperty('--board-layout-aspect-ratio');
  document.body.style.removeProperty('--board-layout-extra-height');
});

test('viewport ratio includes both capture rows, wrapped groups and variant changes', () => {
  let resize = () => {};
  let disconnected = false;
  globalThis.ResizeObserver = class {
    constructor(callback: () => void) {
      resize = callback;
    }
    observe() {}
    unobserve() {}
    disconnect() {
      disconnected = true;
    }
  } as unknown as typeof ResizeObserver;
  const frame = document.createElement('div');
  frame.innerHTML =
    '<div class="jieqi-captures"></div><div class="main-board"><div></div></div><div class="jieqi-captures"></div>';
  document.body.append(frame);
  const grid = frame.querySelector<HTMLElement>('.main-board')!;
  let width = 900;
  let rowHeight = 80;
  grid.getBoundingClientRect = () => {
    assert.ok(rowHeight, 'a board without visible trays needs no extra measurement');
    return { width, height: width / 0.9 } as DOMRect;
  };
  for (const row of frame.querySelectorAll('.jieqi-captures'))
    row.getBoundingClientRect = () => ({ height: rowHeight }) as DOMRect;
  const cleanup = observeCaptureFrame(grid.firstElementChild as HTMLElement, document.body);
  cleanups.push(cleanup);
  const ratio = () => Number(document.body.style.getPropertyValue('--board-layout-aspect-ratio'));
  assert.ok(Math.abs(ratio() - 900 / 1160) < 0.0001);
  // A newly loaded history card has its own capture rows. Even if those rows
  // wrap independently, they must never enter the full-size board's budget.
  const history = document.createElement('aside');
  history.innerHTML = '<div class="mini-game"><div class="jieqi-captures"></div></div>';
  history.querySelector('.jieqi-captures')!.getBoundingClientRect = () =>
    assert.fail('measured capture tray outside the board stack');
  frame.append(history);
  width = 450;
  rowHeight = 40;
  resize();
  assert.ok(Math.abs(ratio() - 450 / 580) < 0.0001);
  rowHeight = 80; // Replay reveals two distinct rows of capture groups.
  resize();
  assert.ok(Math.abs(ratio() - 450 / 660) < 0.0001);
  rowHeight = 0; // Switching to Standard or Banqi hides the Jieqi rows.
  resize();
  assert.equal(document.body.style.getPropertyValue('--board-layout-aspect-ratio'), '');
  rowHeight = 40;
  resize();
  cleanup();
  assert.equal(document.body.style.getPropertyValue('--board-layout-aspect-ratio'), '');
  assert.equal(disconnected, true);
});

test('frame-owned vertical chrome publishes --board-layout-extra-height and cleans up', () => {
  let resize = () => {};
  globalThis.ResizeObserver = class {
    constructor(callback: () => void) {
      resize = callback;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;

  const frame = document.createElement('div');
  frame.className = 'banqi-frame';
  frame.innerHTML = '<div class="main-board"><div></div></div><p class="banqi-turn">Red to move</p>';
  document.body.append(frame);
  const grid = frame.querySelector<HTMLElement>('.main-board')!;
  const turn = frame.querySelector<HTMLElement>('.banqi-turn')!;
  grid.getBoundingClientRect = () => ({ width: 496, height: 896 }) as DOMRect;
  let turnHeight = 20;
  turn.style.height = '20px';
  turn.style.marginTop = '10px';
  turn.style.marginBottom = '0px';
  Object.defineProperty(turn, 'offsetHeight', { get: () => Math.round(turnHeight) });
  turn.getBoundingClientRect = () => ({ height: turnHeight }) as DOMRect;

  const cleanup = observeCaptureFrame(grid.firstElementChild as HTMLElement, document.body);
  cleanups.push(cleanup);
  assert.equal(document.body.style.getPropertyValue('--board-layout-aspect-ratio'), '');
  assert.equal(document.body.style.getPropertyValue('--board-layout-extra-height'), '30px');

  // At 125% scaling Firefox reports slightly different rects as the board above the caption resizes.
  turn.style.height = '19.2px';
  turn.style.marginTop = '9.8px';
  turn.style.marginBottom = '14px';
  for (turnHeight of [19.199996948242188, 19.20001220703125, 19.199996948242188]) {
    resize();
    assert.equal(document.body.style.getPropertyValue('--board-layout-extra-height'), '43px');
  }

  turnHeight = 0;
  resize();
  assert.equal(document.body.style.getPropertyValue('--board-layout-extra-height'), '');

  turnHeight = 38.4;
  turn.style.height = '38.4px';
  resize();
  assert.equal(document.body.style.getPropertyValue('--board-layout-extra-height'), '63px');

  cleanup();
  assert.equal(document.body.style.getPropertyValue('--board-layout-extra-height'), '');
});

test('canonical uniboard stylesheets bind max board size to the active board aspect ratio and clamped zoom', () => {
  const uiRoot = path.resolve(import.meta.dirname, '..', '..');
  const read = (rel: string) => fs.readFileSync(path.join(uiRoot, rel), 'utf8');

  const uniboardAbstract = read('lib/css/abstract/_uniboard.scss');
  assert.match(
    uniboardAbstract,
    /\$uniboard-aspect-ratio:\s*var\(--board-layout-aspect-ratio,\s*var\(--board-aspect-ratio,\s*0\.9\)\)/,
  );
  assert.doesNotMatch(uniboardAbstract, /var\(--board-layout-aspect-ratio,\s*1\)/);
  assert.match(uniboardAbstract, /\$col3-uniboard-max-size:[\s\S]*#\{\$uniboard-aspect-ratio\}/);
  assert.match(uniboardAbstract, /\$col2-uniboard-max-size:[\s\S]*#\{\$uniboard-aspect-ratio\}/);
  assert.match(uniboardAbstract, /\$col2-uniboard-squeeze-max-width:[\s\S]*#\{\$uniboard-aspect-ratio\}/);

  const uniboardLayout = read('lib/css/layout/_uniboard.scss');
  assert.match(uniboardLayout, /clamp\(0,\s*var\(---zoom,\s*80\),\s*100\)/);

  const xiangqiCss = read('xiangqi/css/_xiangqi.scss');
  assert.doesNotMatch(
    xiangqiCss,
    /\.xiangqi-analysis-page\s*\{[^}]*transition:\s*grid-template-columns/,
    'xiangqi-analysis-page must not transition grid-template-columns so viewport resizes invalidate immediately',
  );

  for (const rel of [
    'round/css/_layout.scss',
    'analyse/css/_layout.scss',
    'puzzle/css/_layout.scss',
    'lib/css/puz/_puz.scss',
    'editor/css/_layout.scss',
    'notationTrainer/css/_layout.scss',
    'xiangqi/css/_xiangqi.scss',
    'learn/css/_layout.scss',
  ]) {
    assert.match(read(rel), /#\{\$uniboard-aspect-ratio\}/, `${rel} must use $uniboard-aspect-ratio`);
  }
});

test('every board geometry fits inside viewport height across mid-width and fullscreen transitions', () => {
  const viewports = [
    { width: 960, height: 900, cols: 2 },
    { width: 1280, height: 720, cols: 3 },
    { width: 1366, height: 768, cols: 3 },
    { width: 1440, height: 900, cols: 3 },
    { width: 1920, height: 1080, cols: 3 },
  ];
  const headerOuter = 66;
  const bottomMargin = 16;
  const zooms = [0, 50, 80, 85, 100, 125];

  for (const id of [
    'xiangqi',
    'jungle',
    'janggi',
    'manchu',
    'banqi',
    'minixiangqi',
    'threeKingdoms',
  ] as const) {
    const def = boardDefinition(id);
    const layout = boardLayout(def.geometry);
    const boardAspect = layout.canvasWidth / layout.canvasHeight;
    // Banqi wraps the 496x896 board in a 696x896 capture-rail frame plus a turn caption.
    const layoutAspect = def.id === 'banqi' ? 696 / 896 : boardAspect;
    const extraHeight = def.id === 'banqi' ? 30 : 0;

    for (const vp of viewports) {
      const maxWidth =
        vp.cols === 3
          ? vp.width - 250 - 15 - 240 - 2 * (vp.width * 0.01) - 20
          : vp.width - 15 - 240 - 2 * (vp.width * 0.01) - 20;
      const maxHeight = vp.height - headerOuter - bottomMargin - extraHeight;
      const maxSize = Math.min(maxWidth, maxHeight * layoutAspect);

      for (const zoom of zooms) {
        const clampedZoom = Math.min(100, Math.max(0, zoom));
        const scale = (clampedZoom / 100) * 0.75 + 0.25;
        const width = maxSize * scale;
        const renderedHeight = width / layoutAspect + extraHeight;
        assert.ok(
          headerOuter + renderedHeight <= vp.height - bottomMargin + 0.01,
          `${def.id} at ${vp.width}x${vp.height} zoom=${zoom} overflowed viewport height`,
        );
      }
    }
  }
});
