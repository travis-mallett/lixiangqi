import assert from 'node:assert/strict';
import { test } from 'node:test';

import { makeTree } from 'lib/tree';
import type { TreeNode } from 'lib/tree/types';

import { studyPositionLink } from '../src/study/positionLink';

function node(id: string, path: string, ply: number, fen: string, children: TreeNode[] = []): TreeNode {
  return { id, path, ply, fen, children } as TreeNode;
}

test('a saved study line retains its annotation across reorder and transposition', () => {
  const main = node('h10g8', 'b3e3/h10g8', 2, 'main');
  const side = node('b10c8', 'b3e3/b10c8', 2, 'alternate w');
  const first = node('b3e3', 'b3e3', 1, 'first', [main, side]);
  const tree = makeTree(node('', '', 0, 'start', [first]));
  const snapshot = '#position=alternate+w&ply=2';
  const exact = snapshot + '&path=b3e3%2Fb10c8';
  assert.equal(studyPositionLink(tree, snapshot), side);
  assert.equal(studyPositionLink(tree, exact), side);
  assert.equal(studyPositionLink(tree, snapshot + '&path=invalid'), undefined);
  assert.equal(studyPositionLink(tree, snapshot + '&path=b3e3%2Fh10g8'), undefined);
  for (const invalid of ['02', '2e0', '2.0', '+2', ' 2', '']) {
    for (const link of [snapshot, exact]) {
      assert.equal(studyPositionLink(tree, link.replace('ply=2', 'ply=' + invalid)), undefined);
    }
  }
  first.children.reverse();
  main.fen = side.fen;
  assert.equal(studyPositionLink(tree, snapshot), undefined);
  assert.equal(studyPositionLink(tree, exact), side);
  first.children = [main];
  assert.equal(studyPositionLink(tree, exact), undefined);
});
