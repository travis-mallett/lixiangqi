import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import type { BoardView, MoveIntent, VisiblePiece } from '../ui/board/src';

declare global {
  interface Window {
    resizeApi: typeof import('../ui/board/src');
    resizeBoards: BoardView[];
    resizeMoves: MoveIntent[];
    makeBoardResizable: typeof import('../ui/lib/src/board').makeBoardResizable;
    resizeArrows: typeof import('../ui/lib/src/ceval/view/recommendedArrows');
    captureTray(placement: 'top' | 'bottom'): HTMLElement;
  }
}

const { build } = createRequire(resolve('ui/.build/package.json'))('esbuild');
let script: string;
let css: string;
let analysisCss: string;
let roundCss: string;
test.beforeAll(async () => {
  const manifest = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
  css = readFileSync(`public/css/site.${manifest.css.site}.css`, 'utf8');
  analysisCss = readFileSync(`public/css/analyse.free.${manifest.css['analyse.free']}.css`, 'utf8');
  roundCss = readFileSync(`public/css/round.${manifest.css.round}.css`, 'utf8');
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `import * as board from './ui/board/src';
        import { makeBoardResizable } from './ui/lib/src/board';
        import { attributesModule, init } from 'snabbdom';
        import { capturedPieces } from './ui/lib/src/game/view/captures';
        import * as arrows from './ui/lib/src/ceval/view/recommendedArrows';
        const patch = init([attributesModule]);
        window.captureTray = placement => patch(document.createElement('div'),
          capturedPieces([], placement === 'top' ? 'black' : 'red', 0, placement,
            { capturedPieces: '', concealedPiece: '', roles: {} }, path => '/' + path)).elm;
        window.resizeArrows = arrows;
        window.resizeApi = board;
        window.makeBoardResizable = makeBoardResizable;`,
    },
    conditions: ['source'],
    bundle: true,
    write: false,
    format: 'iife',
  });
  script = result.outputFiles[0].text;
});

test.beforeEach(async ({ page }) => {
  await page.route('http://board.test/**', route => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (path === 'pref/zoom') return route.fulfill({ status: 204 });
    return path
      ? route.fulfill({ path: resolve('public', path) })
      : route.fulfill({
          contentType: 'text/html',
          body: `<style>${css}
            body { display:grid; grid-template-columns:repeat(3, max-content); align-items:start; gap:12px; }
            .slot { width:310px; }
            .slot > div { width:100%; height:auto; position:relative; aspect-ratio:var(--board-aspect-ratio); }
          </style><body class="simple-board"></body>`,
        });
  });
  await page.goto('http://board.test/');
  await page.addScriptTag({ content: script });
  const count = await page.evaluate(() => {
    const { createBoard, supportedBoards, scopeBoardAppearance, appearanceAssets, boardPresentation } =
      window.resizeApi;
    const assetUrl = (path: string) => '/' + path;
    window.resizeMoves = [];
    window.resizeBoards = supportedBoards.map(definition => {
      const { id, geometry } = definition;
      const [from, to] = geometry.kind === 'graph' ? ['shu:4:0', 'shu:4:1'] : ['b1', 'b2'];
      const role = id === 'jungle' ? 'cat' : id === 'manchu' ? 'banner' : 'chariot';
      const pieces = new Map<string, VisiblePiece>([[to, { face: 'up', participant: 'red', role }]]);
      // The standard geometry also renders Jieqi's concealed pieces.
      if (id === 'xiangqi') pieces.set('i10', { face: 'down', participant: 'black', back: 'default' });
      const slot = document.createElement('div');
      slot.className = 'slot';
      document.body.append(slot);
      const root = document.createElement('div');
      slot.append(root);
      const theme = appearanceAssets(id);
      scopeBoardAppearance(root, definition, assetUrl, theme.defaultBoard, theme.defaultPieces);
      return createBoard(root, {
        definition,
        position: { active: 'red', pieces, lastMove: [from, to], checked: [to] },
        presentation: boardPresentation('interactive', 'black'),
        interaction: {
          mode: 'play',
          participant: 'red',
          input: 'both',
          destinations: new Map([[to, [from]]]),
          showDestinations: true,
          onMove: move => window.resizeMoves.push(move),
        },
        services: { assetUrl },
      });
    });
    return window.resizeBoards.length;
  });
  await expect(page.locator('.board-assets-ready')).toHaveCount(count);
});

test('resizing mixed boards retains the layers, alignment and hit targets in every orientation', async ({
  page,
}) => {
  const errors = await page.evaluate(async () => {
    const errors: string[] = [];
    const frame = () => new Promise(requestAnimationFrame);
    const boards = window.resizeBoards;
    for (const perspective of ['black', 'red', 'green']) {
      const group = boards.filter(board => board.getDefinition().participants.includes(perspective));
      for (const board of group) board.setPresentation({ ...board.getPresentation(), perspective });
      await frame();
      await frame();
      const layers = group.flatMap(board =>
        Array.from(
          board.element.querySelectorAll(
            '.board-pieces > piece, .xiangqi-piece-shadow, .board-marker, .xiangqi-last-move-highlight, .xiangqi-last-move-connector',
          ),
        ),
      );
      for (const width of [223.5, 357, 310]) {
        for (const board of group) board.element.parentElement!.style.width = width + 'px';
        // Allow the layout change and the observer delivery before checking the next paint.
        await frame();
        await frame();
        if (layers.some(node => !node.isConnected)) errors.push('replaced resting layer');
        for (const board of group) {
          const root = board.element;
          const { id, geometry } = board.getDefinition();
          const [from, to] = board.position().lastMove!;
          const check = (selector: string, key: string, hidden = false) => {
            const box = root.querySelector(selector)?.getBoundingClientRect();
            if (hidden && box?.width === 0) return;
            const label = [id, perspective, width, selector].join(' ');
            if (!box?.width) return errors.push(label + ' missing');
            const x = box.left + box.width / 2;
            const y = box.top + box.height / 2;
            if (board.locationAt([x, y]) !== key) errors.push(label + ' wrong hit target');
            const grid = root.querySelector('cg-board, .graph-board__surface')!.getBoundingClientRect();
            const button = root
              .querySelector(`.graph-board__location[data-location="${key}"]`)
              ?.getBoundingClientRect();
            if (geometry.kind === 'graph') {
              if (
                !button ||
                Math.hypot(x - button.left - button.width / 2, y - button.top - button.height / 2) > 1
              )
                errors.push(label + ' misaligned');
            } else {
              const col = key.charCodeAt(0) - 97;
              const row = Number(key.slice(1)) - 1;
              const cx =
                (perspective === 'red' ? col + 0.5 : geometry.columns - col - 0.5) / geometry.columns;
              const cy = (perspective === 'red' ? geometry.rows - row - 0.5 : row + 0.5) / geometry.rows;
              if (Math.hypot(x - grid.left - cx * grid.width, y - grid.top - cy * grid.height) > 1)
                errors.push(label + ' misaligned');
            }
          };
          check('.board-marker.last-move-origin', from);
          check('.board-marker.last-move-destination', to);
          check('.board-pieces > piece.xiangqi-last-move-piece', to);
          check('.xiangqi-check-halo', to);
          check('.xiangqi-last-move-highlight', to, id === 'jungle');
          check(`.xiangqi-piece-shadow[data-key="${to}"]`, to, id === 'janggi');
          if (id === 'xiangqi') {
            check('.board-pieces > piece:not(.xiangqi-last-move-piece)', 'i10');
            check('.xiangqi-piece-shadow[data-key="i10"]', 'i10');
          }
        }
      }
    }
    return errors;
  });
  expect(errors).toEqual([]);
});

test('a real resize settles an interrupted move on the new cell and allows subsequent travel', async ({
  page,
}) => {
  const errors = await page.evaluate(async () => {
    const errors: string[] = [];
    const cases = window.resizeBoards.map(board => {
      const before = board.position();
      const [to, from] = before.lastMove!;
      const pieces = new Map(before.pieces);
      pieces.set(to, pieces.get(from)!);
      pieces.delete(from);
      const id = board.getDefinition().id;
      board.display({ active: 'black', pieces, lastMove: [from, to], checked: [to] }, { kind: 'forward' });
      if (!board.element.querySelector('.xiangqi-motion-camera')) errors.push(id + ' no travel');
      board.element.parentElement!.style.width = '211.5px';
      return { board, id, before, to };
    });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    for (const { board, id, before, to } of cases) {
      const root = board.element;
      if (root.querySelector('.anim, .fading, .xiangqi-motion-camera, .xiangqi-motion-underlay'))
        errors.push(id + ' stale travel');
      for (const selector of [
        'piece.xiangqi-last-move-piece',
        '.last-move-destination.board-marker',
        '.xiangqi-check-halo',
      ]) {
        const box = root.querySelector(selector)?.getBoundingClientRect();
        if (!box || board.locationAt([box.x + box.width / 2, box.y + box.height / 2]) !== to)
          errors.push(id + ' stale ' + selector);
      }
      board.display(before, { kind: 'backward' });
      if (!Array.from(root.querySelectorAll('piece')).some(piece => piece.getAnimations().length))
        errors.push(id + ' no reverse slide');
    }
    return errors;
  });
  expect(errors).toEqual([]);
});

test('a resized selection keeps the legal dot clickable at its new position', async ({ page }) => {
  const board = page.locator('[data-board-definition="xiangqi"]');
  const clickCenter = async (selector: string) => {
    const element = board.locator(selector);
    await expect(element).toBeVisible();
    const box = (await element.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  await clickCenter('piece.xiangqi-last-move-piece');
  await expect(board.locator('.xiangqi-move-dest')).toBeVisible();
  await board.evaluate(async root => {
    root.parentElement!.style.width = '217px';
    root.parentElement!.style.marginLeft = '40px';
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  await clickCenter('.xiangqi-move-dest');
  await expect
    .poll(() => page.evaluate(() => window.resizeMoves))
    .toEqual([expect.objectContaining({ from: 'b2', to: 'b1', premove: false })]);
});

test('a queued jump and inset-only resize survive teardown of a neighboring board', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const boards = window.resizeBoards;
    const board = boards.find(b => b.getDefinition().id === 'minixiangqi')!;
    const root = board.element;
    const grid = root.querySelector('cg-board')!;
    const before = grid.getBoundingClientRect();
    const { recordedPosition } = window.resizeApi;
    await new Promise(requestAnimationFrame);
    boards.find(b => b.getDefinition().id === 'xiangqi')!.destroy();
    // Only the inner viewport changes. The parent and outer wrapper keep their sizes.
    root.style.setProperty('--board-layout-width', '0.8');
    root.style.setProperty('--board-layout-left', '0.1');
    board.display(recordedPosition(board.position(), 'b2b6', 'black'), { kind: 'jump' });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const hit = (selector: string) => {
      const box = root.querySelector(selector)!.getBoundingClientRect();
      return board.locationAt([box.left + box.width / 2, box.top + box.height / 2]);
    };
    return {
      resized: grid.getBoundingClientRect().width < before.width,
      piece: hit('.board-pieces > piece'),
      shadow: hit('.xiangqi-piece-shadow'),
      marker: hit('.board-marker.last-move-destination'),
      staleCheck: !!root.querySelector('.xiangqi-check-halo'),
    };
  });
  expect(result).toEqual({ resized: true, piece: 'b6', shadow: 'b6', marker: 'b6', staleCheck: false });
});

test('website handles track rapid drags and restore native geometry on release or interruption', async ({
  page,
}) => {
  await page.addStyleTag({ content: analysisCss });
  await page.addStyleTag({
    content: '.zoom-fixture { width:calc(480px * var(---board-scale)); } .slot {display:none}',
  });
  const errors = await page.evaluate(async () => {
    const errors: string[] = [];
    const frame = () => new Promise(requestAnimationFrame);
    for (const board of window.resizeBoards) {
      const { id, geometry } = board.getDefinition();
      const graph = geometry.kind === 'graph';
      const root = board.element;
      const host = root.parentElement!;
      host.className = 'zoom-fixture';
      if (!graph) {
        host.classList.add('main-board');
        host.style.setProperty('--board-aspect-ratio', root.style.getPropertyValue('--board-aspect-ratio'));
      }
      document.body.style.setProperty('---zoom', '80');
      window.makeBoardResizable(board);
      await frame();
      await frame();
      const handle = root.querySelector<HTMLElement>('cg-resize')!;
      const initial = handle.getBoundingClientRect();
      const send = (type: string, x = 500) => {
        const options = { bubbles: true, cancelable: true };
        const event = type.startsWith('touch')
          ? Object.defineProperty(new Event(type, options), 'targetTouches', {
              value: [{ clientX: x, clientY: 100 }],
            })
          : new MouseEvent(type, { ...options, clientX: x, clientY: 100 });
        handle.dispatchEvent(event);
      };
      const preview = () => root.classList.contains('board-resize-preview');
      const checkSettled = (action: string) => {
        if (
          preview() ||
          root.style.scale ||
          handle.style.getPropertyValue('--resize-grip-scale') ||
          document.body.classList.contains('resizing') ||
          !handle.isConnected
        )
          errors.push(id + ' stuck after ' + action);
      };
      const aligned = () => {
        const box = root.getBoundingClientRect();
        const outer = host.getBoundingClientRect();
        if (graph) {
          const surface = root.querySelector('.graph-board__surface')!.getBoundingClientRect();
          const inset = root.classList.contains('graph-board--coordinates') ? 0.03 : 0;
          if (
            Math.abs(surface.width - box.width * (1 - 2 * inset)) > 0.5 ||
            Math.abs(surface.left - box.left - box.width * inset) > 0.5 ||
            Math.abs(surface.top - box.top - box.height * inset) > 0.5
          )
            errors.push(id + ' graph inset changed');
        }
        const grip = handle.getBoundingClientRect();
        if (!initial.width || Math.abs(grip.width - initial.width) > 0.5)
          errors.push(id + ' grip changed size');
        if (
          Math.abs(outer.width - box.width) > 0.5 ||
          Math.abs(outer.height - box.height) > 0.5 ||
          Math.abs(outer.left - box.left) > 0.5 ||
          Math.abs(outer.top - box.top) > 0.5
        )
          errors.push(id + ' escaped frame');
        return box.width;
      };
      let width = aligned();
      let scaled = false;
      send('mousedown');
      for (const x of [471, 431, 362, 305]) {
        send('mousemove', x + 2);
        send('mousemove', x);
        await frame();
        await frame();
        const next = aligned();
        if (next >= width) errors.push(id + ' stuck zoom');
        width = next;
        scaled ||= preview();
      }
      if (!scaled) errors.push(id + ' no drag preview');
      if (id === 'xiangqi') {
        // A held grip must return to native resolution even before pointer release.
        while (preview()) await frame();
        aligned();
        send('mousemove', 365);
        await frame();
        await frame();
        send('mouseup');
        checkSettled('mouse release');
        send('touchstart');
        send('touchmove', 391);
        await frame();
        await frame();
        aligned();
        send('touchcancel');
        checkSettled('touchcancel');
        send('mousedown');
        send('mousemove', 454);
        await frame();
        await frame();
      }
      board.setPresentation({ ...board.getPresentation(), perspective: 'red' });
      send('mouseup');
      await frame();
      await frame();
      aligned();
      checkSettled('flip and release');
      const box = root.querySelector('piece.xiangqi-last-move-piece')!.getBoundingClientRect();
      if (board.locationAt([box.x + box.width / 2, box.y + box.height / 2]) !== board.position().lastMove![1])
        errors.push(id + ' stale target');
      send('mousedown');
      send('mousemove', 424);
      await frame();
      await frame();
      const before = board.position();
      const [to, from] = before.lastMove!;
      const pieces = new Map(before.pieces);
      pieces.set(to, pieces.get(from)!);
      pieces.delete(from);
      board.display({ active: 'black', pieces, lastMove: [from, to] }, { kind: 'forward' });
      if (preview()) errors.push(id + ' preview survived incoming move');
      window.dispatchEvent(new Event('blur'));
      checkSettled('blur');
      board.destroy();
      host.remove();
    }
    return errors;
  });
  expect(errors).toEqual([]);
});

test('history cards follow a fast handle drag and release independently on a new position', async ({
  page,
}) => {
  await page.addStyleTag({ content: analysisCss });
  const result = await page.evaluate(async () => {
    const main = document.createElement('main');
    document.body.append(main);
    const board = window.resizeBoards.find(b => b.getDefinition().id === 'xiangqi')!;
    const sample = window.resizeBoards.find(b => b.getDefinition().id === 'minixiangqi')!;
    const { createBoard, boardPresentation, scopeBoardAppearance, appearanceAssets } = window.resizeApi;
    const history = document.createElement('div');
    const root = document.createElement('div');
    history.append(root);
    const assetUrl = (path: string) => '/' + path;
    const definition = sample.getDefinition();
    const theme = appearanceAssets(definition.id);
    scopeBoardAppearance(root, definition, assetUrl, theme.defaultBoard, theme.defaultPieces);
    const card = createBoard(root, {
      definition,
      position: sample.position(),
      presentation: boardPresentation('thumbnail', 'black'),
      interaction: { mode: 'display' },
      services: { assetUrl },
    });
    const slot = board.element.parentElement!;
    slot.className = 'main-board';
    slot.style.setProperty(
      '--board-aspect-ratio',
      board.element.style.getPropertyValue('--board-aspect-ratio'),
    );
    history.className = 'mini-game';
    history.style.width = '50%';
    main.style.width = 'calc(640px * var(---board-scale))';
    main.append(slot, history);
    while (!root.classList.contains('board-assets-ready')) await new Promise(requestAnimationFrame);
    document.body.style.setProperty('---zoom', '40');
    window.makeBoardResizable(board);
    const grip = board.element.querySelector('cg-resize')!;
    const send = (type: string, clientX: number) =>
      grip.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX }));
    const frames = async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    };
    await frames();
    const container = root.querySelector<HTMLElement>('cg-container')!;
    const relative = () => {
      const frame = root.getBoundingClientRect();
      const inner = container.getBoundingClientRect();
      const piece = root.querySelector('.board-pieces > piece')!.getBoundingClientRect();
      return [
        (inner.left - frame.left) / frame.width,
        inner.height / frame.height,
        (piece.left - frame.left) / frame.width,
      ];
    };
    const original = relative();
    const follows = () => relative().every((v, i) => Math.abs(v - original[i]) < 0.002);
    send('mousedown', 200);
    send('mousemove', 110);
    await frames();
    const scaled = !!container.style.scale && follows();
    card.display(window.resizeApi.recordedPosition(card.position(), 'b2b6', 'black'), { kind: 'jump' });
    // display() must unpin the changed card synchronously. Waiting for more
    // frames here can also trigger the independent 100 ms idle timer.
    const independent = !container.style.scale && board.element.classList.contains('board-resize-preview');
    await frames();
    send('mousemove', 555); // Grow past the original raster size.
    await frames();
    send('mousemove', 581);
    await frames();
    const restarted = board.element.classList.contains('board-resize-preview');
    send('mouseup', 581);
    await frames();
    const piece = root.querySelector('.board-pieces > piece')!.getBoundingClientRect();
    return {
      scaled,
      independent,
      restarted,
      target: card.locationAt([piece.left + piece.width / 2, piece.top + piece.height / 2]),
      released:
        !main.querySelector('.board-resize-preview') && !container.style.translate && !container.style.scale,
    };
  });
  expect(result).toEqual({ scaled: true, independent: true, restarted: true, target: 'b6', released: true });
});

for (const placement of ['workspace', 'round'])
  test(`Jieqi ${placement} capture trays keep the board aligned at every zoom step`, async ({ page }) => {
    await page.addStyleTag({ content: placement === 'round' ? roundCss : analysisCss });
    await page.addStyleTag({ content: '.slot {display:none}' });
    const result = await page.evaluate(async placement => {
      const board = window.resizeBoards.find(b => b.getDefinition().id === 'xiangqi')!;
      const root = board.element;
      const grid = root.parentElement!;
      grid.className = 'main-board';
      const host = document.createElement('main');
      const width =
        'calc(700px * var(---board-scale) * var(--board-layout-aspect-ratio, var(--board-aspect-ratio)))';
      const trays = [window.captureTray('top'), window.captureTray('bottom')];
      const round = placement === 'round';
      if (round) {
        host.className = 'jieqi-round-board';
        host.style.width = width;
        const wrappers = trays.map((tray, index) => {
          const wrapper = document.createElement('div');
          wrapper.className = index ? 'jieqi-captures-bottom' : 'jieqi-captures-top';
          wrapper.append(tray);
          return wrapper;
        });
        host.append(wrappers[0], grid, wrappers[1]);
      } else {
        host.style.cssText = 'display:grid;align-items:start;grid-template-columns:' + width + ' 300px';
        const panel = document.createElement('aside');
        panel.className = 'workspace-jieqi-captures';
        panel.append(...trays);
        host.append(grid, panel);
      }
      document.body.append(host);
      document.body.style.setProperty('---zoom', '80');
      window.makeBoardResizable(board);
      const handle = root.querySelector('cg-resize')!;
      const send = (type: string, zoom: number) =>
        handle.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: zoom * 10 }));
      const frame = () => new Promise(requestAnimationFrame);
      await frame();
      await frame();
      let edge = 0,
        budget = 0;
      send('mousedown', 80);
      for (const zoom of [0, 0, 4, 6, 10, 40, 80, 100, 0, 100]) {
        send('mousemove', zoom);
        await frame();
        await frame();
        const box = root.getBoundingClientRect();
        const target = grid.getBoundingClientRect();
        const rows = trays.map(t => t.getBoundingClientRect());
        if (rows.some(r => !r.height || Math.abs(r.width - (round ? target.width : 300)) > 1))
          throw new Error('Capture tray escaped its column at zoom ' + zoom);
        const height = target.height + (round ? rows[0].height + rows[1].height : 0);
        budget = Math.max(budget, Math.abs(height - 700 * (0.25 + zoom * 0.0075)));
        edge = Math.max(
          edge,
          ...(['left', 'top', 'width', 'height'] as const).map(k => Math.abs(box[k] - target[k])),
        );
      }
      send('mouseup', 100);
      const ratio = document.body.style.getPropertyValue('--board-layout-aspect-ratio');
      return { edge, budget, includesCaptures: !!ratio };
    }, placement);
    expect(result.includesCaptures).toBe(placement === 'round');
    expect(result.budget).toBeLessThan(1);
    expect(result.edge).toBeLessThan(1);
  });

for (const variant of ['xiangqi', 'threeKingdoms'])
  test(`${variant} pieces and engine arrows stay on their intersections through full-range zoom swings`, async ({
    page,
  }) => {
    await page.addStyleTag({ content: analysisCss });
    await page.addStyleTag({
      content: '.slot { display:none } main { width:calc(600px * var(---board-scale)) }',
    });
    const result = await page.evaluate(async variant => {
      const board = window.resizeBoards.find(b => b.getDefinition().id === variant)!;
      const definition = board.getDefinition();
      const { geometry } = definition;
      const { graphPoint, positionFromFen, recordedPosition } = window.resizeApi;
      const { recommendedArrowShapes, routedArrowShape } = window.resizeArrows;
      const root = board.element;
      const frame = () => new Promise(requestAnimationFrame);
      const main = document.createElement('main');
      document.body.append(main);
      const slot = root.parentElement!;
      main.append(slot);
      const graph = geometry.kind === 'graph';
      slot.className = graph ? 'round__graph-board' : 'main-board';
      slot.style.setProperty('--board-aspect-ratio', root.style.getPropertyValue('--board-aspect-ratio'));
      document.body.style.setProperty('---zoom', '100');
      window.makeBoardResizable(board);
      const from = graph ? 'shu:0:0' : 'h10',
        to = graph ? 'shu:0:3' : 'g8';
      if (graph) {
        const pieces = new Map<string, VisiblePiece>();
        for (const [region, participant] of [
          ['shu', 'red'],
          ['wei', 'black'],
          ['wu', 'green'],
        ])
          for (let file = 0; file < 9; file++)
            pieces.set(region + ':' + file + ':0', { face: 'up', role: 'chariot', participant });
        board.display({ active: 'black', pieces, lastMove: ['wu:8:2', 'wu:8:0'] });
      } else {
        const opening = positionFromFen(
          'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR',
          definition,
        );
        board.display(recordedPosition(opening, 'a4a5', 'black'));
      }
      const marks = graph
        ? [
            routedArrowShape(
              from,
              [from, to].map(k => graphPoint(geometry, k, 'black')),
              geometry.pieceSize,
              { color: '#282828' },
            ),
          ]
        : recommendedArrowShapes([[from + to]], 'black', 'black');
      board.setMarks(marks, 'annotation');
      await frame();
      await frame();
      while (!root.classList.contains('board-assets-ready')) await frame();
      const position = board.position();
      const grid = root.querySelector('cg-board, .graph-board__surface')!;
      const handle = root.querySelector('cg-resize')!;
      const send = (type: string, zoom: number) =>
        handle.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: zoom * 10 }));
      const initial = grid.getBoundingClientRect();
      const host = slot.getBoundingClientRect();
      const drift: Record<string, number> = {};
      const measure = (layer: string, pixels: number) => {
        drift[layer] = Math.max(drift[layer] ?? 0, pixels);
      };
      const sample = (zoom: number) => {
        const bounds = grid.getBoundingClientRect();
        const current = slot.getBoundingClientRect();
        const scale = current.width / host.width;
        measure('zoom', Math.abs(current.width - (150 + 4.5 * zoom)));
        measure(
          'grid size',
          Math.hypot(bounds.width - initial.width * scale, bounds.height - initial.height * scale),
        );
        measure(
          'grid inset',
          Math.hypot(
            bounds.left - current.left - (initial.left - host.left) * scale,
            bounds.top - current.top - (initial.top - host.top) * scale,
          ),
        );
        const check = (key: string, x: number, y: number, layer: string) => {
          const [cx, cy] = graph
            ? graphPoint(geometry, key, 'black').map((v, i) => v / (i ? geometry.height : geometry.width))
            : [
                1 - (key.charCodeAt(0) - 97 + 0.5) / geometry.columns,
                (Number(key.slice(1)) - 0.5) / geometry.rows,
              ];
          measure(
            layer,
            Math.hypot(x - bounds.left - cx * bounds.width, y - bounds.top - cy * bounds.height),
          );
        };
        for (const selector of ['.board-pieces > piece', '.xiangqi-piece-shadow', '.board-marker']) {
          const nodes = root.querySelectorAll<HTMLElement & { cgKey?: string }>(selector);
          const expected = new Set(
            selector === '.board-marker' ? position.lastMove! : position.pieces.keys(),
          );
          for (const node of nodes) {
            const p = node.getBoundingClientRect();
            const key =
              node.cgKey ?? node.dataset.pieceLocation ?? node.dataset.key ?? node.dataset.location!;
            if (!expected.delete(key)) throw new Error('Unexpected ' + selector + ' at ' + key);
            check(key, p.left + p.width / 2, p.top + p.height / 2, selector);
          }
          if (expected.size) throw new Error('Missing ' + selector + ' at ' + [...expected].join(', '));
        }
        const [shaft, head] = root.querySelectorAll<SVGPolygonElement>('.xiangqi-recommended-arrow polygon');
        const a = shaft.points.getItem(0),
          b = shaft.points.getItem(shaft.points.numberOfItems - 1);
        const origin = new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2).matrixTransform(shaft.getScreenCTM()!);
        const tip = head.points.getItem(1).matrixTransform(head.getScreenCTM()!);
        check(from, origin.x, origin.y, 'origin');
        check(to, tip.x, tip.y, 'tip');
      };
      for (const steps of [4, 6, 8]) {
        send('mousedown', 100);
        let painted = Promise.resolve();
        for (let i = 1; i <= steps * 2; i++) {
          // A resize just before the next grip update can release and restart
          // the preview in one frame at the smallest board size.
          const interrupt = steps === 4 && i === steps + 1;
          const zoom = interrupt ? 4 : (100 * Math.abs(steps - i)) / steps;
          if (interrupt) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
          send('mousemove', zoom);
          if (steps === 6) document.dispatchEvent(new Event('scroll'));
          board.setMarks(marks, 'annotation');
          await frame();
          await painted;
          // Read the completed frame after resize observers run, before the next
          // grip update. Waiting two frames per step hides transient jumps.
          painted = frame().then(() => sample(zoom));
        }
        await painted;
        send('mouseup', 100);
        await frame();
        sample(100);
      }
      return drift;
    }, variant);
    for (const [layer, pixels] of Object.entries(result)) expect.soft(pixels, layer).toBeLessThan(1);
  });
