import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import type { Bookmark, Target } from '../ui/site/src/bookmarks/api';

const { build } = createRequire(resolve('ui/.build/package.json'))('esbuild');
const xml = readFileSync('translation/source/site.xml', 'utf8');
const strings = Object.fromEntries(
  [...xml.matchAll(/<string name="(\w+)">([^<]*)<\/string>/g)].map(([, key, text]) => [key, text]),
);
const manifest = JSON.parse(readFileSync('public/compiled/manifest.json', 'utf8'));
const css = ['lib.theme.all', 'site', 'bits.dialog', 'site.bookmarks', 'site.bookmarkEditor']
  .map(key => readFileSync('public/css/' + key + '.' + manifest.css[key] + '.css', 'utf8'))
  .join('\n');
let script: string;
test.beforeAll(async () => {
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import { initModule } from './ui/site/src/site.bookmarks';
        import { initBookmarkStars } from './ui/site/src/bookmarks/stars';
        import { boardAssets, scopeBoardAppearance, standardXiangqi } from './ui/board/src';
        scopeBoardAppearance(document.body, standardXiangqi, site.asset.url, boardAssets.defaultBoard, boardAssets.defaultPieces);
        if (document.getElementById('bookmarks')) initModule();
        else initBookmarkStars();
      `,
    },
    bundle: true,
    conditions: ['source'],
    write: false,
    format: 'iife',
  });
  script = result.outputFiles[0].text;
});

const start = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const endgame = '4ka3/4a4/9/4n4/9/9/4P4/3C5/9/3AK4 w - - 0 1';
const middle = 'r1baka1nr/9/1cn1b2c1/p1p1p1p1p/9/2P6/P3P1P1P/2N1C1NC1/9/R1BAKAB1R b - - 3 7';
function item(kind: Target['kind'], title: string, name: string, notes: string, fen?: string): Bookmark {
  return {
    id: kind,
    target: { kind, ref: 'abcd1234' },
    title,
    name,
    notes,
    folders: ['a'],
    savedAt: Date.UTC(2026, 10, 17),
    editedAt: Date.UTC(2026, 10, 19),
    url: '/source/' + kind,
    fen,
  };
}

const entries = [
  item('game', 'RedRiver vs Willow', 'Central cannon', 'Compare the third move with the study.', middle),
  item('puzzle', 'Puzzle #A23BV', 'Cannon and soldier', 'Revisit this ending.', endgame),
  { ...item('position', 'Opening explorer', 'First moves', '', start), sourceUrl: '/analysis' },
  item('pro', 'Hu Ronghua vs Yang Guanlin', '', '', middle),
  item('study', 'Endgame workshop', '', 'Horse and cannon.', endgame),
  item('chapter', 'Chapter 3 · Central cannon', '', '', start),
  item('article', 'The river and the palace', '', 'A short introduction.'),
  {
    ...item('study', '', 'Archived study', '<img src=x onerror=alert(1)>', start),
    id: 'closed',
    url: undefined,
  },
];

async function mount(page: Page, path = '/bookmarks') {
  const calls: Record<string, unknown>[] = [];
  let saved = false;
  const folders = [
    { id: 'a', name: 'Openings', count: 3, description: 'First moves and replies' },
    { id: 'b', name: 'Endgame patterns', count: 2, description: '' },
    { id: 'c', name: 'Games to review', count: 2, description: '' },
    { id: 'd', name: 'Openings', count: 0, description: 'Cannon variations' },
  ];
  await page.route('http://bookmarks.test/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/bookmarks') {
      const data = route.request().postDataJSON();
      calls.push(data);
      if (data.action === 'list') {
        const items = entries.filter(i => !data.type || data.type === i.target.kind);
        return route.fulfill({
          json: { items, folders, total: items.length, all: entries.length, unfiled: 2 },
        });
      }
      if (data.action === 'lookup')
        return route.fulfill({
          json: {
            items: data.targets.map((target: Target) => {
              const existing =
                target.kind === 'position' && target.path === undefined
                  ? entries[2]
                  : saved
                    ? entries[0]
                    : null;
              return data.summary ? !!existing : existing;
            }),
            folders,
          },
        });
      if (data.action === 'save') {
        const created = !saved;
        saved = true;
        return route.fulfill({ json: { item: entries[0], created } });
      }
      if (data.action === 'folder')
        return route.fulfill({ json: { folder: { ...data, id: 'new', count: 0 } } });
      if (data.action === 'remove') saved = false;
      return route.fulfill({ json: { ok: true } });
    }
    if (/^\/(font|images|piece|hashed)\//.test(url.pathname))
      return route.fulfill({ path: 'public' + url.pathname });
    const body =
      url.pathname === '/bookmarks'
        ? '<main id="bookmarks" class="box"><h1>Bookmarks</h1></main>'
        : '<button class="bookmark" data-bookmark=\'{"kind":"game","ref":"abcd1234"}\'><span class="bookmark-count">4</span></button>';
    return route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html class="dark" lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>@font-face{font-family:lichess;src:url(/font/lichess.woff2)}@font-face{font-family:"Noto Sans";font-weight:100 900;src:url(/font/noto-sans-latin.woff2)}${css}</style>
        <body class="is2d" data-user="test"><div id="main-wrap">${body}</div></body></html>`,
    });
  });
  await page.goto('http://bookmarks.test' + path);
  await page.evaluate(labels => {
    Object.assign(window, {
      site: { asset: { url: (p: string) => '/' + p, loadCssPath: () => Promise.resolve() } },
      i18n: { site: { ...labels, nbBookmarks: (n: number) => n + ' bookmarks' } },
      $html: String.raw,
    });
  }, strings);
  await page.addScriptTag({ content: script });
  return calls;
}

test('unique chapter snapshots edit the old ID while ambiguous lines save their exact path', async ({
  page,
}) => {
  const calls = await mount(page, '/study');
  const star = page.locator('.bookmark');
  const target = {
    kind: 'position',
    ref: 'abcdefgh/ABCDEFGH',
    source: 'chapter',
    variant: 'xiangqi',
    fen: middle,
    ply: 2,
    path: 'b3e3/h10g8',
  };
  const select = async (path: string, unique: boolean) =>
    star.evaluate(
      (el, params) => {
        Object.assign(el, { matchesSnapshot: () => params.unique });
        el.setAttribute('data-bookmark', JSON.stringify(params.target));
      },
      { target: { ...target, path }, unique },
    );
  await select(target.path, true);
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await star.click();
  await page.getByLabel('Notes').fill('Retained snapshot');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(star).toBeEnabled();
  expect(calls.find(c => c.action === 'edit')).toMatchObject({
    id: entries[2].id,
    notes: 'Retained snapshot',
  });
  expect(calls.some(c => c.action === 'save')).toBe(false);
  const other = 'b3e3/b10c8';
  await select(other, false);
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  expect(calls.filter(c => c.action === 'save')).toEqual([
    { action: 'save', target: { ...target, path: other } },
  ]);
});

test('keyboard bookmark actions keep the original trigger and respect a changed analysis target', async ({
  page,
}) => {
  await mount(page, '/game');
  const star = page.locator('.bookmark');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.press('Enter');
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(star).toBeFocused();
  await page.getByRole('button', { name: 'Undo' }).press('Enter');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(star).toBeFocused();
  await star.press('Enter');
  await page.getByRole('button', { name: 'Edit' }).press('Enter');
  await page.getByLabel('Notes', { exact: true }).press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(star).toBeFocused();
  await star.press('Enter');
  await page.getByRole('button', { name: 'Save' }).press('Enter');
  // Native focus returns before the dialog close event releases the busy trigger.
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(star).not.toHaveAttribute('aria-busy', 'true');
  await expect(star).toBeFocused();
  await star.press('Enter');
  await page.getByRole('button', { name: 'Remove bookmark' }).press('Enter');
  await page.locator('dialog').last().getByRole('button', { name: 'Remove bookmark' }).press('Enter');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(star).not.toHaveAttribute('aria-busy', 'true');
  await star.press('Enter');
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await star.evaluate(el =>
    el.setAttribute('data-bookmark', JSON.stringify({ kind: 'game', ref: 'efgh5678' })),
  );
  await page.getByRole('button', { name: 'Undo' }).press('Enter');
  await expect(star).not.toBeFocused();
});

test('a refreshed library returns keyboard focus to the matching card and respects a later focus change', async ({
  page,
}) => {
  await mount(page);
  const cards = page.locator('.bookmark-card button.bookmark');
  for (const index of [0, 2]) {
    const trigger = cards.nth(index);
    await trigger.press('Enter');
    await page.getByLabel('Notes', { exact: true }).press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.press('Enter');
    const old = await trigger.elementHandle();
    await page.getByRole('button', { name: 'Save' }).press('Enter');
    await old.waitForElementState('hidden');
    await expect(trigger).toBeFocused();
  }
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  await page.route('**/api/bookmarks', async route => {
    if (route.request().postDataJSON().action === 'list') {
      started.resolve();
      await gate.promise;
    }
    await route.fallback();
  });
  await cards.first().press('Enter');
  const old = await cards.first().elementHandle();
  await page.getByRole('button', { name: 'Save' }).press('Enter');
  await started.promise;
  const search = page.locator('input[type=search]');
  await search.focus();
  gate.resolve();
  await old.waitForElementState('hidden');
  await expect(search).toBeFocused();
});

test('removing the last visible library card returns focus to search', async ({ page }) => {
  await mount(page, '/bookmarks?type=game');
  // Only the reload after removal should return an empty page.
  await expect(page.locator('.bookmark-card')).toHaveCount(1);
  await page.route('**/api/bookmarks', async route => {
    if (route.request().postDataJSON().action === 'list')
      return route.fulfill({ json: { items: [], folders: [], total: 0, all: 0, unfiled: 0 } });
    await route.fallback();
  });
  await page.locator('.bookmark-card button.bookmark').first().press('Enter');
  await page.getByRole('button', { name: 'Remove bookmark' }).press('Enter');
  await page.locator('dialog').last().getByRole('button', { name: 'Remove bookmark' }).press('Enter');
  await expect(page.locator('.bookmark-card')).toHaveCount(0);
  await expect(page.locator('input[type=search]')).toBeFocused();
});

test('save, undo, edit and remove use explicit actions and update the game count', async ({ page }) => {
  const calls = await mount(page, '/game');
  const star = page.locator('.bookmark');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveText('5');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(star).toHaveText('4');
  await star.click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'New folder' }).click();
  const nested = page.locator('dialog').last();
  await nested.getByLabel('Name').fill('Recent');
  await nested.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByLabel('Recent')).toBeChecked();
  await page.getByLabel('Notes').fill('<script>private</script>');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(star).toBeEnabled();
  await expect
    .poll(() => calls.find(c => c.action === 'edit'))
    .toMatchObject({
      id: 'game',
      notes: '<script>private</script>',
      folders: ['new', 'a'],
      ifEditedAt: entries[0].editedAt,
    });
  await star.click();
  await page.getByRole('button', { name: 'Remove bookmark' }).click();
  await page.locator('dialog').last().getByRole('button', { name: 'Remove bookmark' }).click();
  await expect(star).toHaveText('4');
  expect(calls.filter(c => c.action === 'save')).toHaveLength(2);
});

test('preserves type and folder filters across search and sorting, supports bulk assignment', async ({
  page,
}) => {
  const calls = await mount(page, '/bookmarks?type=game');
  await expect(page.locator('.bookmark-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Unfiled' }).click();
  await page.getByLabel('Sort by').selectOption('edited');
  await page.getByRole('searchbox').fill('private');
  await expect
    .poll(() => calls.at(-1))
    .toMatchObject({ type: 'game', folder: 'unfiled', sort: 'edited', q: 'private' });
  expect(page.url()).toBe('http://bookmarks.test/bookmarks?type=game');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.locator('.bookmark-card')).toHaveCount(8);
  await page.getByLabel('Central cannon', { exact: true }).check();
  await page.getByLabel('Cannon and soldier', { exact: true }).check();
  await page.getByRole('button', { name: 'Folders', exact: true }).click();
  await page.getByLabel('Endgame patterns', { exact: true }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(() => calls.find(c => c.action === 'assign'))
    .toMatchObject({ ids: ['game', 'puzzle'], folders: ['b'], remove: false });
});

test('unavailable content and notes stay inert, mobile and desktop grids and sheets fit', async ({
  page,
}) => {
  await mount(page);
  await expect(page.locator('.bookmark-card')).toHaveCount(8);
  const unavailable = page.locator('.bookmark-card').last();
  await expect(unavailable.locator('a, img, .mini-board')).toHaveCount(0);
  await expect(unavailable).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('.bookmark-card').nth(1).locator('.last-move')).toHaveCount(0);
  for (const width of [1440, 900, 760, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.bookmark-mobile')).toBeVisible({ visible: width < 800 });
    for (const mode of ['Grid', 'List']) {
      await page.getByRole('button', { name: mode, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.getByRole('button', { name: 'Edit bookmark' }).first().click();
    const dialog = page.locator('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.close-button')).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await dialog.evaluate(node => node.getBoundingClientRect().right)).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

test('right-to-left bookmark and folder sheets keep their close controls on screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await mount(page);
  await page.evaluate(() => (document.documentElement.dir = 'rtl'));
  const sheet = page.locator('dialog.bookmark-sheet');
  for (const name of ['Edit bookmark', 'New folder']) {
    await page.getByRole('button', { name }).first().click();
    const close = sheet.locator('.close-button');
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.click();
    await expect(sheet).toHaveCount(0);
  }
});

test('folder names reject whitespace and descriptions distinguish touch choices', async ({ page }) => {
  const calls = await mount(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'New folder' }).click();
  const dialog = page.locator('dialog');
  await expect(dialog.locator('.close-button')).toBeInViewport({ ratio: 1 });
  const name = dialog.getByLabel('Name');
  await name.fill('   ');
  await name.press('Enter');
  await expect(name).toBeFocused();
  expect(await name.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  expect(calls.some(c => c.action === 'folder')).toBe(false);
  await name.fill('Study');
  await name.press('Enter');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit bookmark' }).first().click();
  const first = dialog.getByRole('checkbox', { name: /Openings.*First moves/ });
  const other = dialog.getByRole('checkbox', { name: /Openings.*Cannon variations/ });
  await expect(first).toBeChecked();
  await expect(other).not.toBeChecked();
  await dialog.getByText('Cannon variations').click();
  await expect(first).toBeChecked();
  await expect(other).toBeChecked();
});
