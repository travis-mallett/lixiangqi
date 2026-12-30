import { expect, test, type Locator } from '@playwright/test';

async function enter(field: Locator, command: string) {
  await field.fill(command);
  await field.press('Enter');
  await expect(field).toHaveValue('');
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/learn');
  await page.locator('#nvui-button').press('Enter');
  await expect(page.locator('body')).toHaveClass(/\bblind-mode\b/);
});

for (const locale of ['en-US', 'ar-SA'])
  test.describe(locale, () => {
    test.use({ locale });

    test('a closed navigation drawer stays out of the tab order after resizing', async ({ page }) => {
      const toggle = page.locator('#tn-tg');
      const menu = page.locator('#topnav');
      await expect(menu).toBeHidden();
      await toggle.press('Tab');
      await expect(menu.locator('a:focus')).toHaveCount(0);
      await toggle.press('Space');
      await expect(menu).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(menu.locator('section a:visible').first()).toBeFocused();
      await page.setViewportSize({ width: 1366, height: 900 });
      await expect(toggle).not.toBeChecked();
      await expect(menu).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(menu).toBeHidden();
      await page.keyboard.press('Tab');
      await expect(menu.locator('a:focus')).toHaveCount(0);
      await expect(page.locator('body')).not.toHaveClass(/\bmasked\b/);
    });

    test('the tutorial sequence changes both the announced position and the navigable board', async ({
      page,
    }) => {
      await page.goto('/page/blind-mode-tutorial');
      for (const example of ['h1g3', 'h10g8']) await expect(page.locator('main')).toContainText(example);
      await page.goto('/analysis');
      const field = page.locator('#move-form input');
      const notice = page.locator('.notify');
      const last = page.locator('.lastMove');
      await enter(field, 'h0g2');
      await expect(notice).not.toBeEmpty();
      await enter(field, 'h1g3');
      await expect(last).toContainText('g 3');
      await expect(notice).toBeEmpty();
      await enter(field, 'h10g8');
      await expect(last).toContainText('g 8');
      await enter(field, 'b g8');
      await expect(notice).toContainText('g8:');
      if (locale === 'en-US') await expect(notice).toContainText('Black horse');
      await enter(field, 'prev');
      await expect(last).toContainText('g 3');
      await enter(field, 'next');
      await expect(last).toContainText('g 8');

      const h10 = page.locator('[data-location="h10"]');
      const g10 = page.locator('[data-location="g10"]');
      await h10.press('ArrowLeft');
      await expect(g10).toBeFocused();
      await expect(last).toContainText('g 8');
      expect((await g10.boundingBox())!.x).toBeLessThan((await h10.boundingBox())!.x);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
    });
  });

test('a blind puzzle accepts coordinates then WXF without moving focus to the board', async ({ page }) => {
  // This fixture starts with a red rook on f7 and has two solver moves.
  await page.goto('/training/gUKqB');
  const field = page.locator('#puzzle-move');
  await expect(field).toBeEditable();
  await expect(field).toHaveAccessibleName(/\S/);
  await expect(field).toHaveAccessibleDescription(/f7/);
  await enter(field, 'h0g2');
  const error = page.locator('.puzzle__move [role=alert]');
  await expect(error).not.toBeEmpty();
  await expect(field).toBeFocused();
  await enter(field, 'f7f10');
  await expect(page.locator('.puzzle__feedback.good')).toBeVisible();
  await expect(error).toBeEmpty();
  await expect(field).toBeEditable();
  await expect(field).toBeFocused();
  await enter(field, 'R2-1');
  await expect(page.locator('.puzzle__feedback.win')).toBeVisible();
});
