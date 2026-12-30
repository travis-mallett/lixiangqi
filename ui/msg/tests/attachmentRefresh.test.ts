import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { DraftBoard } from '../src/boardDraft';
import type { Convo, Msg } from '../src/interfaces';

const posts: string[] = [];
let delivery: Promise<Msg> | undefined;
mock.module(new URL('../src/network.ts', import.meta.url).href, {
  namedExports: {
    ...(await import('../src/network')),
    websocketHandler: () => () => true,
    typing: async () => {},
    post: async (to: string) => {
      posts.push(to);
      if (delivery) return delivery;
      // Leave the queued message in its conversation for retry.
      throw new Error('offline');
    },
  },
});
const { default: MsgCtrl } = await import('../src/ctrl');

const conversation = (id: string): Convo => ({
  user: { id, name: id, online: true },
  msgs: [],
  pinned: [],
  postable: true,
  relations: {},
});

function draftBoard(value: string) {
  const board = new DraftBoard({ kind: 'fen', value, inline: false }, () => {}, 0);
  board.dispose();
  board.board = {
    orientation: 'red',
    start: 0,
    frames: [{ fen: value, ply: 0, turn: 'red', check: false, checkmate: false, capture: false, shapes: [] }],
  };
  return board;
}

for (const change of ['start', 'draw', 'replace', 'retry']) {
  test('accepted message keeps a later board draft after ' + change, async t => {
    t.mock.method(globalThis, 'setInterval', () => 0);
    const convo = conversation('alice');
    const ctrl = new MsgCtrl(
      { contacts: [], names: {}, me: { id: 'bob', name: 'bob', online: true, bot: false }, convo },
      () => {},
    );
    const boards = ctrl.boards!;
    let kept = draftBoard('position');
    boards.entries.push(kept, draftBoard('other'));
    if (change === 'retry') {
      assert.equal(await ctrl.post(''), false);
      boards.remove(kept);
      boards.entries.push((kept = draftBoard('position')));
    }
    const gate = Promise.withResolvers<Msg>();
    delivery = gate.promise;
    t.after(() => {
      delivery = undefined;
    });
    const result = change === 'retry' ? ctrl.retry(convo.msgs[0]) : ctrl.post('');
    const submitted = convo.msgs[0];
    assert.equal(submitted.pending, 'sending');
    if (change === 'start') kept.start = 1;
    if (change === 'draw') kept.marks.set(0, [{ orig: 'a1', brush: 'green' }]);
    if (change === 'replace') {
      boards.remove(kept);
      boards.entries.push((kept = draftBoard('position')));
    }
    gate.resolve({ ...submitted, pending: undefined });
    assert.equal(await result, true);
    assert.equal(boards.entries.length, 1);
    assert.equal(boards.entries[0], kept);
  });
}

for (const change of [
  'refresh',
  'switch',
  'blocked',
  'read-only',
  'draft',
  'reply',
  'remove board',
  'new board',
  'change board',
  'draw',
]) {
  test('pending attachment upload across ' + change, async t => {
    posts.length = 0;
    t.mock.method(globalThis, 'setInterval', () => 0);
    const original = conversation('alice');
    const ctrl = new MsgCtrl(
      {
        contacts: [],
        names: {},
        me: { id: 'bob', name: 'bob', online: true, bot: false },
        convo: original,
      },
      () => {},
    );
    ctrl.draft = 'practice';
    const draft = ctrl.attachments!;
    draft.items.push({ file: new File(['abc'], 'practice.txt'), generation: 0, state: 'local' });
    t.mock.method(draft, 'prepare', async () => true);
    const reply = (id: string): Msg => ({
      id,
      user: 'alice',
      text: id,
      date: new Date(),
      revision: 0,
      reactions: [],
      history: [],
    });
    if (change === 'reply') ctrl.replyTo = reply('original');
    const board = draftBoard('position');
    if (['remove board', 'change board', 'draw'].includes(change)) ctrl.boards!.entries.push(board);
    const sending = ctrl.post(ctrl.draft);
    if (change === 'reply') ctrl.replyTo = reply('replacement');
    if (change === 'remove board') ctrl.boards!.remove(board);
    if (change === 'new board') ctrl.boards!.entries.push(board);
    if (change === 'change board') board.start = 1;
    if (change === 'draw') board.marks.set(0, [{ orig: 'a1', brush: 'green' }]);
    const current = conversation(change === 'switch' ? 'carol' : 'alice');
    if (change === 'blocked') current.relations.in = false;
    if (change === 'read-only') current.postable = false;
    if (change === 'draft') ctrl.draft = 'changed';
    ctrl.data.convo = current;
    Object.assign(draft.items[0], { id: 'attachment', state: 'ready' });
    await sending;
    assert.deepEqual(posts, change === 'refresh' ? ['alice'] : []);
    assert.equal(original.msgs.length, 0);
    assert.equal(current.msgs.length, change === 'refresh' ? 1 : 0);
    assert.deepEqual(draft.ids, ['attachment']);
    if (change === 'reply') assert.equal(ctrl.replyTo?.id, 'replacement');
    if (change === 'new board') assert.equal(ctrl.boards?.entries[0], board);
  });
}
