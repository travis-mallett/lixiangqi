import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { TreeNodeBase } from 'lib/tree/types';

import {
  buildSmoothCurvePath,
  extractEvalBranches,
  findCursorIntersections,
  formatEvalMoveLabel,
  resolveDotOffsets,
} from '../src/evalChart/evalBranches';

function makeEvaluatedTree(): TreeNodeBase {
  return {
    id: '',
    ply: 0,
    fen: 'root',
    eval: { cp: 20, fen: 'root', knodes: 0, depth: 15, pvs: [] },
    state: { variant: 'xiangqi', legalMoves: [] } as TreeNodeBase['state'],
    children: [
      {
        id: 'h2e2',
        ply: 1,
        fen: 'p1',
        uci: 'h2e2',
        notation: 'C2=5',
        chineseNotation: '炮二平五',
        eval: { cp: 35, fen: 'p1', knodes: 0, depth: 16, pvs: [] },
        state: { variant: 'xiangqi', legalMoves: [] } as TreeNodeBase['state'],
        children: [
          {
            id: 'h9g7',
            ply: 2,
            fen: 'p2-main',
            uci: 'h9g7',
            notation: 'h8+7',
            chineseNotation: '馬８進７',
            eval: { cp: 25, fen: 'p2-main', knodes: 0, depth: 16, pvs: [] },
            state: { variant: 'xiangqi', legalMoves: [] } as TreeNodeBase['state'],
            children: [
              {
                id: 'h1g3',
                ply: 3,
                fen: 'p3-main',
                uci: 'h1g3',
                notation: 'H2+3',
                chineseNotation: '傌二進三',
                eval: { cp: 40, fen: 'p3-main', knodes: 0, depth: 16, pvs: [] },
                state: { variant: 'xiangqi', legalMoves: [] } as TreeNodeBase['state'],
                children: [],
              },
            ],
          },
          {
            id: 'h7e7',
            ply: 2,
            fen: 'p2-var1',
            uci: 'h7e7',
            notation: 'c8=5',
            chineseNotation: '炮８平５',
            eval: { cp: -40, fen: 'p2-var1', knodes: 0, depth: 16, pvs: [] },
            state: { variant: 'xiangqi', legalMoves: [] } as TreeNodeBase['state'],
            children: [
              {
                id: 'h1g3',
                ply: 3,
                fen: 'p3-var1',
                uci: 'h1g3',
                notation: 'H2+3',
                chineseNotation: '傌二進三',
                eval: { cp: -15, fen: 'p3-var1', knodes: 0, depth: 16, pvs: [] },
                state: { variant: 'xiangqi', legalMoves: [] } as TreeNodeBase['state'],
                children: [],
              },
            ],
          },
          {
            id: 'e6e5',
            ply: 2,
            fen: 'p2-var2',
            uci: 'e6e5',
            notation: 'p5+1',
            chineseNotation: '卒５進１',
            eval: { cp: 120, fen: 'p2-var2', knodes: 0, depth: 16, pvs: [] },
            state: { variant: 'xiangqi', legalMoves: [] } as TreeNodeBase['state'],
            children: [],
          },
          {
            id: 'a9a8',
            ply: 2,
            fen: 'p2-unevaluated',
            uci: 'a9a8',
            notation: 'r1+1',
            comp: true,
            state: { variant: 'xiangqi', legalMoves: [] } as TreeNodeBase['state'],
            children: [],
          },
        ],
      },
    ],
  };
}

test('extractEvalBranches separates mainline and evaluated variations with fork anchors and distinct colors', () => {
  const tree = makeEvaluatedTree();
  const all = extractEvalBranches(tree, 'all', 'english');

  assert.equal(all.totalBranchCount, 3);
  assert.equal(all.branches.length, 3);
  assert.equal(all.minPly, 1);
  assert.equal(all.maxPly, 3);

  const [main, var1, var2] = all.branches;
  assert.equal(main.isMainline, true);
  assert.equal(main.colorIndex, 0);
  assert.deepEqual(
    main.points.map(p => p.moveLabel),
    ['1. C2=5', '1...h8+7', '2. H2+3'],
  );

  assert.equal(var1.isMainline, false);
  assert.equal(var1.colorIndex, 1);
  assert.equal(var1.forkAnchor?.ply, 1);
  assert.deepEqual(
    var1.points.map(p => p.moveLabel),
    ['1...c8=5', '2. H2+3'],
  );

  assert.equal(var2.isMainline, false);
  assert.equal(var2.colorIndex, 2);
  assert.equal(var2.forkAnchor?.ply, 1);
  assert.deepEqual(
    var2.points.map(p => p.moveLabel),
    ['1...p5+1'],
  );

  const mainOnly = extractEvalBranches(tree, 'mainline', 'english');
  assert.equal(mainOnly.branches.length, 1);
  assert.equal(mainOnly.branches[0].isMainline, true);
  assert.equal(mainOnly.totalBranchCount, 3);

  const currentLine = extractEvalBranches(tree, 'currentLine', 'english', undefined, 'h2e2/h7e7');
  assert.equal(currentLine.branches.length, 1);
  assert.equal(currentLine.branches[0].colorIndex, 1);
  assert.deepEqual(
    currentLine.branches[0].points.map(p => p.moveLabel),
    ['1. C2=5', '1...c8=5', '2. H2+3'],
  );
});

test('findCursorIntersections returns all branch dots at current ply with active dot ordered last', () => {
  const tree = makeEvaluatedTree();
  const graph = extractEvalBranches(tree, 'all', 'english');

  const ply2Dots = findCursorIntersections(graph.branches, 2, 'h2e2/h7e7');
  assert.equal(ply2Dots.length, 3);
  assert.deepEqual(
    ply2Dots.map(d => d.moveLabel),
    ['1...p5+1', '1...h8+7', '1...c8=5'],
  );
  assert.equal(ply2Dots[2].isActive, true);
  assert.equal(ply2Dots[2].path, 'h2e2/h7e7');

  const ply3Dots = findCursorIntersections(graph.branches, 3, 'h2e2/h9g7/h1g3');
  assert.equal(ply3Dots.length, 2);
  assert.equal(ply3Dots[1].isActive, true);
  assert.equal(ply3Dots[1].path, 'h2e2/h9g7/h1g3');
});

test('formatEvalMoveLabel formats English WXF and Chinese notation cleanly', () => {
  assert.equal(
    formatEvalMoveLabel({ ply: 1, notation: 'C2=5', chineseNotation: '炮二平五' }, 'english'),
    '1. C2=5',
  );
  assert.equal(
    formatEvalMoveLabel({ ply: 2, notation: 'c8=5', chineseNotation: '炮８平５' }, 'english'),
    '1...c8=5',
  );
  assert.equal(
    formatEvalMoveLabel({ ply: 2, notation: 'c8=5', chineseNotation: '炮８平５' }, 'chinese'),
    '1...炮８平５',
  );
});

test('resolveDotOffsets separates colliding vertical dots symmetrically while leaving spaced dots centered', () => {
  assert.deepEqual(resolveDotOffsets([20, 60, 100]), [0, 0, 0]);
  const collided = resolveDotOffsets([50, 52]);
  assert.equal(collided[0] < 0, true);
  assert.equal(collided[1] > 0, true);
  assert.equal(collided[0], -collided[1]);
});

test('buildSmoothCurvePath produces monotone cubic Bezier SVG path', () => {
  const d = buildSmoothCurvePath([
    { x: 0, y: 50 },
    { x: 50, y: 50 },
    { x: 100, y: 20 },
  ]);
  assert.ok(d.startsWith('M 0.00 50.00 C '));
  assert.ok(d.includes('100.00 20.00'));
});

test('extractEvalBranches includes live engine ceval on newly added moves and prefers ceval over stored eval', () => {
  const tree = makeEvaluatedTree();
  // Add a newly played move with only live ceval (no stored eval)
  const var2 = tree.children![0].children![2];
  var2.children!.push({
    id: 'b3e3',
    ply: 3,
    fen: 'p3-live',
    uci: 'b3e3',
    notation: 'C8=5',
    ceval: { cp: 510, fen: 'p3-live', depth: 18, nodes: 5000, millis: 800, pvs: [] },
    state: { variant: 'xiangqi', legalMoves: [] } as TreeNodeBase['state'],
    children: [],
  });
  // Update an existing move with a newer live ceval
  tree.children![0].ceval = { cp: 85, fen: 'p1', depth: 20, nodes: 9000, millis: 1200, pvs: [] };

  const graph = extractEvalBranches(tree, 'all', 'english');
  assert.equal(graph.branches[0].points[0].evalLabel, '+0.9');
  assert.deepEqual(
    graph.branches[2].points.map(p => `${p.moveLabel} ${p.evalLabel}`),
    ['1...p5+1 +1.2', '2. C8=5 +5.1'],
  );
});
