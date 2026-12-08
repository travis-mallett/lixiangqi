import assert from 'node:assert/strict';
import { test } from 'node:test';

import { remainingPlan } from '../src/game/premovePlan';

test('paused plans retain only the unplayed suffix of matching actual play', () => {
  const plan = {
    anchor: ['a'],
    lines: [
      ['b', 'c', 'd'],
      ['x', 'y'],
    ],
  };
  assert.deepEqual(
    remainingPlan(plan, ['a'], s => s),
    plan.lines,
  );
  assert.deepEqual(
    remainingPlan(plan, ['a', 'b'], s => s),
    [['c', 'd']],
  );
  assert.deepEqual(
    remainingPlan(plan, ['a', 'b', 'c', 'd'], s => s),
    [],
  );
  assert.deepEqual(
    remainingPlan(plan, ['a', 'z'], s => s),
    [],
  );
  assert.deepEqual(
    remainingPlan(plan, ['other'], s => s),
    [],
  );
  assert.deepEqual(
    remainingPlan(plan, [], s => s),
    [],
  );
  assert.deepEqual(plan.lines, [
    ['b', 'c', 'd'],
    ['x', 'y'],
  ]);
});

test('three-player plans distinguish actors as well as actions', () => {
  const plan = { anchor: ['red:a'], lines: [[{ actor: 'blue', action: 'b' }]] };
  const key = (n: { actor: string; action: string }) => `${n.actor}:${n.action}`;
  assert.deepEqual(remainingPlan(plan, ['red:a', 'black:b'], key), []);
  assert.deepEqual(remainingPlan(plan, ['red:a'], key), plan.lines);
});
