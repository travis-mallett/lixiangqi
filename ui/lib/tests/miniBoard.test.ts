import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';

import { BANQI_START_FEN, banqiInventory } from '../src/game/banqi';
import { XIANGQI_START_FEN } from '../src/game/xiangqi';

const sent: unknown[][] = [];
mock.module(new URL('../src/socket.ts', import.meta.url).href, {
  namedExports: { wsSend: (...args: unknown[]) => sent.push(args) },
});
const {
  initMiniBoard,
  initMiniGames,
  initMiniGame,
  getBoard,
  updateMiniGame,
  destroyMiniBoards,
  initMiniBoardWhenNear,
} = await import('../src/view/miniBoard');
const { pubsub } = await import('../src/pubsub');
// Load the same small DOM library shipped with the page.
const cash = await import('../../../public/javascripts/vendor/cash.min.js');
Object.assign(globalThis, { $: cash.default });

const boards: HTMLElement[] = [];
afterEach(() => {
  for (const node of boards.splice(0)) {
    getBoard(node.querySelector('.cg-wrap')!)?.destroy();
    node.remove();
  }
  sent.length = 0;
});

const movedFen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/P8/2P1P1P1P/1C5C1/9/RNBAKABNR b - - 0 1';

test('a deferred diagram preserves its size, mounts once on demand and can be disposed before entry', () => {
  const observed = new Set<Element>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');
  class Observer {
    observe(node: Element) {
      observed.add(node);
    }
    unobserve(node: Element) {
      observed.delete(node);
    }
  }
  Object.defineProperty(globalThis, 'IntersectionObserver', { configurable: true, value: Observer });
  const list = document.createElement('div');
  document.body.append(list);
  try {
    const empty = document.createElement('span'),
      first = document.createElement('span');
    list.append(first, empty);
    for (const node of [first, empty]) {
      node.className = 'mini-board cg-wrap';
      initMiniBoardWhenNear(node, { fen: XIANGQI_START_FEN });
      assert.equal(node.style.getPropertyValue('--board-aspect-ratio'), '0.9');
      assert.equal(node.childElementCount, 0);
    }
    assert.equal(observed.size, 2);
    const board = getBoard(first)!;
    assert.equal(board.position().pieces.size, 32);
    assert.equal(getBoard(first), board);
    assert.equal(observed.size, 1);
    destroyMiniBoards(list);
    assert.equal(observed.size, 0);
    assert.equal(getBoard(first), undefined);
    assert.equal(getBoard(empty), undefined);
    assert.equal(list.querySelector('piece, .xiangqi-piece-shadow'), null);
  } finally {
    list.remove();
    if (original) Object.defineProperty(globalThis, 'IntersectionObserver', original);
    else Reflect.deleteProperty(globalThis, 'IntersectionObserver');
  }
});
const flippedFen = 'n***/****/****/****/****/****/****/**** b banqi b 0 1 ' + banqiInventory.replace('n', '');

for (const [fen, perspective, from, to, participant] of [
  [
    '2bak2nr/4a4/2c1b2c1/p3pCp1p/9/2p4R1/P3P1P1P/3A4C/1rN1K1n2/R2A2BN1 b - - 0 1',
    'black',
    'b2',
    'c2',
    'black',
  ],
  ['4k4/9/9/9/9/9/3R5/R8/9/5K3 w - - 0 1', 'black', 'a3', 'e3', 'red'],
])
  test(`CAPTCHA mini-board can play ${participant}, independently of perspective`, async () => {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = '<div class="cg-wrap mini-board"></div>';
    document.body.append(wrapper);
    boards.push(wrapper);
    const element = wrapper.querySelector<HTMLElement>('.cg-wrap')!;
    element.dataset.state = `${fen},${perspective},`;
    initMiniBoard(element);
    const board = getBoard(element)!;
    board.setPresentation({ ...board.getPresentation(), motion: { duration: 0 } });
    const position = board.position();
    assert.equal(position.active, participant);
    const moves: string[] = [];
    const enable = () =>
      board.setInteraction({
        mode: 'play',
        participant: position.active,
        input: 'both',
        destinations: new Map([[from, [to]]]),
        onMove: ({ from, to }) => moves.push(`${from} ${to}`),
      });
    enable();
    board.select(from);
    board.select(to);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(moves, [`${from} ${to}`]);
    board.display(position, { kind: 'correction' });
    enable();
    board.select(from);
    board.select(to);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(moves.length, 2);
  });

function mini(): HTMLElement {
  const node = document.createElement('a');
  node.className = 'mini-game mini-game--init';
  node.setAttribute('data-state', `${XIANGQI_START_FEN},white,`);
  node.innerHTML = '<span class="cg-wrap"></span>';
  document.body.append(node);
  boards.push(node);
  return node;
}

test('a miniature without a live game keeps its final clock paused', () => {
  const node = mini();
  node.insertAdjacentHTML('beforeend', '<span class="mini-game__clock--white" data-time="60"></span>');
  initMiniGame(node);
  const clock = node.querySelector('.mini-game__clock--white')!;
  assert.equal(clock.textContent, '1:00');
  assert.equal(clock.classList.contains('clock--run'), false);
  updateMiniGame(node, { fen: XIANGQI_START_FEN, lm: '', wc: 60 });
  assert.equal(clock.classList.contains('clock--run'), false);
});

test(
  'a recorded Banqi flip shows its public face on the miniature and updates the rails',
  { timeout: 3000 },
  async () => {
    const node = mini();
    node.dataset.state = flippedFen + ',black,a8a8';
    node.dataset.replayInitialFen = BANQI_START_FEN;
    node.dataset.replayMoves = 'a8a8';
    node.dataset.replayPositions = flippedFen;
    node.dataset.recordedClock = JSON.stringify({
      startPly: 0,
      positions: [
        { white: 100, black: 100 },
        { white: 99, black: 100 },
      ],
      delays: [1],
    });
    const seen: string[] = [];
    await new Promise<void>(resolve =>
      initMiniGame(node, { assetUrl: path => path, reducedMotion: () => true }, fen => {
        seen.push(fen);
        if (fen === flippedFen) resolve();
      }),
    );
    assert.equal(seen[0], BANQI_START_FEN);
    const position = getBoard(node.querySelector('.cg-wrap')!)!.position();
    assert.equal(position.board, 'banqi');
    assert.equal(position.pieces.get('a8')?.role, 'horse');
    assert.equal(position.pieces.size, 32);
  },
);

test('a blindfold miniature stays empty on a live Banqi update', () => {
  const node = mini();
  node.dataset.state = '4/4/4/4/4/4/4/4 w banqi - 0 1 -,white,';
  node.dataset.blindfold = '1';
  initMiniGame(node);
  updateMiniGame(node, { fen: flippedFen, lm: 'a8a8' });
  const position = getBoard(node.querySelector('.cg-wrap')!)!.position();
  assert.equal(position.board, 'banqi');
  assert.equal(position.pieces.size, 0);
});

for (const [name, fen, boardId, count] of [
  ['Mini Xiangqi', 'rcnkncr/p1ppp1p/7/7/7/P1PPP1P/RCNKNCR w - - 0 1', 'minixiangqi', 24],
  ['Jieqi', 'xxxxkxxxx/9/1x5x1/x1x1x1x1x/9/9/X1X1X1X1X/1X5X1/9/XXXXKXXXX w - - 0 1', 'xiangqi', 32],
] as const)
  test(`${name} TV embed renders without full-site globals`, () => {
    const node = mini();
    node.setAttribute('data-state', `${fen},white,`);
    const globals = globalThis as any;
    const saved = { site: globals.site, i18n: globals.i18n };
    delete globals.site;
    delete globals.i18n;
    try {
      initMiniGame(node, { assetUrl: path => `/assets/${path}` });
      const board = getBoard(node.querySelector('.cg-wrap')!)!;
      assert.equal(board.position().board, boardId);
      assert.equal(node.querySelectorAll('cg-board piece').length, count);
      if (name === 'Jieqi') assert.equal(node.querySelectorAll('.capture-engraving').length, 14);
      updateMiniGame(node, { fen, lm: '' });
      assert.equal(board.position().pieces.size, count);
    } finally {
      Object.assign(globals, saved);
    }
  });

test('live mini-games render pieces, subscribe, and apply incoming moves', async () => {
  const node = mini();
  node.setAttribute('data-live', 'tvgame01');
  initMiniGames();
  pubsub.complete('socket.hasConnected');
  await Promise.resolve();
  assert.deepEqual(sent, [['startWatching', 'tvgame01']]);
  const ground = getBoard(node.querySelector('.cg-wrap')!);
  assert.equal(node.querySelectorAll('cg-board piece').length, 32);
  assert.ok(ground);
  ground.setPresentation({ ...ground.getPresentation(), motion: { duration: 0 } });
  assert.deepEqual(ground.getPresentation().feedback, { effects: [], audio: false });
  updateMiniGame(node, { fen: movedFen, lm: 'a4a5' });
  assert.equal(ground.position().pieces.has('a4'), false);
  assert.equal(ground.position().pieces.get('a5')?.role, 'soldier');
  assert.deepEqual(ground.position().lastMove, ['a4', 'a5']);
});

test(
  'finished mini-games start at the initial position and replay recorded timing',
  { timeout: 3000 },
  async () => {
    const node = mini();
    node.setAttribute('data-state', `${movedFen},white,a4a5`);
    node.setAttribute('data-replay-initial-fen', XIANGQI_START_FEN);
    node.setAttribute('data-replay-moves', 'a4a5');
    node.setAttribute('data-replay-animation', '0');
    node.setAttribute(
      'data-recorded-clock',
      JSON.stringify({
        startPly: 0,
        positions: [
          { white: 3000, black: 3000 },
          { white: 2990, black: 3000 },
        ],
        delays: [10],
      }),
    );
    const clock = document.createElement('span');
    clock.className = 'mini-game__clock--white';
    node.append(clock);
    initMiniGame(node);
    const clockText = clock.firstChild;
    assert.equal(clock.textContent, '0:30');
    assert.ok(clock.classList.contains('clock--run'));
    const replayed = Promise.withResolvers<void>();
    const ground = getBoard(node.querySelector('.cg-wrap')!)!;
    const display = ground.display.bind(ground);
    mock.method(ground, 'display', (...args: Parameters<typeof ground.display>) => {
      display(...args);
      if (ground.position().pieces.has('a5')) replayed.resolve();
    });
    assert.equal(ground.position().pieces.has('a4'), true);
    assert.equal(node.querySelectorAll('cg-board piece').length, 32);
    await replayed.promise;
    assert.equal(clock.firstChild, clockText, 'ticks in the same second retain the text node');
    assert.ok(!clock.classList.contains('clock--run'));
    assert.equal(ground.position().pieces.has('a4'), false);
    assert.equal(ground.position().pieces.get('a5')?.role, 'soldier');
  },
);

test('data-omit-captures suppresses Jieqi capture rails only inside opting-in containers', () => {
  const jieqiFen = 'xxxxkxxxx/9/1x5x1/x1x1x1x1x/9/9/X1X1X1X1X/1X5X1/9/XXXXKXXXX w - - 0 1';
  const wrapper = document.createElement('div');
  wrapper.dataset.omitCaptures = 'true';
  const node = document.createElement('a');
  node.className = 'mini-game mini-game--init';
  node.setAttribute('data-state', `${jieqiFen},white,`);
  node.innerHTML = '<span class="cg-wrap"></span>';
  wrapper.append(node);
  document.body.append(wrapper);
  boards.push(wrapper);

  initMiniGame(node, { assetUrl: path => `/assets/${path}` });
  assert.equal(node.querySelectorAll('.jieqi-captures').length, 0);
  assert.equal(node.querySelectorAll('.capture-engraving').length, 0);
  assert.equal(node.querySelectorAll('cg-board piece').length, 32);
});

test(
  'finished correspondence mini-games replay without a recorded clock at 1 move per second',
  { timeout: 3000 },
  async () => {
    const node = mini();
    node.setAttribute('data-state', `${movedFen},white,a4a5`);
    node.setAttribute('data-replay-initial-fen', XIANGQI_START_FEN);
    node.setAttribute('data-replay-moves', 'a4a5');
    node.setAttribute('data-replay-animation', '0');
    initMiniGame(node);
    const replayed = Promise.withResolvers<void>();
    const ground = getBoard(node.querySelector('.cg-wrap')!)!;
    const display = ground.display.bind(ground);
    mock.method(ground, 'display', (...args: Parameters<typeof ground.display>) => {
      display(...args);
      if (ground.position().pieces.has('a5')) replayed.resolve();
    });
    assert.equal(ground.position().pieces.has('a4'), true);
    await replayed.promise;
    assert.equal(ground.position().pieces.has('a4'), false);
    assert.equal(ground.position().pieces.get('a5')?.role, 'soldier');
  },
);
