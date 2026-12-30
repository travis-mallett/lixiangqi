import assert from 'node:assert/strict';
import { afterEach, before, describe, mock, test } from 'node:test';

import { Pubsub, pubsub } from 'lib/pubsub';

import Mousetrap from '../src/mousetrap';

const loadEsm = mock.fn(async (): Promise<unknown> => undefined);
mock.module(new URL('../src/asset.ts', import.meta.url).href, {
  namedExports: { loadEsm },
});
const { default: topBar } = await import('../src/topBar');
const cash = await import('../../../public/javascripts/vendor/cash.min.js');
Object.assign(globalThis, { $: cash.default });

test('account confirmation pages without the site header can finish initialization', () => {
  document.body.innerHTML = '<main id="main-wrap"><form method="post"></form></main>';
  assert.doesNotThrow(topBar);
});

describe('header search', () => {
  const header = document.createElement('header');
  header.id = 'top';
  header.innerHTML = '<div id="clinput"><a class="link"></a><input></div>';
  const input = header.querySelector('input')!;
  const wrap = header.querySelector('#clinput')!;
  const icon = header.querySelector('a')!;
  const pointer = (type: string, pointerType = 'mouse') =>
    wrap.dispatchEvent(new window.PointerEvent(type, { pointerType }));

  before(() => {
    window.matchMedia = q => ({ ...globalThis.matchMedia(q), matches: q.includes('pointer: fine') });
    site.mousetrap = new Mousetrap(document);
    document.body.replaceChildren(header);
    topBar();
  });
  afterEach(() => input.blur());

  test('search reveals the header and tracks scrolling until the field loses focus', () => {
    const scroll = (scrollY: number) => {
      Object.assign(window, { scrollY });
      window.dispatchEvent(new window.Event('scroll'));
    };
    scroll(100);
    assert(header.classList.contains('hide'));
    input.focus();
    assert(!header.classList.contains('hide'));
    scroll(300);
    assert(!header.classList.contains('hide'));
    input.blur();
    scroll(270);
    assert(!header.classList.contains('hide'));
    scroll(330);
    assert(header.classList.contains('hide'));
    scroll(0);
  });

  test('a touch and its compatibility mouseover do not open the mouse preview', () => {
    pointer('pointerenter', 'touch');
    icon.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
    assert.notEqual(document.activeElement, input);
    pointer('pointerenter');
    assert.equal(document.activeElement, input);
    pointer('pointerleave', 'touch');
    assert.equal(document.activeElement, input);
    pointer('pointerleave');
    assert.notEqual(document.activeElement, input);
  });

  test('clicking the icon or field keeps an empty search focused on pointer leave', () => {
    pointer('pointerenter');
    icon.click();
    pointer('pointerleave');
    assert.equal(document.activeElement, input);
    icon.click();
    assert.notEqual(document.activeElement, input);

    pointer('pointerenter');
    input.dispatchEvent(new window.PointerEvent('pointerdown', { pointerType: 'mouse' }));
    pointer('pointerleave');
    assert.equal(document.activeElement, input);
  });
});

test('the bell reconciles after navigation and reconnect without overwriting newer reads', async t => {
  document.body.innerHTML = `<header id="top">
    <button id="notify-toggle"><span title="1 unread" data-count="1"></span></button>
    <div id="notify-app" style="display:none"></div></header>`;
  const badge = document.querySelector('#notify-toggle span')!;
  let respond!: (response: Response) => void;
  const delayed = new Promise<Response>(resolve => {
    respond = resolve;
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () => delayed);
  topBar();
  pubsub.emit('socket.open');
  assert.equal(fetch.mock.callCount(), 1);
  pubsub.emit('socket.in.notificationsRead');
  assert.equal(badge.getAttribute('aria-label'), '0 unread');
  respond(Response.json({ unread: 1 }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(badge.getAttribute('data-count'), '0');
  fetch.mock.mockImplementation(async () => Response.json({ unread: 2 }));
  pubsub.emit('socket.close');
  pubsub.emit('socket.open');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(badge.getAttribute('data-count'), '2');
});

test('a read on another tab supersedes notifications queued while loading the bell', async t => {
  document.body.innerHTML = `<header id="top">
    <button id="notify-toggle"><span title="1 unread" data-count="1"></span></button>
    <div id="notify-app" style="display:none"></div></header>`;
  const events = new Pubsub();
  t.mock.method(pubsub, 'on', events.on);
  const loading = Promise.withResolvers<{ update: () => void }>();
  const update = t.mock.fn();
  loadEsm.mock.mockImplementationOnce(() => loading.promise);
  topBar();
  events.emit('socket.in.notifications', { incrementUnread: true });
  events.emit('socket.in.notifications', { incrementUnread: true });
  events.emit('socket.in.notificationsRead');
  loading.resolve({ update });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(update.mock.callCount(), 0);
  events.emit('socket.in.notifications', { incrementUnread: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(update.mock.callCount(), 1);
});
