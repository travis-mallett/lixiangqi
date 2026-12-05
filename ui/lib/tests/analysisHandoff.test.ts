import assert from 'node:assert/strict';
import test from 'node:test';

import { createAnalysisUrl, readAnalysisUrl, replayPath } from '../src/tree';
import {
  addOrSelectChild,
  applyServerAnalysis,
  createMoveTree,
  deserializeMoveTree,
  getNodeList,
  mainlineEndPath,
  recordedPositions,
  serializeMoveTree,
  type RulesState,
  type XiangqiMoveTree,
} from '../src/tree/native';
import { nodeAnnotations } from '../src/tree/notation';

const initialFen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

function buildFixtureTree(fen: string, moves: string[]): XiangqiMoveTree {
  const parts = fen.split(' ');
  let ply = (Number(parts[5] || 1) - 1) * 2 + (parts[1] === 'b' ? 1 : 0);
  let turn: 'red' | 'black' = parts[1] === 'b' ? 'black' : 'red';
  const makeState = (f: string, t: 'red' | 'black', p: number): RulesState => ({
    fen: f,
    turn: t,
    ply: p,
    legalMoves: [],
    check: false,
    gameResult: '*',
  });
  const tree = createMoveTree(makeState(fen, turn, ply));
  let path = '';
  for (const uci of moves) {
    ply += 1;
    turn = turn === 'red' ? 'black' : 'red';
    const nextFen = `${parts[0]} ${turn === 'red' ? 'w' : 'b'} - - ${ply} ${Math.floor(ply / 2) + 1}`;
    path = addOrSelectChild(tree, path, {
      uci,
      notation: uci,
      state: makeState(nextFen, turn, ply),
    }).path;
  }
  return tree;
}

test('native replay links preserve the selected ply and safely ignore unrelated fragments', () => {
  const tree = buildFixtureTree(initialFen, ['a4a5', 'a7a6']);
  assert.equal(replayPath(tree, '#0'), '');
  assert.equal(replayPath(tree, '#1'), tree.root.children[0].path);
  const end = tree.root.children[0].children[0].path;
  for (const hash of ['', '#analysis', '#99', '#1oops']) assert.equal(replayPath(tree, hash), end);
  const custom = buildFixtureTree(initialFen.replace('0 1', '0 12'), ['a4a5']);
  assert.equal(replayPath(custom, '#22'), '');
  assert.equal(replayPath(custom, '#23'), custom.root.children[0].path);
});

test('analysis links preserve the complete tree, selected path, and orientation from the root', () => {
  const tree = buildFixtureTree(initialFen, ['a4a5', 'a7a6']);
  const failed = buildFixtureTree(initialFen, ['c4c5']);
  const { uci, notation, state } = failed.root.children[0];
  addOrSelectChild(tree, '', { uci, notation, state });
  tree.root.children[1].forceVariation = true;
  const selected = tree.root.children[0].children[0].path;
  const url = createAnalysisUrl(tree, 'black', selected);
  const imported = readAnalysisUrl(url.slice(url.indexOf('#')))!;
  assert.equal(imported.initialFen, initialFen);
  assert.equal(imported.orientation, 'black');
  assert.equal(imported.activePath, selected);
  assert.deepEqual(
    imported.tree.root.children.map(node => node.uci),
    ['a4a5', 'c4c5'],
  );
  assert.equal(imported.tree.root.children[0].children[0].uci, 'a7a6');
  assert.equal(imported.tree.root.children[1].forceVariation, true);
  assert.deepEqual(imported.tree.root.state, tree.root.state);
});

test('unrelated fragments are ignored and malformed analysis links fail clearly', () => {
  assert.equal(readAnalysisUrl('#practice'), undefined);
  assert.throws(() => readAnalysisUrl('#analysis=%'), URIError);
  assert.throws(() => readAnalysisUrl('#analysis=%7B%7D'), /Invalid analysis link/);
  const payload = { orientation: 'red', draft: { initialFen } };
  assert.throws(
    () => readAnalysisUrl(`#analysis=${encodeURIComponent(JSON.stringify(payload))}`),
    /incompatible format/,
  );
});

test('published server scores, depth, and client evaluations round-trip cleanly', () => {
  const tree = buildFixtureTree(initialFen, ['a4a5', 'a7a6']);
  applyServerAnalysis(
    tree,
    [
      { ply: 1, cp: -35, best: 'b1c3', variation: ['H8+7'] },
      { ply: 2, mate: 3, variation: [] },
    ],
    30,
  );
  const nodes = getNodeList(tree, mainlineEndPath(tree));
  assert.equal(nodes[1].eval?.cp, -35);
  assert.equal(nodes[2].eval?.mate, 3);
  assert.equal(nodes[1].eval?.depth, 30);
  assert.deepEqual(nodes[1].eval?.variation, ['H8+7']);
  assert.equal(nodes[1].eval?.best, 'b1c3');
  assert.match(nodeAnnotations(nodes[1]), /\[%eval -0\.35,30\]/);

  const alternative = addOrSelectChild(tree, '', {
    uci: 'c4c5',
    notation: 'P7+1',
    state: { ...nodes[1].state },
  });
  tree.root.children.reverse();
  const recorded = recordedPositions(tree, initialFen, ['a4a5', 'a7a6']);
  applyServerAnalysis(tree, [{ ply: 1, cp: 42, variation: [] }], 20, recorded);
  assert.equal(recorded[1].eval?.cp, 42);
  assert.equal(tree.nodeAtPath(alternative.path)?.eval, undefined);

  recorded[1].ceval = { fen: recorded[1].fen, depth: 12, nodes: 4000, cp: -15, pvs: [] };
  const restored = deserializeMoveTree(
    JSON.parse(JSON.stringify(serializeMoveTree(tree, initialFen, recorded[1].path))),
    initialFen,
  );
  const restoredRecorded = recordedPositions(restored.tree, initialFen, ['a4a5', 'a7a6']);
  assert.equal(restoredRecorded[1].eval?.cp, 42);
  assert.equal(restoredRecorded[1].ceval?.cp, -15);
});
