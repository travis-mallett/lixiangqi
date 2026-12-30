import { expect, test, type Page, type Route } from '@playwright/test';

import type { RulesState } from '../ui/lib/src/game/xiangqiNotation';
import type { TreeNodeLite } from '../ui/lib/src/tree/types';

const fen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const moves = ['a4a5', 'a7a6', 'c4c5', 'c7c6'];
const scores = [{ cp: 0 }, { cp: -130 }, { cp: 280 }, { mate: 0 }];
const gameUrl = '/chart001/white/analysis';
const chartSelector = '.study__eval-canvas svg.study-eval-svg';

async function fetchFixture(route: Route, path?: string) {
  // Browsers resolve *.localhost, but Node's resolver does not on Windows.
  const url = new URL(path ?? route.request().url(), route.request().url());
  const host = url.host;
  if (url.hostname.endsWith('.localhost')) url.hostname = '127.0.0.1';
  return route.fetch({ url: url.href, headers: { ...route.request().headers(), host } });
}

async function recordedTree(page: Page, base: string, analysed: boolean): Promise<TreeNodeLite> {
  const endpoint = new URL('/api/analysis/position', base);
  const host = endpoint.host;
  if (endpoint.hostname.endsWith('.localhost')) endpoint.hostname = '127.0.0.1';
  const nodes = await Promise.all(
    Array.from({ length: moves.length + 1 }, async (_, index) => {
      const response = await page.request.post(endpoint.href, {
        headers: { host },
        data: { initialFen: fen, moves: moves.slice(0, index) },
      });
      expect(response.ok()).toBe(true);
      const state: RulesState = await response.json();
      const move = moves[index - 1];
      const node: TreeNodeLite = {
        id: move ?? '',
        fen: state.fen,
        ply: state.ply,
        state,
        uci: move,
        notation: move,
        children: [],
        ...(index && analysed ? { eval: { ...scores[index - 1], depth: 20 } } : {}),
      };
      return node;
    }),
  );
  nodes[0].ruleset = 'unrestricted-v1';
  for (let index = 1; index < nodes.length; index++) nodes[index - 1].children.push(nodes[index]);
  return nodes[0];
}

async function replayFixture(page: Page, analysed = true) {
  await page.route('**' + gameUrl, async route => {
    const response = await fetchFixture(route, '/analysis');
    const tree = await recordedTree(page, route.request().url(), analysed);
    const body = (await response.text()).replace(
      /(id="page-init-data">)(.*?)<\/script>/s,
      (_, before, json) => {
        const payload = JSON.parse(json);
        payload.mode = 'replay';
        const cfg = payload.cfg;
        Object.assign(cfg.data.game, {
          id: 'chart001',
          turns: moves.length,
          status: { id: 31, name: 'resign' },
        });
        cfg.data.userAnalysis = false;
        cfg.data.tree = tree;
        if (analysed) {
          const stats = { inaccuracy: 0, mistake: 0, blunder: 0, acpl: 10, accuracy: 90 };
          cfg.data.analysis = { red: stats, black: stats };
        } else cfg.analysisRequestUrl = '/chart001/request-analysis';
        return before + JSON.stringify(payload) + '</script>';
      },
    );
    await route.fulfill({ response, body });
  });
  // A legacy analysis at the same starting FEN must stay separate from the game.
  await page.addInitScript(fen => {
    const root = {
      id: '',
      fen,
      ply: 0,
      ruleset: 'unrestricted-v1',
      state: { fen, ply: 0, turn: 'red', legalMoves: [], check: false, gameResult: '*' },
      children: [],
    };
    localStorage.setItem(
      'lixiangqi.analysis.tabs.v2',
      JSON.stringify({
        version: 2,
        activeId: 'other',
        tabs: [
          {
            id: 'other',
            kind: 'analysis',
            title: 'Other analysis',
            draft: { version: 2, initialFen: fen, root, activePath: '' },
          },
        ],
      }),
    );
  }, fen);
}

for (const width of [390, 900, 1280]) {
  test(`stored replay scores render and navigate without a browser engine at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await replayFixture(page);
    await page.goto(gameUrl + '#2');
    const active = page.locator('button.xiangqi-analysis__move[aria-current="step"]');
    await expect(active).toHaveAttribute('data-path', moves.slice(0, 2).join('/'));
    const graph = page.locator(chartSelector);
    await expect(graph).toBeVisible();
    await expect(graph.locator('path').first()).toHaveAttribute('d', /\d/);
    await expect(page.locator('.study__eval-cards')).toHaveCount(0);
    expect(await page.evaluate(() => site.analysis.cevalEnabled())).toBe(false);
    await page.keyboard.press('ArrowRight');
    await expect(active).toHaveAttribute('data-path', moves.slice(0, 3).join('/'));
    await graph.scrollIntoViewIfNeeded();
    const box = (await graph.boundingBox())!;
    expect(box.width).toBeGreaterThan(200);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    await graph.click({ position: { x: 12, y: box.height / 2 } });
    await expect(active).toHaveAttribute('data-path', moves[0]);
  });
}

test('a finished game without scores offers local analysis of the main line or all variations', async ({
  page,
}) => {
  await replayFixture(page, false);
  await page.goto(gameUrl);
  for (const name of ['Analyze Main Line', 'Analyze All Variations']) {
    const action = page.getByRole('button', { name, exact: true });
    await expect(action).toBeVisible();
    await expect(action).toBeEnabled();
  }
  await expect(page.locator(chartSelector)).toHaveCount(0);
  const settings = page.getByRole('button', { name: 'Analysis Settings', exact: true });
  await settings.click();
  await expect(settings).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.analyse__engine .xiangqi-engine-settings')).toBeVisible();
});

test('blind mode offers server analysis for an unscored replay and asks guests to sign in', async ({
  page,
}) => {
  await page.goto('/learn');
  await page.locator('#nvui-button').press('Enter');
  await expect(page.locator('body')).toHaveClass(/\bblind-mode\b/);
  await replayFixture(page, false);
  await page.goto(gameUrl);
  await page.getByRole('button', { name: 'Request a computer analysis' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Sign in' })).toBeVisible();
});

// Supply any readable study URL from the disposable preview database. Only the
// browser response is replaced; no chapter or source game is written by these tests.
const studyUrl = process.env.STUDY_CHART_FIXTURE_URL;
test.describe('shared study chart', () => {
  test.skip(!studyUrl, 'Set STUDY_CHART_FIXTURE_URL to a readable local study');

  async function fixture(page: Page, concealed = false) {
    await page.route(`**${studyUrl}`, async route => {
      const response = await fetchFixture(route);
      const tree = await recordedTree(page, route.request().url(), true);
      const html = await response.text();
      const body = html.replace(
        /(<script type="application\/json" id="page-init-data">)([\s\S]*?)(<\/script>)/,
        (_match, before, json, after) => {
          const payload = JSON.parse(json);
          delete payload.data.analysis;
          delete payload.study.chapter.serverEval;
          payload.study.chapter.features.computer = true;
          payload.study.chapter.practice = false;
          payload.study.chapter.gamebook = false;
          payload.study.chapter.conceal = concealed ? 0 : undefined;
          payload.data.game.variant = { key: 'xiangqi', name: 'Xiangqi' };
          payload.data.tree = tree;
          return before + JSON.stringify(payload) + after;
        },
      );
      await route.fulfill({ response, body });
    });
    await page.goto(studyUrl);
  }

  for (const width of [390, 900, 1280]) {
    test(`stored chapter scores display without Fishnet metadata at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await fixture(page);
      const graph = page.locator(chartSelector);
      await expect(graph).toBeVisible();
      await expect(graph.locator('path').first()).toHaveAttribute('d', /\d/);
      const box = await graph.boundingBox();
      expect(box!.width).toBeGreaterThan(200);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
      await page.screenshot({ path: `test-results/study-analysis-chart-${width}.png`, fullPage: true });
      await page.getByRole('radio').filter({ hasText: 'Main line' }).click();
      await expect(graph).toBeVisible();
    });
  }

  test('concealed chapter scores do not expose a chart', async ({ page }) => {
    await fixture(page, true);
    await expect(page.locator('.analyse__board')).toBeVisible();
    await expect(page.locator(chartSelector)).toHaveCount(0);
  });
});
