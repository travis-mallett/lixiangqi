import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// GameUi.crosstable: optional fill, chronological povs, optional match score,
// users, lifetime score. All game variants share this renderer.
function crosstable(games: number, matchup: boolean) {
  const results = Array.from({ length: games }, (_, i) => {
    const score = i % 3;
    return `<povs data-game="${i}" class="${i === games - 1 ? 'current' : ''} ${matchup && i === games - 3 ? 'sep' : ''}">
      <a class="glpt ${['win', 'loss', ''][score]}" href="/abcd1234/white?pov=playerone">${['1', '0', '½'][score]}</a>
      <a class="glpt ${['loss', 'win', ''][score]}" href="/abcd1234/white?pov=playertwo">${['0', '1', '½'][score]}</a>
    </povs>`;
  }).join('');
  return `<div class="crosstable">
    ${games < 20 ? `<fill style="flex:${(20 - games) * 0.75} 1 auto"></fill>` : ''}
    ${results}
    ${matchup ? '<div class="crosstable__matchup force-ltr"><span class="win">2½</span><span class="loss">½</span></div>' : ''}
    <div class="crosstable__users"><a class="user-link ulpt" href="/@/playerone">PlayerOne</a><a class="user-link ulpt" href="/@/playertwo">PlayerTwo</a></div>
    <div class="crosstable__score force-ltr"><span class="win">123½</span><span class="loss">99½</span></div>
  </div>`;
}

for (const layout of ['round', 'analyse', 'profile']) {
  for (const width of [320, 360, 540, 649, 650, 768, 1280]) {
    test(`${layout} results and scores fit at ${width}px`, async ({ page }) => {
      const { css } = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
      const bundles = [
        'lib.theme.all',
        'site',
        layout === 'profile' ? 'user.show' : layout === 'analyse' ? 'analyse.free' : 'round',
      ];
      const styles = bundles
        .map(name => readFileSync(`public/css/${name}.${css[name]}.css`, 'utf8'))
        .join('\n')
        .replaceAll('\uFEFF', '')
        .replaceAll('font-display:optional', 'font-display:block')
        .replaceAll('font-display: optional', 'font-display: block');
      await page.route('http://crosstable.test/**', async route => {
        const path = new URL(route.request().url()).pathname.replace(/^\/assets/, '');
        try {
          await route.fulfill({ body: readFileSync(`public${path}`) });
        } catch {
          await route.abort();
        }
      });
      await page.setViewportSize({ width, height: 800 });
      // Keep one stylesheet and font load per viewport while varying the game history.
      const sectionWidth = width >= 1000 ? '650px' : width >= 650 && layout !== 'profile' ? '50%' : '100%';
      await page.setContent(`<html class="dark"><head><base href="http://crosstable.test/assets/css/"><style>${styles}</style>
        </head><body><section style="width:${sectionWidth}"></section></body></html>`);
      await page.evaluate(async () => {
        await document.fonts.load('12px "Noto Sans"');
        await document.fonts.ready;
      });
      await expect(page.locator('html')).toHaveCSS('font-family', '"Noto Sans", sans-serif');
      for (const games of [1, 9, 10, 11, 12, 14, 20]) {
        for (const matchup of [false, true]) {
          const table = crosstable(games, matchup);
          const container =
            layout === 'profile'
              ? `<div class="user-show">${table}</div>`
              : layout === 'analyse'
                ? `<div class="analyse__underboard"><div class="ctable">${table}</div></div>`
                : `<div class="round__underboard">${table}</div>`;
          await page.locator('section').evaluate((el, html) => (el.innerHTML = html), container);
          if (games === 14 && [360, 540, 1280].includes(width))
            await page.locator('.crosstable').screenshot({
              path: test.info().outputPath(`${layout}-${width}-${matchup ? 'match' : 'no-match'}.png`),
            });
          await expect(page.locator('.crosstable__matchup:visible')).toHaveCount(matchup ? 1 : 0);
          const visible = page.locator('povs:visible');
          const expected = width < 650 ? Math.min(games, 12) : games;
          await expect(visible).toHaveCount(expected);
          expect(
            await visible.evaluateAll(nodes => nodes.map(n => Number((n as HTMLElement).dataset.game))),
          ).toEqual(Array.from({ length: expected }, (_, i) => games - expected + i));
          await expect(page.locator('.crosstable__users')).toHaveText('PlayerOnePlayerTwo');
          await expect(page.locator('.crosstable__score')).toHaveText('123½99½');
          await expect(page.locator('povs.current a').first()).toHaveCSS('opacity', '1');
          await expect(page.locator('povs.current a').first()).not.toHaveCSS(
            'background-color',
            'rgba(0, 0, 0, 0)',
          );
          await expect(page.locator('povs.current a').first()).toHaveCSS('color', 'rgb(255, 255, 255)');
          const geometry = await page.evaluate(() => {
            const nodes = [
              ...document.querySelectorAll<HTMLElement>(
                'povs a, .crosstable__score span, .crosstable__matchup span, .crosstable__users a',
              ),
            ].filter(e => e.getClientRects().length);
            return {
              pageFits:
                document.documentElement.scrollWidth <= window.innerWidth &&
                nodes.every(e => {
                  const rect = e.getBoundingClientRect();
                  return rect.left >= 0 && rect.right <= window.innerWidth + 0.5;
                }),
              textFits: nodes.every(e => {
                const range = document.createRange();
                range.selectNodeContents(e);
                const text = range.getBoundingClientRect();
                const cell = e.getBoundingClientRect();
                return (
                  text.left >= cell.left - 0.5 &&
                  text.right <= cell.right + 0.5 &&
                  text.top >= cell.top - 0.5 &&
                  text.bottom <= cell.bottom + 0.5
                );
              }),
            };
          });
          expect(geometry, `${games} games, matchup=${matchup}`).toEqual({ pageFits: true, textFits: true });
        }
      }
    });
  }
}
