import assert from 'node:assert/strict';
import { test } from 'node:test';

import { makeTree, treeOps } from 'lib/tree';
import { completeNode } from 'lib/tree/node';
import type { TreeNodeLite } from 'lib/tree/types';

import { CommentForm } from '../src/annotations/commentForm';
import { GlyphForm } from '../src/annotations/glyphForm';
import type AnalyseCtrl from '../src/ctrl';
import LocalAnalysis from '../src/evalChart/localAnalysis';
import { LocalAnalysisRun } from '../src/evalChart/localAnalysisRun';
import { IdbTree } from '../src/idbTree';
import LiveAnnotate, { cloudBookEval } from '../src/liveAnnotate';
import { renderFullTxt } from '../src/notationExport';
import { LocalAnalysisPersistence } from '../src/persistence';
import { AnalysisShare } from '../src/pgn/share';
import { TagsForm } from '../src/pgn/tagsForm';

const START_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const AFTER_C2E2 = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR b - - 1 1';
const AFTER_H9G7 = 'rnbakab1r/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR w - - 2 2';

function buildLocalHarness(userId?: string) {
  const root = completeNode({
    id: '',
    ply: 0,
    fen: START_FEN,
    ruleset: 'tiantian-v1',
    state: {
      variant: 'xiangqi',
      fen: START_FEN,
      ply: 0,
      turn: 'red',
      legalMoves: ['h2e2', 'b1c3'],
      check: false,
      gameResult: '*',
    },
    children: [
      {
        id: 'h2e2',
        ply: 1,
        fen: AFTER_C2E2,
        uci: 'h2e2',
        notation: 'C2=5',
        chineseNotation: '炮二平五',
        state: {
          variant: 'xiangqi',
          fen: AFTER_C2E2,
          ply: 1,
          turn: 'black',
          legalMoves: ['h10g8', 'b10c8'],
          check: false,
          gameResult: '*',
        },
        children: [
          {
            id: 'h10g8',
            ply: 2,
            fen: AFTER_H9G7,
            uci: 'h10g8',
            notation: 'h8+7',
            chineseNotation: '馬８進７',
            state: {
              variant: 'xiangqi',
              fen: AFTER_H9G7,
              ply: 2,
              turn: 'red',
              legalMoves: ['b1c3'],
              check: false,
              gameResult: '*',
            },
            children: [],
          },
        ],
      },
    ],
  });

  const tree = makeTree(root);
  let savedMoves = 0;
  let redraws = 0;
  let autoShapeUpdates = 0;

  const ctrl = {
    opts: { userId },
    data: {
      game: { id: 'synthetic', variant: { key: 'xiangqi', name: 'Xiangqi' } },
      pref: { notationStyle: 'english' },
    },
    variantKey: 'xiangqi',
    synthetic: true,
    ongoing: false,
    isEmbed: false,
    tree,
    path: 'h2e2',
    node: tree.nodeAtPath('h2e2'),
    mainline: treeOps.mainlineNodeList(tree.root),
    idbTree: {
      storageId: `synthetic:xiangqi:tiantian-v1:${START_FEN}`,
      movesDirty: false,
      saveMoves: async () => {
        savedMoves++;
        return undefined;
      },
    },
    bottomColor: () => 'red' as const,
    userJump: (path: string) => {
      ctrl.path = path;
      ctrl.node = tree.nodeAtPath(path);
    },
    setAutoShapes: () => {
      autoShapeUpdates++;
    },
    isCevalAllowed: () => true,
    cevalEnabled: () => false,
    ceval: {
      reset: () => {},
      info: () => ({
        engine: { id: 'pikafish' },
        search: { by: { depth: 30 }, multiPv: 2 },
        threads: 2,
        hashSize: 32,
      }),
      showEnginePrefs: () => false,
    },
    redraw: () => {
      redraws++;
    },
  } as unknown as AnalyseCtrl;

  ctrl.persistence = new LocalAnalysisPersistence(ctrl);
  ctrl.commentForm = new CommentForm(ctrl);
  ctrl.glyphForm = new GlyphForm(ctrl);
  ctrl.tags = new TagsForm(ctrl);
  ctrl.share = new AnalysisShare(ctrl);

  return {
    ctrl,
    tree,
    getSavedMoves: () => savedMoves,
    getRedraws: () => redraws,
    getAutoShapeUpdates: () => autoShapeUpdates,
  };
}

test('LocalAnalysisPersistence edits comments, inline titles, NAG glyphs, and PGN tags without StudyCtrl', () => {
  const { ctrl, tree, getSavedMoves, getAutoShapeUpdates } = buildLocalHarness();

  // 1. Anonymous user comment + inline title round-trip
  ctrl.commentForm.start(ctrl.persistence.scopeId(), 'h2e2', tree.nodeAtPath('h2e2'));
  ctrl.commentForm.submit('Central cannon opening.');
  ctrl.commentForm.flush();

  const move1 = tree.nodeAtPath('h2e2');
  assert.equal(move1.comments?.length, 1);
  assert.deepEqual(move1.comments?.[0].by, { kind: 'unknown' });
  assert.equal(move1.comments?.[0].text, 'Central cannon opening.');

  ctrl.commentForm.submitTitle(ctrl.persistence.scopeId(), 'h2e2', move1, 'Central Cannon');
  assert.equal(move1.comments?.[0].text, '[%title Central Cannon] Central cannon opening.');
  assert.equal(ctrl.commentForm.titleFor(ctrl.persistence.scopeId(), 'h2e2', move1), 'Central Cannon');
  assert.equal(ctrl.commentForm.text(ctrl.commentForm.current()!), 'Central cannon opening.');

  ctrl.commentForm.clearBody();
  assert.equal(move1.comments?.[0].text, '[%title Central Cannon]');

  // 2. Exclusive category glyph toggling + additive observation glyphs
  ctrl.glyphForm.toggleGlyph(1); // !
  assert.deepEqual(
    move1.glyphs?.map(g => g.id),
    [1],
  );
  ctrl.glyphForm.toggleGlyph(3); // !! replaces ! (both MoveAssessment)
  assert.deepEqual(
    move1.glyphs?.map(g => g.id),
    [3],
  );
  ctrl.glyphForm.toggleGlyph(40); // → (Observation) appends alongside !!
  assert.deepEqual(
    move1.glyphs?.map(g => g.id),
    [3, 40],
  );
  ctrl.glyphForm.toggleGlyph(3); // toggling !! again removes only !!
  assert.deepEqual(
    move1.glyphs?.map(g => g.id),
    [40],
  );
  assert.ok(getAutoShapeUpdates() >= 4);

  // 3. Structured PGN header tags on root.metadata
  ctrl.tags.submit('Event', 'Club Study');
  ctrl.tags.submit('Red', 'Hu Ronghua');
  ctrl.tags.submit('Black', 'Yang Guanlin');
  ctrl.tags.submit('FEN', 'ignored-structural-override');
  assert.deepEqual(ctrl.tags.getTags(), [
    ['Event', 'Club Study'],
    ['Red', 'Hu Ronghua'],
    ['Black', 'Yang Guanlin'],
  ]);

  // Removing a tag by submitting blank value
  ctrl.tags.submit('Event', '   ');
  assert.deepEqual(ctrl.tags.getTags(), [
    ['Red', 'Hu Ronghua'],
    ['Black', 'Yang Guanlin'],
  ]);

  // 4. PGN export and IdbTree merge round-trip preserve tags, glyphs, and comments
  const pgn = renderFullTxt(ctrl);
  assert.match(pgn, /\[Red "Hu Ronghua"\]/);
  assert.match(pgn, /\[Black "Yang Guanlin"\]/);
  assert.match(pgn, /\$40/);
  assert.match(pgn, /Central Cannon/);

  const snapshot = treeOps.structuredCloneLite(tree.root);
  const freshRoot = completeNode({
    ...structuredClone(treeOps.structuredCloneLite(tree.root)),
    metadata: undefined,
    children: tree.root.children.map(c => ({
      ...structuredClone(treeOps.structuredCloneLite(c)),
      comments: undefined,
      glyphs: undefined,
    })),
  });
  const freshTree = makeTree(freshRoot);
  freshTree.merge(completeNode(snapshot));
  assert.deepEqual(freshTree.root.metadata, { Red: 'Hu Ronghua', Black: 'Yang Guanlin' });
  assert.deepEqual(
    freshTree.nodeAtPath('h2e2').glyphs?.map(g => g.id),
    [40],
  );
  assert.equal(freshTree.nodeAtPath('h2e2').comments?.[0].text, '[%title Central Cannon]');
  assert.ok(getSavedMoves() > 0);
});

test('LocalAnalysis batch evaluation runs and saves evaluations and mistake judgments via LocalAnalysisPersistence', async () => {
  const { ctrl, tree } = buildLocalHarness('travis');

  // Engine scores: root +20cp, after 1. C2=5 +25cp, after 1...h8+7 +260cp (big drop for Black!)
  const scoresByStep = [20, 25, 260];
  let idx = 0;
  const localAnalysis = new LocalAnalysis(
    ctrl,
    () => ctrl.persistence.scopeId(),
    () =>
      new LocalAnalysisRun(() => ({
        prepare: async () => {},
        destroy: () => {},
        start: work => {
          assert.deepEqual(work.search, { depth: 30 });
          assert.equal(work.multiPv, 2);
          assert.equal(work.threads, 2);
          assert.equal(work.hashSize, 32);
          const redCp = scoresByStep[idx++] ?? 0;
          work.emit(
            {
              engine: 'Pikafish',
              depth: 14,
              nodes: 1000,
              nps: 1000,
              timeMs: 200,
              score: { redCp },
              lines: [
                { multipv: 1, depth: 14, seldepth: 14, score: { redCp }, pvMoves: ['b10c8'], wxfMoves: [] },
              ],
            },
            true,
          );
        },
      })),
  );
  ctrl.localAnalysis = localAnalysis;

  await localAnalysis.request('currentLine');
  assert.equal(localAnalysis.failed, false);
  assert.equal(tree.root.eval?.cp, 20);
  assert.equal(tree.nodeAtPath('h2e2').eval?.cp, 25);
  assert.equal(tree.nodeAtPath('h2e2/h10g8').eval, undefined);
  await ctrl.persistence.saveBatchEvaluations(ctrl.persistence.scopeId(), 'mainline', {
    initialFen: START_FEN,
    ruleset: 'tiantian-v1',
    includeAdviceBranches: false,
    nodes: [
      { path: '', evaluation: { cp: 20, depth: 14, variation: ['h2e2'] } },
      { path: 'h2e2', evaluation: { cp: 25, depth: 14, variation: ['b10c8'] } },
      { path: 'h2e2/h10g8', evaluation: { cp: 320, depth: 14, variation: ['b1c3'] } },
    ],
  });

  assert.equal(tree.root.eval?.cp, 20);
  assert.equal(tree.nodeAtPath('h2e2').eval?.cp, 25);
  assert.equal(tree.nodeAtPath('h2e2/h10g8').eval?.cp, 320);
  // 1...h8+7 lost >0.3 winning chances compared to best b10c8 -> blunder glyph (id 4, ??)
  assert.deepEqual(
    tree.nodeAtPath('h2e2/h10g8').glyphs?.map(g => g.id),
    [4],
  );
  assert.equal(localAnalysis.available(), true);

  for (const scope of ['mainline', 'all'] as const) {
    idx = 0;
    await localAnalysis.request(scope);
    assert.equal(localAnalysis.failed, false);
    assert.equal(idx, 3);
  }
});

test('raw PGN keeps the game identity and result and excludes annotations and nested side lines', () => {
  const { ctrl, tree } = buildLocalHarness();
  const first = tree.root.children[0];
  const reply = first.children[0];
  tree.root.metadata = { Event: 'Club "A"', Result: '1-0' };
  first.comments = [{ id: 'one', by: { kind: 'unknown' }, text: 'private note' }];
  reply.glyphs = [{ id: 1, name: 'Good move', symbol: '!' }];
  first.children.unshift({ ...reply, id: 'b10c8', uci: 'b10c8', notation: 'h2+3', forceVariation: true });
  const raw = ctrl.share.rawPgn();
  assert.match(raw, /\[Ruleset "tiantian-v1"\]/);
  assert.ok(raw.includes(String.raw`[Event "Club \"A\""]`));
  assert.equal(raw.split('\n\n')[1], '1. C2=5 h8+7 1-0');
  const annotated = ctrl.share.annotatedPgn();
  assert.match(annotated, /private note/);
  assert.match(annotated, /\$1\b/);
  assert.match(annotated, /h2\+3/);
});

test('stale and read-only local edits leave annotations and storage untouched', () => {
  const { ctrl, tree, getSavedMoves } = buildLocalHarness();
  const persistence = ctrl.persistence;
  const scope = persistence.scopeId();
  assert.deepEqual(persistence.setComment('previous scope', '', 'stale'), { sent: false });
  assert.deepEqual(persistence.setCommentTitle(scope, '', 'deleted', 'stale'), { sent: false });
  ctrl.ongoing = true;
  persistence.setTag(scope, 'Event', 'stale');
  persistence.toggleGlyph(scope, 'h2e2', { id: 1, symbol: '!', name: 'Good move' });
  persistence.onBoardMarksChange([{ orig: 'h2', dest: 'e2', brush: 'green' }]);
  assert.equal(tree.root.metadata, undefined);
  assert.equal(ctrl.node.glyphs, undefined);
  assert.equal(ctrl.node.shapes, undefined);
  assert.equal(getSavedMoves(), 0);
});

test('a delayed advice response cannot apply scores or branches to a replacement tree', async t => {
  const { ctrl, tree, getSavedMoves } = buildLocalHarness();
  const replacement = buildLocalHarness().tree;
  let respond!: (r: Response) => void;
  const fetchStarted = new Promise<void>(started => {
    t.mock.method(
      globalThis,
      'fetch',
      () =>
        new Promise<Response>(resolve => {
          respond = resolve;
          started();
        }),
    );
  });
  const save = ctrl.persistence.saveBatchEvaluations(ctrl.persistence.scopeId(), 'mainline', {
    initialFen: START_FEN,
    ruleset: 'tiantian-v1',
    includeAdviceBranches: true,
    nodes: [
      { path: '', evaluation: { cp: 100, depth: 14, variation: ['b1c3'] } },
      { path: 'h2e2', evaluation: { cp: -400, depth: 14, variation: [] } },
    ],
  });
  await fetchStarted;
  ctrl.tree = replacement;
  respond(new Response('', { status: 503 }));
  await assert.rejects(save, /tree changed/);
  assert.equal(tree.root.eval, undefined);
  assert.equal(replacement.root.eval, undefined);
  assert.equal(getSavedMoves(), 0);
});

test('draft restoration preserves deletions and legacy annotations and discards stale reads', async t => {
  const { ctrl, tree } = buildLocalHarness();
  const original = Object.getOwnPropertyDescriptor(window, 'indexedDB');
  Object.defineProperty(window, 'indexedDB', { configurable: true, value: {} });
  t.after(() => {
    if (original) Object.defineProperty(window, 'indexedDB', original);
    else Reflect.deleteProperty(window, 'indexedDB');
  });
  const idb = new IdbTree(ctrl);
  ctrl.synthetic = false;
  ctrl.gamePath = 'h2e2/h10g8';
  const saved: { root: TreeNodeLite; gamePath?: string } = {
    root: treeOps.structuredCloneLite(tree.root),
    gamePath: ctrl.gamePath,
  };
  saved.root.children[0].children = [];
  saved.root.metadata = { Red: 'Alice' };
  tree.root.comments = [{ id: 'removed', by: { kind: 'unknown' }, text: 'Old comment' }];
  Object.assign(idb, {
    migrate: async () => {},
    moveDb: async () => ({ getOpt: async () => structuredClone(saved) }),
    collapseDb: async () => ({ getOpt: async () => ['h2e2'] }),
  });
  const restored = await idb.merge();
  assert.deepEqual(restored?.metadata, { Red: 'Alice' });
  assert.equal(restored?.comments, undefined);
  assert.equal(restored?.children[0].children.length, 0);
  assert.equal(restored?.children[0].collapsed, true);

  delete saved.gamePath;
  const merged = await idb.merge();
  assert.deepEqual(merged?.metadata, { Red: 'Alice' });
  assert.equal(merged?.children[0].children[0].path, 'h2e2/h10g8');

  const read = idb.merge();
  ctrl.tree = buildLocalHarness().tree;
  assert.equal(await read, undefined);
  assert.equal(ctrl.tree.root.metadata, undefined);
});

test('a Study reload keeps remote annotations while retaining private continuations', () => {
  const { tree: remote } = buildLocalHarness();
  const { tree: local } = buildLocalHarness();
  const move = remote.nodeAtPath('h2e2');
  const privateMove = local.nodeAtPath('h2e2');
  move.comments = [{ id: 'a', text: 'same', by: { kind: 'unknown' } }];
  privateMove.comments = [{ id: 'b', text: 'same', by: { kind: 'unknown' } }];
  move.children = [];
  // A second server move disappeared while our viewer was disconnected.
  const deleted = { ...privateMove, id: 'b1c3', uci: 'b1c3', children: [] };
  local.root.children.push(deleted);
  const privateMoves = new WeakSet<TreeNodeLite>([privateMove.children[0]]);
  treeOps.mergeBranches(remote.root, local.root, child => privateMoves.has(child));
  assert.equal(remote.pathExists('b1c3'), false);
  assert.deepEqual(
    move.comments.map(c => c.id),
    ['a'],
  );
  assert.equal(remote.pathExists('h2e2/h10g8'), true);
  treeOps.merge(move, privateMove);
  assert.deepEqual(
    move.comments.map(c => c.id),
    ['a', 'b'],
  );
});

test('standalone analysis board does not persist or restore drafts across refreshes', async t => {
  const { ctrl, tree } = buildLocalHarness();
  const original = Object.getOwnPropertyDescriptor(window, 'indexedDB');
  Object.defineProperty(window, 'indexedDB', { configurable: true, value: {} });
  t.after(() => {
    if (original) Object.defineProperty(window, 'indexedDB', original);
    else Reflect.deleteProperty(window, 'indexedDB');
  });
  ctrl.localAnalysis = new LocalAnalysis(ctrl);
  const idb = new IdbTree(ctrl);
  let dbAccesses = 0;
  Object.assign(idb, {
    moveDb: async () => {
      dbAccesses++;
      return { getOpt: async () => ({ root: treeOps.structuredCloneLite(tree.root) }) };
    },
    collapseDb: async () => {
      dbAccesses++;
      return { getOpt: async () => ['h2e2'], put: async () => {} };
    },
    writeDraft: async () => {
      dbAccesses++;
    },
  });
  assert.equal(idb.canAutoSave, false);
  assert.equal(await idb.merge(), undefined);
  assert.equal(await idb.saveMoves(), false);
  assert.equal(dbAccesses, 0);
});

test('queued IndexedDB saves retain their original draft, content, and ruleset', async t => {
  const { ctrl, tree } = buildLocalHarness();
  ctrl.synthetic = false;
  const original = Object.getOwnPropertyDescriptor(window, 'indexedDB');
  Object.defineProperty(window, 'indexedDB', { configurable: true, value: {} });
  t.after(() => {
    if (original) Object.defineProperty(window, 'indexedDB', original);
    else Reflect.deleteProperty(window, 'indexedDB');
  });
  ctrl.localAnalysis = new LocalAnalysis(ctrl);
  const idb = new IdbTree(ctrl);
  const writes: { key: string; root: TreeNodeLite }[] = [];
  let open!: () => void;
  const opened = new Promise<void>(resolve => {
    open = resolve;
  });
  Object.assign(idb, {
    writeDraft: async (key: string, entry: { root: TreeNodeLite }) => {
      await opened;
      writes.push({ key, root: entry.root });
    },
  });
  const key = idb.storageId;
  tree.root.metadata = { Event: 'First' };
  const first = idb.saveMoves();
  tree.root.metadata.Event = 'Later edit';
  ctrl.tree = buildLocalHarness().tree;
  ctrl.data.game.id = 'game1234';
  assert.notEqual(idb.storageId, key);
  const next = idb.saveMoves();
  open();
  await Promise.all([first, next]);
  assert.deepEqual(
    writes.map(w => [w.key, w.root.metadata]),
    [
      [key, { Event: 'First' }],
      [idb.storageId, undefined],
    ],
  );
});

test('interrupted batch scores never enter an unrelated edit snapshot', async () => {
  const { ctrl, tree } = buildLocalHarness();
  tree.root.eval = { cp: 11 };
  let waiting!: () => void;
  const calculating = new Promise<void>(resolve => {
    waiting = resolve;
  });
  let searches = 0;
  let disposals = 0;
  const local = new LocalAnalysis(
    ctrl,
    () => ctrl.persistence.scopeId(),
    () =>
      new LocalAnalysisRun(() => ({
        prepare: async () => {},
        destroy: () => {
          disposals++;
        },
        start: work => {
          if (searches++) {
            waiting();
            return;
          }
          work.emit(
            {
              engine: 'Pikafish',
              depth: 15,
              nodes: 10,
              nps: 10,
              timeMs: 10,
              score: { redCp: 91 },
              lines: [],
            },
            true,
          );
        },
      })),
  );
  ctrl.localAnalysis = local;
  const done = local.request('currentLine');
  await calculating;
  assert.equal(tree.root.eval.cp, 91);
  const snapshot = treeOps.structuredCloneLite(tree.root, local.storedEvaluation);
  assert.equal(snapshot.eval?.cp, 11);
  local.cancel();
  await done;
  assert.equal(tree.root.eval.cp, 11);
  assert.equal(disposals, 1);
});

test('ChessDB cloud book evaluations feed LiveAnnotate and mark blunders', () => {
  const { tree } = buildLocalHarness();
  const annotate = new LiveAnnotate();
  const parent = tree.nodeAtPath('h2e2');
  const child = tree.nodeAtPath('h2e2/h10g8');

  // After 1. C2=5 (Black to move), ChessDB sees near-equal position (-25 for Black => +25 Red).
  const parentEval = cloudBookEval(
    {
      available: true,
      source: 'https://www.chessdb.cn/',
      moves: [
        { move: 'b10c8', notation: 'h2+3', score: -25, note: '', pvMoves: ['b10c8'], wxfMoves: ['h2+3'] },
      ],
    },
    parent.fen,
  );
  assert.ok(parentEval);
  parent.ceval = parentEval;
  annotate.onNewCeval('h2e2', parent, tree);

  // After a blunder by Black (Red to move), ChessDB sees +1081 for Red.
  const childEval = cloudBookEval(
    {
      available: true,
      source: 'https://www.chessdb.cn/',
      moves: [
        { move: 'e2e6', notation: 'C5+3', score: 1081, note: '', pvMoves: ['e2e6'], wxfMoves: ['C5+3'] },
      ],
    },
    child.fen,
  );
  assert.ok(childEval);
  child.ceval = childEval;
  annotate.onNewCeval('h2e2/h10g8', child, tree);

  assert.equal(annotate.get('h2e2/h10g8')?.symbol, '??');
});
