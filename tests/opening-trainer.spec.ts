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
  const response = await submitted;
  expect(response.status()).toBe(200);
  await settled(page);
  return (await response.json()).moveOutcome;
}

for (const [width, height, theme, first, second, notation] of [
  [1440, 950, 'dark', 'h3e3', 'c4c5', 'C2=5'],
  [900, 950, 'light', 'c4c5', 'h3e3', 'P7+1'],
  [320, 568, 'light', 'h3e3', 'c4c5', 'C2=5'],
  [320, 568, 'dark', 'c4c5', 'h3e3', 'P7+1'],
] as const) {
  test(`${width}px practice accepts ${notation} first and keeps the other prepared reply without penalizing repeats`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/opening-trainer?uiTheme=' + theme);
    for (const move of ['h3e3', 'c4c5']) {
      await playBoardMove(page, move);
      await page.locator('.ot-trail-chips .ot-chip').first().click();
      await settled(page);
    }
    await expect(page.locator('.ot-saved-card')).toHaveCount(2);
    if (width === 1440) {
      await page.locator('.ot-practice-caret').click();
      await page
        .locator('.ot-floating-menu')
        .getByText(/All moves/)
        .click();
    } else await page.locator('.ot-tab[data-tab=practice]').click();
    await settled(page);
    await page.locator('.ot-practice-intro__btn').click();
    const prompt = page.locator('.ot-practice-prompt');
    for (const move of ['h3e3', 'c4c5']) {
      await expect(prompt).toContainText('Learn this move');
      expect(await playBoardMove(page, move)).toBe('accepted');
    }
    await expect(prompt).toHaveText('Play any of your 2 prepared moves.');
    const cues = await page.evaluateHandle(() => {
      const sounds: string[] = [];
      const play = site.sound.play.bind(site.sound);
      site.sound.play = (name, ...args) => {
        if (name.startsWith('learn')) sounds.push(name);
        return play(name, ...args);
      };
      return sounds;
    });
    const board = page.locator('.opening-trainer__stage .cg-wrap');
    await board.scrollIntoViewIfNeeded();
    const scroll = await page.evaluate(() => window.scrollY);
    expect(await playBoardMove(page, first)).toBe('accepted');
    await expect(prompt).toHaveText(`You already played ${notation}. Try a different prepared move.`);
    await expect(prompt).toBeInViewport({ ratio: 0.99 });
    expect(await playBoardMove(page, first)).toBe('retry');
    await expect(page.locator('.ot-pos-alert')).toHaveText('That move already counts.');
    if (width === 320) {
      const message = page.locator('.ot-review-message');
      await expect(message).toHaveRole('status');
      await expect(message).toBeInViewport({ ratio: 0.99 });
      await expect(board).toBeInViewport({ ratio: 0.99 });
      expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
      await page.setViewportSize({ width: 900, height: 850 });
      await expect(page.locator('.ot-practice-panel .ot-review-message')).toBeVisible();
      await page.setViewportSize({ width, height });
      await expect(page.locator('.ot-stage .ot-review-message')).toBeVisible();
    }
    await expect(page.locator('.ot-recall-notation')).toContainText('___');
    await expect(page.locator('.ot-counters [data-tone=missed]')).toContainText('0');
    await expect(page.locator('.ot-counters [data-tone=correct]')).toContainText('1');
    await expect(page.locator('.ot-counters [data-tone=due]')).toContainText('1');
    expect(await cues.jsonValue()).toEqual(['learnCapture']);
    const outDir = process.env.OPENING_TRAINER_CAPTURES;
    if (outDir)
      await page.screenshot({ path: `${outDir}/prepared_${width}_${theme}.png`, animations: 'disabled' });
    expect(await playBoardMove(page, second)).toBe('accepted');
    await expect(page.locator('#opening-trainer')).toHaveAttribute('data-screen', 'results');
    await expect(page.locator('.ot-review-message')).toHaveCount(0);
    await expect(page.locator('.ot-practice-panel')).toContainText('2 of 2 moves reviewed');
    await expect(page.locator('.ot-practice-panel')).toContainText('First try: 2 of 2 correct (100%)');
    expect(await cues.jsonValue()).toEqual(['learnCapture', 'learnLevelComplete']);
  });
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

async function prepareLines(page: Page, path: string) {
  await settled(page);
  await page.evaluate(async path => {
    let revision = 0;
    const guest = localStorage.getItem('openingTrainer.guest');
    async function send(action: string, value = '') {
      const res = await fetch('/opening-trainer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ action, value, revision, guest, studio: true }),
      });
      if (!res.ok) throw Error(action + ' ' + res.status);
      revision = (await res.json()).revision;
    }
    await send('view');
    await send('setPath', 'h3e3 h10g8 c4c5 b10c8');
    await send('studioAddMove', 'h1g3');
    await send('setPath', 'c4c5 b10c8 h3e3 h10g8');
    await send('studioAddMove', 'g4g5');
    await send('setPath', path);
  }, path);
  await page.reload();
  await settled(page);
}

test('saved transpositions share replies and navigating a branch gap leaves the repertoire intact', async ({
  page,
}) => {
  await page.goto('/opening-trainer');
  await prepareLines(page, 'h3e3 h10g8 c4c5 b10c8');
  const orders = page.locator('.ot-orders');
  await expect(orders).toContainText('Transposition');
  await expect(page.locator('.ot-saved-card')).toHaveCount(2);
  await orders.locator('button').first().click();
  await settled(page);
  await expect(orders).toContainText('C2=5');
  await expect(page.locator('.ot-saved-card')).toHaveCount(2);
  await page.locator('.ot-chip').first().click();
  await settled(page);
  const saved = page.locator('.ot-saved-card');
  await expect(saved).toHaveCount(2);
  await saved.first().locator('[data-gaps]').click();
  await page.locator('.ot-gap-list:visible button').first().click();
  await settled(page);
  await expect(page.locator('.ot-pos-alert.is-gap')).toBeVisible();
  await page.getByText('Back to gaps', { exact: true }).click();
  await settled(page);
  await expect(saved).toHaveCount(2);
  await expect(page.locator('.ot-gap-list:visible')).toHaveCount(1);
  await page.getByText('Go to biggest gap', { exact: true }).click();
  await settled(page);
  await expect(page.locator('.ot-pos-alert.is-gap')).toBeVisible();
});

test('phone review replays the selected move order locally, skips and counts a hint once', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/opening-trainer');
  await prepareLines(page, 'c4c5 b10c8 h3e3 h10g8');
  await page
    .getByText(/Practice Branch/)
    .first()
    .click();
  await settled(page);
  const posted: string[] = [];
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().endsWith('/opening-trainer'))
      posted.push(req.postDataJSON().action);
  });
  await page.locator('.ot-practice-intro__btn').click();
  await page.locator('[data-action=skipReplay]').click();
  await expect(page.locator('.ot-trail-chips .ot-chip').nth(1)).toContainText('P7+1');
  await page.locator('[data-action=replayLine]').click();
  await expect(page.locator('[data-action=skipReplay]')).toBeVisible();
  await expect(page.locator('[data-action=replayLine]')).toBeVisible();
  expect(posted).toEqual([]);
  await playBoardMove(page, 'h1g3');
  await playBoardMove(page, 'g4g5');
  await expect(page.locator('.ot-practice-prompt')).toHaveText('Play any of your 2 prepared moves.');
  const outDir = process.env.OPENING_TRAINER_CAPTURES;
  if (outDir) await page.screenshot({ path: `${outDir}/prepared_390.png`, animations: 'disabled' });
  await expect(page.locator('.ot-hint-help')).toBeVisible();
  await page.locator('[data-action=hint]').click();
  await settled(page);
  await expect(page.locator('.ot-counters [data-tone=missed]')).toContainText('1');
  await page.locator('[data-action=reveal]').click();
  await settled(page);
  await expect(page.locator('.ot-counters [data-tone=missed]')).toContainText('1');
  await expect(page.locator('.ot-counters [data-tone=correct]')).toContainText('0');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});
