import assert from 'node:assert/strict';
import { test } from 'node:test';

import { defer } from 'lib/async';
import { makeTree } from 'lib/tree';
import { completeNode } from 'lib/tree/node';

import { GameNotebook } from '../src/gameNotebook';
import { SettingsCtrl } from '../src/settingsCtrl';
import { settingsView } from '../src/view/settingsView';
import { stubTranslations, treePosition } from './fixtures';

test('in-game settings render only appearance controls without engine shortcut help', t => {
  stubTranslations(
    t,
    new Proxy(
      {},
      { get: (_, namespace) => new Proxy({}, { get: (_, key) => `${String(namespace)}.${String(key)}` }) },
    ),
    (strings, ...values) => strings.reduce((s, part, i) => s + part + (values[i] ?? ''), ''),
  );
  const view = settingsView(new SettingsCtrl(undefined, true));
  assert.deepEqual(
    [...view.querySelectorAll<HTMLInputElement>('input')].map(input => input.dataset.key),
    ['inline', 'disclosureMode', 'showVariationArrows', 'showMoveAnnotationsOnBoard'],
  );
  assert.equal(view.querySelector('.help-container'), null);
  assert.equal(view.querySelector('.show-all'), null);
});

const node = (id: string, ply: number, children: any[] = [], extras = {}) => ({
  id,
  uci: id,
  ...treePosition(`position-${id}`, ply),
  children,
  ...extras,
});
const root = (children: any[] = []) =>
  completeNode({
    ...treePosition('initial', 0),
    children,
  });
function notebook(recorded: any, saved?: any, ownTurn = false) {
  const ctrl: any = {
    tree: makeTree(recorded),
    treeView: { requestAutoScroll() {} },
    redraw() {},
    commentForm: { flush() {} },
    jump(path: string) {
      this.path = path;
      this.node = this.tree.nodeAtPath(path);
    },
  };
  const notes = new GameNotebook(ctrl);
  notes.restore({
    revision: 0,
    forecastVersion: 0,
    canForecast: true,
    onMyTurn: ownTurn,
    analysis: {
      game: { id: 'abcdefgh', turns: recorded.children[0] ? 1 : 0 },
      player: { id: '1234' },
      tree: recorded,
    } as any,
    data: saved && { root: saved },
  });
  return { notes, ctrl };
}

test('reopening after a failed automatic close preserves conflicting local notes for download', async t => {
  const { notes, ctrl } = notebook(root([node('a1a2', 1)]));
  const tree = ctrl.tree;
  tree.root.comments = [{ id: 'mine', by: { kind: 'unknown' }, text: 'Unsaved draft' }];
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 409 }));
  assert.equal(await notes.flushPlan(), false);
  await notes.load();
  await notes.syncForecasts();
  assert.equal(notes.notesConflict, true);
  assert.equal(notes.canRetry, false);
  assert.equal(ctrl.tree, tree);
  assert.equal(tree.root.comments[0].text, 'Unsaved draft');
  assert.equal(request.mock.callCount(), 1);
});

test('a failed position read retries the full notebook on focus or explicit retry', async t => {
  for (const trigger of ['focus', 'retry']) {
    const { notes, ctrl } = notebook(root([node('a1a2', 1)]));
    const updated = {
      ...ctrl.data,
      game: { ...ctrl.data.game, turns: 2 },
      tree: root([node('a1a2', 1, [node('b10c8', 2)])]),
    };
    let reads = 0;
    const fetch = t.mock.method(globalThis, 'fetch', async () =>
      ++reads === 1
        ? new Response('', { status: 503 })
        : Response.json({ analysis: updated, revision: 0, forecastVersion: 0, canForecast: true }),
    );
    await notes.load();
    assert.equal(String(notes.error), String(i18n.site.notebookLoadFailed));
    assert.equal(notes.canRetry, true);
    assert.equal(ctrl.data.game.turns, 1);
    if (trigger === 'focus') await notes.syncForecasts();
    else await notes.retry();
    assert.equal(ctrl.data.game.turns, 2);
    assert.equal(notes.recordedPath, 'a1a2/b10c8');
    assert.equal(notes.error, '');
    assert.equal(reads, 2);
    fetch.mock.restore();
  }
});

test('a failed or outdated queue read blocks changes until a fresh retry and retains the draft', async t => {
  const { notes, ctrl } = notebook(root([node('a1a2', 1)]));
  const tree = ctrl.tree;
  const line = [{ uci: 'b10c8', ply: 2, san: 'h2+3', fen: 'after' }];
  notes.staged = notes.forecasts = [line];
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++reads === 1) throw new Error('offline');
    return Response.json({ revision: 0, forecastVersion: reads - 1, analysis: ctrl.data });
  });
  await notes.syncForecasts(2);
  assert.equal(String(notes.error), String(i18n.site.notebookLoadFailed));
  assert.equal(notes.canRetry, true);
  await notes.toggleForecasts();
  assert.equal(reads, 1);
  await notes.retry();
  assert.equal(notes.stale, true);
  await notes.syncForecasts();
  assert.equal(notes.stale, false);
  assert.equal(notes.error, '');
  assert.deepEqual(notes.forecasts, []);
  assert.deepEqual(notes.staged, [line]);
  assert.equal(ctrl.tree, tree);
  assert.equal(reads, 3);
});

test('a queue read crossing a local note write compares revisions after the write settles', async t => {
  for (const revision of [0, 1, 2]) {
    const { notes, ctrl } = notebook(root([node('a1a2', 1)]));
    const started = defer<void>();
    const reading = defer<Response>();
    const writing = defer<Response>();
    const request = t.mock.method(
      globalThis,
      'fetch',
      async (_url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') return writing.promise;
        started.resolve();
        return reading.promise;
      },
    );
    const sync = notes.syncForecasts(1);
    await started.promise;
    ctrl.tree.root.comments = [{ id: 'mine', by: { kind: 'unknown' }, text: 'Local edit' }];
    const write = notes.save();
    if (!revision) {
      writing.resolve(Response.json({ revision: 1 }));
      assert.equal(await write, true);
    }
    reading.resolve(Response.json({ revision, forecastVersion: 1, analysis: ctrl.data }));
    if (revision) {
      await new Promise(resolve => setImmediate(resolve));
      writing.resolve(Response.json({ revision: 1 }));
      assert.equal(await write, true);
    }
    await sync;
    assert.equal(notes.notesConflict, revision > 1);
    assert.equal(ctrl.tree.root.comments[0].text, 'Local edit');
    request.mock.restore();
  }
});

test('another session can pause and reactivate a plan without replacing the local analysis or cursor', async t => {
  const { notes, ctrl } = notebook(root([node('a1a2', 1)]));
  const line = [{ uci: 'b10c8', ply: 2, san: 'h2+3', fen: 'after' }];
  notes.staged = notes.forecasts = [line];
  const tree = ctrl.tree;
  const selected = ctrl.node;
  let version = 1;
  const read = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      revision: 0,
      forecastVersion: version,
      forecast: version === 1 ? undefined : { steps: [line] },
      analysis: { game: { turns: 1 } },
    }),
  );
  await notes.syncForecasts(1);
  assert.deepEqual(notes.forecasts, []);
  assert.deepEqual(notes.staged, [line]);
  version++;
  await notes.syncForecasts();
  assert.deepEqual(notes.forecasts, [line]);
  await notes.syncForecasts(1);
  assert.equal(read.mock.callCount(), 2);
  assert.equal(ctrl.tree, tree);
  assert.equal(ctrl.node, selected);
});

test('pausing a remotely activated plan does not write a normalized copy of unchanged notes', async t => {
  const { notes, ctrl } = notebook(root([node('a1a2', 1)]));
  const line = [{ uci: 'b10c8', ply: 2, san: 'h2+3', fen: 'after' }];
  notes.restore({
    revision: 4,
    forecastVersion: 1,
    canForecast: true,
    onMyTurn: false,
    analysis: ctrl.data,
    data: {
      premoves: { anchor: ['a1a2'], lines: [line] },
      root: root([node('a1a2', 1, [node('b10c8', 2)])]),
    },
  });
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: RequestInfo | URL, init?: RequestInit) => {
    calls.push(init?.method ?? 'GET');
    return Response.json(
      init?.method === 'POST'
        ? { forecastVersion: 3 }
        : {
            revision: 4,
            forecastVersion: 2,
            forecast: { steps: [[{ ...line[0], check: false }]] },
            analysis: { game: { turns: 1 } },
          },
    );
  });
  await notes.syncForecasts(2);
  await notes.toggleForecasts();
  assert.deepEqual(calls, ['GET', 'POST']);
  assert.deepEqual(notes.staged, [line]);
  assert.equal(notes.conflicted, false);
});

test('actual play becomes the immutable main line and retains private annotations', () => {
  const saved = root([
    node('a1a2', 1),
    node('b1c3', 1, [node('b10c8', 2)], {
      comments: [{ id: 'mine', by: { kind: 'unknown' }, text: '[%title Candidate] Keep this' }],
      glyphs: [{ id: 1, symbol: '!', name: 'Good move' }],
    }),
  ]);
  const { notes, ctrl } = notebook(root([node('b1c3', 1)]), saved);
  assert.equal(ctrl.path, 'b1c3');
  assert.equal(ctrl.tree.root.children[0].id, 'b1c3');
  assert.equal(ctrl.node.comments[0].text, '[%title Candidate] Keep this');
  assert.equal(ctrl.node.glyphs[0].id, 1);
  assert.equal(ctrl.tree.root.children[1].id, 'a1a2');
  assert.equal(notes.protected(''), true);
  assert.equal(notes.protected('b1c3'), true);
  assert.equal(notes.protected('b1c3/b10c8'), false);
  assert.equal(notes.protected('a1a2'), false);
});

test('staging stops at the selected move and activates only through the gate', async () => {
  const saved = root([
    node('a1a2', 1, [node('b10c8', 2, [node('b1c3', 3, [node('h10g8', 4), node('a10a9', 4)])])]),
  ]);
  const { notes } = notebook(root([node('a1a2', 1)]), saved);
  assert.deepEqual(notes.forecasts, []);
  assert.deepEqual(
    notes.candidate('a1a2/b10c8/b1c3').map(n => n.uci),
    ['b10c8', 'b1c3'],
  );
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async url => {
    requests.push(String(url));
    return Response.json(String(url).endsWith('/notebook') ? { revision: 1 } : { forecastVersion: 1 });
  };
  try {
    assert.equal(notes.candidate('a1a2/b10c8').length, 1);
    await notes.commitLine('a1a2/b10c8/b1c3');
    assert.deepEqual(requests, ['/api/game/abcdefgh/notebook']);
    assert.equal(notes.forecasts.length, 0);
    assert.equal(notes.staged.length, 1);
    await notes.toggleForecasts();
    assert.equal(notes.forecasts.length, 1);
    assert.equal(notes.conditional('a1a2/b10c8/b1c3'), true);
    assert.equal(notes.conditional('a1a2/b10c8/b1c3/h10g8'), false);
    assert.equal(notes.follows(2, 'b10c8'), true);
    assert.equal(notes.follows(3, 'b1c3'), true);
    assert.equal(notes.follows(4, 'h10g8'), false);
    await notes.commitLine('a1a2/b10c8/b1c3');
    await notes.removeLine('a1a2/b10c8');
    assert.deepEqual(notes.forecasts, []);
  } finally {
    globalThis.fetch = original;
  }
});

test('pausing retains staged lines and annotations; editing an active plan pauses it', async () => {
  const saved = root([
    node('a1a2', 1, [
      node('b10c8', 2, [node('b1c3', 3)], {
        comments: [{ id: 'mine', by: { kind: 'unknown' }, text: '[%title Candidate] Keep this note' }],
        glyphs: [{ id: 1, symbol: '!', name: 'Good move' }],
      }),
      node('h10g8', 2, [node('h1g3', 3)]),
    ]),
  ]);
  const { notes, ctrl } = notebook(root([node('a1a2', 1)]), saved);
  const before = JSON.stringify(ctrl.tree.root);
  const original = globalThis.fetch;
  const requests: unknown[] = [];
  globalThis.fetch = async (url, init) => {
    const { steps } = JSON.parse(init!.body as string);
    requests.push(steps);
    return Response.json(String(url).endsWith('/notebook') ? { revision: 1 } : { forecastVersion: 1 });
  };
  try {
    await notes.commitLine('a1a2/b10c8/b1c3');
    await notes.commitLine('a1a2/h10g8/h1g3');
    assert.equal(notes.forecasts.length, 0);
    await notes.toggleForecasts();
    assert.equal(notes.forecasts.length, 2);
    await notes.toggleForecasts();
    assert.deepEqual(requests.at(-1), []);
    assert.deepEqual(notes.forecasts, []);
    assert.equal(notes.conditional('a1a2/b10c8/b1c3'), true);
    assert.equal(notes.conditional('a1a2/h10g8/h1g3'), true);
    await notes.toggleForecasts();
    await notes.removeLine('a1a2/b10c8');
    assert.equal(notes.forecasts.length, 0);
    assert.equal(notes.staged.length, 1);
    assert.equal(JSON.stringify(ctrl.tree.root), before);
  } finally {
    globalThis.fetch = original;
  }
});

test('stale saves retain the local tree and never overwrite a newer session', async () => {
  const { notes, ctrl } = notebook(root());
  ctrl.tree.root.comments = [{ id: 'mine', by: { kind: 'unknown' }, text: 'Unsaved private comment' }];
  const original = globalThis.fetch;
  Object.assign(globalThis, {
    i18n: {
      site: {
        notebookSaveFailed: 'Save failed',
        notebookPlanFailed: 'Plan failed',
        notebookConflict: 'Conflict',
      },
    },
  });
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return new Response('', { status: 409 });
  };
  try {
    assert.equal(await notes.save(), false);
    assert.equal(await notes.save(), false);
    assert.equal(requests, 1);
    assert.equal(ctrl.tree.root.comments[0].text, 'Unsaved private comment');
  } finally {
    globalThis.fetch = original;
  }
});

test('a failed pause keeps the active plan and rejects edits without losing notes', async () => {
  const { notes } = notebook(root([node('a1a2', 1)]), root([node('a1a2', 1, [node('b10c8', 2)])]));
  const original = globalThis.fetch;
  globalThis.fetch = async url =>
    Response.json(String(url).endsWith('/notebook') ? { revision: 1 } : { forecastVersion: 1 });
  try {
    await notes.commitLine('a1a2/b10c8');
    await notes.toggleForecasts();
    const staged = JSON.stringify(notes.staged);
    globalThis.fetch = async () => new Response('', { status: 503 });
    await notes.removeLine('a1a2/b10c8');
    assert.equal(notes.forecasts.length, 1);
    assert.equal(JSON.stringify(notes.staged), staged);
    assert.ok(notes.error);
    assert.equal(notes.planChanging, false);
  } finally {
    globalThis.fetch = original;
  }
});

test('deleting a planned branch waits for pause, preserves unrelated lines and retries the actual operation', async () => {
  const { notes, ctrl } = notebook(
    root([node('a1a2', 1)]),
    root([node('a1a2', 1, [node('b10c8', 2), node('h10g8', 2)])]),
  );
  const original = globalThis.fetch;
  let version = 0;
  let fail = false;
  const saved: any[] = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init!.body as string);
    if (String(url).endsWith('/notebook')) {
      saved.push(body.data);
      return Response.json({ revision: saved.length });
    }
    assert.equal(body.forecastVersion, version);
    return fail ? new Response('', { status: 503 }) : Response.json({ forecastVersion: ++version });
  };
  try {
    await notes.commitLine('a1a2/b10c8');
    await notes.commitLine('a1a2/h10g8');
    await notes.toggleForecasts();
    fail = true;
    const remove = () => ctrl.tree.deleteNodeAt('a1a2/b10c8');
    await notes.removeLine('a1a2/b10c8', remove);
    assert.equal(ctrl.tree.pathExists('a1a2/b10c8'), true);
    assert.equal(notes.forecasts.length, 2);
    fail = false;
    await notes.retry();
    assert.equal(version, 2);
    assert.equal(notes.forecasts.length, 0);
    await notes.toggleForecasts();
    await notes.removeLine('a1a2/b10c8', remove);
    assert.equal(notes.forecasts.length, 0);
    assert.equal(saved.at(-1).root.children[0].children.length, 1);
    assert.deepEqual(
      saved.at(-1).premoves.lines.map((l: any[]) => l[0].uci),
      ['h10g8'],
    );
  } finally {
    globalThis.fetch = original;
  }
});

test('Jieqi predictions require the expected visible outcome', () => {
  const { notes, ctrl } = notebook(root());
  ctrl.data.game.variant = { key: 'jieqi' };
  notes.forecasts = [[{ ply: 1, uci: 'b1c3', fen: 'revealed horse', san: 'b1c3' }]];
  assert.equal(notes.follows(1, 'b1c3', 'revealed chariot'), false);
});

test('a stale paused tab cannot delete a plan activated elsewhere or block independent notes', async () => {
  const { notes, ctrl } = notebook(root(), root([node('a1a2', 1)]));
  const original = globalThis.fetch;
  let writes = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/notebook')) return Response.json({ revision: ++writes });
    assert.deepEqual(JSON.parse(init!.body as string), { forecastVersion: 0, steps: [] });
    return new Response('', { status: 409 });
  };
  try {
    await notes.commitLine('a1a2');
    await notes.removeLine('a1a2', () => ctrl.tree.deleteNodeAt('a1a2'));
    assert.equal(notes.conflicted, true);
    assert.equal(notes.canRetry, false);
    assert.equal(ctrl.tree.pathExists('a1a2'), true);
    assert.equal(notes.staged.length, 1);
    ctrl.tree.root.comments = [{ id: 'mine', by: { kind: 'unknown' }, text: 'Independent note' }];
    assert.equal(await notes.flushPlan(), true);
    assert.equal(writes, 2);
  } finally {
    globalThis.fetch = original;
  }
});

test('a rewind disarms a guest activation even while its private draft is being saved', async t => {
  const recorded = root();
  const { ctrl, notes } = notebook(recorded);
  notes.restore({
    guestKey: 'guest-notebook:abcdefgh:white',
    revision: 0,
    forecastVersion: 0,
    canForecast: true,
    onMyTurn: false,
    analysis: { ...ctrl.data, tree: recorded },
  });
  const line = [
    { ply: 1, uci: 'c4c5', san: 'c4c5', fen: 'one' },
    { ply: 2, uci: 'c7c6', san: 'c7c6', fen: 'two' },
  ];
  notes.staged = [line];
  const started = defer<void>();
  const saving = defer<boolean>();
  t.mock.method(notes, 'save', () => {
    started.resolve();
    return saving.promise;
  });
  const activation = notes.toggleForecasts();
  await started.promise;
  notes.disarmGuestPlan();
  saving.resolve(true);
  await activation;
  assert.deepEqual(notes.forecasts, []);
  assert.equal(notes.localReply(1), undefined);
  assert.deepEqual(notes.staged, [line]);
});

test('guest drafts survive reopen, never upload and reject stale writers', async () => {
  const original = globalThis.fetch;
  const key = 'guest-notebook:abcdefgh:red';
  const open = () => {
    const recorded = root();
    const { notes, ctrl } = notebook(recorded);
    const local = JSON.parse(localStorage.getItem(key) ?? 'null');
    notes.restore({
      guestKey: key,
      revision: local?.revision ?? 0,
      forecastVersion: 0,
      canForecast: true,
      onMyTurn: false,
      analysis: { ...ctrl.data, tree: recorded },
      data: local?.data,
    });
    return { notes, ctrl };
  };
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    throw Error('unexpected upload');
  };
  try {
    const a = open(),
      b = open();
    a.ctrl.tree.root.comments = [{ id: 'local', by: { kind: 'unknown' }, text: 'private draft' }];
    assert.equal(await a.notes.save(), true);
    b.ctrl.tree.root.comments = [{ id: 'local', by: { kind: 'unknown' }, text: 'stale draft' }];
    assert.equal(await b.notes.save(), false);
    assert.equal(b.notes.notesConflict, true);
    assert.equal(open().ctrl.tree.root.comments[0].text, 'private draft');
    a.notes.staged = [
      [
        { ply: 1, uci: 'a1a2', san: 'a1a2', fen: 'one' },
        { ply: 2, uci: 'b10c8', san: 'b10c8', fen: 'two' },
      ],
    ];
    assert.equal(a.notes.localReply(1), undefined);
    await a.notes.toggleForecasts();
    assert.equal(a.notes.follows(1, 'a1a2'), true);
    assert.equal(a.notes.localReply(1), 'b10c8');
    assert.equal(open().notes.localReply(1), undefined);
    assert.equal(a.notes.follows(2, 'b10a8'), false);
    assert.equal(a.notes.localReply(1), undefined);
    assert.equal(requests, 0);
  } finally {
    localStorage.removeItem(key);
    globalThis.fetch = original;
  }
});
