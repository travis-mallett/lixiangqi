import assert from 'node:assert/strict';
import { test } from 'node:test';

import { boardPresentation, threeKingdoms } from '../src/definitions';
import { BoardFeedback } from '../src/feedback';
import type { BoardTransition } from '../src/types';

test('preloads enabled artwork once across boards and respects reduced motion', async t => {
  const fetcher = t.mock.method(globalThis, 'fetch', async () => new Response('image bytes'));
  const root = document.createElement('div');
  const presentation = boardPresentation('replay', 'red');
  const prefix = '/feedback-preload-test/';
  const feedback = new BoardFeedback(root, { assetUrl: path => prefix + path });
  const reduced = new BoardFeedback(root, {
    assetUrl: path => '/reduced-preload-test/' + path,
    reducedMotion: () => true,
  });
  try {
    feedback.prepare({ ...presentation, feedback: { audio: false, effects: [] } });
    assert.equal(fetcher.mock.callCount(), 0);
    feedback.prepare(presentation);
    const other = new BoardFeedback(root, { assetUrl: path => prefix + path });
    other.prepare(presentation);
    assert.equal(fetcher.mock.callCount(), 0);
    await new Promise(resolve => setTimeout(resolve, 0));
    other.destroy();
    assert.equal(fetcher.mock.callCount(), 3);
    reduced.prepare(presentation);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(fetcher.mock.callCount(), 3);
  } finally {
    feedback.destroy();
    reduced.destroy();
  }
});

test('reading a board defers image requests until input and cancels unused listeners', async t => {
  const fetcher = t.mock.method(globalThis, 'fetch', async () => new Response('image bytes'));
  const presentation = boardPresentation('practice', 'red');
  const live = boardPresentation('interactive', 'red');
  assert.deepEqual(presentation, { ...live, feedback: { ...live.feedback, preloadOnInput: true } });
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const root = document.createElement('div');
  const feedback = new BoardFeedback(root, { assetUrl: path => '/on-input/' + path });
  try {
    feedback.prepare(presentation);
    root.dispatchEvent(new window.Event('board-appearance-loaded'));
    await tick();
    assert.equal(fetcher.mock.callCount(), 0);
    feedback.prepare(boardPresentation('preview', 'red'));
    root.dispatchEvent(new window.Event('pointerdown'));
    feedback.prepare(presentation);
    await tick();
    assert.equal(fetcher.mock.callCount(), 0);
    root.dispatchEvent(new window.Event('keydown'));
    await tick();
    assert.equal(fetcher.mock.callCount(), 3);
  } finally {
    feedback.destroy();
  }
  const unused = new BoardFeedback(root, { assetUrl: path => '/cancel-input/' + path });
  unused.prepare(presentation);
  unused.destroy();
  root.dispatchEvent(new window.Event('pointerdown'));
  await tick();
  assert.equal(fetcher.mock.callCount(), 3);
});

test('a quiet Jungle board prepares audio on promotion and follows scoped settings even with reduced motion', () => {
  const root = document.createElement('div');
  root.dataset.animalCalls = 'true';
  const calls: boolean[] = [];
  const feedback = new BoardFeedback(root, {
    assetUrl: path => path,
    preloadJungleSounds: enabled => calls.push(enabled),
    reducedMotion: () => true,
  });
  feedback.prepare(boardPresentation('thumbnail', 'red'));
  assert.deepEqual(calls, []);
  feedback.prepare(boardPresentation('interactive', 'red'));
  root.dataset.animalCalls = 'false';
  root.dispatchEvent(new window.Event('board-appearance-loaded'));
  feedback.destroy();
  root.dispatchEvent(new window.Event('board-appearance-loaded'));
  assert.deepEqual(calls, [true, false]);
});

test('only warms reachable effects and cancels superseded or destroyed warmups', async t => {
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL, options: RequestInit) => {
    assert.equal(options.priority, 'low');
    requests.push(url.pathname);
    return new Response('image bytes');
  });
  const frame = document.createElement('div');
  const root = frame.appendChild(document.createElement('div'));
  const feedback = new BoardFeedback(root, { assetUrl: path => '/scoped-preload/' + path });
  const presentation = boardPresentation('interactive', 'red');
  root.dataset.board = 'jungle-bamboo';
  root.dataset.pieceSet = 'jungle-portraits';
  feedback.prepare(presentation);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(requests, []);
  root.dataset.pieceSet = 'jungle-characters';
  root.dispatchEvent(new window.Event('board-appearance-loaded'));
  assert.equal(requests.length, 3);
  feedback.destroy();
  frame.className = 'banqi-frame';
  for (const name of ['rail', 'quiet', 'gone']) {
    const player = new BoardFeedback(root, { assetUrl: path => '/' + name + '/' + path });
    player.prepare(presentation);
    if (name === 'quiet') player.prepare(boardPresentation('preview', 'red'));
    if (name === 'gone') player.destroy();
    await new Promise(resolve => setTimeout(resolve, 0));
    player.destroy();
  }
  assert.equal(requests.length, 5);
  assert.ok(requests.slice(3).every(path => path.startsWith('/rail/') && !path.includes('/capture/')));
});

test('shared feedback starts during travel, synchronizes paired effects and clears on navigation', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('image bytes'));
  const root = document.createElement('div');
  document.body.append(root);
  let sounds = 0;
  const feedback = new BoardFeedback(root, { assetUrl: path => path, sound: () => sounds++ });
  const presentation = boardPresentation('replay', 'red');
  const transition: BoardTransition = {
    kind: 'forward',
    id: 'move1',
    effects: ['capture', 'check'],
    effectRoutes: { capture: [['red', 'black']], check: [['red', 'black']] },
  };
  const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  try {
    const motion = document.createElement('span');
    motion.className = 'xiangqi-motion-piece';
    root.append(motion);
    feedback.present(transition, presentation, threeKingdoms.geometry);
    assert.equal(root.querySelectorAll('.xiangqi-board-animation__image').length, 2);
    assert.equal(sounds, 1);
    motion.remove();
    await frame();
    assert.equal(root.querySelectorAll('.xiangqi-board-animation__image').length, 2);
    assert.equal(sounds, 1);
    feedback.present(transition, presentation, threeKingdoms.geometry);
    assert.equal(sounds, 1);
    root.append(motion);
    feedback.present({ ...transition, id: 'move2' }, presentation, threeKingdoms.geometry);
    assert.equal(root.querySelectorAll('.xiangqi-board-animation__image').length, 2);
    feedback.present({ kind: 'jump' }, presentation, threeKingdoms.geometry);
    motion.remove();
    await frame();
    assert.equal(sounds, 2);
    assert.equal(root.querySelectorAll('.xiangqi-board-animation__image').length, 0);
  } finally {
    feedback.destroy();
    root.remove();
  }
});
