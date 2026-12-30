import { expect, test } from '@playwright/test';

test('hiding ratings keeps players and ranks across all leaderboards', async ({
  page,
  baseURL,
  browserName,
}) => {
  // Parallel browsers must change and restore different players' display preferences.
  const fixture = `LEADERBOARD_${browserName.toUpperCase()}`;
  const username = process.env[`${fixture}_USER`];
  const password = process.env[`${fixture}_PASSWORD`];
  if (!username || !password) return test.skip(true, 'Requires a local player ranked in all three modes');
  const origin = new URL(baseURL!);
  expect(origin.hostname).toMatch(/^(?:127\.0\.0\.1|(?:[\w-]+\.)?localhost)$/);
  await page.goto('/login?method=password');
  expect(new URL(page.url()).origin).toBe(origin.origin);
  const login = page.locator('form:has(input[name="username"]):has(input[name="password"])');
  await login.locator('input[name="username"]').fill(username);
  await login.locator('input[name="password"]').fill(password);
  await login.locator('button[type="submit"]').click();
  await expect(page.locator('body')).toHaveAttribute('data-user', username.toLowerCase());

  const display = '/account/preferences/display';
  const setRatings = async (value: string) => {
    await page.goto(display);
    const option = page.locator(`input[name="ratings"][value="${value}"]`);
    if (!(await option.isChecked())) {
      const save = page.waitForResponse(
        r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/account/preferences',
      );
      await page.locator(`label[for="${await option.getAttribute('id')}"]`).click();
      expect((await save).ok()).toBeTruthy();
    }
    await page.reload();
    await expect(option).toBeChecked();
  };
  await page.goto(display);
  const original = await page.locator('input[name="ratings"]:checked').inputValue();
  try {
    for (const choice of [0, 1, 2]) {
      // Except in-game still shows ratings on leaderboards.
      const show = choice === 0 ? 0 : 1;
      await setRatings(String(choice));
      for (const mode of ['live', 'correspondence', 'puzzle']) {
        await page.goto(mode === 'live' ? '/player' : '/player?mode=' + mode);
        const row = page.locator('.leaderboard li.is-me').first();
        await expect(row).toContainText(username);
        await expect(row.locator(mode === 'puzzle' ? '.place' : '.rank')).toBeVisible();
        await expect(row.locator('.rating')).toHaveCount(show);
      }
      await page.goto('/');
      await page.reload();
      const table = page.locator('.lobby__leaderboard');
      await expect(table.locator('tr.is-me')).toContainText(username);
      const players = await table.locator('td.lobby__leaderboard__user').count();
      expect(players).toBeGreaterThan(0);
      await expect(table.locator('td.lobby__leaderboard__rank')).toHaveCount(players);
      await expect(table.locator('td.lobby__leaderboard__rating')).toHaveCount(show * players);
      await expect(table.locator('th')).toHaveCount(2 + show);
      await expect(table.locator('col')).toHaveCount(2 + show);
      await expect(table.locator('[popovertarget="xiangqi-rating-help"]')).toHaveCount(show);
      await expect(table.locator('#xiangqi-rating-help')).toHaveCount(show);
      await expect(table.locator('[popovertarget="xiangqi-rank-help"]')).toHaveCount(1);
    }
  } finally {
    await setRatings(original);
  }
});
