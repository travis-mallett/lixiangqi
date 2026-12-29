import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { defer } from 'lib/async';

import type { CatalogGame } from '../src/gameCatalog';

const match: CatalogGame = {
  id: 'm:176',
  sources: [],
  red: { name: 'Chen', romanizedName: 'Chen Wei' },
  black: { name: 'Wang' },
  result: 1,
  event: 'Open & Cup',
  moves: 71,
};

function results(total: number, games: CatalogGame[]) {
  return Response.json({
    available: true,
    total,
    pageSize: 100,
    games,
    sourceCounts: { m: 102 },
    totalUniqueGames: 102,
    timeline: { unit: 'year', buckets: [{ start: '2025', count: total }], undated: 0 },
  });
}

test('database restores a shared search, repairs stale pages and recovers after an interrupted search', async t => {
  document.body.innerHTML = `
    <div class="games-database__filters">
      <label><input type="checkbox" data-source="m" checked></label>
      <label><input type="checkbox" data-source="am" checked></label>
    </div>
    <form id="games-database-search"><input id="games-database-query" type="search"></form>
    <select id="games-database-time-unit"><option>year</option></select>
    <button data-sort="moves">Moves</button>
    <div class="games-database__table-wrap"><table><tbody id="games-database-rows"></tbody></table></div>
    <button id="games-database-previous">Previous</button><button id="games-database-next">Next</button>
    ${[
      'page',
      'status',
      'timeline-chart',
      'timeline-summary',
      'timeline-empty',
      'weekly-count',
      'weekly-label',
      'total-unique',
    ]
      .map(name => `<div id="games-database-${name}"></div>`)
      .join('')}`;
  const { history, location } = window;
  const initialUrl = location.href;
  t.after(() => {
    history.replaceState(null, '', initialUrl);
    document.body.replaceChildren();
    Reflect.deleteProperty(globalThis, 'location');
    Reflect.deleteProperty(globalThis, 'history');
    Reflect.deleteProperty(window, 'site');
  });
  history.replaceState(null, '', '/games/database?q=Chen+Wei&sources=m&sort=moves&dir=asc&page=9');
  Object.assign(globalThis, { location, history });
  Object.assign(window, { site });
  const status = document.querySelector<HTMLElement>('#games-database-status')!;
  status.scrollIntoView = () => {};
  const query = document.querySelector<HTMLInputElement>('#games-database-query')!;
  const previous = document.querySelector<HTMLButtonElement>('#games-database-previous')!;
  const next = document.querySelector<HTMLButtonElement>('#games-database-next')!;
  const rows = document.querySelector<HTMLTableSectionElement>('#games-database-rows')!;
  const requests: {
    path: string;
    body: object;
    signal: AbortSignal;
    respond: (response: Response) => void;
  }[] = [];
  t.mock.method(globalThis, 'fetch', (path: string, init: RequestInit) => {
    const { promise, resolve, reject } = defer<Response>();
    const signal = init.signal!;
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    requests.push({ path, body: JSON.parse(String(init.body)), signal, respond: resolve });
    return promise;
  });
  const { default: init } = await import('../src/xiangqi.games');
  init({ explorerEndpoint: '/explorer/' });
  const shared = {
    sources: ['m'],
    search: 'Chen Wei',
    sort: 'moves',
    direction: 'asc',
    page: 9,
    pageSize: 100,
    timelineUnit: 'year',
  };
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/explorer/games');
  assert.deepEqual(requests[0].body, shared);
  assert.equal(query.value, 'Chen Wei');
  requests[0].respond(results(101, []));
  await setImmediate();
  assert.deepEqual(requests[1].body, { ...shared, page: 2 });
  requests[1].respond(results(101, [match]));
  await setImmediate();
  assert.equal(new URL(location.href).searchParams.get('page'), '2');
  assert.equal(next.disabled, true);
  assert.equal(previous.disabled, false);
  assert.equal(rows.querySelector('a')?.getAttribute('href'), '/games/database/player?player=Chen%20Wei');
  assert.equal(
    rows.querySelector('.games-database__event')?.getAttribute('href'),
    '/games/database/event?event=Open%20%26%20Cup',
  );

  previous.click();
  assert.deepEqual(requests[2].body, { ...shared, page: 1 });
  assert.equal(new URL(location.href).searchParams.has('page'), false);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const text of ['Wa', 'Wang']) {
    query.value = text;
    query.dispatchEvent(new window.Event('input'));
  }
  t.mock.timers.runAll();
  assert.equal(requests.length, 4);
  assert.equal(requests[2].signal.aborted, true);
  assert.deepEqual(requests[3].body, { ...shared, search: 'Wang', page: 1 });
  await setImmediate();
  assert.equal(status.classList.contains('error'), false);
  assert.equal(next.disabled, true);
  assert.equal(previous.disabled, true);
  requests[3].respond(Response.json({ error: 'Please retry' }, { status: 503 }));
  await setImmediate();
  assert.equal(status.textContent, 'Please retry');
  assert.equal(rows.querySelector('[data-game-id]'), null);
  assert.equal(document.querySelector('#games-database-timeline-chart svg'), null);

  query.form!.requestSubmit();
  assert.deepEqual(requests[4].body, requests[3].body);
  requests[4].respond(results(1, [{ ...match, id: 'm:177' }]));
  await setImmediate();
  assert.equal(status.classList.contains('error'), false);
  assert.equal(rows.rows[0].dataset.gameId, 'm:177');
  assert.equal(new URL(location.href).searchParams.get('q'), 'Wang');
  assert.equal(document.querySelectorAll('#games-database-timeline-chart rect').length, 1);
  assert.equal(rows.hasAttribute('aria-busy'), false);

  const source = document.querySelector<HTMLInputElement>('[data-source="m"]')!;
  source.click();
  assert.equal(requests.length, 5);
  assert.equal(rows.querySelector('[data-game-id]'), null);
  assert.equal(status.textContent, String(i18n.gameCatalog.gameCatalogSelectSource));
  assert.equal(previous.disabled, true);
  assert.equal(next.disabled, true);
});
