import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ChatOpts } from '../src/chat/interfaces';
import { pubsub } from '../src/pubsub';

document.documentElement.lang = 'en';
const { ChatCtrl } = await import('../src/chat/chatCtrl');

const options = (): ChatOpts => ({
  data: {
    id: 'test',
    name: 'Chat',
    lines: [],
    userId: 'me',
    resourceType: 'round',
    resourceId: 'test',
    loginRequired: true,
    restricted: false,
    voiceChat: false,
  },
  writeable: true,
  kobold: false,
  blind: false,
  timeout: false,
  public: false,
  permissions: {},
  kidMode: false,
});

test('an HTTP room uses shared chat validation without receiving or sending unrelated socket chat', () => {
  const sent: string[] = [];
  const ctrl = new ChatCtrl(
    {
      ...options(),
      post: text => {
        sent.push(text);
        return true;
      },
    },
    () => {},
  );
  assert.equal(ctrl.post('   '), false);
  assert.equal(ctrl.post(' hello '), true);
  assert.deepEqual(sent, ['hello']);
  pubsub.emit('socket.in.message', { u: 'me', t: 'another room', d: false });
  assert.equal(ctrl.data.lines.length, 0);
  ctrl.destroy();
});

test('socket rooms retain incoming chat and release subscriptions when replaced', () => {
  const ctrl = new ChatCtrl(options(), () => {});
  pubsub.emit('socket.in.message', { u: 'me', t: 'hello', d: false });
  assert.equal(ctrl.data.lines.length, 1);
  ctrl.destroy();
  pubsub.emit('socket.in.message', { u: 'me', t: 'after leaving', d: false });
  assert.equal(ctrl.data.lines.length, 1);
});

test('chat visibility belongs to this account and room type, including after switching back', () => {
  function room(userId?: string, resourceType = 'watcher') {
    const opts = options();
    return new ChatCtrl({ ...opts, data: { ...opts.data, userId, resourceType } }, () => {});
  }
  localStorage.setItem('chat.watcher.enabled', 'false');
  const alice = room('alice');
  assert.equal(alice.chatEnabled(), true);
  alice.chatEnabled(false);
  alice.destroy();
  const bob = room('bob');
  const guest = room();
  const differentType = room('alice', 'team');
  const returning = room('alice');
  try {
    assert.equal(bob.chatEnabled(), true);
    assert.equal(guest.chatEnabled(), true);
    assert.equal(differentType.chatEnabled(), true);
    assert.equal(returning.chatEnabled(), false);
  } finally {
    localStorage.removeItem('chat.watcher.enabled');
    localStorage.removeItem('chat.watcher.enabled.alice');
    for (const ctrl of [bob, guest, differentType, returning]) ctrl.destroy();
  }
});

test('keyboard moderation returns to the correct message or the chat tab after list changes', async t => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  const { default: standaloneChat } = await import('../src/chat/standalone');
  const oldObserver = globalThis.ResizeObserver;
  const oldAsset = site.asset;
  const oldCash = typeof $ === 'undefined' ? undefined : $;
  Object.assign(globalThis, {
    $: cash.default,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  site.asset = { ...oldAsset, loadCssPath: async () => {} };
  const host = document.body.appendChild(document.createElement('div'));
  const outside = host.appendChild(document.createElement('button'));
  const opts = options();
  const message = { u: 'Alice', t: 'Message', d: false };
  opts.data.lines = [{ u: 'Bob', t: 'Before', d: false }, message, { ...message }];
  const ctrl = standaloneChat({
    ...opts,
    writeable: false,
    permissions: { local: true },
    el: host.appendChild(document.createElement('section')),
  });
  t.after(() => {
    ctrl.destroy();
    host.remove();
    site.asset = oldAsset;
    Object.assign(globalThis, { $: oldCash, ResizeObserver: oldObserver });
  });

  const button = (index: number) => host.querySelectorAll<HTMLButtonElement>('li button.mod')[index];
  const close = () => host.querySelector<HTMLButtonElement>('.top button')!;
  const repeat = (target: HTMLButtonElement) =>
    target.dispatchEvent(
      new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, repeat: true }),
    );
  button(1).focus();
  button(1).click();
  assert.equal(document.activeElement, close());
  assert.equal(repeat(close()), false);
  ctrl.data.lines.shift();
  close().click();
  assert.equal(document.activeElement, button(0));
  assert.equal(repeat(button(0)), false);

  button(0).click();
  message.d = true;
  close().click();
  assert.equal(document.activeElement, host.querySelector('.mchat__tab.discussion'));

  button(0).focus();
  button(0).dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 1 }));
  assert.notEqual(document.activeElement, close());
  outside.focus();
  close().click();
  assert.equal(document.activeElement, outside);
});
