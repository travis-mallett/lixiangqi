import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';

import { defer } from 'lib/async';
import { pubsub } from 'lib/pubsub';

import { upgradeData } from '../src/network';

const peer = { id: 'bob', name: 'Bob', online: true };
const original = { id: 'first', user: 'alice', text: 'Review', date: 100 };
const thread = {
  user: peer,
  msgs: [original],
  postable: true,
  relations: {},
  next: { before: 100, id: 'first' },
};

async function inbox(t: TestContext) {
  Object.assign(globalThis, { history: window.history, location: window.location });
  Object.assign(window, { matchMedia: globalThis.matchMedia });
  const { default: MsgCtrl } = await import('../src/ctrl');
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const subscriptions = t.mock.method(pubsub, 'on');
  const events = [window, document].map(target => ({
    target,
    spy: t.mock.method(target, 'addEventListener'),
  }));
  t.after(() => {
    for (const {
      arguments: [event, handler],
    } of subscriptions.mock.calls)
      pubsub.off(event, handler);
    for (const { target, spy } of events)
      for (const {
        arguments: [event, handler, options],
      } of spy.mock.calls)
        target.removeEventListener(event, handler, options);
    localStorage.clear();
  });
  const requests: { path: string; data: FormData; response: ReturnType<typeof defer<Response>> }[] = [];
  t.mock.method(globalThis, 'fetch', (path: string, init: RequestInit) => {
    if (path.endsWith('/typing')) return Promise.resolve(Response.json({}));
    const response = defer<Response>();
    requests.push({ path, data: init.body as FormData, response });
    return response.promise;
  });
  const data = upgradeData({
    me: { id: 'alice', name: 'Alice', online: true, bot: false },
    names: {},
    contacts: [{ user: peer, lastMsg: { ...original, read: true } }],
    convo: thread,
  });
  const ctrl = new MsgCtrl(data, () => {});
  return { ctrl, data, requests };
}

test('a retry reuses the failed send, accepts socket confirmation after a lost response and preserves the next draft', async t => {
  const { ctrl, data, requests } = await inbox(t);
  ctrl.updateDraft('My analysis');
  const first = ctrl.post(ctrl.draft);
  assert.equal(await ctrl.post(ctrl.draft), false);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/inbox/bob');
  const nonce = requests[0].data.get('nonce');
  assert.ok(nonce);
  const id = 'alice_' + nonce;
  requests[0].response.reject(new Error('offline'));
  assert.equal(await first, false);
  assert.equal(data.convo!.msgs[0].pending, 'failed');
  assert.equal(ctrl.draft, 'My analysis');
  const retry = ctrl.post(ctrl.draft);
  assert.equal(requests[1].data.get('nonce'), nonce);
  assert.equal(requests[1].data.get('text'), 'My analysis');
  ctrl.updateDraft('Second variation');
  pubsub.emit('socket.in.msgChanged', {
    user: 'bob',
    kind: 'new',
    msg: { id, user: 'alice', text: 'My analysis', date: 200 },
  });
  requests[1].response.reject(new Error('response lost'));
  assert.equal(await retry, true);
  assert.deepEqual(
    data.convo!.msgs.map(m => m.id),
    [id, 'first'],
  );
  assert.equal(data.convo!.msgs[0].pending, undefined);
  assert.equal(data.contacts[0].lastMsg.id, id);
  assert.equal(ctrl.draft, 'Second variation');
  assert.equal(ctrl.textStore?.get(), 'Second variation');
});

test('a removed conversation stays closed when older messages, contact list and refresh arrive late', async t => {
  const { ctrl, data, requests } = await inbox(t);
  ctrl.updateDraft('Unsent');
  ctrl.toggleSelect(data.convo!.msgs[0]);
  const older = ctrl.getMore();
  const contacts = ctrl.refreshContacts();
  const refresh = ctrl.openConvo('bob', true);
  assert.deepEqual(
    requests.map(r => r.path),
    ['/inbox/bob?view=conversation&before=100&cursor=first', '/inbox', '/inbox/bob?view=conversation'],
  );
  pubsub.emit('socket.in.msgThreadRemoved', { user: 'bob' });
  requests[2].response.resolve(Response.json({ convo: thread }));
  requests[1].response.resolve(Response.json({ contacts: [{ user: peer, lastMsg: original }] }));
  requests[0].response.resolve(
    Response.json({ convo: { ...thread, msgs: [{ ...original, id: 'older', date: 50 }] } }),
  );
  await Promise.all([older, contacts, refresh]);
  assert.equal(ctrl.pane, 'side');
  assert.equal(window.location.pathname, '/inbox');
  assert.equal(data.convo, undefined);
  assert.deepEqual(data.contacts, []);
  assert.equal(ctrl.conversations.has('bob'), false);
  assert.equal(ctrl.selected.size, 0);
  assert.equal(ctrl.textStore?.get(), null);
  assert.equal(ctrl.draft, '');
});

test('older-page retry merges edits and delivery receipts that arrived before the snapshot', async t => {
  const { ctrl, data, requests } = await inbox(t);
  const first = ctrl.getMore();
  await ctrl.getMore();
  assert.equal(requests.length, 1);
  requests[0].response.resolve(new Response(null, { status: 503 }));
  await first;
  assert.equal(ctrl.error, true);
  assert.deepEqual(ctrl.canGetMoreSince, thread.next);
  const retry = ctrl.getMore();
  assert.equal(requests[1].path, requests[0].path);
  const old = { ...original, id: 'older', date: 50 };
  pubsub.emit('socket.in.msgChanged', {
    user: 'bob',
    kind: 'update',
    msg: { ...old, revision: 2, text: 'Corrected' },
  });
  pubsub.emit('socket.in.msgChanged', {
    user: 'bob',
    kind: 'update',
    msg: { ...old, revision: 1, text: 'Superseded' },
  });
  pubsub.emit('socket.in.msgReceipt', { user: 'bob', receipts: [{ id: 'older', deliveredAt: 60 }] });
  pubsub.emit('socket.in.msgReceipt', { user: 'bob', receipts: [{ id: 'older', readAt: 80 }] });
  requests[1].response.resolve(Response.json({ convo: { ...thread, msgs: [original, old], next: null } }));
  await retry;
  assert.deepEqual(
    data.convo!.msgs.map(m => m.id),
    ['first', 'older'],
  );
  const restored = data.convo!.msgs[1];
  assert.equal(restored.text, 'Corrected');
  assert.equal(restored.deliveredAt?.getTime(), 60);
  assert.equal(restored.readAt?.getTime(), 80);
  assert.equal(ctrl.canGetMoreSince, undefined);
});

test('a visible message waits for focus and dialog dismissal before one read acknowledgement', async t => {
  const { ctrl, data, requests } = await inbox(t);
  const incoming = { ...data.convo!.msgs[0], user: 'bob', id: 'incoming', deliveredAt: new Date(120) };
  const another = { ...incoming, id: 'outside' };
  data.convo!.msgs.unshift(incoming, another);
  t.mock.method(ctrl.readVisibility, 'messages', () => [incoming]);
  let focused = false;
  t.mock.method(document, 'hasFocus', () => focused);
  ctrl.setRead();
  assert.equal(requests.length, 0);
  const dialog = document.createElement('dialog');
  dialog.open = true;
  document.body.append(dialog);
  focused = true;
  window.dispatchEvent(new window.Event('focus'));
  assert.equal(requests.length, 0);
  dialog.open = false;
  dialog.dispatchEvent(new window.Event('close'));
  dialog.remove();
  ctrl.setRead();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/inbox/bob/receipt');
  assert.equal(requests[0].data.get('ids'), 'incoming');
  assert.equal(requests[0].data.get('read'), 'true');
  requests[0].response.resolve(Response.json({ receipts: [{ id: incoming.id, readAt: 140 }] }));
  await nextTurn();
  assert.equal(incoming.readAt?.getTime(), 140);
  assert.equal(another.readAt, undefined);
  ctrl.setRead();
  assert.equal(requests.length, 1);
});
