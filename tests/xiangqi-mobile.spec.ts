import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 432, height: 900 } });

const toggle = '.xiangqi-engine__switch';
const settings = '.xiangqi-engine__summary .xiangqi-icon-button';
const moreLines = '.xiangqi-engine__more';
const multiPv = 'input[data-setting="multipv"]';

// Suggestions contain only populated rows. Supply enough legal moves to exercise
// both the configured line count and desktop expansion without an external book.
test.beforeEach(async ({ page }) => {
  await page.route('**/api/analysis/book', route =>
    route.fulfill({
      json: {
        sourceUrl: '/analysis',
        moves: [
          { move: 'h3e3', notation: 'C2=5', score: 30, note: '' },
          { move: 'b3e3', notation: 'C8=5', score: 20, note: '' },
          { move: 'h1g3', notation: 'H2+3', score: 10, note: '' },
        ],
      },
    }),
  );
});

const enableEvaluation = async (page: Page) => {
  const label = page.locator(toggle);
  await expect(page.locator('.analyse__board .board-assets-ready')).toBeVisible({ timeout: 15_000 });
  // On a narrow screen the engine panel mounts only when evaluation is on.
  if (!(await label.isVisible())) await page.keyboard.press('l');
  else if (!(await label.locator('input').isChecked())) await label.click();
  await expect(label.locator('input')).toBeChecked();
  await expect(page.locator('.xiangqi-cloud-badge')).toBeVisible();
};

const openAnalysis = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/analysis');
  await enableEvaluation(page);
};

const engineRows = (page: Page) => page.locator('.xiangqi-engine__lines > .pv');

const expectEngineLines = async (page: Page, count: number) => {
  await expect(engineRows(page)).toHaveCount(count);
  await expect(page.locator(multiPv)).toHaveValue(String(count));
};

const setRangeValue = async (page: Page, selector: string, value: number, min: number) => {
  const input = page.locator(selector);
  await input.focus();
  await input.press('Home');
  for (let current = min; current < value; current++) await input.press('ArrowRight');
  await input.dispatchEvent('change');
};

const setMultiPv = async (page: Page, count: number) => {
  await page.locator(settings).click();
  await setRangeValue(page, multiPv, count, 1);
  await expectEngineLines(page, count);
};

test('keeps the board and evaluation controls inside mobile and desktop viewports', async ({ page }) => {
  await page.goto('/analysis');
  await enableEvaluation(page);

  const expectBoardToFit = async () => {
    const gauge = page.locator('.xiangqi-eval');
    if (page.viewportSize()!.width === 1280) await expect(gauge).toBeVisible();
    else await expect(gauge).toHaveCount(0);
    await expect(page.locator('.xiangqi-engine__summary')).toBeVisible();
    const layout = await page.evaluate(() => {
      const board = document.querySelector('.analyse__board')!.getBoundingClientRect();
      const evaluation = document
        .querySelector('.xiangqi-eval, .xiangqi-engine__summary')!
        .getBoundingClientRect();
      return {
        boardLeft: Math.min(board.left, evaluation.left),
        boardRight: Math.max(board.right, evaluation.right),
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      };
    });

    expect(layout.scrollWidth).toBe(layout.clientWidth);
    expect(layout.boardLeft).toBeGreaterThanOrEqual(-0.5);
    expect(layout.boardRight).toBeLessThanOrEqual(layout.clientWidth + 0.5);
  };

  await expectBoardToFit();
  await page.setViewportSize({ width: 432, height: 760 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expectBoardToFit();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expectBoardToFit();
});

test('uses one engine line on fresh mobile analysis', async ({ page }) => {
  await openAnalysis(page, 390);
  await expectEngineLines(page, 1);
});

test('uses one engine line on fresh desktop analysis', async ({ page }) => {
  await openAnalysis(page, 1280);
  await expectEngineLines(page, 1);
});

test('keeps one default line and exposes expansion only on desktop', async ({ page }) => {
  await openAnalysis(page, 799);
  await expect(page.locator(moreLines)).toBeHidden();
  await expectEngineLines(page, 1);

  await page.setViewportSize({ width: 800, height: 900 });
  await expectEngineLines(page, 1);

  await expect(page.locator(moreLines)).toBeVisible();
  await page.locator(moreLines).click();
  await expect(engineRows(page)).toHaveCount(3);
  await page.setViewportSize({ width: 799, height: 900 });
  await expect(page.locator(moreLines)).toBeHidden();
  await expectEngineLines(page, 1);
});

test('keeps the default line count after an unrelated setting change and reload', async ({ page }) => {
  await openAnalysis(page, 800);
  await expectEngineLines(page, 1);

  await page.locator(settings).click();
  await setRangeValue(page, 'input[data-setting="depth"]', 21, 10);
  await page.reload();
  await enableEvaluation(page);
  await expect(page.locator('input[data-setting="depth"]')).toHaveValue('21');
  await expectEngineLines(page, 1);
  await page.setViewportSize({ width: 799, height: 900 });
  await expectEngineLines(page, 1);
  await page.setViewportSize({ width: 800, height: 900 });
  await expectEngineLines(page, 1);
});

test('keeps an explicit mobile preference across desktop, mobile, and reload', async ({ page }) => {
  await openAnalysis(page, 390);
  await setMultiPv(page, 3);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expectEngineLines(page, 3);
  await page.setViewportSize({ width: 390, height: 900 });
  await expectEngineLines(page, 3);
  await page.reload();
  await enableEvaluation(page);
  await expectEngineLines(page, 3);
});

test('keeps an explicit desktop preference across mobile and desktop', async ({ page }) => {
  await openAnalysis(page, 1280);
  await setMultiPv(page, 2);

  await page.setViewportSize({ width: 390, height: 900 });
  await expectEngineLines(page, 2);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expectEngineLines(page, 2);
});

test('collapses disabled engine rows on mobile and restores them when enabled', async ({ page }) => {
  await openAnalysis(page, 390);
  await expectEngineLines(page, 1);

  const engine = page.locator('.xiangqi-engine');
  const engineLines = page.locator('.xiangqi-engine__lines');
  const enabled = page.locator(toggle + ' input');
  const switchLabel = page.locator(toggle);
  await switchLabel.click();
  await expect(engine).toBeHidden();
  await expect(engineLines).toBeHidden();
  await expect(page.locator(moreLines)).toBeHidden();
  const control = page.locator('[data-act="engine-mode"]');
  await expect(control).toBeVisible();
  await expect(control.locator('input')).not.toBeChecked();

  await control.locator('label[for="cmn-tg-analyse-toggle-ceval"]').click();
  await expect(enabled).toBeChecked();
  await expect(engineLines).toBeVisible();
  await expect(engineRows(page)).toHaveCount(1);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expectEngineLines(page, 1);
  await switchLabel.click();
  await expect(enabled).not.toBeChecked();
  await expect(engineLines).toBeHidden();
  await expect(engineRows(page)).toHaveCount(0);
  await expect(engine).toBeVisible();
});
