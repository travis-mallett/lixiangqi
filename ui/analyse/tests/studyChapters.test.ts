import assert from 'node:assert/strict';
import { test } from 'node:test';
import { h, init } from 'snabbdom';
import type Sortable from 'sortablejs';

import type StudyCtrl from '../src/study/studyCtrl';

document.documentElement.lang = 'en';
const { view } = await import('../src/study/studyChapters');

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
