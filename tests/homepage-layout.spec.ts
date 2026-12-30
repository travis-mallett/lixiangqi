import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import { boardThemeCss } from './fixtures/board-theme';

const { build } = createRequire(resolve('ui/.build/package.json'))('esbuild');

const manifest = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
const css = ['lib.theme.all', 'site', 'lobby', 'dasher']
  .map(name => readFileSync(`public/css/${name}.${manifest.css[name]}.css`, 'utf8'))
  .join('\n');

// Use the built shared header and homepage styles without requiring an account or server.
for (const width of [320, 390, 430, 540, 768, 1024, 1440])
  test(`header and scrollable settings fit at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 740 });
    await page.setContent(`<html lang="en" class="dark"><head><style>${css}</style></head>
      <body data-user="long-name">
      <header id="top">
        <div class="site-title-nav"><label class="hbg"></label>
          <a class="site-title"><div class="site-icon"><svg></svg></div>
            <div class="site-name"><span class="site-name__primary">lixiangqi</span></div></a>
        </div>
        <div class="site-buttons">
          <button class="link">⌕</button><button class="link">♧</button>
          <button class="link">⚔</button><button class="link">♧</button>
          <div class="dasher shown"><button id="user_tag" class="toggle link">ChineseChessPlayerLongName</button>
            <div id="dasher_app" class="dropdown"><button class="head">Board Pieces</button>
              <div class="ui-theme-grid">${Array.from(
                { length: 24 },
                (_, i) => `<button class="ui-theme-card" style="height:100px">Option ${i}</button>`,
              ).join('')}</div>
            </div>
          </div>
        </div>
      </header><main class="lobby"></main></body></html>`);
    const bounds = await page.locator('#user_tag').boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    const menu = page.locator('#dasher_app');
    const menuBounds = await menu.boundingBox();
    expect(menuBounds!.x).toBeGreaterThanOrEqual(0);
    expect(menuBounds!.x + menuBounds!.width).toBeLessThanOrEqual(width);
    if (width < 1024) {
      expect(menuBounds!.y + menuBounds!.height).toBeLessThanOrEqual(740);
      await menu.evaluate(el => {
        el.scrollTop = el.scrollHeight;
      });
      await expect(page.getByRole('button', { name: 'Option 23', exact: true })).toBeInViewport();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: testInfo.outputPath('header.png') });
  });

test('the homepage leaderboard fits complete rows without resize loop errors', async ({ page }) => {
  const bundle = await build({
    entryPoints: ['ui/lobby/src/leaderboard.ts'],
    bundle: true,
    format: 'iife',
    globalName: 'leaderboard',
    write: false,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const rows = Array.from({ length: 15 }, (_, i) => `<tr><td>Player ${i + 1}</td></tr>`).join('');
  await page.setContent(`<style>${css}</style><div class="lobby__right-rail" style="max-width:310px">
    <section class="lobby__leaderboard"><header class="lobby__leaderboard__header">Leaderboard</header>
    <div class="lobby__leaderboard__scroll"><table><thead><tr><th>Player</th></tr></thead>
    <tbody>${rows}</tbody></table></div></section></div>`);
  await page.evaluate(() => {
    window.addEventListener('error', event => {
      if (event.message.startsWith('ResizeObserver loop'))
        document.documentElement.dataset.resizeWarning = event.message;
    });
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text + '\nleaderboard.fitLeaderboards();' });
  const visible = page.locator('tbody tr:not([hidden])');
  await expect(visible).toHaveCount(15);
  await page.setViewportSize({ width: 2048, height: 1280 });
  await expect.poll(() => visible.count()).toBeLessThan(15);
  const last = await visible.last().boundingBox();
  const card = await page.locator('.lobby__leaderboard').boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(card!.y + card!.height);
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(visible).toHaveCount(15);
  await expect(page.locator('html')).not.toHaveAttribute('data-resize-warning', /.+/);
});

test('the Three Kingdoms TV feed reveals a populated board and links to the game', async ({ page }) => {
  await page.route('http://homepage.test/', route => route.fulfill({ body: '<html lang="en"></html>' }));
  await page.route('http://homepage.test/assets/**', route =>
    route.fulfill({ path: resolve('public', new URL(route.request().url()).pathname.slice(8)) }),
  );
  await page.goto('http://homepage.test/');
  const state = {
    turn: 'red',
    checked: [],
    pieces: [
      { location: 'shu:0:0', army: 'red', role: 'chariot' },
      { location: 'wu:0:0', army: 'black', role: 'chariot' },
      { location: 'wei:0:0', army: 'green', role: 'chariot' },
    ],
  };
  const result = await build({
    stdin: {
      contents: `
        import { initVariantTv } from './ui/lobby/src/variantTv';
        import { initModule } from './ui/threeKingdoms/src/threeKingdoms.mini';
        site.asset = { url: path => '/assets/' + path, loadEsm: async name => {
          if (name !== 'threeKingdoms.mini') throw new Error(name);
          initModule();
        } };
        initVariantTv();
      `,
      resolveDir: resolve('.'),
    },
    bundle: true,
    conditions: ['source'],
    write: false,
    format: 'iife',
    plugins: [
      {
        name: 'fixture-rules',
        setup(builder: any) {
          builder.onResolve({ filter: /^\.\/runtime$/ }, () => ({ path: 'rules', namespace: 'fixture' }));
          builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
            contents: `export async function loadRules() { return { inspect: () => (${JSON.stringify(state)}) }; }`,
          }));
        },
      },
    ],
  });
  await page.setContent(`<style>${boardThemeCss()}${css}</style>
    <div class="lobby__tv__variant" data-stream-url="/tv/threeKingdoms/feed" style="width:320px"></div>`);
  await page.evaluate(() => {
    document.documentElement.lang = 'en';
    Object.assign(window, { site: {}, i18n: {} });
    (window as any).EventSource = class {
      addEventListener(type: string, callback: (event: { data: string }) => void) {
        if (type !== 'message') return;
        callback({
          data: JSON.stringify({
            id: 'testgame',
            position: 'fixture',
            eventCount: 30,
            seats: ['red', 'black', 'green'].map(color => ({ color, user: { name: color } })),
          }),
        });
      }
      close() {}
    };
  });
  await page.addScriptTag({ content: result.outputFiles[0].text });
  await page.evaluate(() => window.dispatchEvent(new Event('load')));
  await expect(page.locator('.graph-board piece')).toHaveCount(state.pieces.length);
  await expect(page.locator('.graph-board piece').first()).toBeVisible();
  await expect(page.locator('.three-kingdoms-tv-board__player')).toHaveText(['red', 'black', 'green']);
  await expect(page.locator('.lobby__tv__variant a')).toHaveAttribute(
    'href',
    '/three-kingdoms/game/testgame',
  );
});
