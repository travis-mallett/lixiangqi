import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const normal = '象棋 · Café';
const tall = 'x' + '\u0301'.repeat(64) + '\u0323'.repeat(64);

// Mirror the text containers in NoteUi, ModInquiryUi, ModTimelineUi and streamer.scala.
const cases = [
  [
    'user.show',
    '<div class="note-zone" style="display:block"><div class="note"><p class="note__text"></p></div></div>',
    '.note__text',
  ],
  [
    'mod.misc',
    '<table><tbody><tr><td><div class="user-note__text"></div></td></tr></tbody></table>',
    '.user-note__text',
  ],
  [
    'mod.inquiry',
    '<div id="inquiry" style="position:static;height:auto"><div class="doc note"><p></p></div></div>',
    '.note p',
  ],
  [
    'mod.communication',
    '<div class="mod-timeline__event--note"><div class="mod-timeline__text"></div></div>',
    '.mod-timeline__text',
  ],
  [
    'bits.streamer.form',
    '<div class="streamer-edit"><ul class="mod_log"><li><p class="text"></p></li></ul></div>',
    '.mod_log .text',
  ],
];

for (const width of [360, 768, 1280]) {
  test(`note glyphs stay inside their line boxes at ${width}px`, async ({ page }) => {
    const { css } = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
    await page.setViewportSize({ width, height: 800 });
    for (const [bundle, markup, selector] of cases) {
      const styles = ['lib.theme.all', 'site', bundle]
        .map(name => readFileSync(`public/css/${name}.${css[name]}.css`, 'utf8'))
        .join('\n');
      await page.setContent(`<!doctype html><html class="light"><head><style>${styles}
        /* A solid background keeps browser gradient dithering out of the pixel comparison. */
        main { background: white; }
        * { animation: none !important; transition: none !important; }
        </style></head>
        <body><main style="padding:4em 1em">${markup}<button>Next</button></main></body></html>`);
      const text = page.locator(selector);
      await expect(text).toHaveCSS('overflow', 'hidden');
      await text.evaluate((el, value) => (el.textContent = value), normal);
      await page.evaluate(() => document.fonts.ready);
      expect(await text.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await text.evaluate((el, value) => (el.textContent = value), tall);
      const box = (await text.boundingBox())!;
      expect(box.height).toBeGreaterThan(0);
      // Making the text transparent preserves font metrics and layout. Only ink outside
      // the note could change the adjacent pixels.
      for (const y of [Math.floor(box.y) - 22, Math.ceil(box.y + box.height) + 2]) {
        const clip = { x: Math.ceil(box.x), y, width: Math.floor(box.width), height: 20 };
        const visible = await page.screenshot({ clip });
        await text.evaluate(el => el.style.setProperty('color', 'transparent', 'important'));
        const hidden = await page.screenshot({ clip });
        await text.evaluate(el => el.style.removeProperty('color'));
        expect(visible.equals(hidden), `${bundle} at y=${y}`).toBe(true);
      }
      await page.getByRole('button', { name: 'Next' }).focus();
      await expect(page.getByRole('button', { name: 'Next' })).toBeFocused();
    }
  });
}
