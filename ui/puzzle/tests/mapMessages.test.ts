import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../../../public/puzzle-map/journey.js', import.meta.url), 'utf8');

test('the map shares progress only with its same-origin parent', async () => {
  const origin = 'https://club.test';
  const postMessage = mock.fn();
  const parent = { postMessage };
  const frame = { location: { origin }, setCourse: mock.fn() };
  let message!: (event: { source: object; origin: string; data: object }) => void;
  runInNewContext(script, {
    parent,
    window: frame,
    document: { getElementById: () => ({}) },
    paper: { addEventListener() {} },
    coords: [],
    innerWidth: 800,
    startScene: () => Promise.resolve(),
    addEventListener(name: string, fn: typeof message) {
      if (name === 'message') message = fn;
    },
  });
  await Promise.resolve();
  assert.equal(postMessage.mock.callCount(), 1);
  assert.equal(postMessage.mock.calls[0].arguments[1], origin);

  frame.setCourse = mock.fn();
  const data = { course: { completed: 2 } };
  message({ source: parent, origin: 'https://other.test', data });
  message({ source: {}, origin, data });
  assert.equal(frame.setCourse.mock.callCount(), 0);
  message({ source: parent, origin, data });
  assert.equal(frame.setCourse.mock.callCount(), 1);
  assert.equal(frame.setCourse.mock.calls[0].arguments[0], data.course);
});
