import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import {
  createBoard,
  banqi,
  boardPresentation,
  boardDefinition,
  positionFromFen,
  recordedPosition,
  standardXiangqi,
  miniXiangqi,
  type BoardView,
  type BoardPosition,
  type BoardDefinition,
  type BoardPurpose,
} from '../src';

const initial = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w';

test('live boards bind their own theme geometry and coordinate artwork when variants coexist', () => {
  const mini = mount(
    'interactive',
    positionFromFen('rcnkncr/p1ppp1p/7/7/7/P1PPP1P/RCNKNCR w', miniXiangqi),
    miniXiangqi,
  );
  const regular = mount();
  for (const [board, geometry, sprite, ratio, files] of [
    [mini, 'minixiangqi-7x7', 'minixiangqi-file-coordinates.svg', '1', 7],
    [regular, 'xiangqi-9x10', 'xiangqi-file-coordinates.svg', '0.9', 9],
  ] as const) {
    assert.equal(board.element.style.getPropertyValue('--board-image'), `var(---board-image-${geometry})`);
    assert.ok(board.element.style.getPropertyValue('--board-coordinate-image').includes(sprite));
    assert.equal(board.element.style.getPropertyValue('--board-aspect-ratio'), ratio);
    assert.equal(board.element.querySelectorAll('coords.top coord').length, files);
    board.setPresentation({ ...board.getPresentation(), perspective: 'black' });
    assert.equal(board.element.querySelectorAll('coords.bottom coord').length, files);
  }
});
const boards: BoardView[] = [];
afterEach(() => {
  for (const board of boards.splice(0)) {
    board.destroy();
    board.element.remove();
  }
});

test('resize batches measure a grid once before painting, redraw and disposal release each target', () => {
  let active = 0;
  let deliver!: () => void;
  const targets = new Set<Element>();
  class Observer {
    live = false;
    constructor(callback: (entries: Pick<ResizeObserverEntry, 'target'>[]) => void) {
      deliver = () => callback(Array.from(targets, target => ({ target })));
    }
    observe(target: Element) {
      targets.add(target);
      if (!this.live) {
        this.live = true;
        active++;
      }
    }
    unobserve(target: Element) {
      targets.delete(target);
    }
    disconnect() {
      assert.equal(targets.size, 0);
      if (this.live) {
        this.live = false;
        active--;
      }
    }
  }
  const globalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  const windowDescriptor = Object.getOwnPropertyDescriptor(window, 'ResizeObserver');
  Object.defineProperty(globalThis, 'ResizeObserver', { value: Observer, configurable: true });
  Object.defineProperty(window, 'ResizeObserver', { value: Observer, configurable: true });
  try {
    const board = mount();
    const other = mount('thumbnail');
    assert.equal(active, 1);
    board.redraw();
    board.redraw();
    board.setPresentation({ ...board.getPresentation(), perspective: 'black' });
    assert.equal(active, 1);
    assert.equal(targets.size, 4);
    let reads = 0;
    for (const view of [board, other]) {
      const surface = view.element.querySelector<HTMLElement>('cg-board')!;
      surface.getBoundingClientRect = view.element.getBoundingClientRect = () => {
        reads++;
        assert.notEqual(board.element.style.getPropertyValue('--cg-width'), '360px');
        assert.notEqual(other.element.style.getPropertyValue('--cg-width'), '360px');
        return new window.DOMRect(0, 0, 360, 400);
      };
    }
    deliver();
    assert.equal(reads, 4);
    for (const view of [board, other])
      assert.equal(view.element.style.getPropertyValue('--cg-width'), '360px');
    board.destroy();
    assert.equal(active, 1);
    assert.equal(targets.size, 2);
    other.destroy();
    assert.equal(active, 0);
  } finally {
    if (globalDescriptor) Object.defineProperty(globalThis, 'ResizeObserver', globalDescriptor);
    else Reflect.deleteProperty(globalThis, 'ResizeObserver');
    if (windowDescriptor) Object.defineProperty(window, 'ResizeObserver', windowDescriptor);
    else Reflect.deleteProperty(window, 'ResizeObserver');
  }
});

function mount(
  purpose: BoardPurpose = 'interactive',
  position = positionFromFen(initial, standardXiangqi),
  definition: BoardDefinition = standardXiangqi,
  sound = () => {},
) {
  const element = document.createElement('div');
  document.body.append(element);
  const board = createBoard(element, {
    definition,
    position,
    presentation: boardPresentation(purpose, definition.participants[0]),
    interaction: { mode: 'display' },
    services: { assetUrl: path => `/assets/${path}`, sound },
  });
  boards.push(board);
  return board;
}

test('updated annotations keep new arrows below retained badges and respect reordering', async () => {
  const board = mount();
  const draw = async (...ids: string[]) => {
    board.setMarks(
      ids.map(id => ({ from: 'h1', svg: `<g data-mark="${id}"/>` })),
      'annotation',
    );
    await new Promise(requestAnimationFrame);
    const marks = [...board.element.querySelectorAll('[data-mark]')];
    assert.deepEqual(
      marks.map(mark => mark.getAttribute('data-mark')),
      ids,
    );
    return marks;
  };
  const [, badge] = await draw('short', 'one');
  assert.equal((await draw('short', 'long', 'one', 'two'))[2], badge);
  await draw('long', 'short', 'two', 'one');
  await draw('long', 'two');
});

test('pointer input uses the current board origin after a layout shift without resize', () => {
  const board = mount();
  const surface = board.element.querySelector('cg-board')!;
  let left = 100;
  surface.getBoundingClientRect = () => ({ left, top: 0, width: 450, height: 500 }) as DOMRect;
  const begin = () => surface.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  begin();
  assert.equal(board.locationAt([125, 475]), 'a1');
  left = 50;
  begin();
  assert.equal(board.locationAt([75, 475]), 'a1');
  assert.equal(board.locationAt([125, 475]), 'b1');
});

test('a rectangular position preserves rank ten and snapshots cannot mutate board state', () => {
  const board = mount();
  assert.deepEqual(board.position().pieces.get('a10'), { face: 'up', participant: 'black', role: 'chariot' });
  assert.equal(board.element.querySelectorAll('cg-board > .board-pieces > piece').length, 32);
  const snapshot = board.position();
  (snapshot.pieces as Map<string, unknown>).clear();
  assert.equal(board.position().pieces.size, 32);
  const next = recordedPosition(board.position(), 'a4a5', 'black');
  board.setPresentation({ ...board.getPresentation(), motion: { duration: 0 } });
  board.display(next, { kind: 'forward' });
  assert.equal(board.position().pieces.has('a4'), false);
  assert.deepEqual(board.position().lastMove, ['a4', 'a5']);
});

test('feedback belongs to one board, is independent from audio, and acknowledgments do not repeat it', () => {
  let sounds = 0;
  const primary = mount('interactive', undefined, undefined, () => sounds++);
  const preview = mount('preview');
  primary.presentTransition({ kind: 'forward', id: 'move-1', effects: ['capture', 'check'] });
  assert.equal(sounds, 1);
  assert.equal(primary.element.querySelectorAll('.xiangqi-board-animation--check').length, 1);
  assert.equal(preview.element.querySelectorAll('.xiangqi-board-animation').length, 0);
  primary.presentTransition({ kind: 'confirmation', id: 'move-1', effects: ['check'] });
  primary.presentTransition({ kind: 'forward', id: 'move-1', effects: ['check'] });
  assert.equal(sounds, 1);
  primary.setPresentation({ ...primary.getPresentation(), feedback: { audio: false, effects: ['capture'] } });
  primary.presentTransition({ kind: 'forward', id: 'move-2', effects: ['capture'] });
  assert.equal(sounds, 1);
  assert.ok(primary.element.querySelector('.xiangqi-board-animation--capture'));
  primary.display(primary.position(), { kind: 'jump' });
  assert.ok(primary.element.querySelector('.xiangqi-board-animation--capture'));
  primary.display(positionFromFen('4k4/9/9/9/9/9/9/9/9/4K4 w', standardXiangqi), { kind: 'jump' });
  assert.equal(primary.element.querySelector('.xiangqi-board-animation'), null);
});

test('silent position refreshes preserve capture, check and checkmate feedback across replay', () => {
  let sounds = 0;
  const board = mount('interactive', undefined, undefined, () => sounds++);
  const start = board.position();
  const next = { ...start, active: 'black', lastMove: ['a4', 'a5'] as const };
  for (const effect of ['capture', 'check', 'checkmate'] as const) {
    for (let replay = 0; replay < 2; replay++) {
      board.display(next, { kind: 'forward', effects: [effect] });
      const overlay = board.element.querySelector(`.xiangqi-board-animation--${effect}`);
      assert.ok(overlay);
      board.display({ ...next });
      board.display({ ...next });
      assert.equal(board.element.querySelector('.xiangqi-board-animation'), overlay);
      board.display(start, { kind: 'backward' });
      assert.equal(board.element.querySelector('.xiangqi-board-animation'), null);
    }
  }
  assert.equal(sounds, 6);
});

test('unchanged thumbnail sync schedules no repaint but still restores edits and concealed metadata', t => {
  const position = positionFromFen(initial, standardXiangqi);
  const board = mount('thumbnail', position);
  const raf = t.mock.method(globalThis, 'requestAnimationFrame');
  for (let i = 0; i < 10; i++) board.display(position);
  assert.equal(raf.mock.callCount(), 0);
  board.setInteraction({ mode: 'edit', onChange() {} });
  board.place('a1');
  assert.equal(board.position().pieces.has('a1'), false);
  board.display(position);
  assert.deepEqual(board.position().pieces.get('a1'), position.pieces.get('a1'));

  const covered = (back: string): BoardPosition => ({
    active: 'red',
    pieces: new Map([['a1', { face: 'down', back }]]),
  });
  const hidden = mount('thumbnail', covered('first'), banqi);
  hidden.display(covered('second'));
  assert.deepEqual(hidden.position().pieces.get('a1'), { face: 'down', back: 'second' });
});

test('thumbnails stay quiet during playback and destroy releases registered playback resources', () => {
  let sounds = 0,
    cleanups = 0;
  const board = mount('thumbnail', undefined, undefined, () => sounds++);
  board.presentTransition({ kind: 'forward', effects: ['capture', 'checkmate'] });
  assert.equal(sounds, 0);
  assert.equal(board.element.querySelector('.xiangqi-board-animation'), null);
  board.onDestroy(() => cleanups++);
  board.destroy();
  board.destroy();
  assert.equal(cleanups, 1);
});

test('a cell board uses the same renderer and concealed pieces never gain a role', () => {
  const definition: BoardDefinition = {
    ...standardXiangqi,
    id: 'test-cell-board',
    geometry: { id: 'test-4x8', columns: 4, rows: 8, placement: 'cells' },
    coordinates: 'algebraic',
  };
  const position: BoardPosition = {
    active: 'red',
    pieces: new Map([['d8', { face: 'down', back: 'wood', participant: 'black' }]]),
  };
  const board = mount('editor', position, definition);
  assert.deepEqual(board.position().pieces.get('d8'), { face: 'down', back: 'wood', participant: 'black' });
  assert.equal(board.element.dataset.boardPlacement, 'cells');
  assert.equal(board.element.style.getPropertyValue('--board-columns'), '4');
  board.setInteraction({ mode: 'edit', onChange: () => {} });
  board.place('d8', { face: 'up', role: 'horse', participant: 'black' });
  assert.deepEqual(board.position().pieces.get('d8'), { face: 'up', role: 'horse', participant: 'black' });
});

test('invalid definitions and positions fail before they can silently display another game', () => {
  assert.throws(() => boardDefinition('unknown'), /Unsupported board/);
  assert.equal(boardDefinition('banqi').geometry.id, 'banqi-4x8');
  assert.throws(() => positionFromFen('8/8/8/8/8/8/8/8 w', standardXiangqi), /Invalid board position/);
  assert.throws(() => positionFromFen('9/9/9/9/9/9/9/9/9/8 w', standardXiangqi), /Invalid board width/);
  const board = mount();
  assert.throws(() => board.place('a1'), /edit mode/);
  assert.throws(() => board.display({ active: 'green', pieces: new Map() }), /Unknown participant/);
  assert.equal(board.position().pieces.size, 32);
});

test('Banqi square selection submits a legal flip once and only lifts revealed pieces', () => {
  const position = positionFromFen('4/4/4/4/4/4/4/R**r w banqi r', banqi);
  const board = mount('interactive', position, banqi);
  const moves: string[] = [];
  board.setInteraction({
    mode: 'play',
    participant: 'red',
    input: 'click',
    showDestinations: true,
    destinations: new Map([
      ['a1', ['a2']],
      ['b1', ['b1']],
    ]),
    onMove: ({ from, to }) => moves.push(from + to),
  });
  board.select('c1');
  assert.equal(board.selectedLocation(), undefined);
  assert.deepEqual(moves, []);
  board.select('a1');
  assert.equal(board.selectedLocation(), 'a1');
  board.select('b1');
  assert.equal(board.selectedLocation(), undefined);
  assert.deepEqual(moves, ['b1b1']);
});

test('a preview can become interactive and a pending move locks input without restoring the old position', async () => {
  const board = mount('preview');
  let moves = 0;
  board.setInteraction({
    mode: 'play',
    participant: 'red',
    input: 'click',
    showDestinations: true,
    destinations: new Map([['a4', ['a5']]]),
    onMove: move => {
      assert.deepEqual([move.from, move.to], ['a4', 'a5']);
      moves++;
      board.setInteraction({ mode: 'display' });
    },
  });
  board.select('a4');
  board.select('a5');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(moves, 1);
  assert.equal(board.position().pieces.has('a5'), true);
  assert.equal(board.position().active, 'black');
  board.select('a5');
  board.select('a6');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(moves, 1);
  assert.equal(board.position().pieces.has('a5'), true);
});

test('server confirmation can announce check without replaying the optimistic move sound', () => {
  const cues: unknown[] = [];
  const element = document.createElement('div');
  document.body.append(element);
  const board = createBoard(element, {
    definition: standardXiangqi,
    position: positionFromFen(initial, standardXiangqi),
    presentation: boardPresentation('interactive', 'red'),
    interaction: { mode: 'display' },
    services: { assetUrl: path => path, sound: cue => cues.push(cue) },
  });
  boards.push(board);
  board.presentTransition({ kind: 'optimistic', id: 'ply-1', effects: [] });
  board.presentTransition({ kind: 'confirmation', id: 'ply-1', effects: ['capture', 'check'] });
  board.presentTransition({ kind: 'confirmation', id: 'ply-1', effects: ['capture', 'check'] });
  assert.deepEqual(cues, [
    { move: true, effects: [] },
    { move: false, effects: ['check'] },
  ]);
  assert.equal(element.querySelectorAll('.xiangqi-board-animation').length, 1);
});

test('queued premoves use canonical coordinates and execute only after authoritative destinations arrive', async () => {
  const board = mount('interactive', { ...positionFromFen(initial, standardXiangqi), active: 'black' });
  const moves: string[] = [];
  const play = {
    mode: 'play' as const,
    participant: 'red',
    input: 'click' as const,
    showDestinations: true,
    destinations: new Map<string, string[]>(),
    onMove: ({ from, to }: { from: string; to: string }) => moves.push(from + to),
    premove: { destinations: () => ['a5'] },
  };
  board.setPresentation({ ...board.getPresentation(), motion: { duration: 0 } });
  board.setInteraction(play);
  board.select('a4');
  board.select('a5');
  assert.equal(board.position().pieces.has('a4'), true);
  assert.equal(board.playPremove(), false);
  board.select('a4');
  board.select('a5');
  board.display({ ...board.position(), active: 'red' }, { kind: 'confirmation' });
  board.setInteraction({ ...play, destinations: new Map([['a4', ['a5']]]) });
  assert.equal(board.playPremove(), true);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(moves, ['a4a5']);
  assert.equal(board.position().pieces.has('a5'), true);
});
