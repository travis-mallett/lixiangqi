import { expect, test } from '@playwright/test';

for (const [language, direction] of [
  ['en', 'ltr'],
  ['ar', 'rtl'],
])
  test(`collapsed ${direction} navigation keeps keyboard focus on the page without horizontal overflow`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 400 });
    // Hold optional idle work until after the first keyboard interaction.
    await page.addInitScript(() => {
      window.requestIdleCallback = () => 1;
    });
    await page.goto('/' + language + '/learn');
    await expect(page.locator('.stage').first()).toBeVisible();
    const menu = page.locator('#topnav');
    const toggle = page.locator('#tn-tg');
    const geometry = () =>
      page.evaluate(() => ({
        direction: window.getComputedStyle(document.documentElement).direction,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        offset: Math.abs(window.scrollX),
      }));
    await expect(menu).toBeHidden();
    expect(await geometry()).toEqual({ direction, overflow: 0, offset: 0 });
    await page.locator('.site-title').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Space');
    await expect(menu).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/\bmasked\b/);
    const first = menu.locator('section a:visible').first();
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(toggle).toBeFocused();
    expect(await geometry()).toEqual({ direction, overflow: 0, offset: 0 });
    await page.keyboard.press('Space');
    await page.keyboard.press('Escape');
    await expect(toggle).not.toBeChecked();
    await expect(page.locator('body')).not.toHaveClass(/\bmasked\b/);
    await page.keyboard.press('Space');
    for (const link of await menu.locator('a[href]:visible').all()) {
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(menu).toBeHidden();
    await expect(page.locator('#topnav :focus, #tn-tg:focus, body:focus')).toHaveCount(0);
    await expect(page.locator(':focus')).toHaveCount(1);
    await expect(page.locator('body')).not.toHaveClass(/\bmasked\b/);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('label.hbg').click();
    await expect(menu).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(toggle).not.toBeChecked();
    await expect(page.locator('body')).not.toHaveClass(/\bmasked\b/);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(menu).toBeHidden();
  });

test('scrolling keeps the focused navigation toggle and its drawer on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/faq');
  const header = page.locator('#top');
  const toggle = page.locator('#tn-tg');
  const hamburger = page.locator('label.hbg');
  const menu = page.locator('#topnav');
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await page.mouse.move(270, 360);
  await page.mouse.wheel(0, 280);
  await expect(header).toHaveClass(/scrolled/);
  await header.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished.catch(() => {}))));
  await expect(hamburger).toBeInViewport({ ratio: 0.95 });
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  const first = menu.locator('section a:visible').first();
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport({ ratio: 0.95 });
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(toggle).toBeFocused();
  await expect(hamburger).toBeInViewport({ ratio: 0.95 });
});

for (const input of ['click', 'tap'] as const)
  test.describe(`navigation opened by ${input}`, () => {
    test.use({ hasTouch: input === 'tap' });

    test('Escape closes only the topmost drawer and keeps the underlying trainer open', async ({ page }) => {
      await page.setViewportSize({ width: 640, height: 640 });
      await page.goto('/opening-trainer');
      const trainer = page.locator('.ot-reopen-btn');
      const panel = page.locator('.ot-sidebar');
      const toggle = page.locator('#tn-tg');
      const menu = page.locator('#topnav');
      await trainer[input]();
      await expect(panel).toBeVisible();
      await page.locator('label.hbg')[input]();
      await expect(menu).toBeVisible();
      await expect(toggle).toBeFocused();
      if (input === 'tap') {
        await page.keyboard.press('Tab');
        await expect(menu.locator('section a:visible').first()).toBeFocused();
      }
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(toggle).toBeFocused();
      await expect(panel).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(trainer).toBeFocused();
    });
  });
