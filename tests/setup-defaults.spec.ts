import { expect, test, type Locator } from '@playwright/test';

test.use({ locale: 'en-US' });

async function chooseVariant(scope: Locator, name: string) {
  const picker = scope.locator('.variant-picker__button');
  await picker.click();
  await scope.getByRole('option', { name, exact: true }).click();
  await expect(picker).toHaveAccessibleName(`Variant: ${name}`);
}

for (const width of [375, 768, 1280]) {
  test(`setup choices remain visible and independent at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#ai');
    const dialog = page.locator('dialog:has(.game-setup--ai)');
    const variant = dialog.locator('#sf_variant');
    await expect(variant).toHaveAccessibleName('Variant: Xiangqi');
    await expect(variant).toBeVisible();
    await expect(dialog.locator('#ai-color-white')).toBeChecked();
    await expect(dialog.locator('.ai-history h3')).toHaveText('My performance against Pikafish level 1');
    await dialog.locator('details.advanced-settings summary').click();
    const rules = dialog.locator('#sf_ruleset');
    for (const value of ['unrestricted-v1', 'tiantian-v1', 'unrestricted-v1']) {
      await rules.selectOption(value);
      await expect(rules).toHaveValue(value);
      await expect(rules).toBeVisible();
      await expect(rules).toHaveCSS('opacity', '1');
    }
    await page.screenshot({ path: testInfo.outputPath(`setup-${width}.png`), fullPage: true });
    await chooseVariant(dialog, 'Jieqi / Reveal Chess');
    await expect(rules).toHaveCount(0);
    await chooseVariant(dialog, 'Banqi / Dark Chess');
    await expect(rules).toHaveCount(0);
    await expect(dialog.locator('#ai-side-label')).toHaveText('Turn order');
    await expect(dialog.locator('.ai-side__toggle label[data-side="order"]')).toHaveText([
      'First player',
      'Second player',
    ]);
    await dialog.locator('label[for="ai-color-black"]').click();
    await expect(dialog.locator('#ai-color-black')).toBeChecked();
    await chooseVariant(dialog, 'Xiangqi');
    await expect(dialog.locator('#ai-side-label')).toHaveText('Side');
    await expect(dialog.locator('.ai-side__toggle label')).toHaveText(['Red', 'Black']);
    await expect(rules).toBeVisible();
    await expect(dialog.locator('.lobby__start__button--ai')).toBeEnabled();
  });
}

test('saved Jieqi setup does not change ordinary game entry points', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    for (const type of ['ai', 'hook', 'friend'])
      localStorage.setItem(
        `lobby.setup.anon.${type}`,
        JSON.stringify({
          variant: 'jieqi',
          fen: '',
          timeMode: 'realTime',
          time: 5,
          increment: 3,
          days: 2,
          color: 'black',
          aiLevel: 1,
          aiTimeControls: false,
        }),
      );
  });
  for (const type of ['ai', 'hook', 'friend']) {
    // Each hash is consumed on startup. A hash-only navigation would keep the previous dialog.
    await page.goto('about:blank');
    await page.goto(`/#${type}`);
    const dialog = page.locator(`dialog:has(.game-setup--${type})`);
    await expect(dialog.locator('#sf_variant')).toHaveAccessibleName('Variant: Xiangqi');
    if (type === 'ai') await expect(dialog.locator('#ai-color-white')).toBeChecked();
    if (type === 'friend') await expect(dialog.locator('#color-picker-black')).toBeChecked();
  }
  await page.goto('/?variant=jieqi#ai');
  const dialog = page.locator('dialog:has(.game-setup--ai)');
  await expect(dialog.locator('#sf_variant')).toHaveAccessibleName('Variant: Jieqi / Reveal Chess');
  await chooseVariant(dialog, 'Xiangqi');
  await expect(dialog.locator('.lobby__start__button--ai')).toBeEnabled();
});

test('friend setup switches between Banqi turn order and Xiangqi sides', async ({ page }) => {
  await page.goto('/?variant=banqi#friend');
  const dialog = page.locator('dialog:has(.game-setup--friend)');
  const cards = dialog.locator('.color-cards');
  await expect(cards).toBeVisible();
  await expect(cards.locator('.color-picker__button')).toHaveCount(0);
  for (const [color, label] of [
    ['white', 'First player'],
    ['black', 'Second player'],
    ['random', 'Random'],
  ]) {
    const card = cards.locator(`label[for="color-picker-${color}"]`);
    await expect(card).toHaveText(label);
    await card.click();
    await expect(cards.locator(`#color-picker-${color}`)).toBeChecked();
  }
  await chooseVariant(dialog, 'Xiangqi');
  await expect(cards.locator('.color-picker__button')).toHaveCount(3);
  await expect(cards.locator('label[for="color-picker-white"]')).toHaveText('Red');
  await expect(cards.locator('label[for="color-picker-black"]')).toHaveText('Black');
});

test('analysis reloads Jieqi from its URL while a new analysis tab defaults to Xiangqi', async ({ page }) => {
  await page.goto('/analysis');
  const row = page.locator('.workspace-variant-row');
  const variant = row.locator('.variant-picker__button');
  await expect(variant).toHaveAccessibleName('Variant: Xiangqi');
  await chooseVariant(row, 'Jieqi / Reveal Chess');
  await expect(page).toHaveURL('/analysis/jieqi');
  await page.reload();
  await expect(variant).toHaveAccessibleName('Variant: Jieqi / Reveal Chess');
  const fresh = await page.context().newPage();
  await fresh.goto('/analysis');
  await expect(fresh.locator('.workspace-variant-row .variant-picker__button')).toHaveAccessibleName(
    'Variant: Xiangqi',
  );
  await expect(variant).toHaveAccessibleName('Variant: Jieqi / Reveal Chess');
});

test('puzzle action opens themes and leaderboard rows fit', async ({ page }, testInfo) => {
  await page.goto('/');
  const puzzles = page.locator('.lobby__actions').getByRole('link', { name: 'Puzzles', exact: true });
  await expect(puzzles).toHaveAttribute('href', '/training/themes');
  // Exercise overflow even when the preview has only a few established players.
  await page.locator('.lobby__leaderboard tbody').evaluate(body => {
    const first = body.querySelector('tr');
    if (!first) throw new Error('A ranked player is needed for the leaderboard fixture');
    for (let i = 0; i < 15; i++) {
      const row = first.cloneNode(true) as HTMLTableRowElement;
      row.classList.remove('is-me');
      row.hidden = false;
      row.querySelector('.lobby__leaderboard__rating')!.textContent = String(-1000 - i);
      body.append(row);
    }
  });
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const leaderboard = page.locator('.lobby__leaderboard');
    await expect(leaderboard).toBeVisible();
    const rows = leaderboard.locator('tbody tr:not([hidden])');
    await expect(rows.first().locator('.lobby__leaderboard__user a')).toBeVisible();
    await expect(rows.first().locator('.lobby__leaderboard__rank')).toBeVisible();
    await expect(rows.first().locator('.lobby__leaderboard__rating')).toBeVisible();
    await expect
      .poll(() =>
        leaderboard.evaluate(card => {
          const viewport = card.querySelector('.lobby__leaderboard__scroll')!;
          const bottom = viewport.getBoundingClientRect().bottom;
          return [...card.querySelectorAll<HTMLTableRowElement>('tbody tr')]
            .filter(row => !row.hidden)
            .every(row => row.getBoundingClientRect().bottom <= bottom + 1);
        }),
      )
      .toBe(true);
    for (const cell of await rows.locator('.lobby__leaderboard__rating, .lobby__leaderboard__rank').all())
      expect(await cell.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`home-${width}.png`), fullPage: true });
  }
});

test('profile variants have distinct symbols and separate labels', async ({ page }, testInfo) => {
  const username = process.env.SETUP_PROFILE_USER;
  if (username) await page.goto(`/@/${encodeURIComponent(username)}`);
  else {
    await page.goto('/');
    await page.locator('.lobby__leaderboard__user a').first().click();
  }
  const ranks = page.locator('.sub-ratings [data-profile-tab]');
  await expect(ranks).toHaveCount(6);
  const variants = [
    ['xiangqi', '帥', 'Xiangqi'],
    ['jieqi', '揭', 'Jieqi'],
    ['banqi', '暗', 'Banqi'],
    ['minixiangqi', '迷', 'Mini Xiangqi'],
  ];
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [key, symbol, label] of variants) {
      const rank = page.locator(`#rating-tab-${key}`);
      await expect(rank.locator('.variant-icon')).toHaveText(symbol);
      await expect(rank.locator('h3')).toHaveText(label);
      await expect(rank.locator('h3')).toBeVisible();
    }
    await page.screenshot({ path: testInfo.outputPath(`profile-${width}.png`), fullPage: true });
  }

  // A named fixture has recent games. A leaderboard-only fixture may have no game history.
  if (username) {
    await expect(page.locator('a.glpt').first()).toBeVisible();
    await page.locator('a.to-games').click();
    await expect(page.locator('.game-row').first()).toBeVisible();
    await page.reload();
    await expect(page.locator('.game-row').first()).toBeVisible();
    await page.locator('a.to-activity').click();
    await expect(page.locator('a.glpt').first()).toBeVisible();
  }
});
