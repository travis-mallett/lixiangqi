import { expect, test, type Page } from '@playwright/test';

async function importPgn(page: Page, pgn: string) {
  await page.locator('#workspace-pgn-inline').fill('[Variant "Xiangqi"]\n' + pgn);
  await page.locator('.workspace-pgn-card .workspace-side-actions button').first().click();
}

test('inline PGN changes restart enabled evaluation at the last imported move', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/analysis');
  const initial = '2baka1R1/9/r3c4/p4R3/8p/2P6/P3P1n1P/2c3C2/4A4/2BAK1B2 w - - 0 19';
  const afterMove = '2bakR1R1/9/r3c4/p8/8p/2P6/P3P1n1P/2c3C2/4A4/2BAK1B2 b - - 0 19';
  const header = `[FEN "${initial}"]\n\n`;
  const fen = page.locator('#workspace-fen-input');
  const toggle = page.locator('.xiangqi-engine__switch');
  const score = page.locator('.xiangqi-engine__headline-score');
  await importPgn(page, header + '*');
  await expect(fen).toHaveValue(initial);
  if (!(await toggle.locator('input').isChecked())) await toggle.click();
  await expect(score).toHaveText('+M2', { timeout: 30_000 });
  await importPgn(page, header + '19. R4+3 *');
  await expect(fen).toHaveValue(afterMove);
  await expect(toggle.locator('input')).toBeChecked();
  await expect(score).toHaveText('+M1', { timeout: 30_000 });
  await expect(page.locator('.xiangqi-engine__score').first()).toHaveText('+M1');
});

for (const language of ['en', 'ar']) {
  test(`analysis keeps the board inset in ${language} on mobile`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 840 });
    await page.goto(language === 'en' ? '/analysis' : '/ar/analysis');
    const board = page.locator('.analyse__board .lixiangqi-board.board-assets-ready');
    await expect(board).toBeVisible();
    for (const orientation of ['white', 'black']) {
      if (orientation === 'black') await page.keyboard.press('f');
      await expect(board).toHaveClass(new RegExp('orientation-' + orientation));
      const offset = await board.evaluate(root => {
        const frame = root.getBoundingClientRect();
        const grid = root.querySelector('cg-container')!.getBoundingClientRect();
        const left = Number(window.getComputedStyle(root).getPropertyValue('--board-layout-left'));
        return grid.left - frame.left - left * frame.width;
      });
      expect(Math.abs(offset)).toBeLessThan(0.5);
    }
  });

  test(`PGN tags fit a narrow analysis sidebar in ${language}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(language === 'en' ? '/analysis' : '/ar/analysis');
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp('^' + language));
    await importPgn(
      page,
      '[Event "Casual Xiangqi game"]\n[RedRank "Unranked"]\n[Termination "Time forfeit"]\n\n1. C8=5 h8+7 *',
    );
    for (const value of ['Casual Xiangqi game', 'Unranked', 'Time forfeit']) {
      const field = page.locator(`.study__tags input[value="${value}"]`);
      await expect(field).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      expect(await field.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    const event = page.locator('.study__tags input[value="Casual Xiangqi game"]');
    await event.fill('Edited event');
    await event.press('Enter');
    await expect(page.locator('.study__tags input[value="Edited event"]')).toBeVisible();
  });
}
