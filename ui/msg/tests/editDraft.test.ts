import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import type { Convo, Msg } from '../src/interfaces';

Object.assign(globalThis, { history: window.history, AbortController: window.AbortController });
mock.module(new URL('../src/network.ts', import.meta.url).href, {
  namedExports: {
    ...(await import('../src/network')),
    websocketHandler: () => () => true,
    typing: async () => {},
  },
});
const { default: MsgCtrl } = await import('../src/ctrl');

const message = (id: string): Msg => ({
  id,
  text: 'Original text',
  user: 'bob',
  date: new Date(),
  revision: 0,
  history: [],
  reactions: [],
});

const conversation = (id: string, msg: Msg): Convo => ({
  user: { id, name: id, online: true },
  msgs: [msg],
  pinned: [],
  postable: true,
  relations: {},
});

for (const change of [
  'none',
  'refresh',
  'text',
  'reopened',
  'retained attachment',
  'new attachment',
  'reply',
  'other edit',
  'other chat',
  'duplicate save',
  'failure',
  'failure after switch',
]) {
  test('delayed inbox edit completion after ' + change, async t => {
    t.mock.method(globalThis, 'setInterval', () => 0);
    localStorage.clear();
    const original = message('first');
    if (change === 'retained attachment') original.attachments = ['existing'];
    const convo = conversation('alice', original);
    const other = message('second');
    const gate = Promise.withResolvers<Response>();
    const started = Promise.withResolvers<void>();
    const edits: RequestInit[] = [];
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      if (url === '/inbox/alice?view=conversation') return Response.json({ convo });
      if (url === '/inbox/carol?view=conversation')
        return Response.json({ convo: conversation('carol', other) });
      if (url !== '/inbox/alice/messages/first') throw new Error('unexpected request ' + url);
      edits.push(init);
      started.resolve();
      if (edits.length === 1) return gate.promise;
      return Response.json({ msg: { ...original, revision: 2, text: 'Keep this draft' } });
    });
    const ctrl = new MsgCtrl(
      { contacts: [], names: {}, me: { id: 'bob', name: 'bob', online: true, bot: false }, convo },
      () => {},
    );
    ctrl.compose(original, true);
    ctrl.updateDraft('Submitted');
    const pending = ctrl.post(ctrl.draft);
    await started.promise;
    if (change === 'refresh') await ctrl.openConvo('alice', true);
    if (change === 'other chat' || change === 'failure after switch') await ctrl.openConvo('carol');
    assert.equal(ctrl.error, false);
    if (change === 'reopened') {
      ctrl.cancelCompose();
      ctrl.compose(original, true);
    }
    if (change === 'reply') ctrl.compose(other);
    if (change === 'other edit' || change === 'other chat' || change === 'failure after switch')
      ctrl.compose(other, true);
    if (change === 'new attachment')
      ctrl.attachments!.items.push({ file: new File(['abc'], 'new.txt'), generation: 0, state: 'local' });
    else if (!['none', 'refresh', 'duplicate save', 'failure'].includes(change))
      ctrl.updateDraft('Keep this draft');
    const staged = ctrl.attachments;
    const duplicate = change === 'duplicate save' ? ctrl.post(ctrl.draft) : undefined;
    if (change.startsWith('failure')) {
      gate.resolve(new Response('offline', { status: 500 }));
      assert.equal(await pending, false);
      assert.equal(ctrl.error, change === 'failure');
      assert.equal(ctrl.draft, change === 'failure' ? 'Submitted' : 'Keep this draft');
      if (change === 'failure after switch') assert.equal(ctrl.submissionError, '');
      return;
    }
    gate.resolve(Response.json({ msg: { ...original, revision: 1, text: 'Submitted' } }));
    assert.equal(await pending, true);
    if (duplicate) assert.equal(await duplicate, false);
    assert.equal(edits.length, 1);
    if (change === 'none' || change === 'refresh' || change === 'duplicate save') {
      assert.equal(ctrl.editing, undefined);
      assert.equal(ctrl.data.convo?.msgs[0].text, 'Submitted');
      return;
    }
    assert.equal(ctrl.draft, change === 'new attachment' ? 'Submitted' : 'Keep this draft');
    if (change === 'reply') return assert.equal(ctrl.replyTo, other);
    assert.equal(ctrl.attachments, staged);
    if (change === 'other edit' || change === 'other chat') return assert.equal(ctrl.editing, other);
    assert.equal(ctrl.editing?.revision, 1);
    if (change === 'new attachment') return assert.equal(staged?.items.length, 1);
    assert.equal(await ctrl.post(ctrl.draft), true);
    assert.equal(edits.length, 2);
    const second = edits[1];
    assert.equal(second.method?.toUpperCase(), 'POST');
    assert.equal(new Headers(second.headers).get('X-Requested-With'), 'XMLHttpRequest');
    const form = second.body as FormData;
    assert.equal(form.get('revision'), '1');
    assert.equal(form.get('value'), 'Keep this draft');
    assert.equal(form.get('attachments'), change === 'retained attachment' ? 'existing' : '');
    assert.equal(ctrl.editing, undefined);
    assert.equal(ctrl.data.convo?.msgs[0].revision, 2);
  });
}

for (const change of [
  'added',
  'removed',
  'local removal',
  'local addition',
  'over limit',
  'newer revision',
]) {
  test('saving a reopened edit keeps the right files after ' + change, async t => {
    t.mock.method(globalThis, 'setInterval', () => 0);
    localStorage.clear();
    const original = message('first');
    original.attachments = ['removed', 'local removal'].includes(change) ? ['old'] : [];
    const accepted = change === 'removed' ? [] : [...original.attachments, 'published'];
    const gate = Promise.withResolvers<Response>();
    const started = Promise.withResolvers<void>();
    const edits: FormData[] = [];
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      if (url.endsWith('/policy'))
        return Response.json({ enabled: true, maxCount: change === 'over limit' ? 1 : 3, maxBytes: 100 });
      if (url.endsWith('?meta=1'))
        return Response.json({ name: 'published.txt', size: 3, mime: 'text/plain' });
      if (url.endsWith('?action=remove')) return new Response(null, { status: 204 });
      if (url !== '/inbox/alice/messages/first') throw new Error('unexpected request ' + url);
      edits.push(init.body as FormData);
      started.resolve();
      if (edits.length === 1) return gate.promise;
      return Response.json({ msg: { ...original, revision: 3, text: 'Second' } });
    });
    const ctrl = new MsgCtrl(
      {
        contacts: [],
        names: {},
        me: { id: 'bob', name: 'bob', online: true, bot: false },
        convo: conversation('alice', original),
      },
      () => {},
    );
    const add = (id: string) =>
      ctrl.attachments!.items.push({
        file: new File(['abc'], id + '.txt'),
        id,
        generation: 0,
        state: 'ready',
      });
    ctrl.compose(original, true);
    if (change === 'removed') ctrl.attachments!.items.pop();
    else add('published');
    ctrl.updateDraft('First');
    const pending = ctrl.post(ctrl.draft);
    await started.promise;
    assert.equal(edits[0].get('attachments'), accepted.join(','));
    ctrl.cancelCompose();
    const newer = { ...original, revision: 2, attachments: ['latest'] };
    if (change === 'newer revision') ctrl.receiveChange('alice', newer, 'update');
    ctrl.compose(change === 'newer revision' ? newer : original, true);
    ctrl.updateDraft('Second');
    const draft = ctrl.attachments!;
    const root = document.createElement('div');
    await draft.mount(root, null, () => {});
    t.after(() => draft.unmount());
    if (change === 'local removal') root.querySelector<HTMLButtonElement>('[data-action="remove0"]')!.click();
    if (change === 'local addition' || change === 'over limit') add('local');
    gate.resolve(Response.json({ msg: { ...original, revision: 1, attachments: accepted, text: 'First' } }));
    assert.equal(await pending, true);
    assert.equal(ctrl.draft, 'Second');
    assert.equal(ctrl.attachments, draft);
    if (change === 'over limit') {
      assert.deepEqual(draft.ids, ['published', 'local']);
      assert.equal(await ctrl.post(ctrl.draft), false);
      assert.equal(edits.length, 1);
      root.querySelector<HTMLButtonElement>('[data-action="remove1"]')!.click();
    }
    const expected =
      change === 'newer revision'
        ? 'latest'
        : change === 'removed'
          ? ''
          : change === 'local addition'
            ? 'published,local'
            : 'published';
    assert.equal(await ctrl.post(ctrl.draft), true);
    assert.equal(edits[1].get('revision'), change === 'newer revision' ? '2' : '1');
    assert.equal(edits[1].get('replaceAttachments'), 'true');
    assert.equal(edits[1].get('attachments'), expected);
  });
}

for (const finish of ['close', 'cancel', 'revoke', 'save again']) {
  test('accepted edit media survives ' + finish + ' and releases the local preview once', async t => {
    t.mock.method(globalThis, 'setInterval', () => 0);
    localStorage.clear();
    const revoke = t.mock.method(URL, 'revokeObjectURL', () => {});
    const original = message('photo');
    const gate = Promise.withResolvers<Response>();
    const started = Promise.withResolvers<void>();
    const requests: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      requests.push(url);
      if (url.includes('/draft/')) return new Response(null, { status: 204 });
      started.resolve();
      if (requests.length === 1) return gate.promise;
      assert.equal((init.body as FormData).get('attachments'), 'image');
      return Response.json({ msg: { ...original, revision: 2, attachments: ['image'] } });
    });
    const ctrl = new MsgCtrl(
      {
        contacts: [],
        names: {},
        me: { id: 'bob', name: 'bob', online: true, bot: false },
        convo: conversation('alice', original),
      },
      () => {},
    );
    ctrl.compose(original, true);
    const draft = ctrl.attachments!;
    draft.items.push({
      id: 'image',
      file: new File(['abc'], 'photo.png'),
      preview: 'blob:local',
      generation: 0,
      state: 'ready',
    });
    const pending = ctrl.post(ctrl.draft);
    await started.promise;
    if (finish !== 'close') ctrl.updateDraft('Second');
    gate.resolve(Response.json({ msg: { ...original, revision: 1, attachments: ['image'] } }));
    assert.equal(await pending, true);
    if (finish !== 'close') {
      assert.equal(draft.items[0].retained, true);
      assert.equal(draft.items[0].preview, '/attachment/msg/item/image');
      if (finish === 'save again') assert.equal(await ctrl.post(ctrl.draft), true);
      if (finish === 'cancel') ctrl.cancelCompose();
      if (finish === 'revoke') draft.revoke();
    }
    assert.deepEqual(requests, Array(finish === 'save again' ? 2 : 1).fill('/inbox/alice/messages/photo'));
    assert.deepEqual(
      revoke.mock.calls.map(call => call.arguments),
      [['blob:local']],
    );
  });
}

for (const scenario of ['same editor', 'reopened', 'self', 'equal refresh', 'unrelated']) {
  test('media revocation during a delayed edit: ' + scenario, async t => {
    t.mock.method(globalThis, 'setInterval', () => 0);
    localStorage.clear();
    const original = {
      ...message('first'),
      attachments: ['old'],
      attachmentLayout: { old: { mime: 'image/png' } },
    };
    const convo = conversation('alice', original);
    const accepted = {
      ...original,
      revision: 1,
      text: 'Submitted',
      attachments: ['old', 'new'],
      attachmentLayout: { new: { mime: 'image/png' } },
    };
    const gate = Promise.withResolvers<Response>();
    const started = Promise.withResolvers<void>();
    const edits: FormData[] = [];
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      if (url === '/inbox/alice?view=conversation')
        return Response.json({
          convo: conversation('alice', { ...accepted, attachments: [], attachmentLayout: undefined }),
        });
      if (url.endsWith('?action=remove')) return new Response(null, { status: 204 });
      if (url !== '/inbox/alice/messages/first') throw new Error('unexpected request ' + url);
      edits.push(init.body as FormData);
      started.resolve();
      return edits.length === 1 ? gate.promise : Response.json({ msg: { ...message('first'), revision: 2 } });
    });
    const ctrl = new MsgCtrl(
      {
        contacts: [{ user: convo.user, lastMsg: { ...original, read: true } }],
        names: {},
        me: { id: 'bob', name: 'bob', online: true, bot: false },
        convo,
      },
      () => {},
    );
    ctrl.compose({ ...original }, true);
    ctrl.attachments!.items.push({
      file: new File(['abc'], 'new.txt'),
      id: 'new',
      generation: 0,
      state: 'ready',
    });
    ctrl.updateDraft('Submitted');
    const pending = ctrl.post(ctrl.draft);
    await started.promise;
    if (scenario === 'reopened') ctrl.compose({ ...original }, true);
    ctrl.updateDraft('Keep this');
    const revoked = scenario !== 'unrelated';
    ctrl.revokeMedia(scenario === 'self' ? 'bob' : revoked ? 'alice' : 'carol');
    if (scenario === 'equal refresh') await ctrl.openConvo('alice', true);
    gate.resolve(Response.json({ msg: accepted }));
    assert.equal(await pending, true);
    assert.equal(ctrl.draft, 'Keep this');
    const expected = revoked ? [] : accepted.attachments;
    for (const row of [ctrl.editing!, ctrl.data.convo!.msgs[0], ctrl.data.contacts[0].lastMsg]) {
      assert.equal(row.revision, 1);
      assert.deepEqual(row.attachments, expected);
      assert.deepEqual(row.attachmentLayout, revoked ? undefined : accepted.attachmentLayout);
    }
    assert.deepEqual(ctrl.attachments!.ids, expected);
    assert.equal(await ctrl.post(ctrl.draft), true);
    assert.equal(edits[1].get('revision'), '1');
    assert.equal(edits[1].get('attachments'), expected.join(','));
  });
}

for (const scenario of ['current', 'older', 'unrelated', 'reauthorized']) {
  test('media revocation during a conversation read: ' + scenario, async t => {
    t.mock.method(globalThis, 'setInterval', () => 0);
    localStorage.clear();
    const file = {
      ...message('earlier'),
      attachments: ['old'],
      attachmentLayout: { old: { mime: 'image/png' } },
    };
    const convo = conversation('alice', message('latest'));
    convo.next = { id: 'latest', before: Date.now() };
    const gate = Promise.withResolvers<Response>();
    const started = Promise.withResolvers<void>();
    t.mock.method(globalThis, 'fetch', async (url: string) => {
      if (!url.startsWith('/inbox/alice?view=conversation')) throw new Error('unexpected request ' + url);
      started.resolve();
      return gate.promise;
    });
    const ctrl = new MsgCtrl(
      { contacts: [], names: {}, me: { id: 'bob', name: 'bob', online: true, bot: false }, convo },
      () => {},
    );
    const pending = scenario === 'older' ? ctrl.getMore() : ctrl.openConvo('alice', true);
    await started.promise;
    ctrl.revokeMedia(scenario === 'unrelated' ? 'carol' : 'alice');
    if (scenario === 'reauthorized')
      ctrl.receiveChange('alice', { ...file, revision: 1, attachments: ['authorized'] }, 'update');
    gate.resolve(Response.json({ convo: { ...conversation('alice', file), pinned: [file] } }));
    await pending;
    const rows = ctrl.data.convo!.msgs.filter(m => m.id === file.id);
    if (scenario === 'reauthorized') {
      assert.deepEqual(rows[0].attachments, ['authorized']);
      return;
    }
    if (scenario !== 'older') rows.push(...ctrl.data.convo!.pinned);
    assert.equal(rows.length, scenario === 'older' ? 1 : 2);
    for (const row of rows) {
      assert.deepEqual(row.attachments, scenario === 'unrelated' ? file.attachments : []);
      assert.deepEqual(row.attachmentLayout, scenario === 'unrelated' ? file.attachmentLayout : undefined);
    }
  });
}

for (const kind of ['send', 'pin']) {
  test('media revocation redacts a pending ' + kind + ' without blocking later authorized media', async t => {
    t.mock.method(globalThis, 'setInterval', () => 0);
    localStorage.clear();
    const original = { ...message('first'), attachments: ['old'] };
    const convo = conversation('alice', original);
    const gate = Promise.withResolvers<Response>();
    const started = Promise.withResolvers<void>();
    t.mock.method(globalThis, 'fetch', async (url: string) => {
      if (url === '/inbox/alice?view=conversation')
        return Response.json({
          convo: conversation('alice', { ...message('new'), attachments: ['allowed'] }),
        });
      if (url !== (kind === 'send' ? '/inbox/alice' : '/inbox/alice/messages/first'))
        throw new Error('unexpected request ' + url);
      started.resolve();
      return gate.promise;
    });
    const ctrl = new MsgCtrl(
      {
        contacts: [{ user: convo.user, lastMsg: { ...original, read: true } }],
        names: {},
        me: { id: 'bob', name: 'bob', online: true, bot: false },
        convo,
      },
      () => {},
    );
    if (kind === 'send') {
      ctrl.updateDraft('Send');
      ctrl.attachments!.items.push({
        file: new File(['abc'], 'x.txt'),
        id: 'x',
        generation: 0,
        state: 'ready',
      });
    }
    const pending = kind === 'send' ? ctrl.post(ctrl.draft) : ctrl.act(original, 'pin');
    await started.promise;
    const accepted = { ...convo.msgs[0], revision: 1, pending: undefined, pinnedAt: Date.now() };
    assert.deepEqual(accepted.attachments, kind === 'send' ? ['x'] : ['old']);
    ctrl.revokeMedia('alice');
    assert.deepEqual(ctrl.data.contacts[0].lastMsg.attachments, []);
    assert.deepEqual(convo.msgs[0].attachments, []);
    gate.resolve(Response.json({ msg: accepted }));
    assert.equal(await pending, true);
    assert.deepEqual(convo.msgs[0].attachments, []);
    assert.deepEqual(convo.pinned[0].attachments, []);
    assert.deepEqual(ctrl.data.contacts[0].lastMsg.attachments, []);
    await ctrl.openConvo('alice', true);
    assert.deepEqual(ctrl.data.convo!.msgs[0].attachments, ['allowed']);
  });
}
