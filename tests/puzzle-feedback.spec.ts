import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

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
