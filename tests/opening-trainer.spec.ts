import { expect, test, type Page } from '@playwright/test';

async function settled(page: Page) {
  await expect(page.locator('#opening-trainer[aria-busy]')).toHaveCount(0);
  await expect(page.locator('.ot-stage-heading h1')).not.toBeEmpty();
}

async function playBoardMove(page: Page, uci: string, black = false) {
  await settled(page);
  await expect(page.locator('.opening-trainer__stage .board-assets-ready')).toBeVisible();
  const board = page.locator('.opening-trainer__stage .cg-wrap');
  await board.scrollIntoViewIfNeeded();
  const submitted = page.waitForResponse(
    r =>
      r.url().endsWith('/opening-trainer') &&
      r.request().method() === 'POST' &&
      ['move', 'studioPlay'].includes(r.request().postDataJSON()?.action),
    { timeout: 8000 },
  );
  const bounds = (await board.boundingBox())!;
  for (const sq of uci.match(/[a-i](?:10|[1-9])/g)!) {
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq.slice(1));
    await page.mouse.click(
      bounds.x + ((58 + (black ? 8 - file : file) * 98) / 900) * bounds.width,
      bounds.y + ((59 + (black ? rank - 1 : 10 - rank) * 98) / 1000) * bounds.height,
    );
  }
  expect((await submitted).status()).toBe(200);
  await settled(page);
}

test('3-column studio auto-saves moves, navigates trail chips, fixes gaps, and drills Red and Black', async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto('/opening-trainer');
  await settled(page);

  // Studio opens immediately without synthetic "My openings" wrapper
  await expect(page.locator('.ot-brand')).toHaveText('Opening Trainer');
  await expect(page.getByText('My openings')).toHaveCount(0);
  await expect(page.locator('.ot-cand-row[data-move="h3e3"]')).toContainText('Central Cannon');
  await expect(page.locator('.ot-cand-row[data-move="h3e3"] .opening-outcomes')).toBeVisible();

  // Play Red move on board (auto-saves), pick Black reply, pick Red move 2
  await playBoardMove(page, 'h3e3');
  await expect(page.locator('.ot-trail-chips')).toContainText('1. C2=5');
  await page.locator('.ot-cand-row[data-move="h10g8"]').click();
  await settled(page);
  await page.locator('.ot-cand-row[data-move="h1g3"]').click();
  await settled(page);

  // Jump back to Start via clickable breadcrumb chip and add an alternative with + Add
  await page.locator('.ot-trail-chips .ot-chip', { hasText: 'Start' }).click();
  await settled(page);
  await expect(page.locator('.ot-saved-card')).toContainText('C2=5');
  await page.locator('button[data-action="studioAddMove"][data-value="c4c5"]').click();
  await settled(page);
  await expect(page.locator('.ot-saved-card')).toHaveCount(2);

  // Practice due moves from Daily Practice CTA
  await page.locator('button[data-action="practiceDue"]').click();
  await settled(page);
  await expect(page.locator('#opening-trainer')).toHaveAttribute('data-mode', 'practice');
  await page.locator('button[data-action="exitPractice"]').click();
  await settled(page);

  // Switch to Black side and import a Black defensive Starter Template
  await page.locator('button[data-action="selectSide"][data-value="black"]').click();
  await settled(page);
  await page.locator('button[data-action="openStarters"]').click();
  await expect(page.locator('dialog.ot-modal')).toBeVisible();
  await page.locator('button[data-action="studioApplyStarter"]').first().click();
  await settled(page);
  await expect(page.locator('.ot-trail-chips .ot-chip')).not.toHaveCount(1);
});

test('folders and repertoires support inline create, rename, move, and settings modal without leaving studio', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/opening-trainer?uiTheme=dark');
  await settled(page);

  const ground = page.locator('.opening-trainer__stage .cg-wrap');
  const original = await ground.elementHandle();

  // Create folder inline
  await page.locator('button[data-action="newFolder"]').click();
  const folderInput = page.locator('.ot-tree .ot-inline-input');
  await folderInput.fill('Central Cannon System');
  await folderInput.press('Enter');
  await settled(page);
  await expect(page.locator('.ot-folder-toggle', { hasText: 'Central Cannon System' })).toBeVisible();

  // Open Settings modal via gear icon and move active repertoire into folder + change goal
  await page.locator('button[data-action="openSettings"]').click();
  await expect(page.locator('dialog.ot-modal')).toBeVisible();
  await page.locator('dialog.ot-modal select.ot-select').selectOption('Central Cannon System');
  await settled(page);
  await page.locator('dialog.ot-modal .ot-choice-pill', { hasText: /^1 \/ 50$/ }).click();
  await settled(page);
  await page.keyboard.press('Escape');

  await expect(page.locator('.ot-crumb-path')).toContainText('Central Cannon System');
  expect(await original!.evaluate(e => e.isConnected)).toBeTruthy();
});

test('closing and reopening the scratchpad releases shortcuts and preserves engine preferences', async ({
  page,
}) => {
  await page.goto('/opening-trainer');
  await settled(page);
  await page.evaluate(() => {
    localStorage.setItem('engine.enabled', 'true');
    localStorage.setItem('analyse.show-engine', 'true');
  });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (let visit = 0; visit < 2; visit++) {
    await page.locator('[data-action="toggleAnalysis"]').click();
    await page.locator('[data-action="exitAnalysis"]').click();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-action="toggleAnalysis"]')).toHaveAttribute('aria-pressed', 'false');
  }
  expect(
    await page.evaluate(() => [
      localStorage.getItem('engine.enabled'),
      localStorage.getItem('analyse.show-engine'),
    ]),
  ).toEqual(['true', 'true']);
  expect(errors).toEqual([]);
});

for (const [width, height, theme] of [
  [1440, 950, 'dark'],
  [1440, 950, 'light'],
  [900, 850, 'light'],
  [390, 844, 'dark'],
] as const) {
  test(`studio layout fits ${width}px in ${theme} without horizontal overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/opening-trainer?uiTheme=' + theme);
    await settled(page);
    await expect(page.locator('.ot-cand-row[data-move="h3e3"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    const outDir = process.env.OPENING_TRAINER_CAPTURES;
    if (outDir) {
      await page.locator('.opening-trainer__stage .board-assets-ready').waitFor({ state: 'visible' });
      await page.screenshot({ path: `${outDir}/verified_studio_${width}_${theme}.png` });
    }
  });
}
