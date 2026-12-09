import assert from 'node:assert/strict';
import { test } from 'node:test';

import { makeTree } from 'lib/tree';
import { completeNode } from 'lib/tree/node';

import { GameNotebook } from '../src/gameNotebook';
import { SettingsCtrl } from '../src/settingsCtrl';
import { settingsView } from '../src/view/settingsView';

test('in-game settings render only appearance controls without engine shortcut help', () => {
  const oldHtml = globalThis.$html,
    oldI18n = globalThis.i18n;
  globalThis.$html = (strings, ...values) => strings.reduce((s, part, i) => s + part + (values[i] ?? ''), '');
  globalThis.i18n = new Proxy(
    {},
    { get: (_, namespace) => new Proxy({}, { get: (_, key) => `${String(namespace)}.${String(key)}` }) },
  ) as typeof i18n;
  try {
    const view = settingsView(new SettingsCtrl(undefined, true));
    assert.deepEqual(
      [...view.querySelectorAll<HTMLInputElement>('input')].map(input => input.dataset.key),
      ['inline', 'disclosureMode', 'showVariationArrows', 'showMoveAnnotationsOnBoard'],
    );
    assert.equal(view.querySelector('.help-container'), null);
    assert.equal(view.querySelector('.show-all'), null);
  } finally {
    globalThis.$html = oldHtml;
    globalThis.i18n = oldI18n;
  }
});

const node = (id: string, ply: number, children: any[] = [], extras = {}) => ({
  id,
  uci: id,
  fen: `position-${id}`,
  ply,
  state: { fen: `position-${id}`, ply, turn: ply % 2 ? 'black' : 'red', legalMoves: [], check: false } as any,
  children,
  ...extras,
});
const root = (children: any[] = []) =>
  completeNode({
    fen: 'initial',
    ply: 0,
    state: { fen: 'initial', ply: 0, turn: 'red', legalMoves: [], check: false } as any,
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
