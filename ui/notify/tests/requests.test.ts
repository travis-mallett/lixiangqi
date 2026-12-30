import assert from 'node:assert/strict';
import { test } from 'node:test';

import makeCtrl from '../src/ctrl';
import type { NotifyData, NotifyOpts } from '../src/interfaces';

const page = (unread: number): NotifyData => ({
  unread,
  pager: {
    currentPage: 1,
    maxPerPage: 1,
    nbResults: 2,
    nbPages: 2,
    nextPage: 2,
    currentPageResults: [{ type: 'privateMessage', date: 1, content: {}, read: !unread }],
  },
});

function bell(visible = false) {
  let reads = 0;
  const counts: number[] = [];
  const opts = {
    el: document.createElement('div'),
    incoming: false,
    isVisible: () => visible,
    show() {},
    pulse() {},
    setNotified() {},
    readVersion: () => reads,
    updateUnread: (count: number | 'increment') => {
      counts.push(Number(count));
      return false;
    },
  } satisfies NotifyOpts;
  return { ctrl: makeCtrl(opts, () => {}), counts, read: () => ++reads };
}

test('a pre-read dropdown response cannot restore a badge or mark a row new', async t => {
  const { ctrl, counts, read } = bell();
  t.mock.method(globalThis, 'fetch', async () => Response.json(page(1)));
  const request = ctrl.loadPage(1);
  read();
  await request;
  assert.deepEqual(counts, [0]);
  assert.equal(ctrl.data()?.pager.currentPageResults[0].read, true);
});

test('new socket data supersedes a pending notification page even if abort is ignored', async t => {
  const { ctrl, counts } = bell();
  t.mock.method(globalThis, 'fetch', async () => Response.json(page(1)));
  const request = ctrl.loadPage(1);
  ctrl.update(page(2));
  await request;
  assert.deepEqual(counts, [2]);
  assert.equal(ctrl.data()?.unread, 2);
});

test('failed pagination exits the scrolling state and keeps the previous page', async t => {
  const { ctrl } = bell();
  const announce = t.mock.fn();
  Object.assign(site, { announce });
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline');
  });
  ctrl.update(page(1));
  ctrl.nextPage();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(announce.mock.callCount(), 1);
  assert.equal(ctrl.scrolling(), false);
  assert.equal(ctrl.data()?.pager.currentPage, 1);
});

function emptyPage(): NotifyData {
  const empty = page(0);
  empty.pager = { ...empty.pager, nbResults: 0, nbPages: 1, nextPage: undefined, currentPageResults: [] };
  return empty;
}

test('a delayed clear cannot erase a later socket notification', async t => {
  const { ctrl, counts } = bell();
  const clear = Promise.withResolvers<Response>();
  const latest = Promise.withResolvers<Response>();
  t.mock.method(globalThis, 'fetch', (url: string) =>
    url === '/notify/clear' ? clear.promise : latest.promise,
  );
  ctrl.update(page(0));
  ctrl.clear();
  const incoming = page(1);
  ctrl.update(incoming);
  clear.resolve(new Response(null, { status: 204 }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(counts, [0, 1]);
  assert.equal(ctrl.data(), incoming);
  latest.resolve(Response.json(incoming));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(ctrl.data(), incoming);
});

test('a delayed clear preserves the refreshed dropdown for a newer unread increment', async t => {
  const { ctrl } = bell(true);
  const clear = Promise.withResolvers<Response>();
  const refresh = Promise.withResolvers<Response>();
  const latest = Promise.withResolvers<Response>();
  let requests = 0;
  t.mock.method(globalThis, 'fetch', (url: string) => {
    if (url === '/notify/clear') return clear.promise;
    return requests++ === 0 ? refresh.promise : latest.promise;
  });
  ctrl.update(page(0));
  ctrl.clear();
  ctrl.bumpUnread();
  clear.resolve(new Response(null, { status: 204 }));
  await new Promise(resolve => setImmediate(resolve));
  latest.resolve(Response.json(page(1)));
  await new Promise(resolve => setImmediate(resolve));
  refresh.resolve(Response.json(emptyPage()));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ctrl.data()?.pager.currentPageResults.length, 1);
  assert.equal(ctrl.data()?.unread, 0);
});

test('an alert received before deletion disappears even without the server broadcast', async t => {
  const { ctrl, counts } = bell();
  const clear = Promise.withResolvers<Response>();
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url === '/notify/clear' ? clear.promise : Response.json(emptyPage()),
  );
  ctrl.update(page(0));
  ctrl.clear();
  ctrl.update(page(1));
  clear.resolve(new Response(null, { status: 204 }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(counts, [0, 1, 0]);
  assert.equal(ctrl.data()?.pager.nbResults, 0);
});

test('a newer event supersedes a delayed post-clear reconciliation', async t => {
  const { ctrl } = bell();
  const latest = Promise.withResolvers<Response>();
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) =>
    url === '/notify/clear' ? new Response(null, { status: 204 }) : latest.promise,
  );
  ctrl.clear();
  ctrl.update(page(1));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fetch.mock.callCount(), 2);
  ctrl.update(page(2));
  latest.resolve(Response.json(emptyPage()));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ctrl.data()?.unread, 2);
});

test('an empty server broadcast needs no additional request after clear', async t => {
  const { ctrl } = bell();
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  ctrl.update(page(1));
  ctrl.clear();
  ctrl.update(emptyPage());
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(ctrl.data()?.pager.nbResults, 0);
});

test('a successful clear still removes a page loaded while the request was pending', async t => {
  const { ctrl, counts } = bell();
  const clear = Promise.withResolvers<Response>();
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url === '/notify/clear' ? clear.promise : Response.json(page(1)),
  );
  ctrl.update(page(0));
  ctrl.clear();
  await ctrl.loadPage(1);
  clear.resolve(new Response(null, { status: 204 }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(counts, [0, 1, 0]);
  assert.equal(ctrl.data()?.pager.currentPageResults.length, 0);
});

test('a failed clear reports the error and keeps the current page', async t => {
  const { ctrl } = bell();
  const announce = t.mock.fn();
  Object.assign(site, { announce });
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 500 }));
  const current = page(1);
  ctrl.update(current);
  ctrl.clear();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(announce.mock.callCount(), 1);
  assert.equal(ctrl.data(), current);
});
