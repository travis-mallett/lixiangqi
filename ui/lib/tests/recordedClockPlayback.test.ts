import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import {
  isRecordedClockTimeline,
  playbackRateForMaxAverageMoveMillis,
  RecordedClockPlayback,
  scaledMoveDelayMillis,
  type RecordedClockFrame,
  type RecordedClockTimeline,
} from '../src/game/replay/recordedClockPlayback';

const controllers: RecordedClockPlayback[] = [];

afterEach(() => controllers.splice(0).forEach(controller => controller.destroy()));

const timeline = (): RecordedClockTimeline => ({
  startPly: 0,
  positions: [
    { white: 30_000, black: 30_000 },
    { white: 30_000, black: 30_000 },
    { white: 30_000, black: 30_000 },
  ],
  delays: [0, 0],
});

test('validates the position and delay alignment', () => {
  assert.equal(isRecordedClockTimeline(timeline()), true);
  assert.equal(isRecordedClockTimeline({ ...timeline(), delays: [0] }), false);
  assert.equal(isRecordedClockTimeline({ ...timeline(), positions: [] }), false);
  assert.equal(isRecordedClockTimeline({ ...timeline(), delays: [0, 0.5] }), false);
});

test('play at the final position rewinds and follows every recorded move', () => {
  const visited: number[] = [];
  const frames: RecordedClockFrame[] = [];
  let playing = false;
  let ended = false;
  const controller = new RecordedClockPlayback(timeline(), {
    currentPosition: () => 2,
    goToPosition: position => visited.push(position),
    renderClock: frame => frames.push(frame),
    stateChanged: value => (playing = value),
    ended: () => (ended = true),
  });
  controllers.push(controller);

  controller.start();

  assert.deepEqual(visited, [0, 1, 2]);
  assert.equal(controller.currentPosition(), 2);
  assert.equal(playing, false);
  assert.equal(ended, true);
  assert.deepEqual(frames.at(-1), { white: 300_000, black: 300_000, activeColor: undefined });
});

test('manual selection stops playback and restores an authoritative snapshot', () => {
  const value = timeline();
  value.delays = [1_000, 1_000];
  let lastFrame: RecordedClockFrame | undefined;
  const controller = new RecordedClockPlayback(value, {
    currentPosition: () => 0,
    goToPosition: () => {},
    renderClock: frame => (lastFrame = frame),
  });
  controllers.push(controller);

  controller.start();
  assert.equal(controller.isPlaying(), true);
  controller.select(1);

  assert.equal(controller.isPlaying(), false);
  assert.equal(controller.currentPosition(), 1);
  assert.deepEqual(lastFrame, { white: 300_000, black: 300_000, activeColor: undefined });
});

test('playbackRateForMaxAverageMoveMillis leaves rapid games unscaled and scales slower games to 1s average', () => {
  assert.equal(playbackRateForMaxAverageMoveMillis([50, 80, 70], 1000), 1);
  assert.equal(playbackRateForMaxAverageMoveMillis([100, 100], 1000), 1);
  assert.equal(playbackRateForMaxAverageMoveMillis([200, 400, 600], 1000), 4);
});

test('scaledMoveDelayMillis preserves proportional average speed while enforcing a 750ms minimum move time', () => {
  const delaysCentis = [1000, 300, 800, 400]; // 10s, 3s, 8s, 4s -> avg 6.25s
  const rate = playbackRateForMaxAverageMoveMillis(delaysCentis, 1000);
  assert.equal(rate, 6.25);
  assert.deepEqual(
    delaysCentis.map(d => Math.round(scaledMoveDelayMillis(d, rate, 750))),
    [1600, 750, 1280, 750],
  );
  assert.equal(scaledMoveDelayMillis(0, rate, 750), 750);
});

test('RecordedClockPlayback enforces minMoveMillis floor on fast or zero-delay moves', () => {
  const visited: number[] = [];
  const controller = new RecordedClockPlayback(
    timeline(),
    {
      currentPosition: () => 0,
      goToPosition: position => visited.push(position),
      renderClock: () => {},
    },
    { playbackRate: 6.25, minMoveMillis: 750 },
  );
  controllers.push(controller);

  controller.start();
  // With 0ms recorded delays and a 750ms floor, playback must wait instead of advancing synchronously.
  assert.deepEqual(visited, []);
  assert.equal(controller.currentPosition(), 0);
  assert.equal(controller.isPlaying(), true);
});
