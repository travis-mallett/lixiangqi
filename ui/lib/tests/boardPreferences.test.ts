import type { BoardView } from '@lixiangqi/board';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { websiteBoardPresentation, xiangqiPlay } from '../src/board';

test('hiding destinations changes only their visibility, including when highlights are enabled', () => {
  const board = {} as BoardView;
  for (const prefs of [
    {},
    { highlight: true, destination: false },
    { highlight: false, destination: true },
  ]) {
    const play = xiangqiPlay(board, 'red', ['h3e3'], () => {}, prefs);
    assert.equal(play.mode, 'play');
    assert.equal(play.showDestinations, prefs.destination ?? true);
    assert.equal(websiteBoardPresentation(prefs).highlight, prefs.highlight ?? true);
    assert.deepEqual(play.destinations.get('h3'), ['e3']);
    assert.deepEqual(
      xiangqiPlay(board, 'red', ['h3e3'], () => {}, prefs, false),
      { mode: 'display' },
    );
  }
});
