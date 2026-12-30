import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const baseUrl = process.env.LIXIANGQI_BASE_URL ?? process.env.BASE_URL ?? 'http://127.0.0.1:9663';
const base = new URL(baseUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) && !base.hostname.endsWith('.localhost'))
  throw new Error(`Refusing browser presence test against non-local URL: ${base.hostname}`);

// The last scenario signs in with a disposable local account.
test.use({ channel: 'chrome', baseURL: baseUrl, trace: 'off', screenshot: 'off', video: 'off' });
// Run alone against an idle local gateway. These are absolute visitor counts.
test.describe.configure({ mode: 'serial', timeout: 60_000 });
const localExpect = expect.configure({ timeout: 10_000 });

type Counters = { members: number; poolCounts: Record<string, number> };

async function observe(home: Page) {
  const snapshots: Counters[] = [];
  home.on('websocket', socket => {
    if (new URL(socket.url()).pathname !== '/lobby/socket/v5') return;
    socket.on('framereceived', ({ payload }) => {
      const text = String(payload);
      if (!text.startsWith('{')) return;
      const message = JSON.parse(text);
      if (message.t === 'counters') snapshots.push(message.d);
    });
  });
  await home.goto('/', { waitUntil: 'domcontentloaded' });
  const online = home.locator('.lobby__site-counter--online strong');
  await localExpect(online).toBeVisible();

  // Puzzle and non-featured pool counts remain in the gateway snapshot, not on the action links.
  return async (members: number, expected: Record<string, number>) => {
    const previous = snapshots.length;
    await localExpect
      .poll(() => {
        if (snapshots.length === previous) return;
        const snapshot = snapshots[snapshots.length - 1];
        const counts = Object.fromEntries(
          Object.keys(expected).map(id => [id, snapshot.poolCounts[id] ?? 0]),
        );
        return { members: snapshot.members, counts };
      })
      .toEqual({ members, counts: expected });
    await localExpect(online).toHaveText(String(members));
    for (const snapshot of snapshots.splice(0))
      for (const count of Object.values(snapshot.poolCounts)) {
        expect(count).toBeGreaterThanOrEqual(0);
        expect(count).toBeLessThanOrEqual(snapshot.members);
      }
  };
}

async function puzzle(context: BrowserContext) {
  const page = await context.newPage();
  const response = await page.goto('/training', { waitUntil: 'domcontentloaded' });
  expect(response?.ok()).toBeTruthy();
  await localExpect(page.locator('main.puzzle')).toBeVisible();
  return page;
}

test('shared puzzle presence stays accurate across tabs and contexts', async ({ browser, context, page }) => {
  const check = await observe(page);
  await check(1, { puzzle: 0 });
  const first = await puzzle(context);
  await check(1, { puzzle: 1 });
  const second = await puzzle(context);
  await check(1, { puzzle: 1 });
  await first.close();
  await check(1, { puzzle: 1 });
  await second.close();
  await check(1, { puzzle: 0 });

  const other = await browser.newContext({ baseURL: baseUrl });
  try {
    await puzzle(other);
    await check(2, { puzzle: 1 });
    const shared = await puzzle(context);
    await check(2, { puzzle: 2 });
    await shared.close();
    await check(2, { puzzle: 1 });
  } finally {
    await other.close();
  }
  await check(1, { puzzle: 0 });
});

const five = '5+0-m60-30x3';
const ten = '10+0-m60-30x3';
const rated = '15+0-m90-30x3';

async function quickPool(context: BrowserContext, pool: string) {
  const tab = await context.newPage();
  const created = tab.waitForResponse(
    r => r.request().method() === 'POST' && r.url().includes('/setup/hook/'),
  );
  await tab.goto('/#pool/' + pool, { waitUntil: 'domcontentloaded' });
  expect((await created).ok()).toBeTruthy();
  await localExpect(tab.locator('tr.hook.cancel[role="button"]')).toBeVisible();
  return tab;
}

test('a new quick seek replaces the earlier one across tabs without double counting', async ({
  context,
  page,
}) => {
  const check = await observe(page);
  await check(1, { [five]: 0, [ten]: 0, other: 0 });
  const quick5 = await quickPool(context, five);
  await check(1, { [five]: 1, [ten]: 0, other: 1 });
  const quick10 = await quickPool(context, ten);
  // The lobby permits only one live offer per session, even with both tabs still open.
  await check(1, { [five]: 0, [ten]: 1, other: 1 });
  await localExpect(quick5.locator('tr.hook.cancel[role="button"]')).toHaveCount(0);
  await quick5.close();
  await check(1, { [five]: 0, [ten]: 1, other: 1 });
  await quick10.locator('tr.hook.cancel[role="button"]').click();
  await check(1, { [five]: 0, [ten]: 0, other: 0 });
  await localExpect(quick10.locator('tr.hook.cancel[role="button"]')).toHaveCount(0);
});

test('a guest quick seek counts under other time controls and leaves the rated card empty', async ({
  context,
  page,
}) => {
  const check = await observe(page);
  const occupancy = page.locator(`[data-traffic-pool="${rated}"] .lobby__occupancy`);
  await check(1, { [five]: 0, [rated]: 0, other: 0 });
  await localExpect(occupancy).toBeVisible();
  await localExpect(occupancy).toHaveText('0');
  const quick = await quickPool(context, five);
  await check(1, { [five]: 1, [rated]: 0, other: 1 });
  await localExpect(occupancy).toHaveText('0');
  await quick.close();
  await check(1, { [five]: 0, [rated]: 0, other: 0 });
  await localExpect(occupancy).toHaveText('0');
});

test.describe('authenticated presence', () => {
  test('the rated card shows one player during an offer and clears on cancellation', async ({
    context,
    page,
    browserName,
  }) => {
    const fixture = `PRESENCE_${browserName.toUpperCase()}`;
    const username = process.env[`${fixture}_USER`];
    const password = process.env[`${fixture}_PASSWORD`];
    if (!username || !password) return test.skip(true, 'Requires a local player eligible for rated games');
    await page.goto('/login?method=password');
    expect(new URL(page.url()).origin).toBe(base.origin);
    const login = page.locator('form:has(input[name="username"]):has(input[name="password"])');
    await login.locator('input[name="username"]').fill(username);
    await login.locator('input[name="password"]').fill(password);
    await login.locator('button[type="submit"]').click();
    await localExpect(page.locator('body')).toHaveAttribute('data-user', username.toLowerCase());

    const observer = await context.newPage();
    const check = await observe(observer);
    const selector = `[data-traffic-pool="${rated}"]`;
    const occupancy = observer.locator(selector + ' .lobby__occupancy');
    await page.goto('/');
    const offer = page.locator(selector);
    await check(1, { [rated]: 0, other: 0 });
    await localExpect(occupancy).toBeVisible();
    await localExpect(occupancy).toHaveText('0');
    const toggle = async (active: boolean) => {
      const response = page.waitForResponse(r => {
        const url = new URL(r.url());
        return (
          r.request().method() === 'POST' &&
          url.pathname.startsWith('/setup/rated-hook/') &&
          url.searchParams.get('poolId') === (active ? rated : null)
        );
      });
      await offer.click();
      expect((await response).ok()).toBeTruthy();
      await localExpect(offer).toHaveAttribute('aria-pressed', String(active));
    };
    try {
      await toggle(true);
      await check(1, { [rated]: 1, other: 0 });
      await localExpect(occupancy).toHaveText('1');
    } finally {
      if ((await offer.getAttribute('aria-pressed')) === 'true') await toggle(false);
    }
    await check(1, { [rated]: 0, other: 0 });
    await localExpect(occupancy).toHaveText('0');
    await observer.locator('#home-tab-real_time').click();
    await localExpect(observer.locator('table.hooks__list')).toBeVisible();
    await localExpect(observer.locator('tr.hook[role="button"]')).toHaveCount(0);
  });
});
