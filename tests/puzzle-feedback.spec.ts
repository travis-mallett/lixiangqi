import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import { boardThemeCss } from './fixtures/board-theme';

const { build } = createRequire(resolve('ui/.build/package.json'))('esbuild');

for (const perspective of ['red', 'black'])
  for (const reduced of [false, true])
    test(`puzzle capture carries one upright badge from ${perspective}, reduced=${reduced}`, async ({
      page,
    }) => {
      const { css } = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
      const width = perspective === 'red' ? 390 : 800;
      await page.setViewportSize({ width, height: 780 });
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await page.route('http://board.test/assets/**', route =>
        route.fulfill({
          path: resolve('public', new URL(route.request().url()).pathname.slice('/assets/'.length)),
        }),
      );
      await page.setContent(`<style>${boardThemeCss('http://board.test/assets/')}</style>
        <body style="---board-brightness:100;---board-contrast:100;---board-saturation:100;---board-hue:0;---board-opacity:100">
        <div class="puzzle__board"><div id="board"></div></div></body>`);
      for (const name of ['site', 'puzzle'])
        await page.addStyleTag({ path: `public/css/${name}.${css[name]}.css` });
      await page.addStyleTag({
        content: `body { background:${perspective === 'red' ? '#181818' : '#fafafa'}; }
        .puzzle__board { width:min(94vw, 540px); margin:20px auto; }
        #board { width:100%; height:auto; aspect-ratio:9/10; position:relative; }`,
      });
      const result = await build({
        stdin: {
          resolveDir: process.cwd(),
          contents: `
          import {createBoard, standardXiangqi, boardPresentation, positionFromFen, recordedPosition} from './ui/board/src';
          import {puzzleGlyphs} from './ui/lib/src/game/glyphs';
          const before = positionFromFen('3akab2/4n4/4b2Rc/p3C1p1p/9/6P2/P3P1r1P/B3B4/9/3K1A3 w - - 0 1', standardXiangqi);
          const after = recordedPosition(before, 'h8e8', 'black');
          const board = createBoard(document.getElementById('board'), {
            definition: standardXiangqi, position: before, presentation: boardPresentation('interactive', '${perspective}'),
            interaction: {mode: 'play', participant:'red', input:'click', showDestinations:true,
              destinations: new Map([['h8',['e8']]]), onMove(){
                board.setInteraction({mode:'display'});
                board.display(after,{kind:'optimistic',id:'capture',effects:[]});
                mark('evaluating');
              }},
            services: {assetUrl:path=>'http://board.test/assets/'+path, reducedMotion:()=>${reduced}},
          });
          function mark(glyph) {
            board.setMarks([{from:'e8',followPiece:true,svg:'<g class="puzzle-glyph '+glyph+'">'+puzzleGlyphs[glyph](0)+'</g>'}],'annotation');
          }
          window.confirmPuzzle = () => { board.display(after,{kind:'confirmation',id:'capture'}); mark('evaluating'); };
          window.verdict = () => mark('failed');
          window.rollback = () => {board.display(before,{kind:'correction'});board.setMarks([],'annotation')};
          // Freeze the real compositor travel at its midpoint, independent of CI speed.
          const animate = Element.prototype.animate;
          Element.prototype.animate = function(frames, options) {
            const motion = animate.call(this, frames, options);
            if (this.tagName === 'PIECE' && this.classList.contains('xiangqi-motion-piece')) {
              queueMicrotask(() => {
                motion.pause();
                motion.currentTime = options.duration / 2;
              });
            }
            return motion;
          };
        `,
        },
        bundle: true,
        write: false,
        format: 'iife',
        conditions: ['source'],
      });
      await page.addScriptTag({ content: result.outputFiles[0].text });
      await expect(page.locator('#board')).toHaveClass(/board-assets-ready/);
      const board = (await page.locator('cg-board').boundingBox())!;
      const center = (file: number) => ({
        x: board.x + (board.width * (perspective === 'red' ? file + 0.5 : 8.5 - file)) / 9,
        y: board.y + (board.height * (perspective === 'red' ? 2.5 : 7.5)) / 10,
      });
      const from = center(7),
        to = center(4);
      await page.mouse.click(from.x, from.y);
      await page.mouse.click(to.x, to.y);
      const badge = page.locator('piece:not(.fading) > .board-piece-annotation');
      await expect(badge).toHaveCount(1);
      const readCenter = () =>
        badge.evaluate(el => {
          const piece = el.parentElement!.getBoundingClientRect(),
            glyph = el.querySelector('circle')!.getBoundingClientRect();
          return {
            x: piece.x + piece.width / 2,
            dx: (glyph.x + glyph.width / 2 - piece.x) / piece.width,
            dy: (glyph.y + glyph.height / 2 - piece.y) / piece.height,
          };
        });
      const first = await readCenter();
      expect(first.dx).toBeCloseTo(0.91, 2);
      expect(first.dy).toBeCloseTo(0.08, 2);
      expect(first.x).toBeCloseTo(from.x + (to.x - from.x) * (reduced ? 1 : 0.475), 0);
      const original = await badge.elementHandle();
      await page.evaluate(() => (window as any).confirmPuzzle());
      expect(await original!.evaluate(el => el.isConnected)).toBe(true);
      expect((await readCenter()).x).toBeCloseTo(first.x, 1);
      await page.locator('.puzzle__board').screenshot({ path: test.info().outputPath('travelling.png') });
      await page.evaluate(() =>
        document
          .getAnimations()
          .filter(a => a.playState === 'paused')
          .forEach(a => a.play()),
      );
      await expect(page.locator('piece.xiangqi-motion-piece')).toHaveCount(0);
      expect((await readCenter()).x).toBeCloseTo(to.x, 0);
      await page.evaluate(() => (window as any).verdict());
      await expect(badge.locator('.failed')).toHaveCount(1);
      await page.evaluate(() => (window as any).rollback());
      await expect(badge).toHaveCount(0);
    });

test('pending feedback is readable immediately while the orbit and verdict keep their timing', async ({
  page,
}) => {
  const { css } = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setContent(`<div class="puzzle__board"><svg>
    <g class="puzzle-glyph evaluating"><g class="puzzle-glyph__orbit"></g></g>
    <g class="puzzle-glyph published"></g>
  </svg></div>`);
  await page.addStyleTag({ path: `public/css/puzzle.${css.puzzle}.css` });
  const pending = page.locator('.evaluating');
  const orbit = page.locator('.puzzle-glyph__orbit');
  const verdict = page.locator('.published');
  await expect(pending).toHaveCSS('animation-name', 'none');
  await expect(pending).toHaveCSS('opacity', '1');
  await expect(orbit).toHaveCSS('animation-duration', '0.8s');
  await expect(orbit).toHaveCSS('animation-iteration-count', 'infinite');
  await expect(verdict).toHaveCSS('animation-duration', '0.28s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(orbit).toHaveCSS('animation-name', 'none');
  await expect(verdict).toHaveCSS('animation-name', 'none');
});

test('puzzle feedback stays readable without a scrollbar beside the move meter', async ({ page }) => {
  const { css } = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
  await page.setContent(`<div class="puzzle__feedback fail">
    <div class="player">
      <div class="instruction"><strong>No mate found</strong><em>Try another move</em></div>
      <div class="puzzle__indicators"><div class="puzzle__allowance">
        <div class="count"><strong>8</strong> moves left</div>
        <div class="energy"><span class="life">♥</span><div class="track"></div></div>
      </div></div>
    </div>
  </div>`);
  await page.addStyleTag({ path: `public/css/puzzle.${css.puzzle}.css` });
  const panel = page.locator('.puzzle__feedback');
  const text = panel.locator('.instruction');
  for (const width of [320, 384]) {
    for (const size of [13.44, 13.89, 17]) {
      await panel.evaluate((el, style) => Object.assign(el.style, style), {
        width: `${width}px`,
        fontSize: `${size}px`,
      });
      await text.hover();
      // Headless browsers can hide the scrollbar even when scrolling is enabled.
      await expect(text).toHaveCSS('overflow-y', 'visible');
      expect(await text.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
      const bounds = await text.boundingBox();
      const meter = await panel.locator('.puzzle__allowance').boundingBox();
      expect(bounds!.x + bounds!.width).toBeLessThan(meter!.x);
    }
  }
});
