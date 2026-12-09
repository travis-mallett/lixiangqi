import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const captures = process.env.OPENING_TRAINER_CAPTURES;
const fixtures = process.env.OPENING_TRAINER_FIXTURES;
const action = (page: Page, id: string, value?: string) =>
  page.locator(`button[data-action="${id}"]${value ? `[data-value="${value}"]` : ''}`).first();

async function settled(page: Page) {
  await expect(page.locator('#opening-trainer[aria-busy]')).toHaveCount(0);
  await expect(page.locator('.opening-trainer__panel h1')).not.toBeEmpty();
}
async function capture(page: Page, name: string) {
  if (!captures) return;
  if (await page.locator('.opening-trainer__stage').isVisible()) {
    await expect(page.locator('.opening-trainer__stage .board-assets-ready')).toBeVisible();
    await page.evaluate(
      () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    await expect(page.locator('.opening-trainer__stage piece.anim')).toHaveCount(0);
  }
  await mkdir(captures, { recursive: true });
  await page.screenshot({
    path: path.join(captures, name + '.jpg'),
    type: 'jpeg',
    quality: 88,
    fullPage: true,
  });
}
async function move(page: Page, uci: string, black = false) {
  await settled(page);
  await expect(page.locator('.opening-trainer__stage .board-assets-ready')).toBeVisible();
  const board = page.locator('.opening-trainer__stage .cg-wrap');
  await board.scrollIntoViewIfNeeded();
  const submitted = page.waitForResponse(
    r =>
      r.url().endsWith('/opening-trainer') &&
      r.request().method() === 'POST' &&
      r.request().postDataJSON()?.action === 'move',
    { timeout: 8000 },
  );
  const bounds = (await board.boundingBox())!;
  for (const sq of uci.match(/[a-i](?:10|[1-9])/g)!) {
    const file = sq.charCodeAt(0) - 97,
      rank = Number(sq.slice(1));
    await page.mouse.click(
      bounds.x + ((58 + (black ? 8 - file : file) * 98) / 900) * bounds.width,
      bounds.y + ((59 + (black ? rank - 1 : 10 - rank) * 98) / 1000) * bounds.height,
    );
  }
  expect((await submitted).status()).toBe(200);
  await settled(page);
}

test('first line, assisted recall, return, add a gap and practice for Black', async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto('/learn');
  await page
    .locator('#topnav section')
    .filter({ has: page.locator('a[href="/opening-trainer"]') })
    .hover();
  await page.locator('#topnav a[href="/opening-trainer"]').click();
  const title = page.locator('.opening-trainer__panel h1');
  await expect(action(page, 'start')).toBeVisible();
  await expect(page.locator('#topnav a[href="/opening-trainer"]')).toHaveCount(1);
  await capture(page, 'web-welcome-dark');
  const first = page.waitForResponse(
    r => r.url().endsWith('/opening-trainer') && r.request().method() === 'POST',
  );
  await action(page, 'start').click();
  const options = await (await first).json();
  if (fixtures) {
    await mkdir(fixtures, { recursive: true });
    await writeFile(path.join(fixtures, 'first.json'), JSON.stringify(options));
  }
  await expect(action(page, 'move', 'h3e3')).toContainText('Central Cannon');
  await expect(action(page, 'move', 'c4c5')).toContainText('Immortal');
  await expect(action(page, 'move', 'g1e3')).toContainText('Elephant');
  const choices: string[] = [];
  for (let i = 0; i < 3; i++) {
    const row = action(page, 'move');
    await expect(row).toBeVisible();
    const chosen = (await row.getAttribute('data-value'))!;
    choices.push(chosen);
    if (i === 0) {
      await move(page, chosen);
      await capture(page, 'web-guided-dark');
    } else await row.click();
    await settled(page);
  }
  await action(page, 'save').click();
  await action(page, 'recall').click();
  await expect(action(page, 'hint')).toBeVisible();
  await expect(page.locator('[data-action="move"]')).toHaveCount(0);
  await page.reload();
  await expect(action(page, 'hint')).toBeVisible();
  await move(page, 'c4c5');
  await action(page, 'reveal').click();
  await expect(page.locator('.opening-trainer__prompt')).toContainText('C2=5');
  await capture(page, 'web-review-dark');
  for (const choice of [...choices, choices[0]]) await move(page, choice);
  await expect(title).toHaveText('Practice complete');
  await expect(page.locator('.opening-trainer__fact').filter({ hasText: '2 of 3' })).toBeVisible();
  await capture(page, 'web-results-dark');
  await action(page, 'gapsIntro').click();
  await expect(title).toHaveText('Fill in the gaps');
  const homeReply = page.waitForResponse(
    r => r.request().method() === 'POST' && r.url().endsWith('/opening-trainer'),
  );
  await action(page, 'home').click();
  await expect(page.locator('.opening-trainer__ring')).toHaveCount(2);
  await expect(page.locator('[data-tone="streak"]')).toContainText('1');
  if (fixtures)
    await writeFile(path.join(fixtures, 'home.json'), JSON.stringify(await (await homeReply).json()));
  await capture(page, 'web-home-dark');
  const bookReply = page.waitForResponse(
    r => r.request().method() === 'POST' && r.url().endsWith('/opening-trainer'),
  );
  await action(page, 'book', 'red').click();
  await expect(page.locator('.opening-trainer__meter')).toHaveCount(2);
  if (fixtures)
    await writeFile(path.join(fixtures, 'book.json'), JSON.stringify(await (await bookReply).json()));
  await capture(page, 'web-repertoire-dark');
  await action(page, 'gap').click();
  await expect(action(page, 'move')).toBeVisible();
  await action(page, 'move').click();
  await action(page, 'finish').click();
  await action(page, 'save').click();
  await action(page, 'book', 'red').click();
  await expect(action(page, 'build')).toContainText('Saved moves: 4');
  await action(page, 'home').click();
  await expect(action(page, 'review', 'daily').locator('[data-tone=due]')).toBeVisible();
  await capture(page, 'web-home-due-dark');
  await action(page, 'book', 'black').click();
  await action(page, 'build').click();
  await action(page, 'move', 'h3e3').click();
  await action(page, 'move', 'h10g8').click();
  await action(page, 'finish').click();
  await action(page, 'save').click();
  await action(page, 'recall').click();
  await expect(page.locator('.opening-trainer__prompt')).toContainText('h8+7');
  await move(page, 'h10g8', true);
  await expect(page.locator('.opening-trainer__prompt')).toContainText('Your turn');
  await move(page, 'h10g8', true);
  await expect(title).toHaveText('Practice complete');
});

test.describe('move previews', () => {
  test.use({ reducedMotion: 'no-preference', viewport: { width: 1012, height: 1094 } });

  test('rewinds a candidate before previewing the next and shows shared outcome bars', async ({ page }) => {
    await page.goto('/opening-trainer');
    await action(page, 'start').click();
    const cannon = action(page, 'move', 'h3e3');
    const soldier = action(page, 'move', 'c4c5');
    const stats = action(page, 'stats');
    await expect(cannon).toBeVisible();
    const board = page.locator('.opening-trainer__stage .board-assets-ready');
    await expect(board).toBeVisible();
    const pieces = () =>
      board
        .locator('cg-board > piece.white:not(.ghost)')
        .evaluateAll(nodes => nodes.map(node => (node as Element & { cgKey?: string }).cgKey).sort());
    await expect.poll(pieces).toHaveLength(16);
    const initial = await pieces();
    await cannon.hover();
    await expect.poll(pieces).not.toEqual(initial);
    await soldier.hover();
    expect(await pieces()).toEqual(initial);
    await expect.poll(pieces).not.toEqual(initial);
    await stats.hover();
    await expect.poll(pieces).toEqual(initial);
    await expect(page.locator('.opening-trainer__trail')).toBeHidden();
    await stats.click();
    await expect(stats).toHaveAttribute('aria-pressed', 'true');
    await expect(cannon.locator('.opening-outcomes > span')).toHaveCount(3);
    await capture(page, 'web-preview-stats-dark');
    await stats.click();
    await expect(cannon.locator('.opening-outcomes')).toHaveCount(0);
    await cannon.click();
    await expect(page.locator('.opening-trainer__trail')).toContainText('C2=5');
  });
});

test('a master game opens at the repertoire position and accepts a guess on the shared board', async ({
  page,
}) => {
  await page.goto('/opening-trainer');
  await action(page, 'start').click();
  await action(page, 'move', 'h3e3').click();
  await action(page, 'finish').click();
  await action(page, 'save').click();
  await action(page, 'recall').click();
  await move(page, 'h3e3');
  await action(page, 'gapsIntro').click();
  await action(page, 'home').click();
  await action(page, 'book', 'red').click();
  await action(page, 'build').click();
  await action(page, 'move', 'h3e3').click();
  await action(page, 'model').click();
  await action(page, 'modelOpen').click();
  await expect(page.locator('.opening-trainer__trail')).toContainText('C2=5');
  const reply = page.waitForResponse(
    r =>
      r.url().endsWith('/opening-trainer') &&
      r.request().method() === 'POST' &&
      r.request().postDataJSON()?.action === 'modelHint',
  );
  await action(page, 'modelHint').click();
  const view = await (await reply).json();
  expect(view.board.arrow).toBeTruthy();
  await settled(page);
  await capture(page, 'web-master-game-dark');
  await move(page, view.board.arrow);
  await action(page, 'modelPrev').click();
  await expect(action(page, 'modelNext')).toBeVisible();
  await action(page, 'modelNext').click();
  await action(page, 'model').click();
  await action(page, 'returnMenu').click();
  await expect(page.locator('.opening-trainer__trail')).toHaveText('1. C2=5');
});

for (const [locale, title, start, opening, results] of [
  ['zh-CN', '开局训练', '建立我的第一条变化', '中炮', '练习完成'],
  ['zh-TW', '開局訓練', '建立我的第一條變化', '中炮', '練習完成'],
  ['vi-VN', 'Luyện khai cuộc', 'Soạn biến đầu tiên', 'Trung pháo', 'Đã luyện xong'],
  [
    'es-ES',
    'Entrenador de aperturas',
    'Preparar mi primera variante',
    'Cañón central',
    'Práctica completada',
  ],
  [
    'pt-BR',
    'Treinador de aberturas',
    'Montar minha primeira variante',
    'Canhão central',
    'Prática concluída',
  ],
  [
    'pt-PT',
    'Treinador de aberturas',
    'Preparar a minha primeira variante',
    'Canhão central',
    'Prática concluída',
  ],
  ['de-DE', 'Eröffnungstrainer', 'Meine erste Variante vorbereiten', 'Mittelkanone', 'Übung abgeschlossen'],
] as const) {
  test.describe(locale, () => {
    test.use({ locale, viewport: { width: 390, height: 844 } });

    test('Learn and the first review use the selected language', async ({ page }) => {
      await page.goto('/opening-trainer');
      await expect(page.locator('#topnav a[href="/opening-trainer"]')).toHaveText(title);
      await expect(action(page, 'start')).toHaveText(start);
      await action(page, 'start').click();
      await expect(action(page, 'move', 'h3e3')).toContainText(opening);
      await capture(page, `web-localized-${locale}`);
      await action(page, 'move', 'h3e3').click();
      await action(page, 'finish').click();
      await action(page, 'save').click();
      await action(page, 'recall').click();
      await expect(action(page, 'hint')).toBeVisible();
      await move(page, 'h3e3');
      await expect(page.locator('.opening-trainer__panel h1')).toHaveText(results);
      await expect(page.locator('.opening-trainer__fact').filter({ hasText: /100\s*%/ })).toBeVisible();
    });
  });
}

for (const [width, height, theme] of [
  [1440, 950, 'light'],
  [900, 850, 'dark'],
  [390, 844, 'light'],
] as const) {
  test(`first choice fits ${width}px in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/opening-trainer?uiTheme=' + theme);
    await action(page, 'start').click();
    await expect(action(page, 'move', 'h3e3')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    const board = (await page.locator('.opening-trainer__stage cg-board').boundingBox())!;
    const panel = (await page.locator('.opening-trainer__panel').boundingBox())!;
    expect(
      width > 700 ? board.x + board.width <= panel.x + 1 : board.y + board.height <= panel.y + 1,
    ).toBeTruthy();
    await capture(page, `web-${width}-${theme}`);
    await action(page, 'stats').click();
    await expect(action(page, 'move', 'h3e3').locator('.opening-outcomes')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await capture(page, `web-stats-${width}-${theme}`);
  });
}

test('the board stays mounted through home, repertoire creation, settings and practice', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 850 });
  await page.goto('/opening-trainer?uiTheme=light');
  await action(page, 'start').click();
  await action(page, 'move', 'h3e3').click();
  await action(page, 'finish').click();
  await action(page, 'save').click();
  await action(page, 'recall').click();
  await move(page, 'h3e3');
  const ground = page.locator('.opening-trainer__stage .cg-wrap');
  const original = await ground.elementHandle();
  await action(page, 'gapsIntro').click();
  await action(page, 'home').click();
  await expect(page.locator('.opening-trainer__ring')).toHaveCount(2);
  await capture(page, 'web-home-900-light');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, 'web-home-390-light');
  await action(page, 'addBook').click();
  await page.getByLabel('Repertoire name').fill('Tournament Black');
  await action(page, 'chooseSide', 'black').click();
  await expect(action(page, 'chooseSide', 'black')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Repertoire name')).toHaveValue('Tournament Black');
  await page.getByRole('button', { name: 'Add repertoire' }).click();
  await expect(page.locator('.opening-trainer__panel h1')).toHaveText('Tournament Black');
  await action(page, 'settings').click();
  await expect(page.locator('#opening-trainer')).toHaveAttribute('data-screen', 'settings');
  const nameEditor = page.locator('details').filter({ has: page.getByLabel('Repertoire name') });
  await nameEditor.locator('summary').click();
  const nameInput = nameEditor.getByLabel('Repertoire name');
  await nameInput.fill('   ');
  await nameEditor.getByRole('button', { name: 'Save' }).click();
  await expect(nameInput).toBeFocused();
  await expect(nameEditor.locator('input:invalid')).toHaveCount(1);
  await capture(page, 'L6-blank-repertoire-name-light');
  await nameEditor.locator('summary').click();
  const bounds = await ground.boundingBox();
  await action(page, 'feedbackMode', 'notes').click();
  await expect(action(page, 'feedbackMode', 'notes')).toHaveAttribute('aria-pressed', 'true');
  expect(await ground.boundingBox()).toEqual(bounds);
  await action(page, 'book').click();
  await action(page, 'home').click();
  await action(page, 'book', 'red').click();
  await action(page, 'practice').click();
  await expect(action(page, 'review', 'early')).toBeVisible();
  expect(await original!.evaluate(e => e.isConnected)).toBeTruthy();
  await capture(page, 'web-practice-390-light');
});

test('prepared opening, branch picker, notes and autofill stay on the training board', async ({ page }) => {
  await page.goto('/opening-trainer');
  await action(page, 'start').click();
  await action(page, 'move', 'h3e3').click();
  await action(page, 'finish').click();
  await action(page, 'save').click();
  await action(page, 'recall').click();
  await move(page, 'h3e3');
  await action(page, 'gapsIntro').click();
  await action(page, 'home').click();
  await action(page, 'book', 'red').click();
  await action(page, 'library').click();
  await action(page, 'preview').first().click();
  await expect(page.locator('.opening-trainer__trail')).not.toBeEmpty();
  await action(page, 'copy').click();
  await expect(page.locator('#opening-trainer')).toHaveAttribute('data-screen', 'saved');
  await action(page, 'book', 'red').click();
  await action(page, 'branches').click();
  await expect(action(page, 'branch').locator('.opening-trainer__meter')).toBeVisible();
  await action(page, 'branch').click();
  await action(page, 'continue').click();
  const editor = page.locator('details').filter({ has: page.locator('textarea') });
  await editor.locator('summary').click();
  await editor.getByRole('textbox').fill('Practice this position');
  await editor.getByRole('button').click();
  await expect(page.locator('.opening-trainer__facts')).toContainText('Practice this position');
  await action(page, 'autofill').click();
  await expect(page.locator('.opening-trainer__meter')).toBeVisible();
  await action(page, 'fillStep').click();
  await expect(action(page, 'applyFill')).toBeVisible();
  await action(page, 'discardFill').click();
  await expect(page.locator('#opening-trainer')).toHaveAttribute('data-screen', 'book');
  await expect(page.locator('.opening-trainer__stage cg-board')).toBeVisible();
});

test('a fully prepared repertoire shows its mastery on the trainer home', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/opening-trainer');
  await action(page, 'start').click();
  await action(page, 'move', 'h3e3').click();
  await action(page, 'finish').click();
  await action(page, 'save').click();
  await action(page, 'recall').click();
  await move(page, 'h3e3');
  await action(page, 'gapsIntro').click();
  await action(page, 'home').click();
  const red = action(page, 'book', 'red');
  await expect(red).toHaveAccessibleName(/prepared/);
  await red.click();
  await action(page, 'settings').click();
  await action(page, 'goal', '50').click();
  await expect(action(page, 'goal', '50')).toHaveAttribute('aria-pressed', 'true');
  await action(page, 'book').click();
  await action(page, 'autofill').click();
  await action(page, 'fillStep').click();
  const progress = page.locator('.opening-trainer__section strong');
  await expect(progress).toHaveText('100%', { timeout: 90000 });
  await expect(action(page, 'pause')).toHaveCount(0);
  await action(page, 'applyFill').click();
  await action(page, 'home').click();
  await expect(red).toHaveAccessibleName(/mastered/);
  await expect(red.locator('.opening-trainer__ring')).toHaveAttribute('data-tone', 'mastery');
  await expect(action(page, 'book', 'black')).toHaveAccessibleName(/0% prepared/);
  await capture(page, 'web-home-mastery-dark');
});

test('organize saved repertoires in side-specific folders', async ({ page }) => {
  await page.goto('/opening-trainer?uiTheme=dark');
  await action(page, 'start').click();
  await action(page, 'move', 'h3e3').click();
  await action(page, 'finish').click();
  await action(page, 'save').click();
  await action(page, 'recall').click();
  await move(page, 'h3e3');
  await action(page, 'gapsIntro').click();
  await action(page, 'home').click();
  await action(page, 'addFolder', 'red').click();
  const folderName = page.getByRole('textbox', { name: 'Folder name', exact: true });
  await expect(folderName).toBeVisible();
  await expect(page.locator('.opening-trainer__actions details')).toHaveCount(0);
  await capture(page, 'folder-name-form');
  await folderName.fill('Cannon studies');
  await page.getByRole('button', { name: 'Add folder', exact: true }).click();
  await action(page, 'addBook', 'red:Cannon studies').click();
  await page.getByLabel('Repertoire name').fill('Same Direction Cannon');
  await page.getByRole('button', { name: 'Add repertoire', exact: true }).click();
  await action(page, 'home').click();
  const folder = action(page, 'toggleFolder', 'red:Cannon studies');
  const child = page.getByRole('button', { name: /Same Direction Cannon/ });
  await expect(child).toBeVisible();
  await folder.click();
  await expect(child).toHaveCount(0);
  await page.reload();
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await folder.click();
  await expect(child).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Openings Trainer', exact: true })).toBeVisible();
  await expect(page.locator('.opening-trainer__card h2')).toHaveText([
    'Red Openings',
    'Black Openings',
    'My recent games',
  ]);
  await page.setViewportSize({ width: 1012, height: 1094 });
  await capture(page, 'folders-dark');
  const generals = page.locator('.opening-trainer__general');
  const artwork = () =>
    generals.evaluateAll(nodes => nodes.map(n => window.getComputedStyle(n).backgroundImage));
  const original = await artwork();
  expect(original).toHaveLength(2);
  expect(original).not.toContain('none');
  await page.locator('.dasher > button.toggle').click();
  await page.getByRole('button', { name: /Board Pieces$/ }).click();
  await page.locator('.piece-list button:not(.active)').first().click();
  await expect
    .poll(async () => (await artwork()).every((url, i) => url !== original[i] && url !== 'none'))
    .toBe(true);
  await page.goto('/opening-trainer?uiTheme=light');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(child).toBeVisible();
  await capture(page, 'folders-light');
  await child.click();
  await action(page, 'settings').click();
  await page.getByRole('button', { name: 'My openings', exact: true }).click();
  await action(page, 'book').click();
  await action(page, 'home').click();
  await folder.click();
  await expect(child).toBeVisible();
});

test('request error and retry align with the panel heading', async ({ page }) => {
  await page.goto('/opening-trainer?uiTheme=dark');
  await expect(action(page, 'start')).toBeVisible();
  await page.route('**/opening-trainer', route => route.abort(), { times: 1 });
  await action(page, 'start').click();
  const status = page.locator('.opening-trainer__status');
  await expect(status.getByRole('button')).toBeVisible();
  const left = async (selector: string) =>
    page.locator(selector).evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().left;
    });
  for (const width of [1012, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const heading = await left('.opening-trainer__header h1');
    expect(Math.abs((await left('.opening-trainer__status p')) - heading)).toBeLessThan(1);
    expect(Math.abs((await left('.opening-trainer__status button')) - heading)).toBeLessThan(1);
    await capture(page, 'trainer-error-' + width);
  }
  await status.getByRole('button').click();
  await expect(status).toBeEmpty();
});
