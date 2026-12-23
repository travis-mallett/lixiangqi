import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { TreeNode } from 'lib/tree/types';

import type AnalyseCtrl from '../src/ctrl';
import { make } from '../src/socket';

function setup(ids: string[], writing = true) {
  const children = ids.map(id => ({ id, path: 'h3e3/' + id })) as TreeNode[];
  const privateMoves = new WeakSet<TreeNode>();
  const followed: string[] = [];
  const sent: unknown[] = [];
  const ctrl = {
    node: { children },
    evalCache: {},
    study: writing
      ? { socketSendNodeData: () => ({ ch: 'chapter', sticky: false }), privateMoves }
      : undefined,
    finishMove: (path: string) => followed.push(path),
  } as unknown as AnalyseCtrl;
  const socket = make((type, ...[data]) => {
    sent.push({ type, data });
  }, ctrl);
  return { socket, children, privateMoves, followed, sent };
}

test('playing a recorded main line or variation advances without a study write or rules request', () => {
  for (const writing of [true, false]) {
    const { socket, followed, sent } = setup(['h10g8', 'g10e8'], writing);
    socket.sendAnaMove({ orig: 'h10', dest: 'g8', path: 'h3e3' });
    socket.sendAnaMove({ orig: 'g10', dest: 'e8', path: 'h3e3' });
    assert.deepEqual(followed, ['h3e3/h10g8', 'h3e3/g10e8']);
    assert.deepEqual(sent, []);
  }
});

test('new and private continuations still go to the study for recording with sync off', () => {
  const { socket, children, privateMoves, followed, sent } = setup(['h10g8']);
  privateMoves.add(children[0]);
  const moves = [
    { orig: 'h10', dest: 'g8', path: 'h3e3' },
    { orig: 'b10', dest: 'c8', path: 'h3e3' },
  ];
  for (const move of moves) socket.sendAnaMove(move);
  assert.deepEqual(followed, []);
  assert.deepEqual(
    sent,
    moves.map(move => ({ type: 'anaMove', data: { ...move, ch: 'chapter', sticky: false } })),
  );
});

test('Banqi flips and Jieqi captures only replay the exact selected outcome', () => {
  const { socket, followed, sent } = setup(['b2b2~P', 'b2b2~p', 'b3b8~horse~cannon', 'b3b8~~horse']);
  socket.sendAnaMove({ orig: 'b2', dest: 'b2', path: 'h3e3', reveal: 'p' });
  const capture = { orig: 'b3', dest: 'b8', path: 'h3e3' };
  socket.sendAnaMove({ ...capture, captureReveal: 'horse' });
  socket.sendAnaMove({ ...capture, reveal: 'horse', captureReveal: 'cannon' });
  socket.sendAnaMove({ ...capture, reveal: 'horse', captureReveal: 'soldier' });
  assert.deepEqual(followed, ['h3e3/b2b2~p', 'h3e3/b3b8~~horse', 'h3e3/b3b8~horse~cannon']);
  assert.equal(sent.length, 1);
});
