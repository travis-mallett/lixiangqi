import { expect, test, type Page } from '@playwright/test';
import { Resvg } from '@resvg/resvg-js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import type { BoardPosition, BoardView } from '../ui/board/src';

declare global {
  interface Window {
    boards: BoardView[];
    positions: [BoardPosition, BoardPosition][];
    populate(opening?: boolean): void;
  }
}

import { boardThemeCss } from './fixtures/board-theme';

const { build } = createRequire(resolve('ui/.build/package.json'))('esbuild');
let script: string;
let css: string;
test.beforeAll(async () => {
  const manifest = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
  css = readFileSync(process.env.BOARD_RENDER_CSS ?? `public/css/site.${manifest.css.site}.css`, 'utf8');
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import { createBoard, standardXiangqi, miniXiangqi, threeKingdoms, boardPresentation, positionFromFen, recordedPosition } from './ui/board/src';
        window.boards = [];
        window.positions = [];
        for (const [i, definition] of [standardXiangqi, miniXiangqi, threeKingdoms].entries()) {
          const graph = definition.geometry.kind === 'graph';
          const from = graph ? 'wei:4:0' : 'e1', to = graph ? 'wei:4:1' : 'e2';
          const piece = {face:'up', participant:'red', role:'general'};
          const before = {active:'red', pieces:new Map([[from,piece]]), checked:[from]};
          const after = {...before, pieces:new Map([[to,piece]]), checked:[to], lastMove:[from,to]};
          const element = document.querySelectorAll('.fixture')[i];
          const board = createBoard(element, {definition, position:before,
            presentation:boardPresentation('replay','red'), interaction:{mode:'display'},
            services:{assetUrl:path=>'http://board.test/assets/'+path}});
          window.boards.push(board); window.positions.push([before, after]);
        }
        window.populate = (opening = false) => {
          const initial = positionFromFen('rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR', standardXiangqi);
          const position = opening ? recordedPosition(initial, 'a4a5', 'black') : initial;
          for (let i=0; i<6; i++) {
            const frame = document.createElement('div'); frame.className = 'fixture-frame'; document.body.append(frame);
            const element = document.createElement('div'); element.className = 'fixture mini-board'; frame.append(element);
            window.boards.push(createBoard(element, {definition:standardXiangqi, position,
              presentation:boardPresentation('replay','red'), interaction:{mode:'display'}, services:{assetUrl:path=>'http://board.test/assets/'+path}}));
          }
        };
      `,
    },
    bundle: true,
    write: false,
    format: 'iife',
  });
  script = result.outputFiles[0].text;
});

async function mount(page: Page) {
  await page.route('http://board.test/assets/**', route => {
    const path = new URL(route.request().url()).pathname.slice('/assets/'.length);
    return route.fulfill({ path: resolve('public', path) });
  });
  await page.setContent(`<style>${boardThemeCss('http://board.test/assets/')}${css}
    body { margin:0; display:flex; flex-wrap:wrap; gap:20px; align-items:flex-start; }
    .fixture-frame { width:min(350px, 90vw); }
    .fixture { width:100%; position:relative; }
    </style><body style="---board-brightness:100;---board-contrast:100;---board-saturation:100;---board-hue:0;---board-opacity:100">
    <div class="fixture-frame"><div class="fixture mini-board"></div></div>
    <div class="fixture-frame"><div class="fixture mini-board"></div></div>
    <div class="fixture-frame"><div class="fixture"></div></div></body>`);
  await page.addScriptTag({ content: script });
  await expect(page.locator('.board-assets-ready')).toHaveCount(3);
}

for (const width of [1440, 900, 390]) {
  test(`coordinates paint below pieces at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await mount(page);
    await page.evaluate(() => window.populate());
    // The three sparse fixtures no longer preload every role for the six
    // additional full boards. Hit testing requires their actual publication.
    await expect(page.locator('.board-assets-ready')).toHaveCount(9);
    // Hit testing reports actual paint order, including ancestor stacking contexts.
    await page.addStyleTag({ content: 'coords, piece { pointer-events: auto !important; }' });
    const orders = await page.evaluate(() => {
      const board = window.boards[3].element;
      board.scrollIntoView();
      return ['top', 'bottom'].map(edge => {
        const coords = board.querySelector(`coords.${edge}`)!;
        const bounds = coords.getBoundingClientRect();
        const stack = document.elementsFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        const pieceIndex = stack.findIndex(element => element.tagName === 'PIECE');
        return { pieceIndex, coordsIndex: stack.indexOf(coords) };
      });
    });
    for (const { pieceIndex, coordsIndex } of orders) {
      expect(pieceIndex).toBeGreaterThanOrEqual(0);
      expect(coordsIndex).toBeGreaterThan(pieceIndex);
    }
  });

  test(`pieces, check halos and shadows stay together at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await mount(page);
    await page.evaluate(() => window.populate());
    const errors = await page.evaluate(async () => {
      const { positions } = window;
      const boards = window.boards.slice(0, 3);
      const errors: string[] = [];
      for (let step = 0; step < 24; step++) {
        boards.forEach((board, i) =>
          board.display(positions[i][step % 2], { kind: step % 2 ? 'forward' : 'backward' }),
        );
        window.scrollTo(0, step % 2 ? document.body.scrollHeight : 0);
        // Interrupt at different phases, including actual carry and landing.
        for (let frame = 0; frame <= step % 7; frame++) await new Promise(requestAnimationFrame);
        for (const board of boards) {
          const halo = board.element.querySelector('.xiangqi-check-halo')!;
          const root = halo?.closest('piece');
          if (!root) {
            errors.push('orphaned/missing halo');
            continue;
          }
          const face = root.querySelector('.xiangqi-motion-face') ?? root;
          const a = halo.getBoundingClientRect(),
            b = face.getBoundingClientRect();
          if (Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2) > 2)
            errors.push('halo escaped face: ' + board.getDefinition().id);
          const shadow = board.element.querySelector('.xiangqi-piece-shadow')!;
          if (window.getComputedStyle(root).transform !== window.getComputedStyle(shadow).transform)
            errors.push('shadow travel differs');
          for (const square of board.element.querySelectorAll('square.check, .graph-board__location.check'))
            if (window.getComputedStyle(square, '::after').content !== 'none')
              errors.push('square paints detached check');
        }
      }
      for (const [i, board] of boards.entries())
        board.display({ ...positions[i][0], checked: [] }, { kind: 'jump' });
      await new Promise(requestAnimationFrame);
      if (document.querySelector('.xiangqi-check-halo')) errors.push('stale check after jump');
      return errors;
    });
    expect(errors).toEqual([]);
  });
}

test('collapsed boards can step forward and back, then resume at the new size', async ({ page }) => {
  await mount(page);
  const errors = await page.evaluate(async () => {
    const errors: string[] = [];
    const frame = () => new Promise(requestAnimationFrame);
    const { boards, positions } = window;
    for (const board of boards) board.element.style.display = 'none';
    // Deliver resize observations for the collapsed viewport.
    await frame();
    await frame();
    for (const [i, board] of boards.entries()) {
      board.display(positions[i][1], { kind: 'forward' });
      board.display(positions[i][0], { kind: 'backward' });
      if (board.element.querySelector('.fading, .xiangqi-motion-camera')) errors.push('stale motion');
      board.element.parentElement!.style.width = '242px';
      board.element.style.display = '';
    }
    await frame();
    await frame();
    for (const [i, board] of boards.entries()) {
      const piece = board.element.querySelector('piece')!.getBoundingClientRect();
      const key = board.locationAt([piece.x + piece.width / 2, piece.y + piece.height / 2]);
      if (!piece.width || key !== positions[i][0].checked![0]) errors.push('wrong restored location');
      board.display(positions[i][1], { kind: 'forward' });
      if (!board.element.querySelector('.xiangqi-motion-camera')) errors.push('travel did not resume');
    }
    return errors;
  });
  expect(errors).toEqual([]);
});

test('an animated last move leaves every face painted above its contact plane', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 840 });
  await mount(page);
  await page.evaluate(() => window.populate(true));
  await expect(page.locator('.board-assets-ready')).toHaveCount(9);
  const board = page.locator('.fixture').nth(3);
  await board.scrollIntoViewIfNeeded();
  await expect(board.locator('.board-pieces > piece')).toHaveCount(32);
  await expect(board.locator('.xiangqi-shadow-layer > .xiangqi-piece-shadow')).toHaveCount(32);
  const halo = board.locator('.last-move-destination.board-marker > .xiangqi-last-move-highlight');
  await expect(halo).toHaveCount(1);
  expect(
    await halo.evaluate(el => el.getAnimations({ subtree: true }).map(a => a.effect?.getTiming().duration)),
  ).toEqual([3300, 3300, 3300]);

  // Independent opening coordinates. An omitted piece must fail even if the
  // other 31 pieces still paint and all computed background URLs look valid.
  const centers = await board.evaluate(root => {
    const b = root.getBoundingClientRect();
    const grid = root.querySelector('cg-board')!.getBoundingClientRect();
    return Array.from(window.boards[3].position().pieces.keys(), key => ({
      key,
      x: Math.round(grid.x - b.x + ((key.charCodeAt(0) - 97 + 0.5) * grid.width) / 9),
      y: Math.round(grid.y - b.y + ((10.5 - Number(key.slice(1))) * grid.height) / 10),
    }));
  });
  expect(centers).toHaveLength(32);
  const snapshot = async () => {
    const png = await board.screenshot({ scale: 'css' });
    const { width, height } = await board.boundingBox().then(box => box!);
    const w = Math.ceil(width),
      h = Math.ceil(height);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}"><image width="${w}" height="${h}" xlink:href="data:image/png;base64,${png.toString('base64')}"/></svg>`;
    const pixels = new Resvg(svg).render().pixels;
    return centers.map(({ x, y }) => {
      const sample: number[] = [];
      for (let row = y - 9; row <= y + 9; row++)
        for (let column = x - 9; column <= x + 9; column++) {
          const i = 4 * (row * w + column);
          sample.push(pixels[i], pixels[i + 1], pixels[i + 2]);
        }
      return sample;
    });
  };
  const hidden = await page.addStyleTag({
    content: '.board-pieces > piece::after { visibility: hidden !important }',
  });
  const shadowOnly = await snapshot();
  await hidden.evaluate(el => el.remove());
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await board.scrollIntoViewIfNeeded();
  const painted = await snapshot();
  for (const [i, sample] of painted.entries()) {
    const delta = sample.reduce((sum, value, j) => sum + Math.abs(value - shadowOnly[i][j]), 0);
    expect(delta / sample.length, centers[i].key).toBeGreaterThan(12);
  }
});

test('distant rectangular and graph halos resume on the original timeline', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 650 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mount(page);
  await page.evaluate(() => {
    document.body.style.paddingBottom = '3000px';
    window.boards.forEach((board, i) => board.display(window.positions[i][1], { kind: 'jump' }));
  });
  const halos = page.locator('.xiangqi-last-move-highlight');
  const states = () =>
    halos.evaluateAll(elements =>
      elements.flatMap(el =>
        el.getAnimations({ subtree: true }).map(a => (a.pending ? 'pending' : a.playState)),
      ),
    );
  const starts = () =>
    halos.evaluateAll(elements =>
      elements.flatMap(el => el.getAnimations({ subtree: true }).map(a => Number(a.startTime))),
    );
  await expect.poll(states).toEqual(Array(9).fill('running'));
  const original = await starts();
  await page.evaluate(() => window.scrollTo(0, 1800));
  await expect.poll(states).toEqual(Array(9).fill('paused'));
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(states).toEqual(Array(9).fill('running'));
  for (const [i, start] of (await starts()).entries()) expect(Math.abs(start - original[i])).toBeLessThan(3);

  // Replays keep advancing offscreen. Only the new resting marker pauses.
  await page.evaluate(() => window.scrollTo(0, 1800));
  await expect.poll(states).toEqual(Array(9).fill('paused'));
  await page.evaluate(() => {
    window.boards.forEach((board, i) => board.display(window.positions[i][0], { kind: 'jump' }));
  });
  await expect(halos).toHaveCount(0);
  await page.evaluate(() => {
    window.boards.forEach((board, i) => board.display(window.positions[i][1], { kind: 'forward' }));
  });
  await expect.poll(states).toEqual(Array(9).fill('paused'));
  await expect(page.locator('.xiangqi-motion-camera')).toHaveCount(0);
  await expect(page.locator('.xiangqi-check-halo')).toHaveCount(3);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(states).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(states).toEqual(Array(9).fill('paused'));
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(states).toEqual(Array(9).fill('running'));
});

test('a scroll reversal in a single observer delivery leaves the visible halo running', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    window.IntersectionObserver = class extends IntersectionObserver {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super(callback, options);
        window.addEventListener('reverse-scroll', () => {
          const target = window.boards[0].element;
          callback(
            [false, true].map(isIntersecting => ({ target, isIntersecting }) as IntersectionObserverEntry),
            this,
          );
        });
      }
    };
  });
  await mount(page);
  await page.evaluate(() => window.boards[0].display(window.positions[0][1], { kind: 'jump' }));
  const halo = page.locator('.xiangqi-last-move-highlight');
  await expect(halo).toHaveCount(1);
  const states = await halo.evaluate(async el => {
    window.dispatchEvent(new Event('reverse-scroll'));
    await new Promise(requestAnimationFrame);
    return el.getAnimations({ subtree: true }).map(animation => animation.playState);
  });
  expect(states).toEqual(['running', 'running', 'running']);
});

test('distant boards release their listeners and tolerate missing visibility APIs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mount(page);
  await page.evaluate(() => {
    document.body.style.paddingTop = '2500px';
    window.boards[0].display(window.positions[0][1], { kind: 'jump' });
  });
  const states = () =>
    page
      .locator('.xiangqi-last-move-highlight')
      .evaluateAll(elements =>
        elements.flatMap(el => el.getAnimations({ subtree: true }).map(a => a.playState)),
      );
  await expect.poll(states).toEqual(Array(3).fill('paused'));
  await page.evaluate(() => {
    const board = window.boards[0];
    board.destroy();
    // Reuse the former host. Late callbacks and listeners cannot claim its new animations.
    const halo = document.createElement('span');
    halo.className = 'xiangqi-last-move-highlight';
    board.element.append(halo);
    Reflect.deleteProperty(window, 'IntersectionObserver');
    window.populate(true);
  });
  await expect.poll(states).toEqual(Array(21).fill('running'));
});

test('a missing required face withholds the board and recovers without replaying events', async ({
  page,
}) => {
  await mount(page);
  await page.evaluate(() => {
    document.body.style.setProperty('---red-soldier', 'none');
    window.populate();
  });
  const board = page.locator('.fixture').nth(3);
  await expect(board.locator('.xiangqi-shadow-layer')).toBeHidden();
  await expect(board.locator('cg-board')).toHaveJSProperty('inert', true);
  await expect(board.locator('.board-retry')).toBeVisible({ timeout: 10000 });
  await page.evaluate(() => document.body.style.removeProperty('---red-soldier'));
  await board.locator('.board-retry').click();
  await expect(board).toHaveClass(/board-assets-ready/);
  await expect(board.locator('cg-board')).toHaveJSProperty('inert', false);
  await expect(board.locator('.board-pieces > piece')).toHaveCount(32);
  await expect(board.locator('.xiangqi-board-animation')).toHaveCount(0);
  await page.evaluate(() => window.boards[3].destroy());
  await expect(board.locator('piece, .xiangqi-piece-shadow')).toHaveCount(0);
  await expect(board).not.toHaveClass(/board-assets-ready/);
});

test('only the moving full board reserves a separate artwork layer, including between turns', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mount(page);
  const layer = () =>
    page.evaluate(
      () =>
        window.getComputedStyle(window.boards[0].element.querySelector('cg-board')!, '::before').willChange,
    );
  expect(await layer()).toBe('auto');
  await page.evaluate(() => window.boards[0].element.classList.remove('mini-board'));
  expect(await layer()).toBe('transform');
  await page.evaluate(() => {
    const board = window.boards[0];
    board.display(window.positions[0][1], { kind: 'forward' });
    board.setInteraction({ mode: 'display' });
  });
  expect(await layer()).toBe('transform');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await layer()).toBe('auto');
  const { css } = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
  await page.addStyleTag({ path: `public/css/analyse.gameNotebook.${css['analyse.gameNotebook']}.css` });
  const outline = await page.evaluate(() => {
    const board = window.boards[0].element;
    board.parentElement!.classList.add('game-notebook__board');
    board.style.setProperty('--c-link', '#4295e5');
    board.style.setProperty('---board-brightness', '85');
    const style = window.getComputedStyle(board.querySelector('cg-board')!, '::before');
    return { animation: style.animationName, filter: style.filter };
  });
  expect(outline.animation).toBe('none');
  expect(outline.filter).toContain('brightness(0.85)');
  expect(outline.filter).toContain('drop-shadow');
});

test('resting multi-board pages do not reserve a compositor layer per piece or shadow', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Chromium exposes compositor layers through CDP');
  await page.setViewportSize({ width: 1440, height: 1800 });
  const client = await page.context().newCDPSession(page);
  let layers: { drawsContent: boolean }[] = [];
  client.on('LayerTree.layerTreeDidChange', event => {
    layers = event.layers ?? [];
  });
  await client.send('LayerTree.enable');
  await mount(page);
  await page.evaluate(() => window.populate());
  await expect(page.locator('.board-assets-ready')).toHaveCount(9);
  await expect.poll(() => layers.filter(layer => layer.drawsContent).length).toBeGreaterThan(1);
  // Six additional full boards contain 192 pieces and 192 contact shadows.
  await page.screenshot({ path: test.info().outputPath('resting-boards.png') });
  console.log('Resting board content layers:', layers.filter(layer => layer.drawsContent).length);
  expect(layers.filter(layer => layer.drawsContent).length).toBeLessThan(40);
  await client.detach();
});
