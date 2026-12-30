import { test, expect } from '@playwright/test';
import { JSDOM } from 'jsdom';

// Read-only checks against a running preview or deployed release.
test.skip(process.env.DISCOVERABILITY_TEST !== '1', 'Set DISCOVERABILITY_TEST=1');

test('homepage identifies the game in its title, visible heading and website data', async ({ request }) => {
  for (const path of ['/', '/en', '/de', '/es', '/fr', '/zh', '/vi', '/zh-TW']) {
    const response = await request.get(path, { headers: { 'Accept-Language': 'en-US' }, maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    const document = new JSDOM(html).window.document;
    const heading = document.querySelector('main h1')!.textContent.trim();
    expect(heading.length).toBeGreaterThan(3);
    expect(document.title).toContain(heading);
    const description = document.querySelector('meta[name="description"]')!.getAttribute('content');
    expect(description).toMatch(/Pikafish|皮卡鱼|皮卡魚/);
    if (path === '/' || path === '/en') {
      expect(heading).toMatch(/xiangqi.*chinese chess/i);
      expect(description).toMatch(/chinese chess/i);
    }
    if (['/de', '/fr', '/es'].includes(path)) expect(heading).toMatch(/xiangqi/i);
    const endHead = html.toLowerCase().indexOf('</head>');
    expect(endHead).toBeGreaterThan(0);
    expect(html.slice(0, endHead)).toContain('application/ld+json');
    const data = JSON.parse(document.head.querySelector('script[type="application/ld+json"]')!.textContent);
    expect(data['@type']).toBe('WebSite');
    expect(data.name).toBe(document.querySelector('meta[property="og:site_name"]')?.getAttribute('content'));
    expect(data.url).toBe(new URL('/', response.url()).href);
    const prefix = path === '/' || path === '/zh-TW' ? '' : path;
    expect(document.querySelector(`#topnav a[href="${prefix}/learn"]`), path).not.toBeNull();
  }
});

test('courses have a heading and overview before JavaScript runs', async ({ request }) => {
  for (const path of ['/learn', '/learn/jungle']) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const document = new JSDOM(await response.text()).window.document;
    expect(document.querySelector('#learn-app h1')?.textContent.trim()).toBeTruthy();
    expect(document.querySelector('#learn-app p')?.textContent).toBe(
      document.querySelector('meta[name="description"]')?.getAttribute('content'),
    );
  }
});

for (const language of ['en', 'zh', 'vi', 'zh-TW']) {
  test(`${language} URLs retain their language with conflicting browser preferences`, async ({ request }) => {
    const response = await request.get(`/${language}`, {
      headers: { 'Accept-Language': language === 'en' ? 'vi' : 'en-US' },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(200);
    const document = new JSDOM(await response.text()).window.document;
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '').not.toContain(
      'noindex',
    );
    const lang = document.documentElement.lang;
    expect(language === 'zh-TW' ? lang : lang.split('-')[0]).toBe(language);
    expect(response.headers()['content-language']).toBe(lang);
    const vary = response.headers().vary.toLowerCase().split(/,\s*/);
    expect(vary).toEqual(expect.arrayContaining(['accept-language', 'cookie']));
    const canonicals = document.querySelectorAll('link[rel="canonical"]');
    expect(canonicals.length).toBe(1);
    expect(new URL(canonicals[0].getAttribute('href')).pathname).toBe(`/${language}`);
    expect(response.headers().link ?? '').not.toContain('rel="canonical"');
    expect(new URL(document.querySelector('meta[property="og:url"]')!.getAttribute('content')).pathname).toBe(
      `/${language}`,
    );
    for (const [tag, path] of [
      ['en', '/en'],
      ['zh-Hans', '/zh'],
      ['zh-Hant', '/zh-TW'],
      ['vi', '/vi'],
      ['x-default', '/'],
    ]) {
      const link = document.querySelector(`link[hreflang="${tag}"]`);
      expect(link).not.toBeNull();
      expect(new URL(link!.getAttribute('href')).pathname).toBe(path);
    }
    const description = document.querySelector('meta[name="description"]')!.getAttribute('content')!;
    if (language === 'vi') {
      expect(document.title).toContain('cờ tướng');
      expect(description).toContain('cờ tướng');
      expect(description).not.toContain('cờ vua');
    }
    if (language === 'zh') {
      expect(description).toContain('象棋');
      expect(description).not.toContain('国际象棋');
    }
  });
}

test('translated tools, manuals and rules keep their selected language and canonical', async ({
  request,
}) => {
  for (const path of [
    '/vi/analysis',
    '/zh-TW/analysis',
    '/zh-TW/editor',
    '/zh-TW/variant/jieqi',
    '/zh-TW/training/notation',
    '/zh-TW/opening-trainer',
    '/vi/variants',
    '/zh/variant/jieqi',
    '/vi/variant/jungle',
    '/vi/variant/minixiangqi',
    '/fr/learn/jungle',
    '/vi/learn',
    '/zh/learn',
    '/zh/editor',
    '/vi/games/database',
    '/vi/variant/banqi',
    '/zh/learn/special-rules',
    '/zh/learn/ancient-manuals',
  ]) {
    const response = await request.get(path, { headers: { 'Accept-Language': 'en-US' }, maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const document = new JSDOM(await response.text()).window.document;
    const links = document.querySelectorAll('link[rel="canonical"]');
    expect(links.length).toBe(1);
    expect(new URL(links[0].getAttribute('href')).pathname).toBe(path);
    const prefix = path.split('/')[1];
    const lang = document.documentElement.lang;
    expect(prefix === 'zh-TW' ? lang : lang.split('-')[0]).toBe(prefix);
    expect(response.headers()['content-language']).toBe(lang);
    expect(document.querySelector('[hreflang="vi"]')).not.toBeNull();
    expect(document.querySelector('[hreflang="zh-Hans"]')).not.toBeNull();
    if (path.startsWith('/zh-TW/')) expect(document.querySelector('[hreflang="zh-Hant"]')).not.toBeNull();
    if (path.includes('/learn')) expect(document.querySelector('[hreflang="zh-Hant"]')).toBeNull();
  }
});

test('untranslated lessons and directories preserve the interface locale and consolidate its English text', async ({
  request,
}) => {
  for (const [path, canonical] of [
    ['/ja/variant/jieqi', '/en/variant/jieqi'],
    ['/ja/variants', '/en/variants'],
    ['/ja/learn', '/en/learn'],
    ['/ja/learn/jungle', '/en/learn/jungle'],
    ['/mg/study', '/en/study'],
    ['/mg/training', '/en/training'],
    ['/mg/training/mix', '/en/training/mix'],
    ['/ja/training/centroidPawnMate', '/en/training/centroidPawnMate'],
  ]) {
    const page = await request.get(path, { maxRedirects: 0 });
    expect(page.status()).toBe(200);
    const document = new JSDOM(await page.text()).window.document;
    expect(document.body.lang.split('-')[0]).toBe(path.split('/')[1]);
    expect(document.documentElement.lang).toBe('en');
    expect(document.querySelector('#main-wrap')?.getAttribute('lang')).toBe('en');
    expect(new URL(document.querySelector('link[rel="canonical"]')!.getAttribute('href')).pathname).toBe(
      canonical,
    );
    expect(document.querySelector('link[hreflang]')).toBeNull();
  }
});

test('partial translations keep the language of the actual directory or exercise', async ({ request }) => {
  for (const path of ['/ja/study', '/ja/training/mix', '/pt/study', '/pt/training/mix']) {
    const page = await request.get(path);
    expect(page.status()).toBe(200);
    const document = new JSDOM(await page.text()).window.document;
    expect(document.documentElement.lang.split('-')[0]).toBe(path.split('/')[1]);
    expect(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href).toBe(page.url());
  }
});

test('script preferences and legacy links preserve the reader’s language and query', async ({ request }) => {
  for (const [path, accept, lang] of [
    ['/', 'pt-BR', 'pt-BR'],
    ['/', 'pt-PT', 'pt-PT'],
    ['/', 'en-GB', 'en-GB'],
    ['/', 'en-US', 'en-US'],
    ['/learn', 'pt-PT', 'en'],
    ['/study', 'pt-PT', 'pt-PT'],
    ['/training/mix', 'pt-PT', 'pt-PT'],
    ['/pt/learn', 'pt-PT', 'pt-BR'],
    ['/opening-trainer', 'pt-PT', 'pt-PT'],
    ['/', 'zh-HK', 'zh-TW'],
    ['/', 'zh-MO', 'zh-TW'],
    ['/', 'zh-Hant', 'zh-TW'],
    ['/', 'zh-Hans-HK', 'zh-CN'],
    ['/learn', 'zh-TW', 'en'],
    ['/study', 'zh-TW', 'zh-TW'],
    ['/training/mix', 'zh-TW', 'zh-TW'],
    ['/learn/special-rules', 'zh-TW', 'zh-CN'],
    ['/learn/ancient-manuals', 'zh-TW', 'zh-CN'],
  ]) {
    const response = await request.get(path, { headers: { 'Accept-Language': accept }, maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    const { window } = new JSDOM(await response.text());
    expect(window.document.documentElement.lang, path + accept).toBe(lang);
    if (path === '/opening-trainer') expect(window.document.title).toContain('aberturas de xiangqi');
    expect(response.headers()['content-language']).toBe(lang);
    expect(window.document.querySelector('link[rel="canonical"]')!.getAttribute('href')).toBe(response.url());
    window.close();
  }
  for (const [path, target] of [
    ['/tc/variants', '/zh-TW/variants'],
    ['/tc/learn?stage=1', '/learn?stage=1'],
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect([301, 302, 303, 308]).toContain(response.status());
    expect(new URL(response.headers().location, response.url()).href).toBe(
      new URL(target, response.url()).href,
    );
  }
});

test('positions, local drafts and internal searches do not advertise indexing signals', async ({
  request,
}) => {
  const start = 'rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RHEAKAEHR';
  for (const path of [
    `/zh/analysis?fen=${start}%20w%20-%20-%200%201`,
    `/zh-TW/editor?fen=${start}%20w%20-%20-%200%201`,
    '/vi/analysis?game=test',
    '/analysis?draft=private',
    '/analysis/threeKingdoms?position=sample',
    '/analysis?variant=threeKingdoms',
    '/players?community=1&q=Hu&order=name',
    '/players?order=follow',
    '/blog/search?text=example',
    '/training/of-player?name=example',
    '/video?q=example',
    '/study/search?q=example',
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    const { window } = new JSDOM(await response.text());
    expect(window.document.querySelector('meta[name="robots"]')?.getAttribute('content'), path).toContain(
      'noindex',
    );
    expect(window.document.querySelector('link[hreflang], link[rel="canonical"]'), path).toBeNull();
    window.close();
  }
});

test('a video has one watch URL across language and filter choices', async ({ request }) => {
  const library = await request.get('/vi/video');
  expect(library.status()).toBe(200);
  const doc = new JSDOM(await library.text(), { url: library.url() }).window.document;
  expect(doc.querySelector('main h1')?.textContent).toMatch(/cờ tướng/i);
  const card = doc.querySelector<HTMLAnchorElement>('main a.card');
  if (!card) {
    expect(doc.querySelector<HTMLMetaElement>('meta[name="robots"]')?.content).toContain('noindex');
    return;
  }
  const path = new URL(card.href).pathname.replace(/^\/vi\//, '/');
  expect(path).toMatch(/^\/video\/[^/]+$/);
  for (const url of [card.href, '/zh' + path, path]) {
    const response = await request.get(url);
    expect(response.status()).toBe(200);
    const page = new JSDOM(await response.text(), { url: response.url() }).window.document;
    const lang = page.documentElement.lang;
    expect(lang).toBe(response.headers()['content-language']);
    const player = page.querySelector<HTMLIFrameElement>('#video-player')!;
    expect(player.title).toBe(page.querySelector('main h1')?.textContent?.trim());
    const canonical = page.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const schema = page.querySelector('script[type="application/ld+json"]');
    if (!canonical) {
      expect(page.querySelector<HTMLMetaElement>('meta[name="robots"]')?.content).toContain('noindex');
      expect(schema).toBeNull();
      continue;
    }
    expect(canonical.href).toBe(new URL(path, response.url()).href);
    if (schema) {
      const data = JSON.parse(schema.textContent);
      expect(data['@type']).toBe('VideoObject');
      expect(data.inLanguage).toBe(lang);
      expect(data.name).toBe(player.title);
      expect(data.embedUrl).toBe(player.src);
      expect(data.thumbnailUrl).toMatch(/^https:\/\//);
      expect(Number.isFinite(Date.parse(data.uploadDate))).toBe(true);
    }
  }
});

test('directories preserve real pages and return 404 after the last page', async ({ request }) => {
  for (const path of ['/video?all=1', '/vi/coach', '/players', '/players/federation']) {
    const first = await request.get(path);
    expect(first.status()).toBe(200);
    const doc = new JSDOM(await first.text(), { url: first.url() }).window.document;
    const next = doc.querySelector<HTMLAnchorElement>('main a[rel="next"]');
    const second = new URL(first.url());
    second.searchParams.set('page', '2');
    if (!next) {
      expect((await request.get(second.href)).status()).toBe(404);
      continue;
    }
    expect(next.href).toBe(second.href);
    const page = await request.get(second.href);
    expect(page.status()).toBe(200);
    const last = new JSDOM(await page.text()).window.document;
    expect(last.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href).toBe(second.href);
    if (!last.querySelector('main a[rel="next"]')) {
      second.searchParams.set('page', '3');
      expect((await request.get(second.href)).status()).toBe(404);
    }
  }
});

test('the retired standalone wiki article points directly to its published replacement', async ({
  request,
}) => {
  const response = await request.get('/wiki/elbow-horse', { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers().location).toBe('https://wiki.lixiangqi.com/index.php/Elbow_horse');
});

test('account settings still require authentication', async ({ request }) => {
  const response = await request.get('/account/preferences/display', { maxRedirects: 0 });
  expect([302, 303, 401, 403]).toContain(response.status());
});

test('privacy route and its CMS alias reach the existing policy', async ({ request }) => {
  const response = await request.get('/privacy', { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  const document = new JSDOM(await response.text()).window.document;
  expect(document.querySelector('h1')?.textContent).toContain('Privacy');
  expect(document.body.textContent).toContain('personal');
  expect(new URL(document.querySelector('link[rel="canonical"]')!.getAttribute('href')).pathname).toBe(
    '/privacy',
  );
  const alias = await request.get('/page/privacy', { maxRedirects: 0 });
  expect(alias.status()).toBe(301);
  expect(alias.headers().location).toBe('/privacy');
  expect((await request.get('/privacy/traffic')).status()).toBe(200);
});

test('the FAQ publishes its answered questions and a single canonical URL', async ({ request }) => {
  const response = await request.get('/faq', { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  const document = new JSDOM(await response.text()).window.document;
  const links = document.querySelectorAll('link[rel="canonical"]');
  expect(links.length).toBe(1);
  expect(links[0].getAttribute('href')).toBe(response.url());
  expect(document.querySelectorAll('.faq details.question summary').length).toBeGreaterThan(1);
  expect(document.querySelector('.faq details.question .answer')?.textContent.trim()).toBeTruthy();
});

test('the FAQ links to local funding priorities shared with the patron page', async ({ request }) => {
  const read = async (url: string) => {
    const response = await request.get(url, { maxRedirects: 0 });
    expect(response.status(), url).toBe(200);
    return new JSDOM(await response.text()).window.document;
  };
  const faq = await read('/faq');
  expect(faq.querySelector('#contributing a[href="/costs"]')).toBeTruthy();
  const costs = await read('/costs');
  const patron = await read('/patron');
  const priorities = patron.querySelector('.funding-priorities dd');
  expect(priorities?.querySelectorAll('li').length).toBeGreaterThan(0);
  expect(costs.querySelector('main .body')?.textContent).toBe(priorities?.textContent);
});

test('filtering community posts by language keeps a separate canonical and the selected navigation locale', async ({
  request,
}) => {
  for (const language of ['de', 'zh', 'vi']) {
    const path = `/${language}/blog/community?filter=best`;
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const html = await response.text();
    const document = new JSDOM(html).window.document;
    if (document.querySelector('.ublog-index__posts--empty')) {
      expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
      expect(document.querySelector('a.pager-next, .pager a')).toBeNull();
    } else {
      const canonical = new URL(document.querySelector('link[rel="canonical"]')!.getAttribute('href'));
      expect(canonical.pathname + canonical.search).toBe(path);
    }
    expect(document.querySelector('link[hreflang]')).toBeNull();
    expect(document.querySelector(`#topnav a[href="/${language}/variants"]`)).not.toBeNull();
  }
});

test('old community URLs drop only the redundant outer locale', async ({ request }) => {
  const response = await request.get('/ar/mg/blog/community?filter=best&page=2', { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  const destination = new URL(response.headers().location, response.url());
  expect(destination.pathname).toBe('/mg/blog/community');
  expect(Object.fromEntries(destination.searchParams)).toEqual({ filter: 'best', page: '2' });
});

test('official archives keep the explicit locale and use canonical article links', async ({ request }) => {
  const feed = await request.get('/sitemap-blog.xml');
  const xml = new JSDOM(await feed.text(), { contentType: 'application/xml' }).window;
  const editions = new Map(
    [...xml.document.getElementsByTagNameNS('http://www.w3.org/1999/xhtml', 'link')].map(
      link => [link.getAttribute('href'), link.getAttribute('hreflang')] as const,
    ),
  );
  xml.close();
  for (const language of ['en', 'zh', 'vi']) {
    const path = `/${language}/blog/official`;
    const response = await request.get(path, { headers: { 'Accept-Language': 'de' }, maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    const { window } = new JSDOM(await response.text(), { url: response.url() });
    const document = window.document;
    expect(document.documentElement.lang.split('-')[0]).toBe(language);
    expect(document.querySelector(`#topnav a[href="${path}"]`)).not.toBeNull();
    for (const link of document.querySelectorAll<HTMLAnchorElement>('a.ublog-post-card')) {
      expect(link.pathname.split('/')[2]).toBe(link.pathname.split('/')[2].toLowerCase());
      expect(link.search).toBe('');
      expect(editions.get(link.href), link.href).toBe(link.lang);
    }
    const next = document.querySelector<HTMLAnchorElement>('a[rel="next"]');
    if (next) {
      expect(new URL(next.href).pathname).toBe(path);
      const second = await request.get(next.href, { maxRedirects: 0 });
      expect(second.status(), next.href).toBe(200);
      const pageTwo = new JSDOM(await second.text()).window;
      expect(pageTwo.document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(next.href);
      expect(pageTwo.document.querySelector('a.ublog-post-card')).not.toBeNull();
      pageTwo.close();
    }
    window.close();
  }
});

test('negotiated mobile archives preserve their path across pages', async ({ request }) => {
  const page = await request.get('/blog/official', {
    headers: { 'Accept-Language': 'zh-CN', 'X-Mobile-Display': '1', 'X-Blog-Language': 'zh-Hans' },
    maxRedirects: 0,
  });
  expect(page.status()).toBe(200);
  const { window } = new JSDOM(await page.text(), { url: page.url() });
  const next = window.document.querySelector<HTMLAnchorElement>('.pager a[rel="next"]');
  if (next) expect(new URL(next.href).pathname).toBe('/blog/official');
  window.close();
});

test('individual exercises keep their playable URL outside search', async ({ request }) => {
  const id = process.env.DISCOVERABILITY_PUZZLE_ID;
  test.skip(!id, 'Provide a known public puzzle ID in the preview');
  for (const prefix of ['', '/zh']) {
    const response = await request.get(`${prefix}/training/${id}`, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const { window } = new JSDOM(await response.text());
    expect(window.document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'noindex',
    );
    expect(window.document.querySelector('link[hreflang], link[rel="canonical"]')).toBeNull();
    window.close();
  }
});

test('temporary and private tournaments stay out of search while public events remain eligible', async ({
  request,
}) => {
  const fixtures = process.env.DISCOVERABILITY_TOURNAMENT_IDS;
  test.skip(!fixtures, 'Provide empty scheduled, private, finished public and populated public event IDs');
  const ids = fixtures!.split(',');
  expect(ids).toHaveLength(4);
  for (const [i, id] of ids.entries()) {
    expect(id).toMatch(/^[a-zA-Z0-9]{8}$/);
    const response = await request.get(`/tournament/${id}`, { maxRedirects: 0 });
    expect(response.status(), id).toBe(200);
    const { window } = new JSDOM(await response.text());
    const robots = window.document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '';
    expect(robots.includes('noindex'), id).toBe(i < 2);
    window.close();
  }
});

test('only finished public tournament scores have indexable spectator pages', async ({ request }) => {
  const fixtures = process.env.DISCOVERABILITY_REPLAY_IDS;
  test.skip(
    !fixtures,
    'Provide a public scheduled score, private event, unscheduled event, assisted and live game, and a challenge',
  );
  const [game, privateGame, casualEvent, assisted, live, challenge] = fixtures!.split(',');
  for (const id of [game, privateGame, casualEvent, assisted, live, challenge])
    expect(id).toMatch(/^[a-zA-Z0-9]{8}$/);
  const scores = new Set<string>();
  const titles = new Set<string>();
  for (const agent of ['Mozilla/5.0', 'Googlebot/2.1', 'Baiduspider/2.0']) {
    const headers = { 'User-Agent': agent, 'Accept-Language': 'en' };
    for (const suffix of ['', '/white', '/black']) {
      const response = await request.get('/' + game + suffix, { headers, maxRedirects: 0 });
      expect(response.status()).toBe(200);
      const { window } = new JSDOM(await response.text());
      const document = window.document;
      expect(document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '').not.toContain(
        'noindex',
      );
      expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
        new URL('/' + game, response.url()).href,
      );
      const score = document.querySelector('p.replay-score')?.textContent.trim() ?? '';
      expect(score).toMatch(/^1\. .+ 11\. /);
      const heading = document.querySelector('main h1')!.textContent.trim();
      expect(document.title).toContain(heading);
      titles.add(document.title);
      scores.add(score);
      window.close();
    }
    for (const path of [
      privateGame,
      casualEvent,
      assisted,
      live,
      'challenge/' + challenge,
      game + '?draft=local',
      game + '/white/analysis',
    ]) {
      const response = await request.get('/' + path, { headers, maxRedirects: 0 });
      expect(response.status(), path).toBe(200);
      const { window } = new JSDOM(await response.text());
      expect(window.document.querySelector('meta[name="robots"]')?.getAttribute('content'), path).toContain(
        'noindex',
      );
      expect(
        window.document.querySelector('link[rel="canonical"], link[hreflang], p.replay-score'),
        path,
      ).toBeNull();
      window.close();
    }
  }
  expect(scores.size).toBe(1);
  expect(titles.size).toBe(1);
});

test('the rules overview loads only the examples in a section the reader opens', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/learn/special-rules/example/')) requests.push(path);
  });
  await page.goto('/vi/learn/special-rules');
  const first = page.locator('#repeated-checks .special-rules__example');
  const count = await first.count();
  expect(count).toBeGreaterThan(0);
  await expect(page.locator('.special-rules .subnav a[href="#overview"]')).toHaveClass(/active/);
  expect(requests).toEqual([]);
  await page.locator('.special-rules .subnav a[href="#repeated-checks"]').click();
  await expect(first.locator('cg-board')).toHaveCount(count);
  await expect(first.locator('cg-board').first()).toBeVisible();
  await expect(page.locator('#repeated-checks .special-rules__example[aria-busy="false"]')).toHaveCount(
    count,
  );
  expect(requests).toHaveLength(count);
  await page.locator('.special-rules .subnav a[href="#overview"]').click();
  await page.locator('.special-rules .subnav a[href="#repeated-checks"]').click();
  await expect(first.locator('cg-board').first()).toBeVisible();
  expect(requests).toHaveLength(count);
  await first.first().press('ArrowRight');
  await expect(first.first().locator('move.active')).toHaveCount(1);
  expect(requests.at(-1)).toMatch(/\/1$/);
});

test('the official blog only links forward when the next page has a published post', async ({ request }) => {
  const page = await request.get('/blog/official');
  expect(page.status()).toBe(200);
  const document = new JSDOM(await page.text()).window.document;
  if (document.querySelectorAll('.ublog-post-card').length < 24) {
    expect(document.querySelector('a[href*="/blog/official?page=2"]')).toBeNull();
    expect((await request.get('/blog/official?page=2')).status()).toBe(404);
  }
});

test('Chinese and Vietnamese tournament snippets describe xiangqi', async ({ request }) => {
  for (const [path, locale, correct, obsolete] of [
    ['/zh/tournament', 'zh-CN', '象棋', '国际象棋'],
    ['/tournament', 'zh-TW', '象棋', '西洋棋'],
    ['/vi/tournament', 'vi-VN', 'cờ tướng', 'cờ vua'],
  ]) {
    const page = await request.get(path, { headers: { 'Accept-Language': locale } });
    expect(page.status()).toBe(200);
    const document = new JSDOM(await page.text()).window.document;
    for (const selector of ['meta[property="og:title"]', 'meta[name="description"]']) {
      const text = document.querySelector(selector)?.getAttribute('content');
      expect(text).toContain(correct);
      expect(text).not.toContain(obsolete);
    }
  }
});

test('tracking values collapse to the landing page while study pages retain meaningful state', async ({
  request,
}) => {
  for (const [path, target] of [
    ['/about?utm_source=partner-site&fbclid=abc', '/about'],
    ['/zh/study?variant=banqi&utm_source=test', '/zh/study?variant=banqi'],
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const document = new JSDOM(await response.text()).window.document;
    const canonical = new URL(document.querySelector('link[rel="canonical"]')!.getAttribute('href'));
    expect(canonical.pathname + canonical.search).toBe(target);
  }
});

test('public study pages link only to real results and preserve the language and variant', async ({
  request,
}) => {
  const base = '/zh/study?variant=banqi';
  const page = await request.get(base);
  const document = new JSDOM(await page.text()).window.document;
  const next = document.querySelector('.studies .pager a[rel="next"]')?.getAttribute('href');
  if (next) {
    const nextUrl = new URL(next, page.url());
    expect(nextUrl.pathname).toBe('/zh/study');
    expect(nextUrl.searchParams.get('page')).toBe('2');
    expect(nextUrl.searchParams.get('variant')).toBe('banqi');
  }
  const second = await request.get('/zh/study?page=2&variant=banqi');
  expect(second.status()).toBe(next ? 200 : 404);
  if (next) {
    const secondDoc = new JSDOM(await second.text()).window.document;
    expect(secondDoc.querySelectorAll('.studies .study.paginated').length).toBeGreaterThan(0);
    const canonical = new URL(secondDoc.querySelector('link[rel="canonical"]')!.getAttribute('href'));
    expect(canonical.pathname + canonical.search).toBe('/zh/study?page=2&variant=banqi');
    if (!secondDoc.querySelector('.studies .pager a[rel="next"]')) {
      expect((await request.get('/zh/study?page=3&variant=banqi')).status()).toBe(404);
    }
  }
  expect((await request.get('/study?page=41')).status()).toBe(404);
});

test('manifest identifies LiXiangQi and does not advertise another app', async ({ request }) => {
  const response = await request.get('/manifest.json');
  expect(response.status()).toBe(200);
  const manifest = await response.json();
  expect(manifest.name).toBe('LiXiangQi');
  expect(manifest.short_name).toBe('LiXiangQi');
  expect(manifest.description).toContain('Xiangqi');
  expect(manifest.related_applications).toBeUndefined();
  for (const icon of manifest.icons) {
    expect((await request.get(new URL(icon.src, response.url()).href)).status()).toBe(200);
  }
});

test('main tools expose localized, distinct metadata and useful HTML before JavaScript', async ({
  request,
}) => {
  for (const language of ['en', 'zh', 'vi']) {
    const titles = new Set<string>();
    for (const path of ['/analysis', '/editor', '/games/database', '/training/notation']) {
      const response = await request.get(path, { headers: { 'Accept-Language': language } });
      expect(response.status()).toBe(200);
      const document = new JSDOM(await response.text()).window.document;
      const description = document.querySelector('meta[name="description"]')!.getAttribute('content')!;
      expect(description.length).toBeGreaterThan(language === 'zh' ? 30 : 80);
      expect(document.body.textContent).toContain(description);
      expect(document.querySelector('h1')?.textContent?.length).toBeGreaterThan(language === 'zh' ? 3 : 8);
      expect(document.querySelectorAll('h1').length).toBe(1);
      titles.add(document.title);
      if (language === 'zh') expect(description).toContain('象棋');
      if (language === 'vi') expect(description).toContain('cờ tướng');
    }
    expect(titles.size).toBe(4);
  }
});

test('sitemap lists successful canonical pages and keeps intentional exclusions out', async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  const xml = new JSDOM(await response.text(), { contentType: 'application/xml' }).window.document;
  const nodes = [...xml.querySelectorAll('url > loc')];
  const urls = nodes.map(node => new URL(node.textContent));
  test.setTimeout(60_000 + urls.length * 2_000);
  expect(new Set(urls.map(url => url.href)).size).toBe(urls.length);
  const origin = new URL(response.url()).origin;
  const robots = await (await request.get('/robots.txt')).text();
  const sections: string[] = [];
  for (const key of ['core', 'learn', 'training', 'variants', 'blog']) {
    const path = `/sitemap-${key}.xml`;
    expect(robots).toContain(`Sitemap: ${origin}${path}`);
    const feed = await request.get(path, { maxRedirects: 0 });
    expect(feed.status(), path).toBe(200);
    const { window } = new JSDOM(await feed.text(), { contentType: 'application/xml' });
    const entries = [...window.document.querySelectorAll('url > loc')].map(node => node.textContent);
    console.log(`${key}: ${entries.length} submitted URLs`);
    sections.push(...entries);
    window.close();
  }
  expect(sections.sort()).toEqual(urls.map(url => url.href).sort());
  expect((await request.get('/sitemap-unknown.xml')).status()).toBe(404);
  const paths = urls.map(url => url.pathname);
  for (const path of [
    '/analysis',
    '/editor',
    '/games/database',
    '/privacy',
    '/faq',
    '/learn/special-rules',
    '/zh/training/themes',
    '/learn',
    '/tournament',
    '/swiss',
    '/variants',
    '/zh/variant/jungle',
    '/zh-TW',
    '/zh-TW/variant/jieqi',
    '/zh-TW/opening-trainer',
    '/vi/variants',
    '/zh/variant/threeKingdoms',
    '/en/variant/janggi',
    '/vi/variant/jungle',
    '/zh/learn',
    '/study',
  ])
    expect(paths).toContain(path);
  expect(paths.includes('/blog/official')).toBe(paths.some(path => path.startsWith('/@/')));
  for (const path of [
    '/variant',
    '/zh-TW/learn',
    '/ja/variants',
    '/ja/learn',
    '/tc/variants',
    '/login',
    '/signup',
    '/streak',
    '/storm',
    '/racer',
    '/simul',
  ])
    expect(paths).not.toContain(path);
  for (const [i, url] of urls.entries()) {
    expect(url.origin).toBe(origin);
    expect(url.hash).toBe('');
    const page = await request.get(url.href, { maxRedirects: 0 });
    expect(page.status(), url.href).toBe(200);
    expect(page.headers()['x-robots-tag'] ?? '', url.href).not.toMatch(/noindex|none/i);
    const window = new JSDOM(await page.text()).window;
    const document = window.document;
    expect(document.querySelectorAll('link[rel="canonical"]'), url.href).toHaveLength(1);
    expect(page.headers()['content-language'], url.href).toBe(document.documentElement.lang);
    expect(
      document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim(),
      url.href,
    ).toBeTruthy();
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content'), url.href).toBe(
      url.href,
    );
    expect(document.querySelector('meta[name="twitter:card"]')?.getAttribute('content'), url.href).toMatch(
      /^summary(_large_image)?$/,
    );
    expect(document.querySelectorAll('h1'), url.href).toHaveLength(1);
    const structured = [...document.querySelectorAll('script[type="application/ld+json"]')].map(node =>
      JSON.parse(node.textContent),
    );
    if (url.pathname.startsWith('/@/')) {
      const article = structured.find(row => row['@type'] === 'BlogPosting');
      expect(article?.mainEntityOfPage, url.href).toBe(url.href);
      expect(article?.inLanguage).toBe(document.documentElement.lang);
      expect(article?.headline).toBe(document.querySelector('h1')?.textContent.trim());
      expect(article?.datePublished).toBeTruthy();
      if (article.dateModified)
        expect(Date.parse(article.dateModified)).toBeGreaterThan(Date.parse(article.datePublished));
    }
    for (const breadcrumb of structured.filter(row => row['@type'] === 'BreadcrumbList')) {
      expect(breadcrumb.itemListElement.length).toBeGreaterThan(1);
      for (const [index, item] of breadcrumb.itemListElement.entries()) {
        expect(item.position).toBe(index + 1);
        expect(item.name.trim()).toBeTruthy();
        if (item.item) expect(new URL(item.item).origin).toBe(origin);
      }
    }
    // The editor app mounts inside main and places its static ToolIntro next to it.
    expect(document.querySelector('#main-wrap')?.textContent?.trim().length, url.href).toBeGreaterThan(0);
    for (const link of document.querySelectorAll('a[href*="/blog/community"]'))
      expect(link.getAttribute('href'), url.href).not.toMatch(/^\/[a-z]{2,3}\/[a-z]{2,3}\//);
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
    expect(canonical, url.href).toBe(url.href);
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '').not.toContain(
      'noindex',
    );
    for (const alternate of nodes[i].parentElement!.getElementsByTagNameNS(
      'http://www.w3.org/1999/xhtml',
      'link',
    )) {
      const locale = alternate.getAttribute('hreflang');
      expect(document.querySelector(`link[hreflang="${locale}"]`)?.getAttribute('href'), url.href).toBe(
        alternate.getAttribute('href'),
      );
    }
    window.close();
    await page.dispose();
  }
});

test('different published puzzle themes remain distinct in rendered search content', async ({ request }) => {
  const results: { title: string; description: string }[] = [];
  for (const theme of ['smallThroatCuttingMate', 'doubleGhostsKnocking']) {
    const path = `/de/training/${theme}`;
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const document = new JSDOM(await response.text()).window.document;
    expect(new URL(document.querySelector('link[rel="canonical"]')!.getAttribute('href')).pathname).toBe(
      path,
    );
    const description = document.querySelector('meta[name="description"]')!.getAttribute('content')!;
    expect(document.body.textContent).toContain(description);
    expect(document.querySelector(`.puzzle__side__theme h1 a[href$="#${theme}"]`)).not.toBeNull();
    results.push({ title: document.title, description });
  }
  expect(results[0].title).not.toBe(results[1].title);
  expect(results[0].description).not.toBe(results[1].description);
});

test('ignored directory parameters do not become canonical URLs', async ({ request }) => {
  for (const [query, expected] of [
    ['community=1', ''],
    ['order=games', ''],
    ['community=1&order=name', 'order=name'],
  ]) {
    const response = await request.get(`/players?${query}`);
    expect(response.status()).toBe(200);
    const document = new JSDOM(await response.text()).window.document;
    const canonical = new URL(document.querySelector('link[rel="canonical"]')!.getAttribute('href'));
    expect(canonical.pathname).toBe('/players');
    expect(canonical.searchParams.toString()).toBe(expected);
  }
});

test('syndication feeds remain readable but are excluded from web search', async ({ request }) => {
  for (const path of ['/feed.atom', '/blog/official.atom', '/blog/community.atom?lang=ru']) {
    const feed = await request.get(path);
    expect(feed.status(), path).toBe(200);
    expect(feed.headers()['content-type']).toContain('application/atom+xml');
    expect(feed.headers()['x-robots-tag']).toContain('noindex');
    const xml = new JSDOM(await feed.text(), { contentType: 'application/xml' }).window.document;
    expect(xml.documentElement.localName).toBe('feed');
  }
});

test('the catalogue returns a real 404 for missing records', async ({ request }) => {
  for (const kind of ['event', 'player']) {
    const path = `/games/database/${kind}?${kind}=Missing-Xiangqi-Catalog-Record-0000000`;
    expect((await request.get(path, { maxRedirects: 0 })).status(), kind).toBe(404);
  }
});

test('iframe viewers opt into indexing in their host page only', async ({ request }) => {
  for (const path of ['/embed/xiangqi', '/embed/analysis?color=black', '/tv/frame']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const document = new JSDOM(await response.text()).window.document;
    const directives = document.querySelector('meta[name="robots"]')?.getAttribute('content')?.split(/,\s*/);
    expect(directives, path).toEqual(['noindex', 'indexifembedded']);
  }
});

test('the homepage preloads the exact rated image and serves typed image and font assets', async ({
  request,
}) => {
  const home = await request.get('/');
  const document = new JSDOM(await home.text(), { url: home.url() }).window.document;
  const hero = document.querySelector<HTMLLinkElement>('link[rel=preload][as=image][fetchpriority=high]');
  expect(hero?.href).toMatch(/\/rated-landscape(?:\.\w+)?\.webp$/);
  const css = document.querySelector<HTMLLinkElement>('link[data-css-key=lobby]')!;
  const stylesheet = await request.get(css.href);
  const imageUrl = (await stylesheet.text()).match(
    /url\(["']?([^"'()\s]*\/rated-landscape(?:\.\w+)?\.webp)["']?\)/,
  )?.[1];
  expect(imageUrl).toBeTruthy();
  expect(new URL(imageUrl!, stylesheet.url()).href).toBe(hero!.href);
  const font = document.querySelector<HTMLLinkElement>('link[rel=preload][as=font]')!;
  for (const [url, type] of [
    [hero!.href, 'image/webp'],
    [font.href, 'font/woff2'],
  ]) {
    const asset = await request.head(url);
    expect(asset.status(), url).toBe(200);
    expect(asset.headers()['content-type']?.split(';')[0], url).toBe(type);
  }
});
