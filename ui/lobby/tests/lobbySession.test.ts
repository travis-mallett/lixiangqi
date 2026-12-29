import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { defer } from 'lib/async';
import { pubsub } from 'lib/pubsub';

import LobbyController from '../src/ctrl';
import type { Pool } from '../src/interfaces';

const pool: Pool = { id: '15+0-m90-30x3', lim: 15, inc: 0, name: 'Xiangqi', ranked: true };
const offer = (id: string, username: string) => ({ id, username, days: 2, perf: { key: 'xiangqi' } });

function lobby(t: TestContext, signedIn = true) {
  Object.assign(globalThis, { location: window.location, history: window.history });
  const messages: unknown[][] = [];
  const redirects: string[] = [];
  Object.assign(site, { redirect: (url: string) => redirects.push(url) });
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() });
  // A lobby normally lives for the lifetime of its tab. Remove its subscriptions between visits.
  const subscriptions = t.mock.method(pubsub, 'on');
  const listeners = t.mock.method(window, 'addEventListener');
  t.after(() => {
    for (const {
      arguments: [event, handler],
    } of subscriptions.mock.calls)
      pubsub.off(event, handler);
    for (const {
      arguments: [event, handler],
    } of listeners.mock.calls)
      window.removeEventListener(event, handler);
    localStorage.clear();
  });
  const ctrl = new LobbyController(
    {
      data: {
        me: signedIn ? { username: 'Han', isBot: false } : undefined,
        seeks: [],
        hooks: [],
        nowPlaying: [],
        nbMyTurn: 0,
        nbNowPlaying: 0,
        counters: { members: 2, rounds: 0 },
        poolCounts: {},
      },
      pools: [],
      homePools: [pool],
      offerVariants: {},
      hasUnreadLichessMessage: false,
      playban: false,
      waitingToStart: '',
      tableElement: document.createElement('div'),
      socketSend: (...args) => {
        messages.push(args);
      },
    },
    () => {},
  );
  return { ctrl, messages, redirects };
}

test('a guest login link preserves the selected rated room without creating a guest offer', t => {
  const { ctrl, messages, redirects } = lobby(t, false);
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  ctrl.toggleRatedOffer(pool);
  assert.deepEqual(redirects, ['/login?referrer=%2F%23pool%2F15%2B0-m90-30x3']);
  assert.equal(request.mock.callCount(), 0);
  assert.equal(ctrl.hasPoolSeeking(), false);
  assert.deepEqual(messages, []);
});

test('a late correspondence response cannot restore offers cleared on disconnect', async t => {
  const { ctrl, messages } = lobby(t);
  const first = defer<Response>();
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === '/api/three-kingdoms/offers') return Response.json([]);
    requests.push(url);
    if (requests.length === 1) return first.promise;
    return Response.json([offer('mine0001', 'Han'), offer('open0002', 'Wei')]);
  });
  const old = ctrl.fetchSeeks();
  t.mock.timers.tick(3001); // Flush a debounced request even after another visit.
  ctrl.socket.receive('hooks', [{ id: 'oldhook1', sri: 'other', clock: '5+0' }]);
  assert.equal(ctrl.stepHooks.length, 1);
  pubsub.emit('socket.close');
  assert.equal(ctrl.stepHooks.length, 0);
  await ctrl.clickHook('oldhook1');
  first.resolve(Response.json([offer('stale001', 'Wei')]));
  await old;
  assert.equal(ctrl.data.seeks.length, 0);

  const latest = ctrl.fetchSeeks();
  t.mock.timers.tick(3001);
  await latest;
  assert.deepEqual(requests, ['/lobby/seeks', '/lobby/seeks']);
  assert.deepEqual(
    ctrl.data.seeks.map(s => [s.id, s.action]),
    [
      ['mine0001', 'cancelSeek'],
      ['open0002', 'joinSeek'],
    ],
  );
  await ctrl.clickSeek('mine0001');
  assert.deepEqual(messages, [['cancelSeek', 'mine0001']]);
});

test('reconnect rejoins a live pool once, but never requeues after another tab took over', async t => {
  const { ctrl, messages } = lobby(t);
  t.mock.method(globalThis, 'fetch', async () => Response.json([]));
  const member = { id: '5+0' };
  ctrl.enterPool(member);
  pubsub.emit('socket.close');
  pubsub.emit('socket.open');
  const changeTab = (sri: string) =>
    window.dispatchEvent(
      new window.StorageEvent('storage', {
        storageArea: localStorage,
        key: 'lobby.pool-in',
        newValue: JSON.stringify({ sri }),
      }),
    );
  changeTab(site.sri);
  assert.equal(ctrl.isPoolSeeking(member.id), true);
  changeTab('second-tab');
  assert.equal(ctrl.hasPoolSeeking(), false);
  pubsub.emit('socket.close');
  pubsub.emit('socket.open');
  t.mock.timers.tick(3001);
  await setImmediate();
  assert.deepEqual(messages, [
    ['poolIn', member, {}, true],
    ['poolIn', member, {}, true],
    ['hookIn'],
    ['poolOut', member.id],
    ['hookIn'],
  ]);
});

test('returning from login consumes the rated link once and disconnect cancels the in-flight offer', async t => {
  window.history.replaceState(null, '', '/#pool/' + pool.id);
  t.after(() => window.history.replaceState(null, '', '/'));
  const created = defer<Response>();
  const requests: { url: URL; init: RequestInit }[] = [];
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, window.location.href);
    requests.push({ url, init });
    return url.search ? created.promise : new Response();
  });
  const { ctrl } = lobby(t);
  t.mock.timers.tick(0);
  assert.equal(location.hash, '');
  assert.ok(ctrl.isPoolSeeking(pool.id));
  const { url, init } = requests[0];
  assert.equal(init.method, 'POST');
  assert.ok(url.pathname.startsWith('/setup/rated-hook/' + site.sri + '/'));
  assert.equal(url.searchParams.get('poolId'), pool.id);

  window.dispatchEvent(new window.HashChangeEvent('hashchange'));
  pubsub.emit('socket.close');
  assert.equal(ctrl.hasPoolSeeking(), false);
  created.resolve(Response.json({ hook: { id: 'late0001' } }));
  await setImmediate();
  t.mock.timers.tick(0);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].url.pathname, url.pathname);
  assert.equal(requests[1].url.search, '');
  assert.equal(requests[1].init.method, 'POST');
  assert.equal(requests[1].init.keepalive, true);
  assert.equal(ctrl.hasPoolSeeking(), false);
});

test('an outstanding human turn prevents joining rated play but a bot game does not', async t => {
  const { ctrl } = lobby(t);
  const game = {
    gameId: 'three001',
    players: ['Han', 'Wei', 'Shu'],
    position: '',
    realTime: true,
    hasBots: false,
    isMyTurn: true,
  };
  ctrl.data.kingdomsPlaying = [game];
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ hook: { id: 'hook0001' } }));
  ctrl.toggleRatedOffer(pool);
  assert.equal(request.mock.callCount(), 0);
  assert.equal(ctrl.hasPoolSeeking(), false);
  game.hasBots = true;
  ctrl.toggleRatedOffer(pool);
  await setImmediate();
  assert.equal(request.mock.callCount(), 1);
  assert.ok(ctrl.isPoolSeeking(pool.id));
  ctrl.toggleRatedOffer(pool);
  assert.equal(ctrl.hasPoolSeeking(), false);
});
