import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const { build } = createRequire(resolve('ui/.build/package.json'))('esbuild');
const origin = 'https://account-menu.test';
let bundle: string;

test.beforeAll(async () => {
  const result = await build({
    entryPoints: ['ui/dasher/src/dasher.ts'],
    bundle: true,
    conditions: ['source'],
    alias: { '@': resolve('ui/lib/src') },
    format: 'iife',
    globalName: 'dasher',
    write: false,
  });
  bundle = result.outputFiles[0].text;
});

for (const { account, width, playing } of [
  { account: 'guest', width: 390, playing: false },
  { account: 'guest', width: 1366, playing: false },
  { account: 'coach', width: 390, playing: true },
  { account: 'member', width: 800, playing: false },
  { account: 'member', width: 1366, playing: true },
  { account: 'streamer', width: 1366, playing: false },
]) {
  test(`account menu and keyboard locale submission for ${account} at ${width}px`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const guest = account === 'guest';
    await page.setViewportSize({ width, height: 800 });
    await page.route('**/*', route => route.abort());
    await page.route(origin + '/', route =>
      route.fulfill({
        contentType: 'text/html',
        body: `<body class="${playing ? 'playing zenable' : ''}" data-board="wood" data-piece-set="standard">
        <div id="dasher_app" class="dropdown"></div></body>`,
      }),
    );
    await page.route(origin + '/dasher', route =>
      route.fulfill({
        json: {
          user: guest ? undefined : { name: 'Chen', id: 'chen' },
          coach: account === 'coach',
          streamer: account === 'streamer',
          lang: {
            current: 'en-GB',
            accepted: ['zh-CN', 'en-GB'],
            list: [
              ['fr-FR', 'Français'],
              ['en-GB', 'English'],
              ['zh-CN', '简体中文'],
            ],
          },
          appearance: {
            current: {
              uiTheme: 'dark',
              background: 'none',
              boardTheme: 'wood',
              pieceSet: 'standard',
              board: {},
            },
            uiThemes: [{ key: 'dark', colorScheme: 'dark' }],
            backgrounds: [],
            boards: [{ key: 'wood', file: 'board.svg', geometries: {} }],
            pieceSets: [{ key: 'standard', assets: {} }],
          },
        },
      }),
    );
    await page.route(origin + '/translation/select', route => route.fulfill({ status: 204 }));
    await page.goto(origin);
    await page.addScriptTag({ path: resolve('public/javascripts/vendor/cash.min.js') });
    await page.evaluate(() => {
      Object.assign(window, {
        site: { asset: { url: (path: string) => path }, sound: { changeSoundSet() {}, changeMusicSet() {} } },
        i18n: {
          site: {
            language: 'Language',
            profile: 'Profile',
            inbox: 'Inbox',
            logOut: 'Log out',
            coachManager: 'Coach manager',
            streamerManager: 'Streamer manager',
            spinnerLoading: 'Loading',
            helpTranslateLichess: 'Translate',
            sound: 'Sound',
            uiTheme: 'Theme',
            boardStyle: 'Board',
            boardPieces: 'Pieces',
            dasherPingTooltip: () => 'Ping',
            dasherServerTooltip: () => 'Server',
          },
          preferences: { preferences: 'Preferences', zenMode: 'Zen mode' },
        },
      });
    });
    await page.addScriptTag({ content: bundle + '\ndasher.default();' });
    const menu = page.locator('#dasher_app');
    const language = menu.getByRole('button', { name: 'Language' });
    await expect(language).toBeVisible();
    if (guest) {
      await expect(menu.locator('.links')).toHaveCount(0);
      await expect(
        menu.locator('a[href^="/@/"], a[href="/inbox"], a[href="/account/profile"], form[action="/logout"]'),
      ).toHaveCount(0);
    } else {
      await expect(menu.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/@/Chen');
      await expect(menu.getByRole('link', { name: 'Inbox' })).toHaveAttribute('href', '/inbox');
      const preferences = menu.getByRole('link', { name: 'Preferences' });
      await expect(preferences).toHaveAttribute('href', '/account/profile');
      expect(await preferences.getAttribute('target')).toBe(playing ? '_blank' : null);
      await expect(menu.locator('form[action="/logout"]')).toHaveAttribute('method', 'post');
    }
    await expect(menu.locator('a[href="/coach/edit"]')).toHaveCount(account === 'coach' ? 1 : 0);
    await expect(menu.locator('a[href="/streamer/edit"]')).toHaveCount(account === 'streamer' ? 1 : 0);
    await expect(menu.getByRole('button', { name: 'Zen mode' })).toHaveCount(playing ? 1 : 0);

    await language.press('Enter');
    const locales = menu.locator('form button');
    await expect(locales).toHaveText(['English', '简体中文', 'Français']);
    await expect(menu.locator('button.current')).toHaveText('English');
    await expect(menu.locator('button.accepted')).toHaveText(['English', '简体中文']);
    await menu.locator('button.head').press('Space');
    await expect(menu.locator('.subs')).toBeVisible();
    await language.press('Enter');
    await menu.locator('button.head').focus();
    await page.keyboard.press('Tab');
    await expect(locales.first()).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(locales.nth(1)).toBeFocused();
    const post = page.waitForResponse(origin + '/translation/select');
    await page.keyboard.press('Enter');
    const request = (await post).request();
    expect(request.method()).toBe('POST');
    expect(request.postData()).toBe('lang=zh-CN');
    expect(errors).toEqual([]);
  });
}
