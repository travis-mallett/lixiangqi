import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import bookOpenings from '../ui/learn/src/jungle/bookOpenings.json';
import course from '../ui/learn/src/jungle/course.json';
import endgameBasics from '../ui/learn/src/jungle/endgameBasics.json';
import killingMethods from '../ui/learn/src/jungle/killingMethods.json';
import frames from '../ui/learn/src/jungle/positions.json';
import tactics from '../ui/learn/src/jungle/tactics.json';
import previewSection from './fixtures/jungleCoursePreview.cjs';

const board = (page: Page) => page.locator('#learn-app [data-board-definition="jungle"]');
const projections: Record<string, { fen: string; legalMoves: string[] }[]> = frames;
const publicStages = [
  ...course.map(stage => ({ ...stage, comingSoon: false })),
  ...killingMethods.stages.map(stage => ({ ...stage, comingSoon: killingMethods.comingSoon })),
  tactics,
  ...endgameBasics.map(stage => ({ ...stage, comingSoon: false })),
  ...bookOpenings.map(stage => ({ ...stage, comingSoon: false })),
]
  .map((stage, index) => ({ ...stage, stageId: index + 1 }))
  .filter(stage => !stage.comingSoon);
const levels = publicStages.flatMap(stage =>
  stage.levels.map((level, index) => ({ stage, stageId: stage.stageId, level, index })),
);

async function selectSquare(page: Page, square: string, flipped = false) {
  await expect(board(page)).toHaveClass(/board-assets-ready/);
  const surface = board(page).locator('cg-board');
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  await expect(async () => {
    const bounds = await surface.boundingBox();
    if (!bounds?.width || !bounds.height) throw new Error('Waiting for the Jungle board to finish mounting');
    await surface.click({
      position: {
        x: (((flipped ? 6 - file : file) + 0.5) * bounds.width) / 7,
        y: (((flipped ? rank - 1 : 9 - rank) + 0.5) * bounds.height) / 9,
      },
    });
  }).toPass({ timeout: 10_000 });
}

async function playMoveOnBoard(page: Page, uci: string, flipped = false) {
  await selectSquare(page, uci.slice(0, 2), flipped);
  await selectSquare(page, uci.slice(2, 4), flipped);
}

type Exercise = {
  id: string;
  orientation: string;
  actions: { kind: string; answer: string | number; hint?: string }[];
};

async function completeLevel(page: Page, level: Exercise) {
  await expect(board(page)).toHaveClass(/board-assets-ready/, { timeout: 15_000 });
  const flipped = level.orientation === 'black';
  let ply = 0;
  await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][ply].fen);
  for (const action of level.actions) {
    if (action.kind === 'choice') {
      await page.locator('.lesson-choices .lesson-choice').nth(Number(action.answer)).click();
    } else if (action.kind === 'square') {
      await selectSquare(page, String(action.answer), flipped);
    } else {
      await expect(board(page).locator('svg .apple')).toHaveCount(action.hint ? 0 : 1);
      await playMoveOnBoard(page, String(action.answer), flipped);
      ply++;
    }
    await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][ply].fen);
    await expect(page.locator('.learn__table .result.failed')).toHaveCount(0);
  }
  await expect(page.locator('.learn__table .result.completed')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.locator('.learn.starting .learn__screen'), async () => {
    await page.locator('.learn.starting .learn__screen button').click();
  });
  await page.addLocatorHandler(page.locator('.learn__screen .stars'), async () => {
    await page.locator('.learn__screen .buttons button').first().click();
  });
});

for (const courseUrl of ['/learn', '/learn/jungle']) {
  test(`the first lesson at ${courseUrl} paints a full-width board on a narrow phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(courseUrl);
    await page.locator('#learn-app a.stage').first().click();

    const surface = page.locator('#learn-app .board-assets-ready cg-board');
    await expect(surface).toBeInViewport();
    const bounds = (await surface.boundingBox())!;
    const boardFrame = (await page.locator('#learn-app .main-board').boundingBox())!;
    expect(boardFrame.width).toBeGreaterThan(350);
    expect(bounds.width).toBeGreaterThan(320);
    expect(bounds.height).toBeGreaterThan(350);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  });
}

test('the variants catalogue links directly to the shared Jungle Chess course map', async ({ page }) => {
  await page.goto('/variants');
  const jungleCard = page.locator('[data-catalogue-variant="jungle"]');
  await jungleCard.locator('.variant-catalogue__details-toggle').click();
  const learnButton = jungleCard.locator('.variant-catalogue__details a.button', {
    hasText: 'Learn this variant',
  });
  await expect(learnButton).toHaveAttribute('href', '/learn/jungle');
  await learnButton.click();

  await expect(page).toHaveURL(/\/learn\/jungle$/);
  await expect(page.locator('#learn-app .learn.learn--map')).toBeVisible();
  await expect(page.locator('.learn__side-home h1')).toHaveText('Fundamentals of Jungle Chess');
  await expect(page.locator('.learn-stages #book-openings')).toBeVisible();
  await expect(page.locator('.learn-stages section.categ')).toHaveCount(8);
  await expect(page.locator('.learn-stages .stage:not(.coming-soon)')).toHaveCount(publicStages.length);
  await expect(page.locator('.learn-stages .stage.coming-soon')).toHaveCount(
    4 + (killingMethods.comingSoon ? killingMethods.stages.length : 0),
  );

  await page.locator('.learn-stages .stage:not(.coming-soon)').first().click();
  await expect(page).toHaveURL(/#\/1$/);
  await expect(page.locator('#learn-app .learn.learn--run')).toBeVisible();
  await expect(board(page)).toHaveClass(/board-assets-ready/);
  await expect(board(page).locator('svg .apple')).toHaveCount(1);
});

test('the board grades attempts from either seat with gold-star hints and supports replay', async ({
  page,
}) => {
  await page.goto('/learn/jungle#/board/1');
  await expect(board(page)).toHaveClass(/board-assets-ready/);
  await expect(board(page).locator('svg .apple')).toHaveCount(1);

  const ranks = page.locator('.learn-tool--ranks .learn-tool__ranks');
  await expect(ranks).toBeVisible();
  await expect(ranks.locator('li')).toHaveCount(8);
  await page.locator('.learn-tool--ranks summary').click();

  await selectSquare(page, 'g3');
  await expect(ranks).toBeHidden();

  await selectSquare(page, 'f4');
  await expect(page.locator('.learn__table .result.failed')).toBeVisible();
  await expect(board(page)).toHaveAttribute('data-fen', projections.start[0].fen);

  await page.locator('.result.failed button').click({ force: true });
  await playMoveOnBoard(page, 'g3g4');
  await expect(board(page)).toHaveAttribute('data-fen', projections.start[1].fen);
  await expect(page.locator('.learn__table .result.completed')).toBeVisible();

  await page.locator('nav.progress a.active').click();
  await expect(board(page)).toHaveAttribute('data-fen', projections.start[0].fen);

  await page.goto('/learn/jungle#/1');
  await expect(board(page)).toHaveClass(/orientation-black/);
  await selectSquare(page, 'd9', true);
  await selectSquare(page, 'd1', true);
  await expect(page.locator('.learn__table .result.completed')).toBeVisible();

  await page.goto('/learn/jungle#/movement/2');
  await expect(ranks).toBeVisible();
});

test('practice lets learners request a clue and then a board answer without carrying help into the next step', async ({
  page,
}) => {
  await page.goto('/learn/jungle#/tactics/3');
  await expect(board(page)).toHaveClass(/board-assets-ready/);
  const practice = page.locator('.lesson-practice');
  await expect(practice.locator('.lesson-hint')).toHaveCount(0);
  await expect(board(page).locator('svg .apple')).toHaveCount(0);
  await practice.getByRole('button', { name: 'Give me a hint', exact: true }).click();
  await expect(practice.locator('.lesson-hint')).toContainText('clears rank 6');
  await practice.getByRole('button', { name: 'Show the answer on the board', exact: true }).click();
  await selectSquare(page, 'f7');
  await expect(practice.getByRole('button', { name: 'Give me a hint', exact: true })).toBeVisible();
  await expect(practice.locator('.lesson-hint')).toHaveCount(0);
  await expect(board(page).locator('svg .apple')).toHaveCount(0);
  await practice.getByRole('button', { name: 'Give me a hint', exact: true }).click();
  await practice.getByRole('button', { name: 'Show the answer on the board', exact: true }).click();
  await expect(board(page).locator('svg .apple')).toHaveCount(1);
  await playMoveOnBoard(page, 'f6f7');
  await expect(board(page).locator('svg .apple')).toHaveCount(0);
  await selectSquare(page, 'e7');
  await selectSquare(page, 'g6');
  await expect(page.locator('.result.completed')).toBeVisible();
  await page.reload();
  await expect(practice.locator('.lesson-hint')).toHaveCount(0);
  await expect(practice.getByRole('button', { name: 'Give me a hint', exact: true })).toBeVisible();
});

test('practice help is localized and readable across themes and screen sizes', async ({ page }) => {
  test.setTimeout(120_000);
  const output = process.env.JUNGLE_PEDAGOGY_SCREENSHOTS;
  if (output) await mkdir(output, { recursive: true });
  for (const [locale, hint, answer] of [
    ['', 'Give me a hint', 'Show the answer on the board'],
    ['/zh', '给我一点提示', '在棋盘上显示答案'],
    ['/vi', 'Cho tôi gợi ý', 'Hiện đáp án trên bàn cờ'],
  ]) {
    for (const width of [390, 820, 1280]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      for (const theme of ['light', 'dark']) {
        await page.goto(`${locale}/learn/jungle?uiTheme=${theme}#/tactics/3`);
        await expect(board(page)).toHaveClass(/board-assets-ready/);
        const practice = page.locator('.lesson-practice');
        await practice.getByRole('button', { name: hint, exact: true }).click();
        await expect(practice.getByRole('button', { name: answer, exact: true })).toBeVisible();
        await expect(practice.locator('.lesson-hint')).not.toHaveText('undefined');
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (output)
          await page.screenshot({
            path: join(output, `practice-${locale.slice(1) || 'en'}-${width}-${theme}.png`),
            fullPage: true,
            animations: 'disabled',
          });
      }
    }
    // Multiple-choice practice offers a clue, without a misleading board-answer control.
    await page.goto(`${locale}/learn/jungle#/endgame-defense/2`);
    const practice = page.locator('.lesson-practice');
    await expect(page.locator('.lesson-choice')).toHaveCount(3);
    await practice.getByRole('button', { name: hint, exact: true }).click();
    await expect(practice.getByRole('button', { name: answer, exact: true })).toHaveCount(0);
  }
});

test('all released exercises complete through the shared course interface and reach 100% progress', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto('/learn/jungle#/1/1');

  for (const { stageId, level, index } of levels) {
    await expect(page).toHaveURL(new RegExp(`#/${stageId}(?:/${index + 1})?$`));
    await completeLevel(page, level);
    await page.locator('.learn__table .result.completed > button').first().click({ force: true });
  }

  await expect(page.locator('#learn-app .learn.learn--map')).toBeVisible();
  await expect(page.locator('.learn__side-home .progress .text')).toContainText('100%');
  await expect(page.locator('.learn-stages .stage.done')).toHaveCount(publicStages.length);
});

test('Basic Killing Methods grades den entries and resumes the next unsolved lesson after reload', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await previewSection(page, 'killingMethods');
  await page.goto('/learn/jungle');
  const chapter = page.locator('#results-notation + #basic-killing-methods');
  await expect(chapter.locator('h2')).toHaveText('2 · Basic Killing Methods');
  await expect(chapter.locator('a.stage')).toHaveCount(3);
  const firstHref = await chapter.locator('a.stage').first().getAttribute('href');
  await chapter.locator('a.stage').first().click();
  for (const stage of killingMethods.stages) {
    for (const [index, level] of stage.levels.entries()) {
      await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][0].fen);
      if (level.id === 'oneStep') {
        await playMoveOnBoard(page, 'c9b9');
        await expect(page.locator('.result.failed .result-detail')).toHaveText(/from c9 into the den/);
        await expect(board(page)).toHaveAttribute('data-fen', projections.oneStep[0].fen);
        await page.locator('.result.failed button').click({ force: true });
      }
      if (level.id === 'tournament') {
        await selectSquare(page, 'e8');
        await page.locator('.lesson-choice').filter({ hasText: 'Only e9' }).click();
        await expect(page.locator('.result.failed .result-detail')).toContainText('other entrance');
        await page.locator('.result.failed button').click({ force: true });
        await selectSquare(page, 'e8');
        await page.locator('.lesson-choice').filter({ hasText: 'Both e9 and d8' }).click();
        await expect(page.locator('.result.completed .result-detail')).toContainText('Taking the wolf on d8');
      } else {
        await completeLevel(page, level);
        await expect(page.locator('.result.completed .result-detail')).toHaveText(/\S/);
      }
      await page.locator('.result.completed > button').first().click({ force: true });
      if (stage === killingMethods.stages[0] && index === 0) {
        await page.goto(firstHref!);
        await page.reload();
        await expect(board(page)).toHaveAttribute('data-fen', projections.openApproach[0].fen);
      }
    }
  }
  await page.goto('/learn/jungle');
  await page.reload();
  await expect(chapter.locator('.stage.done')).toHaveCount(3);
  const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('learn.jungle.progress')!));
  for (const stage of killingMethods.stages)
    expect(progress.stages['jungle:' + stage.id].scores).toEqual(stage.levels.map(() => 100));
});

async function signInLearner(page: Page, browserName: string) {
  const prefix = process.env.JUNGLE_DEN_ACCOUNT_PREFIX;
  const password = process.env.JUNGLE_DEN_ACCOUNT_PASSWORD;
  if (!prefix || !password) return test.skip(true, 'Requires fresh local course-test accounts');
  await page.goto('/login?method=password');
  await page.locator('input[name="username"]').fill(prefix + browserName.slice(0, 2));
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form[action="/login"] button[type="submit"]').click();
  await page.waitForURL(url => url.pathname === '/');
}

test('a signed-in learner keeps progress in each Basic Killing Methods stage', async ({
  page,
  browserName,
}) => {
  await signInLearner(page, browserName);
  await previewSection(page, 'killingMethods');
  for (const stage of killingMethods.stages) {
    const [first, second] = stage.levels;
    await page.goto('/learn/jungle#/' + stage.id + '/1');
    const saving = page.waitForResponse(
      r => r.url().endsWith('/learn/score') && r.request().method() === 'POST',
    );
    await completeLevel(page, first);
    const saved = await saving;
    expect(saved.ok()).toBeTruthy();
    expect(saved.request().postData()).toContain('jungle:' + stage.id);
    await page.goto('/learn/jungle#/' + stage.id);
    await page.reload();
    await expect(board(page)).toHaveAttribute('data-fen', projections[second.id][0].fen);
  }
  expect(await page.evaluate(() => localStorage.getItem('learn.jungle.progress'))).toBeNull();
});

test('the tournament problem fits the shared board at three widths in both themes', async ({ page }) => {
  test.setTimeout(120_000);
  await previewSection(page, 'killingMethods');
  const output = process.env.JUNGLE_DEN_SCREENSHOTS;
  if (output) await mkdir(output, { recursive: true });
  for (const [width, height] of [
    [390, 844],
    [820, 1024],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark']) {
      await page.goto(`/learn/jungle?uiTheme=${theme}#/remove-guard/3`);
      await expect(board(page)).toHaveClass(/board-assets-ready/, { timeout: 15_000 });
      await expect(page.locator('.goal')).toContainText('On move 25 Black moved the elephant from d7 to e7.');
      await selectSquare(page, 'e8');
      await expect(page.getByRole('button', { name: 'Both e9 and d8' })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (output) {
        await page.screenshot({
          path: join(output, `tournament-${width}-${theme}.png`),
          fullPage: true,
          animations: 'disabled',
        });
        if (width === 1280) {
          await page.goto(`/learn/jungle?uiTheme=${theme}`);
          const chapter = page.locator('#basic-killing-methods');
          await expect(chapter.locator('a.stage')).toHaveCount(3);
          await chapter.screenshot({ path: join(output, `section-${theme}.png`), animations: 'disabled' });
        }
      }
    }
  }
});

test('the tournament question includes both routes in the Chinese and Vietnamese lessons', async ({
  page,
}) => {
  await previewSection(page, 'killingMethods');
  for (const [locale, heading, both] of [
    ['zh', '实战中的两条入穴路线', 'e9 和 d8 都行'],
    ['vi', 'Hai đường vào hang trong một ván đấu giải', 'Cả e9 lẫn d8'],
  ]) {
    await page.goto('/' + locale + '/learn/jungle#/remove-guard/3');
    await expect(page.locator('.goal h3')).toHaveText(heading);
    await selectSquare(page, 'e8');
    await page.getByRole('button', { name: both, exact: true }).click();
    await expect(page.locator('.result.completed .result-detail')).toContainText('d8');
  }
});

test('Basic Tactics grades each exercise and resumes from saved progress', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/learn/jungle');
  const chapter = page.locator('#basic-killing-methods + #basic-tactics');
  await expect(chapter.getByRole('heading', { name: '3 · Basic Tactics' })).toBeVisible();
  const stage = chapter
    .locator('.stage')
    .filter({ has: page.getByRole('heading', { name: 'Threats and replies', exact: true }) });
  await stage.click();
  const sectionUrl = page.url();
  await expect(page.locator('.goal h3')).toHaveText('One move, two attackers');
  for (const [index, level] of tactics.levels.entries()) {
    await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][0].fen);
    if (index === 0) {
      const first = level.actions[0];
      if (first.kind === 'choice') {
        await page
          .locator('.lesson-choice')
          .nth(Number(first.answer) === 0 ? 1 : 0)
          .click();
      } else if (first.kind === 'square') {
        await selectSquare(page, first.answer === 'a1' ? 'a2' : 'a1', level.orientation === 'black');
      } else {
        const wrong = projections[level.id][0].legalMoves.find(move => move !== first.answer)!;
        await playMoveOnBoard(page, wrong, level.orientation === 'black');
      }
      await expect(page.locator('.result.failed .result-detail')).toHaveText(
        await page.evaluate(key => String(i18n.jungleLearn[key as keyof I18n['jungleLearn']]), level.mistake),
      );
      await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][0].fen);
      await page.locator('.result.failed button').click({ force: true });
    }
    await completeLevel(page, level);
    const feedback = await page.evaluate(
      key => String(i18n.jungleLearn[key as keyof I18n['jungleLearn']]),
      level.success,
    );
    expect(feedback).not.toBe('undefined');
    await expect(page.locator('.result.completed .result-detail')).toHaveText(feedback);
    await page.locator('.result.completed > button').first().click({ force: true });
    if (index === 0) {
      // Re-enter from the stage card URL with no level number, in a fresh document.
      await page.goto(sectionUrl);
      await page.reload();
      await expect(board(page)).toHaveAttribute('data-fen', projections[tactics.levels[1].id][0].fen);
    }
  }
  await page.goto('/learn/jungle');
  await page.reload();
  await expect(stage).toHaveClass(/done/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('learn.jungle.progress')!));
  expect(saved.stages['jungle:tactics'].scores).toEqual(tactics.levels.map(() => 100));
});

test('Basic Tactics saves all twenty scores to the learner account', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await signInLearner(page, browserName);
  await page.goto('/learn/jungle');
  const stage = page.locator('#basic-tactics a.stage');
  await stage.click();
  const stageUrl = page.url();
  for (const [index, level] of tactics.levels.entries()) {
    const saving = page.waitForResponse(
      r => r.url().endsWith('/learn/score') && r.request().method() === 'POST',
    );
    await completeLevel(page, level);
    const saved = await saving;
    expect(saved.ok()).toBeTruthy();
    expect(saved.request().postData()).toContain('jungle:tactics');
    await page.locator('.result.completed > button').first().click({ force: true });
    if (index === 9) {
      await page.goto(stageUrl);
      await page.reload();
      await expect(board(page)).toHaveAttribute('data-fen', projections[tactics.levels[index + 1].id][0].fen);
    }
  }
  await page.goto('/learn/jungle');
  await page.reload();
  await expect(stage).toHaveClass(/done/);
  expect(await page.evaluate(() => localStorage.getItem('learn.jungle.progress'))).toBeNull();
});

test('Basic Tactics fits the shared board and feedback at phone, tablet and desktop widths', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const output = process.env.JUNGLE_TACTICS_SCREENSHOTS;
  if (output) await mkdir(output, { recursive: true });
  for (const [width, height] of [
    [390, 844],
    [820, 1024],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark']) {
      await page.goto(`/learn/jungle?uiTheme=${theme}#/tactics/1`);
      await expect(board(page)).toHaveClass(/board-assets-ready/, { timeout: 15_000 });
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.locator('.goal h3')).toBeVisible();
      if (output)
        await page.screenshot({
          path: join(output, `${width}-${theme}.png`),
          fullPage: true,
          animations: 'disabled',
        });
    }
  }
});

test('Basic Tactics loads the Chinese and Vietnamese course catalogs', async ({ page }) => {
  for (const [lang, stageTitle, lessonTitle] of [
    ['zh', '威胁与应招', '一步出动两子'],
    ['vi', 'Nước đe dọa và nước đáp', 'Một nước, hai quân tấn công'],
  ]) {
    await page.goto(`/${lang}/learn/jungle#/tactics/1`);
    await expect(page.locator('.learn__table h2')).toHaveText(stageTitle);
    await expect(page.locator('.goal h3')).toHaveText(lessonTitle);
    await expect(board(page)).toHaveAttribute('data-fen', projections.riverGain[0].fen);
  }
});

test('Endgame Basics grades every exercise and remembers the next lesson in each stage', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/learn/jungle');
  const section = page.locator('#basic-tactics + #endgame-basics');
  await expect(section.locator('h2')).toHaveText('4 · Endgame Basics');
  for (const [stageIndex, stage] of endgameBasics.entries()) {
    await section.locator('a.stage').nth(stageIndex).click();
    const stageUrl = page.url();
    for (const [index, level] of stage.levels.entries()) {
      await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][0].fen);
      const step = level.actions[0];
      if (step.kind === 'choice') {
        await page
          .locator('.lesson-choice')
          .nth(Number(step.answer) === 0 ? 1 : 0)
          .click();
      } else if (step.kind === 'square') {
        await selectSquare(page, step.answer === 'a1' ? 'a2' : 'a1', level.orientation === 'black');
      } else {
        const other = projections[level.id][0].legalMoves.find(move => move !== step.answer)!;
        await playMoveOnBoard(page, other, level.orientation === 'black');
      }
      const mistake = ('mistake' in step && step.mistake) || level.mistake;
      await expect(page.locator('.result.failed .result-detail')).toHaveText(
        await page.evaluate(key => String(i18n.jungleLearn[key as keyof I18n['jungleLearn']]), mistake),
      );
      await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][0].fen);
      await page.locator('.result.failed button').click({ force: true });
      await completeLevel(page, level);
      await expect(page.locator('.result.completed .result-detail')).toHaveText(
        await page.evaluate(key => String(i18n.jungleLearn[key as keyof I18n['jungleLearn']]), level.success),
      );
      await page.locator('.result.completed > button').first().click({ force: true });
      if (index === 0) {
        await page.goto(stageUrl);
        await page.reload();
        await expect(board(page)).toHaveAttribute('data-fen', projections[stage.levels[1].id][0].fen);
      }
    }
    await page.goto('/learn/jungle');
    await page.reload();
    await expect(section.locator('a.stage').nth(stageIndex)).toHaveClass(/done/);
  }
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('learn.jungle.progress')!));
  for (const stage of endgameBasics)
    expect(saved.stages['jungle:' + stage.id].scores).toEqual(stage.levels.map(() => 100));
});

test('Endgame Basics saves and reloads each stage on the learner account', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await signInLearner(page, browserName);
  for (const stage of endgameBasics) {
    await page.goto('/learn/jungle#/' + stage.id);
    for (const level of stage.levels) {
      const saving = page.waitForResponse(
        r => r.url().endsWith('/learn/score') && r.request().method() === 'POST',
      );
      await completeLevel(page, level);
      const saved = await saving;
      expect(saved.ok()).toBeTruthy();
      expect(saved.request().postData()).toContain('jungle:' + stage.id);
      await page.locator('.result.completed > button').first().click({ force: true });
      if (level === stage.levels[0]) {
        await page.goto('/learn/jungle#/' + stage.id);
        await page.reload();
        await expect(board(page)).toHaveAttribute('data-fen', projections[stage.levels[1].id][0].fen);
      }
    }
  }
  await page.goto('/learn/jungle');
  await page.reload();
  await expect(page.locator('#endgame-basics .stage.done')).toHaveCount(endgameBasics.length);
  expect(await page.evaluate(() => localStorage.getItem('learn.jungle.progress'))).toBeNull();
});

test('Endgame Basics fits the shared course board in both themes', async ({ page }) => {
  test.setTimeout(120_000);
  const output = process.env.JUNGLE_ENDGAME_SCREENSHOTS;
  if (output) await mkdir(output, { recursive: true });
  for (const [width, height] of [
    [390, 844],
    [820, 1024],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark']) {
      await page.goto('/learn/jungle?uiTheme=' + theme + '#/endgame-defense/1');
      await expect(page.locator('body')).toHaveAttribute('data-ui-theme', theme);
      await expect(board(page)).toHaveClass(/board-assets-ready/, { timeout: 15_000 });
      await expect(page.locator('.goal')).toContainText('The cat cannot fight the stronger dog head-on.');
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (output) {
        await page.screenshot({
          path: join(output, width + '-' + theme + '.png'),
          fullPage: true,
          animations: 'disabled',
        });
        if (width === 1280) {
          await page.goto('/learn/jungle?uiTheme=' + theme);
          await page.locator('#endgame-basics').screenshot({
            path: join(output, 'section-' + theme + '.png'),
            animations: 'disabled',
          });
        }
      }
    }
  }
});

test('the Chinese and Vietnamese endgames teach the dog moving first on the same board', async ({ page }) => {
  const stage = endgameBasics.find(item => item.id === 'endgame-defense')!;
  const index = stage.levels.findIndex(level => level.id === 'endDogFirst');
  for (const [lang, chapter, heading] of [
    ['zh', '4 · 残局基础', '先走一步，狗能争到什么？'],
    ['vi', '4 · Tàn cuộc cơ bản', 'Đi trước một lượt giúp chó thế nào?'],
  ]) {
    await page.goto('/' + lang + '/learn/jungle');
    await expect(page.locator('#endgame-basics h2')).toHaveText(chapter);
    await page.goto('/' + lang + '/learn/jungle#/' + stage.id + '/' + (index + 1));
    await expect(page.locator('.goal h3')).toHaveText(heading);
    await completeLevel(page, stage.levels[index]);
    await expect(page.locator('.result.completed .result-detail')).toContainText('e7');
  }
});

test('the rat blocks the same lion jump until it moves aside', async ({ page }) => {
  const blocked = levels.find(entry => entry.level.id === 'friendlyBlock')!;
  await page.goto(`/learn/jungle#/${blocked.stage.id}/${blocked.index + 1}`);
  await expect(board(page)).toHaveClass(/board-assets-ready/);
  await playMoveOnBoard(page, 'a4d4');
  await expect(page.locator('.learn__table .result.failed')).toBeVisible();
  await expect(board(page)).toHaveAttribute('data-fen', projections.friendlyBlock[0].fen);

  await page.locator('.result.failed button').click({ force: true });
  await playMoveOnBoard(page, 'b4b5');
  await expect(page.locator('.learn__table .result.completed')).toBeVisible();
  await page.locator('.learn__table .result.completed > button').first().click({ force: true });

  await expect(board(page)).toHaveAttribute('data-fen', projections.clearJump[0].fen);
  await expect(board(page)).toHaveClass(/board-assets-ready/);
  await playMoveOnBoard(page, 'a4d4');
  await expect(board(page)).toHaveAttribute('data-fen', projections.clearJump[1].fen);
  await expect(page.locator('.learn__table .result.completed')).toBeVisible();
});

test('legal drags and clicks advance once on both course boards', async ({ page }) => {
  for (const lesson of [
    { url: '/learn/jungle#/book-edge-rat/5', files: 7, ranks: 9, moves: ['c3d3', 'a6a5'] },
    { url: '/learn#/general/1', files: 9, ranks: 10, moves: ['e3d3', 'd3d2'] },
  ]) {
    await page.goto(lesson.url);
    const ground = page.locator('#learn-app [data-course-board] [role="application"]');
    await expect(ground).toHaveClass(/board-assets-ready/, { timeout: 15_000 });
    const bounds = (await ground.locator('cg-board').boundingBox())!;
    const xy = (key: string): [number, number] => [
      bounds.x + ((key.charCodeAt(0) - 97 + 0.5) * bounds.width) / lesson.files,
      bounds.y + ((lesson.ranks - Number(key.slice(1)) + 0.5) * bounds.height) / lesson.ranks,
    ];
    for (const [index, move] of lesson.moves.entries()) {
      const before = await ground.getAttribute('data-fen');
      const from = xy(move.slice(0, 2));
      const to = xy(move.slice(2));
      if (index === 0) {
        await page.mouse.move(...from);
        await page.mouse.down();
        await page.mouse.move(...to, { steps: 6 });
        await page.mouse.up();
      } else {
        await page.mouse.click(...from);
        await page.mouse.click(...to);
      }
      await expect(ground).not.toHaveAttribute('data-fen', before!);
      await page.evaluate(
        () =>
          new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
      );
      await expect(page.locator('.learn__table .result.failed')).toHaveCount(0);
    }
  }
});

for (const account of [false, true]) {
  test(`Book Openings grades both seats and restores ${account ? 'account' : 'guest'} progress`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(180_000);
    if (account) await signInLearner(page, browserName);
    await page.goto('/learn/jungle');
    const chapter = page.locator('#book-openings');
    await expect(chapter.locator('h2')).toHaveText(/5\s*·\s*Book Openings/);
    await expect(chapter.locator('a.stage')).toHaveCount(bookOpenings.length);
    const seats = new Set<string>();
    for (const [stageIndex, stage] of bookOpenings.entries()) {
      const card = chapter.locator('a.stage').nth(stageIndex);
      const stageUrl = await card.getAttribute('href');
      await card.click();
      for (const [index, level] of stage.levels.entries()) {
        seats.add(level.orientation);
        const flipped = level.orientation === 'black';
        await expect(board(page)).toHaveClass(flipped ? /orientation-black/ : /orientation-white/);
        await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][0].fen);
        if (index === 0 && !account) {
          const first = level.actions[0];
          if (first.kind === 'choice') {
            await page
              .locator('.lesson-choice')
              .nth(first.answer === 0 ? 1 : 0)
              .click();
          } else if (first.kind === 'square') {
            await selectSquare(page, first.answer === 'a1' ? 'a2' : 'a1', flipped);
          } else {
            const wrong = projections[level.id][0].legalMoves.find(move => move !== first.answer)!;
            await playMoveOnBoard(page, wrong, flipped);
          }
          await expect(page.locator('.result.failed .result-detail')).toHaveText(
            await page.evaluate(
              key => String(i18n.jungleLearn[key as keyof I18n['jungleLearn']]),
              ('mistake' in first && typeof first.mistake === 'string' && first.mistake) || level.mistake,
            ),
          );
          await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][0].fen);
          await page.locator('.result.failed button').click({ force: true });
        }
        const saving = account
          ? page.waitForResponse(r => r.url().endsWith('/learn/score') && r.request().method() === 'POST')
          : undefined;
        await completeLevel(page, level);
        if (saving) {
          const response = await saving;
          expect(response.ok()).toBeTruthy();
          const request = response.request();
          const posted = await new Response(request.postData(), { headers: request.headers() }).formData();
          expect(posted.get('stage')).toBe('jungle:' + stage.id);
          expect(posted.get('level')).toBe(String(index + 1));
        }
        await expect(page.locator('.result.completed .result-detail')).toHaveText(
          await page.evaluate(
            key => String(i18n.jungleLearn[key as keyof I18n['jungleLearn']]),
            level.success,
          ),
        );
        await page.locator('.result.completed > button').first().click({ force: true });
        if (!index && stage.levels.length > 1) {
          await page.goto(stageUrl!);
          await page.reload();
          await expect(board(page)).toHaveAttribute('data-fen', projections[stage.levels[1].id][0].fen);
        }
      }
      await page.goto('/learn/jungle');
      await page.reload();
      await expect(card).toHaveClass(/done/);
    }
    expect([...seats].sort()).toEqual(['black', 'red']);
    const saved = await page.evaluate(() => localStorage.getItem('learn.jungle.progress'));
    if (account) expect(saved).toBeNull();
    else {
      const progress = JSON.parse(saved!);
      for (const stage of bookOpenings)
        expect(progress.stages['jungle:' + stage.id].scores).toEqual(stage.levels.map(() => 100));
    }
  });
}

test('a returning Jungle learner keeps the four original scores and resumes each new opening lesson', async ({
  page,
}) => {
  await page.goto('/learn/jungle');
  const prior = [100, 85, 70, 100];
  await page.evaluate(
    ({ keys, prior }) => {
      const stages = Object.fromEntries(keys.map(key => [key, { scores: prior }]));
      localStorage.setItem('learn.jungle.progress', JSON.stringify({ stages }));
    },
    { keys: bookOpenings.map(stage => 'jungle:' + stage.id), prior },
  );
  for (const [index, stage] of bookOpenings.entries()) {
    await page.goto('/learn/jungle');
    await page.reload();
    await page.locator('#book-openings a.stage').nth(index).click();
    const added = stage.levels[4];
    await expect(board(page)).toHaveAttribute('data-fen', projections[added.id][0].fen);
    await expect(page.locator('nav.progress a.done')).toHaveCount(4);
    await completeLevel(page, added);
    const scores = await page.evaluate(
      key => JSON.parse(localStorage.getItem('learn.jungle.progress')!).stages[key].scores,
      'jungle:' + stage.id,
    );
    expect(scores).toEqual([...prior, 100]);
  }
});

test('Book Openings uses the three course translations and fits the shared board', async ({ page }) => {
  test.setTimeout(120_000);
  const output = process.env.JUNGLE_BOOK_SCREENSHOTS;
  if (output) await mkdir(output, { recursive: true });
  const stage = bookOpenings[0];
  for (const [locale, title, introduction, escape, counter] of [
    [
      '',
      'A lion follows the rat',
      'heads toward the square the elephant leaves',
      'Give the elephant an exit',
      'Answer the lion with the rat',
    ],
    ['/zh', '狮跟着鼠出动', '朝着象让出的格子前进', '给象留一条退路', '用鼠应对出狮'],
    [
      '/vi',
      'Sư tử theo chân chuột',
      'tiến về phía ô voi bỏ lại',
      'Mở đường lui cho voi',
      'Đáp nước ra sư tử bằng chuột',
    ],
  ]) {
    await page.goto(`${locale}/learn/jungle#/${stage.id}/1`);
    await expect(page.locator('.goal h3')).toHaveText(title);
    await expect(page.locator('.goal')).toContainText(introduction);
    await completeLevel(page, stage.levels[0]);
    await expect(page.locator('.result.completed .result-detail')).toHaveText(/g5.*a1.*a2/);
    await page.goto(`${locale}/learn/jungle#/${bookOpenings[1].id}/1`);
    await completeLevel(page, bookOpenings[1].levels[0]);
    await expect(page.locator('.result.completed .result-detail')).toHaveText(/a3.*b3/);
    for (const [i, name] of [escape, counter].entries()) {
      await page.goto(`${locale}/learn/jungle#/${bookOpenings[i].id}/5`);
      await expect(page.locator('.goal h3')).toHaveText(name);
      await completeLevel(page, bookOpenings[i].levels[4]);
    }
  }
  for (const [width, height] of [
    [390, 844],
    [820, 1024],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark']) {
      await page.goto(`/learn/jungle?uiTheme=${theme}#/${stage.id}/1`);
      await expect(board(page)).toHaveClass(/board-assets-ready/);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.locator('.goal h3')).toBeVisible();
      if (output) {
        await page.screenshot({
          path: join(output, `lesson-${width}-${theme}.png`),
          fullPage: true,
          animations: 'disabled',
        });
        if (width === 1280) {
          for (const opening of bookOpenings) {
            const level = opening.levels[4];
            await page.goto(`/learn/jungle?uiTheme=${theme}#/${opening.id}/5`);
            await expect(board(page)).toHaveClass(/board-assets-ready/);
            const plies = level.orientation === 'red' ? 4 : 1;
            for (const action of level.actions.slice(0, plies))
              await playMoveOnBoard(page, String(action.answer), level.orientation === 'black');
            await expect(board(page)).toHaveAttribute('data-fen', projections[level.id][plies].fen);
            await expect(page.locator('.learn__table .result.failed')).toHaveCount(0);
            await expect(
              board(page).locator('.xiangqi-motion-piece, .jungle-motion, piece.anim'),
            ).toHaveCount(0);
            await page.screenshot({
              path: join(output, `${level.id}-${theme}.png`),
              fullPage: true,
              animations: 'disabled',
            });
          }
          await page.goto(`/learn/jungle?uiTheme=${theme}`);
          await page
            .locator('#book-openings')
            .screenshot({ path: join(output, `section-${theme}.png`), animations: 'disabled' });
        }
      }
    }
  }
});

test('original stage screens, stars, retry and learning sounds follow the learner through a stage', async ({
  page,
}) => {
  await page.removeLocatorHandler(page.locator('.learn.starting .learn__screen'));
  await page.removeLocatorHandler(page.locator('.learn__screen .stars'));
  await page.goto('/learn/jungle');
  await expect(page.locator('.learn-stages a.stage').first()).toBeVisible();
  await page.evaluate(() => {
    const sound = site.sound;
    const play = sound.play.bind(sound);
    (window as any).courseSounds = [];
    sound.play = ((name: string, ...args: unknown[]) => {
      (window as any).courseSounds.push(name);
      return (play as any)(name, ...args);
    }) as typeof sound.play;
  });
  await page.locator('.learn-stages a.stage').first().click();
  await expect(page.locator('.learn__screen h1')).toContainText('Read the board');
  await expect(page.getByRole('dialog').getByRole('button').first()).toBeFocused();
  await expect.poll(() => page.evaluate(() => (window as any).courseSounds)).toContain('learnStageStart');
  await page.locator('.learn__screen button').click();
  await playMoveOnBoard(page, 'g3f3');
  await expect(page.locator('.result.failed')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).courseSounds)).toContain('learnFailure');
  await page.locator('.result.failed button').click({ force: true });
  const firstStage = course[0];
  for (const level of firstStage.levels) {
    await completeLevel(page, level);
    await expect(page.locator('.result.completed .stars icon')).toHaveCount(3);
    await page.locator('.result.completed > button').click({ force: true });
  }
  await expect(page.locator('.learn__screen .stars .star')).toHaveCount(3);
  await expect(page.locator('.learn__screen h1')).toContainText('complete');
  const dialogActions = page.getByRole('dialog').getByRole('button');
  await expect(dialogActions.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialogActions.last()).toBeFocused();
  const captures = process.env.JUNGLE_STAGE_SCREENSHOTS;
  if (captures) {
    await mkdir(captures, { recursive: true });
    await page.screenshot({ path: join(captures, 'L3-complete-stage-focus.png'), animations: 'disabled' });
  }
  const sounds = await page.evaluate(() => (window as any).courseSounds as string[]);
  for (const cue of [
    'learnStageStart',
    'learnLevelStart',
    'learnCapture',
    'learnFailure',
    'learnLevelComplete',
    'learnStageComplete',
  ]) {
    expect(sounds).toContain(cue);
    const response = await page.request.get(
      `/assets/sound/standard/${cue[0].toUpperCase() + cue.slice(1)}.mp3`,
    );
    expect(response.ok()).toBeTruthy();
    expect((await response.body()).length).toBeGreaterThan(1000);
  }
  await page.keyboard.press('Enter');
  await expect(page.locator('.learn-stages .stage.done .ribbon .stars icon')).toHaveCount(3);
});
