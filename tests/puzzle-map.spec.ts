import { expect, test, type Page } from '@playwright/test';

// Click the playable intersections, including when the learner has Black.
async function play(page: Page, move: string, black = false) {
  const board = page.locator('#pm-board cg-board');
  const bounds = await board.boundingBox();
  if (!bounds) throw new Error('Missing puzzle board');
  for (const square of move.match(/[a-i](?:10|[1-9])/g) ?? []) {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square.slice(1)) - 1;
    await board.click({
      position: {
        x: (bounds.width * ((black ? 8 - file : file) + 0.5)) / 9,
        y: (bounds.height * ((black ? rank : 9 - rank) + 0.5)) / 10,
      },
    });
  }
}

for (const [number, move, black] of [
  [12, 'e5f5', false],
  [9, 'i1f1', true],
] as const) {
  test('the marked cannon is framed until a hint in puzzle ' + number, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 810 });
    await page.addInitScript(completed => {
      if (window === window.top)
        localStorage.setItem(
          'puzzle-map.v2.guest',
          JSON.stringify({ completed, hinted: false, missed: false }),
        );
    }, number - 1);
    await page.goto('/training/map');
    await page.locator('#pm-solve').click();
    await expect(page.locator('#pm-message')).toContainText('marked cannon');
    const frame = page.locator('#pm-board .pm-piece-mark');
    await expect(frame).toBeVisible();
    const board = (await page.locator('#pm-board cg-board').boundingBox())!;
    const mark = (await frame.boundingBox())!;
    expect(mark.width).toBeGreaterThan(board.width / 12);
    // Red's e5 is just below the river. Black's i1 is the top left corner.
    const x = board.x + board.width * (black ? 0.5 / 9 : 0.5);
    const y = board.y + board.height * (black ? 0.05 : 0.55);
    expect(Math.abs(mark.x + mark.width / 2 - x)).toBeLessThan(1);
    expect(Math.abs(mark.y + mark.height / 2 - y)).toBeLessThan(1);
    await expect(page.locator('#pm-board .cg-shapes line')).toHaveCount(0);
    await page.locator('#pm-hint').click();
    await expect(frame).toHaveCount(0);
    await expect(page.locator('#pm-board .cg-shapes g > path')).toBeVisible();
    await expect(page.locator('#pm-board .cg-custom-svgs path')).toBeVisible();
    await play(page, move, black);
    await expect(page.locator('#pm-message')).toHaveAttribute('data-result', 'win');
  });
}

test('the homepage defers art and a corrected guest step survives reload', async ({ page }) => {
  test.setTimeout(90000);
  const artwork: string[] = [];
  const evaluations: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/puzzle-map/')) artwork.push(request.url());
    if (/pikafish|\/api\/analysis\/|engine.*\.wasm/i.test(request.url())) evaluations.push(request.url());
  });
  await page.goto('/');
  const entry = page.locator('.lobby__action--map');
  await expect(entry).toBeVisible();
  expect(artwork).toEqual([]);
  await entry.click();
  const painting = page.frameLocator('#pm-walk iframe');
  await expect(painting.locator('body.loaded [data-step]')).toHaveCount(15);
  expect(artwork.some(url => /puzzle-map\/[23][-.]/.test(url))).toBe(false);
  await page.setViewportSize({ width: 360, height: 640 });
  await expect(page.locator('#pm-walk .pm-scroll')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const signIn = page.getByRole('link', { name: 'Sign-In to Save Progress' });
  await expect(signIn).toBeInViewport({ ratio: 1 });
  await expect(signIn).toHaveAttribute('href', '/login?referrer=%2Ftraining%2Fmap');
  const launch = page.locator('#pm-solve');
  expect(evaluations).toEqual([]);
  await launch.click();
  const player = page.locator('#pm-player');
  const message = page.locator('#pm-message');
  await expect(player).toBeVisible();
  await expect(message).toContainText('arrow');
  await expect(page.locator('#pm-board .cg-custom-svgs path')).toBeVisible();
  await expect(page.locator('#pm-hint')).toBeInViewport({ ratio: 1 });
  await page.locator('#pm-settings').click();
  await expect(page.locator('#pm-rated')).toBeChecked();
  await page.locator('.pm-option > label[for="pm-rated"]').click();
  await page.locator('dialog:has(#pm-options) .close-button').click();
  await page.locator('#pm-hint').click();
  await expect(message).toContainText('e5 to d5');
  expect(evaluations.filter(url => url.includes('/api/analysis/move'))).toEqual([]);
  await play(page, 'a4a5');
  await expect(message).toHaveAttribute('data-result', 'retry');
  await expect
    .poll(() => evaluations.filter(url => url.includes('/api/analysis/move')).length, { timeout: 45000 })
    .toBe(2);
  await expect(message).toHaveAttribute('data-result', '', { timeout: 10000 });
  await play(page, 'e5d5');
  await expect(message).toHaveAttribute('data-result', 'win');
  await expect(page.locator('#pm-index')).toHaveText('Puzzle 2/3');
  await page.locator('#pm-leave').click();
  await page.reload();
  await launch.click();
  await expect(page.locator('#pm-index')).toHaveText('Puzzle 2/3');
  await expect(page.locator('#pm-rated')).not.toBeChecked();
  await play(page, 'g5d5');
  await expect(page.locator('#pm-index')).toHaveText('Puzzle 3/3');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('#pm-settings')).toBeInViewport({ ratio: 1 });
  await play(page, 'h9f9', true);
  await expect(message).toHaveAttribute('data-result', 'win');
  await expect(launch).toBeEnabled({ timeout: 7500 });
  await expect(launch).toHaveText('Solve Puzzles');
  await expect(player).toBeHidden();
});

test('the API serves only released lessons and includes review explanations', async ({ page }) => {
  await page.goto('/training/map');
  const [first, review, last, locked] = await page.evaluate(async () =>
    Promise.all(
      [1, 105, 135, 136].map(async no => {
        const r = await fetch('/api/puzzle/map/' + no);
        if (!r.ok) return r.status;
        const { lesson } = await r.json();
        return [lesson.no, lesson.map, lesson.stone, lesson.slot, !!lesson.turns[''].help];
      }),
    ),
  );
  expect(first).toEqual([1, 1, 1, 1, true]);
  expect(review).toEqual([105, 3, 5, 3, true]);
  expect(last).toEqual([135, 3, 15, 3, true]);
  expect(locked).toBe(404);
});

for (const [previous, moves, nextMap] of [
  [44, ['g2g1'], 2],
  [89, ['h8h6', 'h6e6'], 3],
] as const) {
  test('arrival opens map ' + nextMap + ' at its first step with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(completed => {
      if (window === window.top && !localStorage.getItem('puzzle-map.v2.guest'))
        localStorage.setItem(
          'puzzle-map.v2.guest',
          JSON.stringify({ completed, hinted: false, missed: false }),
        );
    }, previous);
    await page.goto('/training/map');
    const launch = page.locator('#pm-solve');
    await expect(launch).toHaveText('Solve Puzzles');
    await launch.click();
    await expect(page.locator('#pm-index')).toHaveText('Puzzle 3/3');
    await page.locator('#pm-settings').click();
    await page.locator('.pm-option > label[for="pm-continuous"]').click();
    await page.locator('dialog:has(#pm-options) .close-button').click();
    for (const [ply, move] of moves.entries()) {
      if (ply > 0) await expect(page.locator('#pm-left')).toBeEnabled();
      await expect(page.locator('#pm-hint')).toBeEnabled();
      await play(page, move, true);
    }
    await expect(page.locator('#pm-message')).toHaveAttribute('data-result', 'win');
    await expect(page.locator('#pm-number')).toContainText('Map ' + nextMap);
    await expect(launch).toHaveText('Solve Puzzles');
    await expect(page.frameLocator('#pm-walk iframe').locator('body.loaded [data-step]')).toHaveCount(15);
    await page.locator('#pm-prev').click();
    await expect(page.locator('#pm-number')).toContainText('Map ' + (nextMap - 1));
    await launch.click();
    await expect(page.locator('#pm-index')).toHaveText('Puzzle 1/3');
  });
}

test('continuous mode goes straight to the next step and persists', async ({ page }) => {
  await page.goto('/training/map');
  await page.evaluate(() => localStorage.setItem('puzzle-map.v2.guest', JSON.stringify({ completed: 2 })));
  await page.reload();
  await expect(page.locator('#pm-pause')).toHaveCount(0);
  await page.locator('#pm-solve').click();
  await page.locator('#pm-settings').click();
  const toggle = page.getByLabel('Continuous mode');
  await expect(toggle).not.toBeChecked();
  await page.locator('.pm-option > label[for="pm-background"]').click();
  await expect(page.locator('#pm-player')).toHaveCSS('background-image', 'none');
  await expect(page.locator('#top')).toBeVisible();
  await page.locator('.pm-option > label[for="pm-continuous"]').click();
  await page.locator('dialog:has(#pm-options) .close-button').click();
  await play(page, 'h9f9', true);
  await expect(page.locator('#pm-index')).toHaveText('Puzzle 1/3');
  await page.reload();
  await page.locator('#pm-solve').click();
  await page.locator('#pm-settings').click();
  await expect(toggle).toBeChecked();
});

test('the portrait board stays centered as the instruction changes', async ({ page }) => {
  await page.setViewportSize({ width: 527, height: 1102 });
  await page.goto('/training/map');
  const top = page.locator('#top');
  await expect(top).toBeVisible();
  await page.locator('#pm-solve').click();
  await expect(page.locator('#pm-board piece').first()).toBeVisible();
  const board = page.locator('#pm-player .main-board');
  const before = await board.boundingBox();
  const header = await top.boundingBox();
  if (!before || !header) throw Error('Missing header or board');
  expect(Math.abs(before.y + before.height / 2 - (1102 + header.y + header.height) / 2)).toBeLessThan(2);
  await page.locator('#pm-message').evaluate(el => {
    el.textContent = 'Long instructions. '.repeat(200);
  });
  expect(await board.boundingBox()).toEqual(before);
  await expect(page.locator('#pm-leave')).toBeInViewport({ ratio: 1 });
  for (const [width, height] of [
    [540, 1102],
    [360, 640],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    const bar = await page.locator('.pm-actions').boundingBox();
    const rect = await board.boundingBox();
    if (!bar || !rect) throw Error('Missing mobile controls or board');
    expect(bar.width).toBe(width);
    expect(bar.y + bar.height).toBeCloseTo(height);
    expect(rect.y + rect.height).toBeLessThanOrEqual(bar.y);
    await expect(page.locator('#pm-hint')).toBeInViewport({ ratio: 1 });
  }
});

test('site menus stay clickable over the map and lesson', async ({ page }) => {
  await page.setViewportSize({ width: 1722, height: 1102 });
  await page.goto('/training/map');
  await expect(page.locator('#pm-solve')).toBeVisible();
  await expect(page.locator('#pm-walk header a')).toHaveCount(0);
  const menus = page.locator('#topnav section');
  await expect(menus.first()).toBeVisible();
  for (const lesson of [false, true]) {
    if (lesson) await page.locator('#pm-solve').click();
    for (const menu of await menus.all()) {
      await menu.hover();
      await menu.locator('div a:visible').last().click({ trial: true, timeout: 3000 });
    }
  }
});

test('desktop lesson mirrors the puzzle tools rail around the board', async ({ page }) => {
  await page.goto('/training/map');
  await page.locator('#pm-solve').click();
  await expect(page.locator('#pm-board piece').first()).toBeVisible();
  for (const width of [1260, 1440, 1722, 2048]) {
    await page.setViewportSize({ width, height: 1102 });
    const board = await page.locator('#pm-player .main-board').boundingBox();
    const lesson = await page.locator('.pm-coach').boundingBox();
    if (!board || !lesson) throw Error('Missing board or lesson');
    expect(Math.abs(board.x + board.width / 2 - width / 2)).toBeLessThan(1);
    expect(lesson.width).toBeGreaterThanOrEqual(240);
    expect(lesson.width).toBeLessThanOrEqual(400);
    expect(lesson.x).toBeGreaterThan(board.x + board.width);
    await expect(page.locator('.pm-actions')).toBeInViewport({ ratio: 1 });
  }
});
