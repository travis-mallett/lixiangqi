import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, h, init } from 'snabbdom';
import type Sortable from 'sortablejs';

import type StudyCtrl from '../src/study/studyCtrl';

document.documentElement.lang = 'en';
const { ChapterReload, view } = await import('../src/study/studyChapters');

test('chapter imports keep the active preview until the list and the requested chapter arrive together', () => {
  const reload = new ChapterReload();
  reload.added('first');
  reload.added('last');
  reload.added(); // another contributor also added a chapter
  assert.deepEqual(reload.take('current', false), { chapterId: 'last', withChapters: true });
  assert.deepEqual(reload.take('last', false), { chapterId: 'last', withChapters: false });
});

test('chapter refresh respects shared position and explicit navigation', () => {
  const reload = new ChapterReload();
  reload.added('first');
  assert.deepEqual(reload.take('current', true), { chapterId: undefined, withChapters: true });
  reload.added('second');
  reload.cancelFocus();
  assert.deepEqual(reload.take('chosen', false), { chapterId: 'chosen', withChapters: true });
  reload.added();
  assert.deepEqual(reload.take('current', false), { chapterId: 'current', withChapters: true });
});

test('chapter selection and editing are independent keyboard buttons on the same sortable row', t => {
  const previous = globalThis.MouseEvent;
  globalThis.MouseEvent = window.MouseEvent;
  t.after(() => {
    globalThis.MouseEvent = previous;
  });
  const chapter = { id: 'first', name: 'Cannon' };
  const select = t.mock.fn();
  const edit = t.mock.fn();
  let editable = true;
  const ctrl = {
    chapters: {
      list: { all: () => [chapter], get: () => chapter, size: () => 1 },
      scroller: { request() {}, scrollIfNeeded() {} },
      editForm: { isEditing: () => false, toggle: edit },
    },
    members: { canContribute: () => editable },
    currentChapter: () => chapter,
    setChapter: select,
    vm: {},
  } as unknown as StudyCtrl;

  const patch = init([attributesModule]);
  const host = document.createElement('div');
  const node = patch(host.appendChild(document.createElement('main')), view(ctrl));
  const row = host.querySelector<HTMLElement>('[data-id="first"]')!;
  const buttons = row.querySelectorAll('button');
  assert.equal(buttons.length, 2);
  assert.equal(row.querySelector('button button'), null);
  assert.equal(buttons[0].getAttribute('aria-current'), 'true');
  buttons[1].click();
  assert.equal(edit.mock.calls[0].arguments[0], chapter);
  assert.equal(select.mock.callCount(), 0);
  buttons[0].click();
  assert.equal(select.mock.calls[0].arguments[0], chapter.id);
  editable = false;
  patch(node, view(ctrl));
  assert.equal(row.querySelectorAll('button').length, 1);
});

test('member actions are separate buttons with owner and participant permissions', async t => {
  const { view: membersView } = await import('../src/study/studyMembers');
  const kick = t.mock.fn();
  const leave = t.mock.fn();
  let owner = true;
  let configured: string | null = null;
  const member = { user: { id: 'alice', name: 'Alice' }, role: 'r' };
  const ctrl = {
    members: {
      opts: { myId: 'alice' },
      isOwner: () => owner,
      ordered: () => [member],
      active: new Map(),
      isOnline: () => false,
      canContribute: () => owner,
      config: (id?: string | null) => (id === undefined ? configured : (configured = id)),
      kick,
      leave,
    },
    data: { admin: true },
    redraw() {},
  } as unknown as StudyCtrl;
  const patch = init([attributesModule]);
  const host = document.createElement('div');
  let tree = patch(host.appendChild(document.createElement('main')), membersView(ctrl));
  const list = host.querySelector<HTMLElement>('.study-list')!;
  list.scrollTo = () => {};
  const options = list.querySelector<HTMLButtonElement>('button.act')!;
  assert.equal(options.getAttribute('aria-expanded'), 'false');
  options.click();
  tree = patch(tree, membersView(ctrl));
  assert.equal(options.getAttribute('aria-expanded'), 'true');
  list.querySelector<HTMLButtonElement>('.kick button')!.click();
  assert.equal(kick.mock.calls[0].arguments[0], member.user.id);
  options.click();
  owner = false;
  patch(tree, membersView(ctrl));
  assert.equal(list.querySelector('.kick'), null);
  list.querySelector<HTMLButtonElement>('button.act.leave')!.click();
  assert.equal(leave.mock.callCount(), 1);
});

test('chapter sorting belongs to one live, editable list across redraws', async t => {
  const chapters = [
    { id: 'first', name: 'First' },
    { id: 'second', name: 'Second' },
  ];
  let editable = true;
  const sort = t.mock.fn();
  const ctrl = {
    chapters: {
      list: { all: () => chapters, size: () => chapters.length },
      scroller: { request() {}, scrollIfNeeded() {} },
      editForm: { isEditing: () => false },
      sort,
    },
    members: { canContribute: () => editable },
    currentChapter: () => chapters[0],
    vm: {},
  } as unknown as StudyCtrl;

  const destroy = t.mock.fn();
  const create = t.mock.fn((_el: HTMLElement, _options: { onSort: () => void }) => ({
    destroy,
    toArray: () => ['second', 'first'],
  }));
  const requests: { resolve: (module: typeof Sortable) => void; reject: (error: Error) => void }[] = [];
  const previous = site.asset.loadEsm;
  t.after(() => {
    site.asset.loadEsm = previous;
  });
  site.asset.loadEsm = (() =>
    new Promise<typeof Sortable>((resolve, reject) =>
      requests.push({ resolve, reject }),
    )) as typeof site.asset.loadEsm;
  const resolveNext = async () => {
    requests.shift()!.resolve({ create } as unknown as typeof Sortable);
    await Promise.resolve();
  };

  const patch = init([]);
  const host = document.createElement('div');
  let node = patch(host.appendChild(document.createElement('main')), view(ctrl));
  const redraw = () => {
    node = patch(node, view(ctrl));
  };
  redraw();
  redraw();
  assert.equal(requests.length, 1);
  editable = false;
  redraw();
  editable = true;
  redraw();
  await resolveNext();
  assert.equal(create.mock.callCount(), 0);
  redraw();
  assert.equal(requests.length, 1);
  await resolveNext();
  redraw();
  assert.equal(create.mock.callCount(), 1);
  assert.equal(requests.length, 0);
  create.mock.calls[0].arguments[1].onSort();
  assert.deepEqual(
    sort.mock.calls.map(call => call.arguments),
    [[['second', 'first']]],
  );

  chapters.pop();
  redraw();
  assert.equal(destroy.mock.callCount(), 1);
  chapters.push({ id: 'third', name: 'Third' });

  // A failed import must release the pending request so a later redraw can retry.
  const log = t.mock.method(console, 'error', () => {});
  const failure = new Error('module unavailable');
  redraw();
  requests.shift()!.reject(failure);
  await Promise.resolve();
  assert.equal(log.mock.calls[0].arguments[0], failure);
  redraw();
  await resolveNext();
  assert.equal(create.mock.callCount(), 2);
  editable = false;
  redraw();
  assert.equal(destroy.mock.callCount(), 2);

  editable = true;
  redraw();
  patch(node, h('main'));
  await resolveNext();
  assert.equal(create.mock.callCount(), 2);
});
