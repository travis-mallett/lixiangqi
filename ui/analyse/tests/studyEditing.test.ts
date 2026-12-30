import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, h, init } from 'snabbdom';

import { XIANGQI_START_FEN } from 'lib/game/xiangqi';

import { GlyphForm } from '../src/annotations/glyphForm';
import type AnalyseCtrl from '../src/ctrl';
import { StudyPersistence } from '../src/persistence';
import { DescriptionCtrl } from '../src/study/description';
import { render as lessonEditor } from '../src/study/gamebook/gamebookEdit';
import type { ChapterPreview, StudyChapterConfig, StudyData } from '../src/study/interfaces';
import type StudyCtrl from '../src/study/studyCtrl';
import { StudyForm, type FormData } from '../src/study/studyForm';

document.documentElement.lang = 'en';
const { TagsForm, renderPgnTags } = await import('../src/pgn/tagsForm');

document.documentElement.lang = 'en';
const { StudyChapterEditForm } = await import('../src/study/chapterEditForm');

test('initial study settings stay in setup mode until saved or dismissed, never on reopen', t => {
  t.mock.timers.enable({ apis: ['Date'] });
  for (const initial of [true, false]) {
    const saved: boolean[] = [];
    const form = new StudyForm(
      (_, replaceInitial) => saved.push(replaceInitial),
      () => ({ initialSetup: initial ? 'blank' : undefined }) as StudyData,
      () => {},
    );
    assert.equal(form.open(), initial);
    if (!initial) form.open.toggle();
    t.mock.timers.tick(30_000);
    form.save({} as FormData);
    assert.equal(form.open(), false);
    form.save({} as FormData);
    form.open.toggle();
    form.save({} as FormData);
    assert.deepEqual(saved, [initial, false]);
  }
  const dismissed = new StudyForm(
    () => {},
    () => ({ initialSetup: 'blank' }) as StudyData,
    () => {},
  );
  dismissed.open(false);
  dismissed.open.toggle();
  assert.equal(dismissed.isNew, false);
});

test('a new clone can save its settings without replacing its first chapter', () => {
  for (const from of [{ study: 'original' }, { game: 'original' }, { relay: null }]) {
    const saved: boolean[] = [];
    const form = new StudyForm(
      (_, replaceInitial) => saved.push(replaceInitial),
      () => ({ initialSetup: 'populated', from }) as StudyData,
      () => {},
    );
    assert.equal(form.open(), true);
    form.save({} as FormData);
    assert.deepEqual(saved, [false]);
  }
});

test('description writes retain their chapter and flush the latest text before leaving', () => {
  let chapter = 'one';
  const sent: unknown[] = [];
  const ctrl = new DescriptionCtrl(
    '',
    text => {
      const id = chapter;
      return () => sent.push({ id, text });
    },
    () => {},
  );
  ctrl.save('First');
  ctrl.save('Latest');
  chapter = 'two';
  ctrl.set('Other chapter');
  assert.deepEqual(sent, [
    { id: 'one', text: 'First' },
    { id: 'one', text: 'Latest' },
  ]);
  assert.equal(ctrl.text, 'Other chapter');
});

test('rapid independent tag and glyph edits are neither dropped nor retargeted', () => {
  const sent: unknown[] = [];
  const root = {
    data: { chapter: { id: 'one' } },
    vm: { mode: { write: true } },
    isWriting: () => true,
    members: { canContribute: () => true },
    makeChange: (type: string, data: unknown) => sent.push({ type, data }),
  } as unknown as StudyCtrl;
  const ctrl = { study: root, path: 'i1i2/i10i9', redraw: () => {} } as unknown as AnalyseCtrl;
  ctrl.persistence = new StudyPersistence(ctrl, root);
  const tags = new TagsForm(ctrl, []);
  tags.submit('Event', 'Example');
  tags.submit('Red', 'Alice');
  tags.submit('Black', 'Bob');
  const glyphs = new GlyphForm(ctrl);
  glyphs.toggleGlyph(1);
  glyphs.toggleGlyph(2);
  glyphs.toggleGlyph(3);
  assert.deepEqual(
    sent.slice(3),
    [1, 2, 3].map(id => ({ type: 'toggleGlyph', data: { id, ch: 'one', path: ctrl.path } })),
  );
  root.data.chapter.id = 'two';
  assert.equal((sent[2] as { data: { chapterId: string } }).data.chapterId, 'one');
});

test('the study tag field validates the selected option after a redraw without a change event', () => {
  const ctrl = {
    persistence: { getTags: () => [], canWrite: () => true, scopeId: () => 'chapter1', setTag: () => {} },
    data: { game: { variant: { name: 'Xiangqi' } } },
  } as unknown as AnalyseCtrl;
  const tags = new TagsForm(ctrl, ['RedElo', 'RedTitle', 'RedPlayerId', 'Date', 'Result']);
  const patch = init([attributesModule]);
  const mount = document.createElement('div');
  document.body.append(mount);
  let tree = patch(mount, renderPgnTags(tags, true));
  const table = tree.elm as HTMLTableElement;
  try {
    const select = table.querySelector('select')!;
    const input = table.querySelector('input')!;
    select.value = 'RedElo';
    select.dispatchEvent(new window.Event('change'));
    assert.equal(document.activeElement, input);
    input.value = 'IGM';
    assert.equal(input.checkValidity(), false);
    input.value = '1500';
    assert.equal(input.checkValidity(), true);
    select.focus();
    assert.equal(input.value, '');
    input.value = '1500';

    // An option disappearing after submission can advance the selection silently.
    select.value = 'RedTitle';
    tree = patch(tree, renderPgnTags(tags, true));
    assert.equal(document.activeElement, select);
    assert.equal(input.checkValidity(), false);
    input.value = 'IGM';
    assert.equal(input.checkValidity(), true);

    select.value = 'RedPlayerId';
    tree = patch(tree, renderPgnTags(tags, true));
    input.value = 'oops';
    assert.equal(input.checkValidity(), false);
    input.value = 'xq-db:A-b_1.2';
    assert.equal(input.checkValidity(), true);

    select.value = 'Date';
    tree = patch(tree, renderPgnTags(tags, true));
    assert.equal(input.title, 'yyyy.mm.dd or ????.??.??');
    input.value = '2026.12.24';
    assert.equal(input.checkValidity(), true);

    select.value = 'Result';
    patch(tree, renderPgnTags(tags, true));
    assert.equal(input.hasAttribute('title'), false);
    assert.equal(input.hasAttribute('pattern'), false);
    assert.equal(document.activeElement, select);
  } finally {
    table.remove();
  }
});

function preview(id: string, name: string): ChapterPreview {
  return {
    id,
    name,
    fen: XIANGQI_START_FEN,
    position: { initialFen: XIANGQI_START_FEN, moves: [], ruleset: 'tiantian-v1' },
    orientation: 'red',
    playing: false,
  };
}

function config({ id, name }: ChapterPreview): StudyChapterConfig {
  return { id, name, practice: false, gamebook: false };
}

test('late chapter configuration responses cannot reopen or replace the selected editor', async () => {
  const responses: ((data: StudyChapterConfig) => void)[] = [];
  const form = new StudyChapterEditForm(
    () => {},
    () => new Promise(resolve => responses.push(resolve)),
    false,
    () => {},
  );
  const one = preview('one', 'One');
  const two = preview('two', 'Two');
  form.open(one);
  form.open(two);
  responses[0](config(one));
  await Promise.resolve();
  assert.equal(form.current(), two);
  form.current(null);
  responses[1](config(two));
  await Promise.resolve();
  assert.equal(form.current(), null);
});

test('failed chapter configuration loading can be retried', async () => {
  let requests = 0;
  const data = preview('one', 'One');
  const loaded = config(data);
  const form = new StudyChapterEditForm(
    () => {},
    async () => {
      if (++requests === 1) throw new Error('offline');
      return loaded;
    },
    false,
    () => {},
  );
  form.open(data);
  await Promise.resolve();
  assert.equal(form.failed, true);
  form.open(data);
  await Promise.resolve();
  assert.equal(form.failed, false);
  assert.equal(form.current(), loaded);
});

test('lesson edits follow a reloaded node and flush to their captured position on navigation', t => {
  const originalAsset = site.asset;
  site.asset = { loadCssPath: () => {} } as unknown as Site['asset'];
  t.after(() => {
    site.asset = originalAsset;
  });
  const sent: unknown[] = [];
  const makeNode = () => ({ comments: [], children: [], gamebook: {} });
  const ctrl = {
    node: makeNode(),
    path: '',
    data: { orientation: 'red' },
    turnColor: () => 'red',
    tree: { parentNode: () => ({ children: [] }), nodeAtPath: () => ctrl.node },
    study: { data: { chapter: { id: 'chapter1' } } },
    socket: { send: (type: string, data: unknown) => sent.push({ type, data }) },
  } as unknown as AnalyseCtrl;
  const patch = init([]);
  const mount = document.createElement('div');
  document.body.append(mount);
  let vnode = patch(mount, lessonEditor(ctrl));
  ctrl.node = { ...ctrl.node, gamebook: {} };
  vnode = patch(vnode, lessonEditor(ctrl));
  const el = (vnode.elm as HTMLElement).querySelector('textarea')!;
  el.value = 'First';
  el.dispatchEvent(new window.Event('input'));
  el.value = 'Final';
  el.dispatchEvent(new window.Event('input'));
  assert.equal(ctrl.node.gamebook?.hint, 'Final');
  ctrl.path = 'i1i2';
  vnode = patch(vnode, h('div'));
  assert.deepEqual(sent, [
    { type: 'setGamebook', data: { ch: 'chapter1', path: '', gamebook: { hint: 'First' } } },
    { type: 'setGamebook', data: { ch: 'chapter1', path: '', gamebook: { hint: 'Final' } } },
  ]);
  (vnode.elm as HTMLElement).remove();
});
