import { coordinateMove, moveDestinations, standardXiangqi } from '@lixiangqi/board';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AnalysisSuggestions,
  ENGINE_SETTINGS_KEY,
  PikafishProtocol,
  analysisBoardArrows,
  engineMoveToUi,
  loadEngineSettings,
  parsePikafishInfo,
  recommendedArrowShapes,
} from 'lib/ceval';
import { engineProgress } from 'lib/ceval/engineProgress';
import { isXiangqiCapture } from 'lib/game';
import { BANQI_START_FEN } from 'lib/game/banqi';
import { XIANGQI_START_FEN } from 'lib/game/xiangqi';
import { requestXiangqi } from 'lib/game/xiangqiApi';
import { xiangqiMoveSound, xiangqiTransitionSound } from 'lib/game/xiangqiSound';
import { displayedEvaluation, formatEvaluation, UNKNOWN_EVALUATION } from 'lib/notation';
import { MoveEvent } from 'lib/prefs';
import {
  addOrSelectChild,
  createMoveTree,
  deleteNode,
  deserializeMoveTree,
  mainlineEndPath,
  movesToPath,
  pathIsMainline,
  promote,
  serializeMoveTree,
  type RulesState,
} from 'lib/tree/native';
import { MoveTreeView } from 'lib/treeView';

import { boardLocation, rendererKey } from '../../board/src/renderer/coordinates';
import {
  makeRenderer,
  setCoordinates,
  endDrag,
  startDrag,
  computeSquareCenter,
} from '../../board/tests/support/renderer.ts';
import { INTERFACE_SETTINGS_KEY, loadInterfaceSettings } from '../src/analysisSettings.ts';
import { MAX_ANALYSIS_TAB_TITLE_LENGTH, normalizeAnalysisTabTitle } from '../src/analysisTabs.ts';
import { ancientManuals } from '../src/ancientManuals.ts';
import { sourceLabels } from '../src/catalogSourceLabels.ts';
import {
  annotationSourceLabel,
  analysisGameUrl,
  countedSourceLabel,
  databaseEventUrl,
  databasePlayerUrl,
  isCatalogSource,
  resultLabel,
  sortSourceKeysByCount,
} from '../src/gameCatalog.ts';
import { renderXiangqiNotation, renderXiangqiMovetext } from '../src/notation.ts';
import initAncientManuals from '../src/xiangqi.manuals.ts';
import { fixtureTree } from './treeFixtures';

const state = (fen: string, turn: 'red' | 'black', ply: number): RulesState => ({
  fen,
  turn,
  ply,
  legalMoves: [],
  check: false,
  gameResult: '*',
});

interface RecordedAnimation {
  element: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
}

const fixedBoardBounds = (): DOMRect => ({
  bottom: 1000,
  height: 1000,
  left: 0,
  right: 900,
  top: 0,
  width: 900,
  x: 0,
  y: 0,
  toJSON: () => ({}),
});

function recordAnimations(settled = false): { calls: RecordedAnimation[]; restore: () => void } {
  const prototype = window.Element.prototype;
  const original = Object.getOwnPropertyDescriptor(prototype, 'animate');
  const calls: RecordedAnimation[] = [];

  Object.defineProperty(prototype, 'animate', {
    configurable: true,
    writable: true,
    value(
      this: Element,
      keyframes: Keyframe[] | PropertyIndexedKeyframes,
      options?: number | KeyframeAnimationOptions,
    ): Animation {
      assert.ok(Array.isArray(keyframes));
      const normalizedOptions = typeof options === 'number' ? { duration: options } : (options ?? {});
      calls.push({ element: this, keyframes, options: normalizedOptions });

      const animation = { cancel() {} } as Animation;
      Object.defineProperty(animation, 'finished', {
        value: settled ? Promise.resolve(animation) : new Promise<Animation>(() => {}),
      });
      return animation;
    },
  });

  return {
    calls,
    restore() {
      if (original) Object.defineProperty(prototype, 'animate', original);
      else delete (prototype as Partial<Element>).animate;
    },
  };
}

test('builds safe native analysis links for catalog games', () => {
  assert.equal(analysisGameUrl('dpxq:1122'), '/analysis?game=dpxq%3A1122');
  assert.equal(analysisGameUrl('dpxq:1122', '/vi/analysis'), '/vi/analysis?game=dpxq%3A1122');
  assert.equal(analysisGameUrl('source/id?x=1'), '/analysis?game=source%2Fid%3Fx%3D1');
  assert.equal(
    databasePlayerUrl('Wang Tianyi (王天一)'),
    '/games/database/player?player=Wang%20Tianyi%20(%E7%8E%8B%E5%A4%A9%E4%B8%80)',
  );
  assert.equal(
    databaseEventUrl('World Championship 2026'),
    '/games/database/event?event=World%20Championship%202026',
  );
  assert.equal(resultLabel(1), '1-0');
  assert.equal(resultLabel(0), '½-½');
  assert.equal(resultLabel(-1), '0-1');
  assert.equal(isCatalogSource('k'), true);
  assert.equal(isCatalogSource('am'), true);
  assert.equal(isCatalogSource('ec'), true);
  assert.equal(isCatalogSource('x'), false);
});

test('formats database source quantities with thousands separators', () => {
  assert.equal(countedSourceLabel('Master Games', 141279), 'Master Games (141,279)');
  assert.equal(countedSourceLabel('DPXQ Online Games', 35455), 'DPXQ Online Games (35,455)');
  assert.equal(countedSourceLabel('Top Blitz Games', 1245), 'Top Blitz Games (1,245)');
});

test('keeps ancient manual collection labels out of move annotations', () => {
  assert.equal(String(sourceLabels.am), String(i18n.gameCatalog.gameCatalogAncientManuals));
  assert.equal(annotationSourceLabel('ancient_manuals', 'Ancient Manuals'), undefined);
  assert.equal(annotationSourceLabel('games', 'GDChess/01xq'), 'GDChess/01xq');
});

test('bundles the complete ancient manuals page catalog', () => {
  const games = ancientManuals.flatMap(manual => manual.chapters.flatMap(chapter => chapter.games));
  assert.equal(ancientManuals.length, 13);
  assert.equal(games.length, 419);
  assert.equal(ancientManuals[0].title.zh, '自出洞来无敌手');
  assert.equal(
    String(ancientManuals[0].title.translated()),
    'ancientManuals.ancientManualZichudonglaiwudishouTitle',
  );
  for (const chapter of ancientManuals[0].chapters)
    assert.deepEqual(
      chapter.games.map(game => game.title.zh.slice(-3)),
      ['第一局', '第二局', '第三局', '第四局', '第五局'],
    );
  assert.ok(games.every(game => game.id && game.finalFen));
});

test('opens a bundled ancient manual without a network request', () => {
  const originalFetch = globalThis.fetch;
  const originalMatchMedia = window.matchMedia;
  const originalScrollIntoView = window.HTMLElement.prototype.scrollIntoView;
  globalThis.fetch = () => {
    throw new Error('unexpected ancient manuals request');
  };
  window.matchMedia = () => ({ matches: true }) as MediaQueryList;
  window.HTMLElement.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = `
    <section class="ancient-manuals__library">
      <div id="ancient-manuals-list">
        <button class="ancient-manual-card" data-manual-slug="zichudonglaiwudishou" aria-expanded="false"></button>
      </div>
    </section>
    <section id="ancient-manual-detail" hidden></section>
  `;

  try {
    initAncientManuals({ language: 'en' });
    document.querySelector<HTMLButtonElement>('.ancient-manual-card')!.click();

    const detail = document.querySelector<HTMLElement>('#ancient-manual-detail')!;
    assert.equal(detail.hidden, false);
    assert.equal(
      detail.querySelector('h2')?.textContent,
      String(i18n.ancientManuals.ancientManualZichudonglaiwudishouTitle),
    );
    assert.equal(detail.querySelectorAll('.ancient-manual-chapter').length, 7);
  } finally {
    globalThis.fetch = originalFetch;
    window.matchMedia = originalMatchMedia;
    window.HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    document.body.replaceChildren();
  }
});

test('sorts database sources by dataset size with stable ties', () => {
  const sources = ['xqd', 'm', 'gd', 'ec'] as const;
  assert.deepEqual(sortSourceKeysByCount(sources, { m: 141279, gd: 87312, xqd: 20455, ec: 20455 }), [
    'm',
    'gd',
    'xqd',
    'ec',
  ]);
});

test('uses PyChess rank-10 encoding exactly', () => {
  assert.equal(
    coordinateMove('a10a9')
      .map(key => rendererKey(key, standardXiangqi.geometry))
      .join(''),
    'a10a9',
  );
  assert.equal(boardLocation('a10') + boardLocation('a9'), 'a10a9');
  assert.deepEqual(
    coordinateMove('i10h10').map(key => rendererKey(key, standardXiangqi.geometry)),
    ['i10', 'h10'],
  );
});

test('renders the numbered tapered recommendation style and orthogonal horse route', () => {
  const shapes = recommendedArrowShapes([['h1e1', 'h10g8']], 'red');
  assert.equal(shapes.length, 2);
  assert.equal(shapes[0].from, 'h1');
  assert.match(shapes[0].svg ?? '', /fill="#e04b4d"/);
  assert.match(shapes[0].svg ?? '', />1<\/text>/);
  assert.equal(shapes[1].from, 'h10');
  assert.match(shapes[1].svg ?? '', /fill="#282828"/);
  assert.match(shapes[1].svg ?? '', /50,150/);
  assert.match(shapes[1].svg ?? '', />2<\/text>/);
  assert.match(shapes[1].svg ?? '', /fill="#77a718"/);
});

test('numbers later plies higher, fading and dashing the last line', () => {
  const shapes = recommendedArrowShapes(
    [
      ['h1e1', 'h10g8'],
      ['b1c3', 'b10c8'],
      ['a1a2', 'a10a9'],
    ],
    'red',
  );
  assert.equal(shapes.length, 6);
  // The faintest line is drawn first so the primary arrows stay on top.
  assert.deepEqual(
    shapes.map(shape => shape.from),
    ['a1', 'a10', 'b1', 'b10', 'h1', 'h10'],
  );
  const primaryRed = shapes[4].svg ?? '';
  const primaryBlack = shapes[5].svg ?? '';
  assert.match(primaryRed, /opacity="1"/);
  assert.match(primaryRed, />1<\/text>/);
  assert.doesNotMatch(primaryRed, /dashed/);
  assert.match(primaryBlack, /opacity="1"/);
  assert.match(primaryBlack, />2<\/text>/);
  const secondary = shapes[2].svg ?? '';
  assert.match(secondary, />1<\/text>/);
  assert.match(secondary, /opacity="0.6"/);
  assert.doesNotMatch(secondary, /dashed/);
  const faintest = shapes[0].svg ?? '';
  assert.match(faintest, />1<\/text>/);
  assert.match(faintest, /opacity="0.4"/);
  assert.match(faintest, /xiangqi-recommended-arrow--dashed/);
  assert.match(faintest, /stroke-dasharray/);
  // Every line numbers its own plies: 1 for the move, 2 for the reply.
  assert.deepEqual(
    shapes.map(shape => /<text[^>]*>(\d+)<\/text>/.exec(shape.svg ?? '')?.[1]),
    ['1', '2', '1', '2', '1', '2'],
  );
});

test('dashes only the final engine line when two lines are selected', () => {
  const shapes = recommendedArrowShapes(
    [
      ['h1e1', 'h10g8'],
      ['b1c3', 'b10c8'],
    ],
    'red',
  );
  assert.equal(shapes.length, 4);
  const [faintRed, faintBlack, primaryRed, primaryBlack] = shapes.map(shape => shape.svg ?? '');
  assert.deepEqual(
    shapes.map(shape => shape.from),
    ['b1', 'b10', 'h1', 'h10'],
  );
  assert.match(primaryRed, />1<\/text>/);
  assert.match(primaryRed, /opacity="1"/);
  assert.doesNotMatch(primaryRed, /dashed/);
  assert.match(primaryBlack, />2<\/text>/);
  assert.doesNotMatch(primaryBlack, /dashed/);
  assert.match(faintRed, />1<\/text>/);
  assert.match(faintRed, /opacity="0.6"/);
  assert.match(faintRed, /xiangqi-recommended-arrow--dashed/);
  assert.match(faintBlack, />2<\/text>/);
  assert.match(faintBlack, /xiangqi-recommended-arrow--dashed/);
});

test('mirrors recommendation geometry with a flipped board', () => {
  const shape = recommendedArrowShapes([['h10g8']], 'black', 'black')[0];
  assert.match(shape.svg ?? '', /50,-50/);
});

test('numbers plies from the side to move, so black opens every line at 1', () => {
  const shapes = recommendedArrowShapes(
    [
      ['h10g8', 'b1c3'],
      ['b10c8', 'c4c5'],
    ],
    'black',
  );
  assert.deepEqual(
    shapes.map(shape => /<text[^>]*>(\d+)<\/text>/.exec(shape.svg ?? '')?.[1]),
    ['1', '2', '1', '2'],
  );
  assert.match(shapes[0].svg ?? '', /fill="#282828"/);
  assert.match(shapes[1].svg ?? '', /fill="#e04b4d"/);
  assert.match(shapes[2].svg ?? '', /fill="#282828"/);
  assert.match(shapes[3].svg ?? '', /fill="#e04b4d"/);
});

test('Banqi uses the assigned army for ordinary arrows and marks a flip on its covered cell', () => {
  for (const orientation of ['red', 'black'] as const) {
    const moves = [['a1a2']];
    const board = { engineLines: moves, orientation };
    for (const [seat, color] of [
      ['w', 'black'],
      ['b', 'red'],
    ] as const) {
      const arrows = analysisBoardArrows({ ...board, fen: `4/4/4/4/4/4/k3/P2K ${seat} banqi b 0 1 -` });
      assert.deepEqual(arrows, recommendedArrowShapes(moves, color, orientation));
    }
    const [flip] = analysisBoardArrows({ ...board, engineLines: [['b3b3']], fen: BANQI_START_FEN });
    assert.equal(flip.from, 'b3');
    assert.match(flip.svg!, /xiangqi-recommended-flip/);
    assert.match(flip.svg!, /fill="#543a24"/);
    assert.match(flip.svg!, />1<\/text>/);
  }
});

test('Banqi flip recommendations center the green arrow badge inside the moving army’s frame', () => {
  for (const [firstArmy, frame] of [
    ['b', '#e04b4d'], // Second seat moves Red.
    ['r', '#282828'], // Second seat moves Black.
  ] as const) {
    const revealed = firstArmy === 'b' ? 'p' : 'P';
    const fen = `4/4/4/4/4/4/4/${revealed}**1 b banqi ${firstArmy} 0 1 Cn`;
    const marks = analysisBoardArrows({ fen, orientation: 'black', engineLines: [['b1b1'], ['c1c1']] });
    assert.equal(marks.length, 2);
    for (const mark of marks) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.innerHTML = mark.svg!;
      assert.equal(svg.querySelector('path')?.getAttribute('fill'), frame);
      const circle = svg.querySelector('circle')!;
      assert.equal(circle.getAttribute('fill'), '#77a718');
      assert.equal(circle.getAttribute('cx'), '50');
      assert.equal(circle.getAttribute('cy'), '50');
      const text = svg.querySelector('text')!;
      assert.equal(text.getAttribute('fill'), '#fff');
      assert.equal(text.textContent, '1');
      assert.equal(text.closest('[opacity]'), null);
    }
  }
});

test('renders the whole analysis arrow vocabulary from one shared module', () => {
  const arrows = analysisBoardArrows({
    engineLines: [['h1e1', 'h10g8']],
    fen: XIANGQI_START_FEN,
    orientation: 'red',
    children: ['b1c3', 'c1e3', 'd1d2', 'f1f2', 'g1g2', 'i1i2'],
    previewMove: 'a1a2',
    threatMoves: ['h10g8'],
  });
  // Variations, threat, engine pair and preview all paint below branch numbers.
  assert.deepEqual(
    arrows.map(arrow => arrow.from),
    ['b1', 'c1', 'd1', 'f1', 'g1', 'h10', 'h1', 'h10', 'a1', 'b1', 'c1', 'd1', 'f1', 'g1'],
  );
  for (const arrow of arrows.slice(0, 9)) {
    assert.match(arrow.svg ?? '', /class="xiangqi-recommended-arrow/);
    assert.equal(arrow.brush, undefined);
  }
  assert.doesNotMatch(arrows[8].svg ?? '', /<text/, 'the preview arrow is unnumbered');
  assert.match(arrows[8].svg ?? '', /fill="#003088"/);
  assert.match(arrows[5].svg ?? '', /fill="#882020"/);
  arrows.slice(0, 5).forEach((arrow, index) => {
    assert.match(arrow.svg ?? '', /fill="#ff7a00"/);
    assert.match(arrow.svg ?? '', /opacity="1"/);
    assert.doesNotMatch(arrow.svg ?? '', /<text/);
    assert.match(arrows[9 + index].svg ?? '', new RegExp(`>${index + 1}</text>`));
  });
  assert.match(arrows[6].svg ?? '', /fill="#e04b4d"/);
  assert.match(arrows[7].svg ?? '', /fill="#282828"/);
});

test('skips variation arrows when the position has a single continuation', () => {
  const arrows = analysisBoardArrows({
    engineLines: [],
    fen: XIANGQI_START_FEN,
    orientation: 'red',
    children: ['b1c3'],
  });
  assert.deepEqual(arrows, []);
});

test('never draws a variation arrow that an engine line already covers', () => {
  const arrows = analysisBoardArrows({
    engineLines: [['b1c3', 'b10c8']],
    fen: XIANGQI_START_FEN,
    orientation: 'red',
    children: ['b1c3', 'c1e3'],
  });
  assert.deepEqual(
    arrows.map(arrow => arrow.from),
    ['c1', 'b1', 'b10', 'c1'],
  );
  assert.match(arrows[3].svg ?? '', />2<\/text>/, 'uncovered variation preserves its branch number');
  assert.equal(
    analysisBoardArrows({
      engineLines: [['b1c3', 'b10c8']],
      fen: XIANGQI_START_FEN,
      orientation: 'red',
      children: ['b1c3'],
    }).length,
    2,
    'an uncovered single continuation still gets no variation arrow',
  );
});

test('groups Xiangqi UCI moves for ChessgroundX', () => {
  const dests = moveDestinations(['a1a2', 'a1a3', 'a10a9']);
  assert.deepEqual(dests.get('a1'), ['a2', 'a3']);
  assert.deepEqual(dests.get('a10'), ['a9']);
});

test('renders traditional Xiangqi file numbers and redraws them when toggled or flipped', () => {
  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, { viewOnly: true });

  assert.ok(element.classList.contains('cg-wrap'));
  assert.ok(element.classList.contains('xiangqi9x10'));
  assert.equal(element.querySelector('coords.top')?.textContent, '123456789');
  assert.equal(element.querySelector('coords.bottom')?.textContent, '一二三四五六七八九');
  assert.ok(element.querySelector('coords.bottom')?.classList.contains('backward'));
  assert.ok(element.classList.contains('orientation-white'));

  ground.toggleOrientation();
  assert.ok(element.classList.contains('orientation-black'));
  assert.equal(element.querySelectorAll('coords').length, 2);

  setCoordinates(ground, false);
  assert.equal(element.querySelectorAll('coords').length, 0);

  setCoordinates(ground, true);
  assert.equal(element.querySelectorAll('coords').length, 2);

  ground.destroy();
  element.remove();
});

test('distinguishes the origin and destination of the last move', () => {
  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, { lastMove: 'h1g3', viewOnly: true });

  assert.equal(element.querySelectorAll('.board-marker').length, 2);
  assert.ok(element.querySelector('.board-marker.last-move-origin'));
  assert.ok(element.querySelector('.board-marker.last-move-destination'));

  ground.destroy();
  element.remove();
});

test('keeps one board-plane shadow per piece through redraws, flips, resize and removal', () => {
  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, { viewOnly: true, animationDuration: 0 });
  const verify = () => {
    const pieces = [...element.querySelectorAll<HTMLElement>('cg-board > .board-pieces > piece')];
    const shadows = [
      ...element.querySelectorAll<HTMLElement>('cg-board > .xiangqi-shadow-layer > .xiangqi-piece-shadow'),
    ];
    assert.equal(shadows.length, pieces.length);
    for (const piece of pieces) {
      const key = (piece as HTMLElement & { cgKey: string }).cgKey;
      const shadow = shadows.find(node => node.dataset.key === key);
      assert.ok(shadow);
      assert.equal(shadow.style.transform, piece.style.transform);
      assert.equal(shadow.querySelectorAll('.xiangqi-motion-shadow-contact').length, 1);
      assert.equal(piece.querySelector('.xiangqi-motion-shadow-contact'), null);
    }
  };
  try {
    verify();
    ground.state.dom.redrawNow();
    verify();
    ground.toggleOrientation();
    verify();
    ground.state.dom.redrawNow(true);
    verify();
    ground.set({ fen: '4k4/9/9/9/9/9/9/9/9/4K4' });
    ground.state.dom.redrawNow();
    verify();
    assert.equal(element.querySelectorAll('.xiangqi-piece-shadow').length, 2);
  } finally {
    ground.destroy();
    element.remove();
  }
});

test('keeps the Lixiangqi lifted presentation for click-to-move', () => {
  const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = fixedBoardBounds;
  const animations = recordAnimations();

  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, {
    movableColor: 'white',
    legalMoves: ['h1g3'],
  });

  try {
    assert.equal(ground.state.draggable.enabled, false);
    assert.equal(ground.state.selectable.enabled, true);

    ground.selectSquare('h1');
    ground.state.dom.redrawNow();

    const selectedPiece = [...element.querySelectorAll<HTMLElement>('cg-board > .board-pieces > piece')].find(
      piece => (piece as HTMLElement & { cgKey?: string }).cgKey === 'h1',
    );
    assert.ok(selectedPiece);
    assert.ok(selectedPiece.classList.contains('xiangqi-motion-piece'));
    assert.equal(selectedPiece.style.getPropertyValue('--xiangqi-piece-perspective'), '300px');
    assert.equal(selectedPiece.querySelector('.xiangqi-motion-shadow-contact'), null);
    const airborne = selectedPiece.querySelector('.xiangqi-motion-shadow-airborne');
    assert.ok(airborne);
    assert.equal(airborne.parentElement, selectedPiece);
    assert.deepEqual(animations.calls.find(call => call.element === airborne)?.keyframes, [
      { opacity: 0 },
      { opacity: 1 },
    ]);
    const contact = element.querySelector(
      '.xiangqi-piece-shadow[data-key="h1"] .xiangqi-motion-shadow-contact',
    );
    assert.ok(contact);
    assert.equal(contact.parentElement?.parentElement?.className, 'xiangqi-shadow-layer');
    assert.equal(contact.parentElement?.parentElement?.parentElement?.tagName, 'CG-BOARD');
    assert.deepEqual(animations.calls.find(call => call.element === contact)?.keyframes, [
      { opacity: 1 },
      { opacity: 0 },
    ]);
    assert.ok(selectedPiece.querySelector('.xiangqi-motion-rim'));
    assert.ok(selectedPiece.querySelector('.xiangqi-motion-face'));

    assert.ok(element.querySelector('square.xiangqi-lift-origin'));
    assert.ok(element.querySelector('square.xiangqi-move-dest'));
    assert.equal(element.querySelector('square.selected'), null);
    assert.equal(element.querySelector('square.move-dest'), null);
    assert.equal(element.querySelector('piece.ghost'), null);

    const stack = selectedPiece.querySelector<HTMLElement>('.xiangqi-motion-stack');
    const lift = animations.calls.find(call => call.element === stack);
    assert.ok(lift);
    assert.equal(lift.options.duration, 33);
    assert.equal(lift.options.easing, 'linear');
    assert.equal(lift.options.fill, 'forwards');
    assert.deepEqual(
      lift.keyframes.map(frame => frame.transform),
      ['translate3d(0, 0%, 0.000px) rotateX(0deg)', 'translate3d(0, -7%, 45.763px) rotateX(27deg)'],
    );
  } finally {
    ground.destroy();
    element.remove();
    animations.restore();
    window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  }
});

test('respects the standard Chessground click, drag, and either interaction configurations', () => {
  const modes = [
    { moveEvent: MoveEvent.Click, draggable: false, selectable: true },
    { moveEvent: MoveEvent.Drag, draggable: true, selectable: false },
    { moveEvent: MoveEvent.ClickOrDrag, draggable: true, selectable: true },
  ];

  for (const mode of modes) {
    const element = document.createElement('div');
    document.body.append(element);
    const ground = makeRenderer(element, {
      movableColor: 'white',
      legalMoves: ['h1g3'],
      moveEvent: mode.moveEvent,
      highlight: true,
    });

    try {
      assert.equal(ground.state.draggable.enabled, mode.draggable);
      assert.equal(ground.state.draggable.showGhost, true);
      assert.equal(ground.state.selectable.enabled, mode.selectable);
      if (mode.moveEvent === MoveEvent.ClickOrDrag) {
        ground.selectSquare('h1');
        assert.equal(ground.state.selectable.selected, 'h1');
      }
    } finally {
      ground.destroy();
      element.remove();
    }
  }
});

test('moves a Xiangqi piece through the standard Chessground drag path in drag and either modes', () => {
  const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = fixedBoardBounds;

  try {
    for (const moveEvent of [MoveEvent.Drag, MoveEvent.ClickOrDrag]) {
      const element = document.createElement('div');
      document.body.append(element);
      const ground = makeRenderer(element, {
        movableColor: 'white',
        legalMoves: ['h1g3'],
        moveEvent,
      });

      try {
        assert.equal(ground.state.draggable.enabled, true);
        assert.equal(ground.state.selectable.enabled, moveEvent === MoveEvent.ClickOrDrag);
        const bounds = fixedBoardBounds();
        const orig = computeSquareCenter('h1', true, bounds, ground.state.dimensions);
        const dest = computeSquareCenter('g3', true, bounds, ground.state.dimensions);
        const piece = [...element.querySelectorAll<HTMLElement>('cg-board > .board-pieces > piece')].find(
          candidate => (candidate as HTMLElement & { cgKey?: string }).cgKey === 'h1',
        );
        assert.ok(piece);

        startDrag(ground.state, {
          isTrusted: true,
          button: 0,
          clientX: orig[0],
          clientY: orig[1],
          cancelable: true,
          ctrlKey: false,
          preventDefault() {},
          target: piece,
          type: 'mousedown',
        } as unknown as Parameters<typeof startDrag>[1]);
        assert.ok(ground.state.draggable.current);
        assert.ok(piece.classList.contains('dragging'));
        assert.equal(element.querySelector('.xiangqi-motion-piece'), null);

        ground.state.draggable.current.started = true;
        ground.state.draggable.current.pos = dest;
        endDrag(ground.state, {
          button: 0,
          clientX: dest[0],
          clientY: dest[1],
          cancelable: true,
          ctrlKey: false,
          preventDefault() {},
          target: piece,
          type: 'mouseup',
        } as unknown as Parameters<typeof endDrag>[1]);

        assert.equal(ground.state.boardState.pieces.has('h1'), false);
        assert.ok(ground.state.boardState.pieces.has('g3'));
        assert.equal(ground.state.draggable.current, undefined);
      } finally {
        ground.destroy();
        element.remove();
      }
    }
  } finally {
    window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  }
});

test('renders Xiangqi moves immediately when piece animation is disabled', () => {
  const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = fixedBoardBounds;
  const animations = recordAnimations();

  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, {
    movableColor: 'white',
    legalMoves: ['h1g3'],
    animationDuration: 0,
  });

  try {
    assert.equal(ground.state.animation.enabled, false);

    ground.selectSquare('h1');
    ground.state.dom.redrawNow();
    assert.ok(element.querySelector('square.xiangqi-lift-origin'));
    assert.ok(element.querySelector('square.xiangqi-move-dest'));
    assert.equal(element.querySelector('square.selected'), null);
    assert.equal(element.querySelector('square.move-dest'), null);
    ground.move('h1', 'g3');

    assert.equal(element.querySelector('.xiangqi-motion-piece'), null);
    assert.equal(ground.state.animation.current, undefined);
    assert.equal(animations.calls.length, 0);
  } finally {
    ground.destroy();
    element.remove();
    animations.restore();
    window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  }
});

test('uses the measured layered carry path and keeps its destination underlay attached', () => {
  const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = fixedBoardBounds;
  const animations = recordAnimations();

  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, { viewOnly: true });

  try {
    ground.move('h1', 'g3');

    const destination = element.querySelector<HTMLElement>('.board-marker.last-move-destination');
    const movedPiece = [...element.querySelectorAll<HTMLElement>('cg-board > .board-pieces > piece')].find(
      piece => (piece as HTMLElement & { cgKey?: string }).cgKey === 'g3',
    );
    assert.ok(destination);
    assert.ok(movedPiece);
    assert.equal(destination.dataset.location, 'g3');
    assert.ok(movedPiece.classList.contains('xiangqi-motion-piece'));

    const carry = animations.calls.find(call => call.element === movedPiece);
    assert.ok(carry);
    assert.equal(carry.options.duration, 150);
    assert.equal(carry.options.easing, 'linear');
    assert.equal(carry.options.fill, 'forwards');
    assert.deepEqual(
      carry.keyframes.map(frame => [frame.offset, frame.transform]),
      [
        [0, 'translate3d(700px,900px,0)'],
        [0.2, 'translate3d(700px,900px,0)'],
        [0.4, 'translate3d(668px,836px,0)'],
        [0.6, 'translate3d(637px,774px,0)'],
        [0.8, 'translate3d(607px,714px,0)'],
        [1, 'translate3d(600px,700px,0)'],
      ],
    );

    const destinationCarry = animations.calls.find(call => call.element === destination);
    assert.ok(destinationCarry);
    assert.deepEqual(destinationCarry.keyframes, carry.keyframes);

    const stack = movedPiece.querySelector<HTMLElement>('.xiangqi-motion-stack');
    const pitch = animations.calls.find(call => call.element === stack);
    assert.ok(pitch);
    assert.deepEqual(
      pitch.keyframes.map(frame => [frame.offset, frame.transform]),
      [
        [0, 'translate3d(0, 0%, 0.000px) rotateX(0deg)'],
        [0.2, 'translate3d(0, -7%, 45.763px) rotateX(27deg)'],
        [1, 'translate3d(0, -10%, 69.231px) rotateX(27deg)'],
      ],
    );
  } finally {
    ground.destroy();
    element.remove();
    animations.restore();
    window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  }
});

test('carries a click-selected piece and preserves that motion through authoritative confirmation', () => {
  const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = fixedBoardBounds;
  const animations = recordAnimations();

  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, {
    movableColor: 'white',
    legalMoves: ['h1g3'],
    onMove: () => undefined,
  });

  try {
    ground.selectSquare('h1');
    ground.state.dom.redrawNow();
    ground.selectSquare('g3');

    const movedPiece = [...element.querySelectorAll<HTMLElement>('cg-board > .board-pieces > piece')].find(
      piece => (piece as HTMLElement & { cgKey?: string }).cgKey === 'g3',
    );
    assert.ok(movedPiece);
    assert.ok(movedPiece.classList.contains('xiangqi-motion-piece'));
    assert.ok(animations.calls.some(call => call.element === movedPiece && call.options.duration === 150));
    const shadow = element.querySelector('.xiangqi-piece-shadow[data-key="g3"]');
    assert.ok(shadow);
    const carry = animations.calls.find(call => call.element === movedPiece && call.options.duration === 150);
    assert.deepEqual(
      animations.calls.find(call => call.element === shadow && call.options.duration === 150)?.keyframes,
      carry?.keyframes,
    );

    // A live game acknowledges the optimistic user move through the public move API.
    // Since the source is already empty, that acknowledgment must remain a true no-op.
    ground.move('h1', 'g3');
    ground.set({
      fen: ground.getFen(),
      lastMove: ['h1', 'g3'],
      movable: { color: undefined, dests: new Map() },
    });

    assert.ok(movedPiece.classList.contains('xiangqi-motion-piece'));
  } finally {
    ground.destroy();
    element.remove();
    animations.restore();
    window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  }
});

test('uses the measured flat slide only when requested for reverse navigation', () => {
  const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = fixedBoardBounds;
  const animations = recordAnimations();

  const element = document.createElement('div');
  document.body.append(element);
  const initialFen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR';
  const ground = makeRenderer(element, {
    fen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C4NC1/9/RNBAKAB1R',
    movableColor: 'white',
    legalMoves: ['g3h1'],
  });

  try {
    ground.selectSquare('g3');
    ground.state.dom.redrawNow();
    assert.ok(element.querySelector('piece.xiangqi-motion-piece'));
    animations.calls.length = 0;

    ground.set({ fen: initialFen, lastMove: undefined }, { animation: 'slide' });

    const movedPiece = [...element.querySelectorAll<HTMLElement>('cg-board > .board-pieces > piece')].find(
      piece => (piece as HTMLElement & { cgKey?: string }).cgKey === 'h1',
    );
    assert.ok(movedPiece);
    assert.equal(ground.state.selectable.selected, undefined);
    assert.equal(movedPiece.classList.contains('xiangqi-motion-piece'), false);
    assert.equal(movedPiece.querySelector('.xiangqi-motion-stack'), null);

    const slide = animations.calls.find(
      call => call.element === movedPiece && call.keyframes.length === 5 && call.keyframes[1].offset === 0.23,
    );
    assert.ok(slide);
    assert.ok(Math.abs(Number(slide.options.duration) - 120.601545) < 0.001);
    assert.equal(slide.options.easing, 'linear');
    assert.deepEqual(
      slide.keyframes.map(frame => [frame.offset, frame.transform]),
      [
        [0, 'translate3d(600px,700px,0)'],
        [0.23, 'translate3d(635px,770px,0)'],
        [0.47, 'translate3d(667px,834px,0)'],
        [0.75, 'translate3d(694px,888px,0)'],
        [1, 'translate3d(700px,900px,0)'],
      ],
    );
  } finally {
    ground.destroy();
    element.remove();
    animations.restore();
    window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  }
});

test('reveals the last-move connector with the same travel progress as a long cannon move', () => {
  const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = fixedBoardBounds;
  const animations = recordAnimations();
  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, { viewOnly: true });
  try {
    ground.move('b3', 'b9');
    const reveal = animations.calls.find(call =>
      call.element.classList.contains('xiangqi-last-move-connector'),
    );
    const travel = animations.calls.find(
      call => call.element.tagName === 'PIECE' && call.keyframes.length === 6,
    );
    assert.ok(reveal);
    assert.ok(travel);
    assert.deepEqual(reveal.options, travel.options);
    assert.deepEqual(
      reveal.keyframes.map(frame => frame.offset),
      travel.keyframes.map(frame => frame.offset),
    );
    for (let i = 0; i < travel.keyframes.length; i++) {
      const y = Number(String(travel.keyframes[i].transform).match(/,([\d.]+)px,/)![1]);
      const radius = Number(String(reveal.keyframes[i].clipPath).match(/circle\(([\d.]+)px/)![1]);
      assert.ok(Math.abs(radius - (700 - y)) < 0.001);
    }
    assert.equal(reveal.keyframes[0].clipPath, 'circle(0px at 150px 750px)');
    assert.equal(reveal.keyframes.at(-1)?.clipPath, 'circle(600px at 150px 750px)');
    // Interrupt the carry with another position; stale reveal effects must go
    // away with the board's existing animation cancellation lifecycle.
    ground.set({ lastMove: undefined });
    ground.state.dom.redrawNow();
    assert.equal(element.querySelector('.xiangqi-last-move-connector'), null);
  } finally {
    ground.destroy();
    element.remove();
    animations.restore();
    window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  }
});

test('stacks the destination shadow below its glow and piece face', async () => {
  const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = fixedBoardBounds;
  const animations = recordAnimations(true);

  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, { viewOnly: true });

  try {
    ground.move('h1', 'g3');
    await new Promise(resolve => setTimeout(resolve, 0));

    const movedPiece = [...element.querySelectorAll<HTMLElement>('cg-board > .board-pieces > piece')].find(
      piece => (piece as HTMLElement & { cgKey?: string }).cgKey === 'g3',
    );
    assert.ok(movedPiece);
    assert.ok(movedPiece.classList.contains('xiangqi-last-move-piece'));
    assert.equal(element.querySelector('.xiangqi-motion-shadow-airborne'), null);
    assert.equal(movedPiece.children.length, 0);
    assert.ok(element.querySelector('.board-marker.last-move-destination > .xiangqi-last-move-highlight'));
  } finally {
    ground.destroy();
    element.remove();
    animations.restore();
    window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  }
});

test('lands the layered piece with the final measured perspective sequence', async () => {
  const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = fixedBoardBounds;
  const animations = recordAnimations(true);

  const element = document.createElement('div');
  document.body.append(element);
  const ground = makeRenderer(element, { viewOnly: true });

  try {
    ground.move('h1', 'g3');
    await new Promise(resolve => setTimeout(resolve, 0));

    const landing = animations.calls.find(
      call => call.element.classList.contains('xiangqi-motion-stack') && call.keyframes.length === 6,
    );
    assert.ok(landing);
    const shadowLanding = animations.calls.find(
      call =>
        call.element.classList.contains('xiangqi-motion-shadow-airborne') &&
        call.options.duration === 150 &&
        call.keyframes.at(-1)?.opacity === 0,
    );
    assert.ok(shadowLanding);
    assert.equal(landing.options.duration, 150);
    assert.deepEqual(
      landing.keyframes.map(frame => [frame.offset, frame.transform]),
      [
        [0, 'translate3d(0, -10%, 69.231px) rotateX(27deg)'],
        [0.2, 'translate3d(0, -7.5%, 60.000px) rotateX(23deg)'],
        [0.4, 'translate3d(0, -5%, 45.763px) rotateX(17deg)'],
        [0.6, 'translate3d(0, -2.8%, 29.730px) rotateX(10deg)'],
        [0.8, 'translate3d(0, -0.8%, 11.538px) rotateX(3deg)'],
        [1, 'translate3d(0, 0%, 0.000px) rotateX(0deg)'],
      ],
    );
    assert.equal(element.querySelector('piece.xiangqi-motion-piece'), null);
  } finally {
    ground.destroy();
    element.remove();
    animations.restore();
    window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  }
});

test('reports a failed non-JSON upstream response without leaking a JSON parser error', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('Internal server error', { status: 503 });
  try {
    await assert.rejects(
      requestXiangqi('/api/analysis/position', { moves: [] }),
      /Native Xiangqi request failed \(503\)/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('canonical nodes retain complete authoritative sound and termination state', () => {
  const state: RulesState = {
    fen: 'recorded b - - 1 1',
    ply: 1,
    turn: 'black',
    legalMoves: [],
    check: true,
    capture: true,
    checkmate: true,
    gameResult: '1-0',
    immediateEnd: { ended: true, result: 1 },
  };
  const tree = createMoveTree(state);
  assert.deepEqual(tree.root.state, state);
  assert.deepEqual(xiangqiMoveSound(tree.root.state), { capture: true, check: true, mate: true });
});

test('normalizes Pikafish coordinates and side-to-move scores for the red evaluation bar', () => {
  assert.equal(engineMoveToUi('h0g2'), 'h1g3');
  assert.equal(engineMoveToUi('a9a8'), 'a10a9');
  const line = parsePikafishInfo(
    'info depth 8 seldepth 11 multipv 1 score cp 24 nodes 1234 nps 50000 time 25 pv h0g2 h9g7',
    'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR b - - 0 1',
  );
  assert.equal(line?.score.redCp, -24);
  assert.deepEqual(line?.pvMoves, ['h1g3', 'h10g8']);
  assert.deepEqual(line?.wxfMoves, []);
});

test('retains scores only within a position and distinguishes unknown evaluations from equality', () => {
  const previous = { redCp: 87 };
  assert.equal(displayedEvaluation(undefined, previous), previous);
  assert.deepEqual(displayedEvaluation(undefined), UNKNOWN_EVALUATION);
  assert.equal(formatEvaluation(UNKNOWN_EVALUATION), '—');
  assert.equal(formatEvaluation({ redCp: 0 }), '+0.00');

  const incoming = { redCp: -32 };
  assert.equal(displayedEvaluation(incoming, previous), incoming);
  assert.equal(formatEvaluation({ redCp: -32 }), '−0.32');
  assert.equal(formatEvaluation({ redMate: 3 }), '+M3');
});

test('renders analysis moves through the shared tree view boundary', () => {
  const tree = createMoveTree(state('root w - - 0 1', 'red', 0));
  const move = addOrSelectChild(tree, '', {
    uci: 'a4a5',
    notation: 'P9+1',
    state: state('next b - - 1 1', 'black', 1),
  });
  const element = document.createElement('div');
  let navigated = '';
  const view = new MoveTreeView({
    element,
    tree: () => tree,
    activePath: () => '',
    setActivePath: () => undefined,
    notationLayout: () => 'compact',
    navigate: path => {
      navigated = path;
    },
    commit: () => undefined,
  });

  view.render();
  const button = element.querySelector<HTMLButtonElement>('button.xiangqi-analysis__move');
  assert.equal(button?.querySelector('.move-notation')?.textContent, 'P9+1');
  button?.click();
  assert.equal(navigated, move.path);
});

test('emits only completed browser MultiPV depths and stops old work before replacement', () => {
  const commands: string[] = [];
  const depths: number[] = [];
  const computing: boolean[] = [];
  const protocol = new PikafishProtocol(value => computing.push(value));
  protocol.connected(command => commands.push(command));
  protocol.received('id name Pikafish 2026-01-02');
  protocol.received('uciok');
  protocol.received('readyok');
  protocol.compute({
    fen: 'test w - - 0 1',
    search: { depth: 20 },
    multiPv: 2,
    threads: 2,
    hashSize: 64,
    stopRequested: false,
    emit: result => depths.push(result.depth),
  });
  protocol.received('info depth 5 multipv 1 score cp 12 nodes 100 nps 1000 time 10 pv h0g2');
  assert.deepEqual(depths, []);
  protocol.received('info depth 5 multipv 2 score cp 8 nodes 120 nps 1000 time 12 pv b0c2');
  assert.deepEqual(depths, [5]);
  assert.deepEqual(computing, [true]);
  protocol.received('bestmove h0g2');
  assert.deepEqual(computing, [true, false]);
  assert.ok(commands.includes('go depth 20'));
});

test('matches Lichess progress semantics for Pikafish depth, completion, and downloads', () => {
  assert.deepEqual(engineProgress(true, { state: 'computing' }, 5, 20), {
    active: true,
    label: i18n.site.depthX(5),
    percent: 25,
    visible: true,
  });
  assert.equal(engineProgress(true, { state: 'ready' }, 5, 20).percent, 100);
  assert.equal(engineProgress(false, { state: 'ready' }, 0, 20).visible, false);
  assert.deepEqual(engineProgress(false, { state: 'downloading', bytes: 2, total: 5 }, 0, 20), {
    active: true,
    label: i18n.site.engineDownloadProgress('40%', '0', '0'),
    percent: 40,
    visible: true,
  });
});

test('normalizes persisted analysis settings at their storage boundary', () => {
  localStorage.setItem(
    ENGINE_SETTINGS_KEY,
    JSON.stringify({
      useCloud: false,
      showLinesPreview: false,
      depth: 99,
      arrowUpdates: 9,
      multiPv: -2,
      threads: 3.6,
      hashSize: 70,
    }),
  );
  localStorage.setItem(
    INTERFACE_SETTINGS_KEY,
    JSON.stringify({ notationLayout: 'wide', coordinates: false }),
  );

  try {
    assert.deepEqual(loadEngineSettings(), {
      useCloud: false,
      showLinesPreview: false,
      depth: 30,
      arrowUpdates: 4,
      multiPv: 1,
      threads: 4,
      hashSize: 64,
    });
    assert.equal(loadInterfaceSettings().notationLayout, 'two-column');
    assert.equal(loadInterfaceSettings().coordinates, false);
  } finally {
    localStorage.removeItem(ENGINE_SETTINGS_KEY);
    localStorage.removeItem(INTERFACE_SETTINGS_KEY);
  }
});

test('defaults to one engine line and preserves explicit MultiPV preferences', () => {
  const original = localStorage.getItem(ENGINE_SETTINGS_KEY);
  try {
    localStorage.removeItem(ENGINE_SETTINGS_KEY);
    const settings = loadEngineSettings();
    assert.equal(settings.multiPv, 1);

    for (const value of [1, 3, 5]) {
      localStorage.setItem(ENGINE_SETTINGS_KEY, JSON.stringify({ multiPv: value }));
      const saved = loadEngineSettings();
      assert.equal(saved.multiPv, value);
    }

    localStorage.setItem(ENGINE_SETTINGS_KEY, JSON.stringify({ multiPv: '3' }));
    assert.equal(loadEngineSettings().multiPv, 1);
    localStorage.setItem(ENGINE_SETTINGS_KEY, JSON.stringify({ multiPv: 99 }));
    assert.equal(loadEngineSettings().multiPv, 5);
  } finally {
    if (original === null) localStorage.removeItem(ENGINE_SETTINGS_KEY);
    else localStorage.setItem(ENGINE_SETTINGS_KEY, original);
  }
});

test('renders only populated engine rows up to the resolved MultiPV count', () => {
  const originalMatchMedia = window.matchMedia;
  let mobile = false;
  let breakpointChanged: ((event: MediaQueryListEvent) => void) | undefined;
  window.matchMedia = () =>
    ({
      get matches() {
        return mobile;
      },
      addEventListener(_type: string, listener: (event: MediaQueryListEvent) => void) {
        breakpointChanged = listener;
      },
    }) as MediaQueryList;
  document.body.innerHTML = `
    <div id="xiangqi-eval"><div id="xiangqi-eval-fill"></div><span id="xiangqi-eval-score"></span></div>
    <span id="xiangqi-engine-score"></span>
    <span id="xiangqi-engine-status"></span>
    <div id="xiangqi-engine-lines"></div>
    <span id="xiangqi-cloud-badge"></span>
    <button id="xiangqi-more-lines"></button>
  `;
  try {
    let count = 3;
    const suggestions = new AnalysisSuggestions(
      'root w - - 0 1',
      () => 'red',
      () => count,
      {
        eval: document.querySelector('#xiangqi-eval')!,
        evalFill: document.querySelector('#xiangqi-eval-fill')!,
        evalScore: document.querySelector('#xiangqi-eval-score')!,
        engineScore: document.querySelector('#xiangqi-engine-score')!,
        engineStatus: document.querySelector('#xiangqi-engine-status')!,
        engineLines: document.querySelector('#xiangqi-engine-lines')!,
        cloudBadge: document.querySelector('#xiangqi-cloud-badge')!,
        moreLines: document.querySelector('#xiangqi-more-lines')!,
      },
    );
    let arrowUpdates = 0;
    suggestions.setArrowRenderer(() => arrowUpdates++);
    const cloud = {
      available: true,
      source: 'CDB',
      moves: [
        { move: 'a4a5', notation: 'P9+1', score: 125, note: '', pvMoves: ['a4a5'], wxfMoves: ['P9+1'] },
      ],
    };
    suggestions.renderExplorer(cloud, () => undefined);
    assert.equal(suggestions.engineResult, undefined);
    assert.equal(arrowUpdates, 1);
    assert.equal(document.querySelector('#xiangqi-cloud-badge')!.hasAttribute('hidden'), false);
    assert.equal(document.querySelector('#xiangqi-engine-score')!.textContent, '+1.25');
    assert.equal(document.querySelectorAll('#xiangqi-engine-lines > .pv').length, 1);
    assert.equal(document.querySelector<HTMLElement>('#xiangqi-engine-lines')!.hidden, false);
    suggestions.clearResults();
    assert.equal(document.querySelector<HTMLElement>('#xiangqi-engine-lines')!.hidden, true);
    assert.equal(document.querySelectorAll('#xiangqi-engine-lines > .pv').length, 0);
    count = 2;
    mobile = true;
    suggestions.renderEngine(
      {
        engine: 'Pikafish',
        depth: 12,
        nodes: 100,
        nps: 100,
        timeMs: 10,
        score: { redCp: 20 },
        lines: Array.from({ length: 5 }, (_, index) => ({
          multipv: index + 1,
          depth: 12,
          seldepth: 12,
          score: { redCp: 20 - index },
          pvMoves: ['a4a5'],
          wxfMoves: [`P${index + 1}+1`],
        })),
      },
      () => undefined,
    );
    assert.equal(document.querySelectorAll('#xiangqi-engine-lines > .pv:not(.placeholder)').length, 2);
    suggestions.renderExplorer(
      {
        available: true,
        source: 'test',
        moves: Array.from({ length: 5 }, (_, index) => ({
          move: `a${index + 1}a${index + 2}`,
          notation: `P${index + 1}+1`,
          pvMoves: [],
          wxfMoves: [],
          note: '',
        })),
      },
      () => undefined,
    );
    assert.equal(document.querySelectorAll('#xiangqi-engine-lines > .pv').length, 2);
    assert.equal(document.querySelectorAll('#xiangqi-engine-lines > .placeholder').length, 0);
    mobile = false;
    breakpointChanged?.({ matches: false } as MediaQueryListEvent);
    suggestions.toggleExpanded();
    assert.equal(document.querySelectorAll('#xiangqi-engine-lines > .pv').length, 5);
    mobile = true;
    breakpointChanged?.({ matches: true } as MediaQueryListEvent);
    assert.equal(document.querySelectorAll('#xiangqi-engine-lines > .pv').length, 2);
    count = 5;
    suggestions.clearResults();
    assert.equal(document.querySelectorAll('#xiangqi-engine-lines > .pv').length, 0);
    suggestions.setEvaluation({ redCp: -125 });
    assert.equal(document.querySelector('#xiangqi-engine-score')!.textContent, '−1.25');
    suggestions.setEvaluation({ redMate: 2 });
    assert.equal(document.querySelector('#xiangqi-engine-score')!.textContent, '+M2');
    suggestions.setPosition(
      'other b - - 0 1',
      { initialFen: 'other b - - 0 1', moves: [], ruleset: 'unrestricted-v1' },
      () => undefined,
    );
    suggestions.setEvaluation({});
    assert.equal(document.querySelector('#xiangqi-engine-score')!.textContent, '+M2');
    assert.equal(document.querySelector('#xiangqi-eval')!.getAttribute('aria-valuenow'), '100.0');
    assert.equal(document.querySelectorAll('#xiangqi-engine-lines > .pv:not(.placeholder)').length, 0);
    suggestions.renderExplorer(cloud, () => undefined);
    assert.equal(document.querySelector('#xiangqi-engine-score')!.textContent, '−1.25');
    assert.equal(
      document.querySelector('#xiangqi-engine-lines .xiangqi-engine__score')!.textContent,
      '−1.25',
    );
    suggestions.destroy();
  } finally {
    window.matchMedia = originalMatchMedia;
    document.body.replaceChildren();
  }
});

test('creates, selects, promotes, and deletes stable variation paths', () => {
  const root = state('root w - - 0 1', 'red', 0);
  const tree = createMoveTree(root);
  const redMain = addOrSelectChild(tree, '', {
    uci: 'a4a5',
    notation: 'P9+1',
    state: state('after-red b - - 1 1', 'black', 1),
  });
  const blackMain = addOrSelectChild(tree, redMain.path, {
    uci: 'a7a6',
    notation: 'P1+1',
    state: state('after-black w - - 2 2', 'red', 2),
  });
  const blackVariation = addOrSelectChild(tree, redMain.path, {
    uci: 'b10c8',
    notation: 'H2+3',
    state: state('after-horse w - - 2 2', 'red', 2),
  });

  assert.equal(mainlineEndPath(tree), blackMain.path);
  assert.deepEqual(movesToPath(tree, blackVariation.path), ['a4a5', 'b10c8']);
  assert.equal(pathIsMainline(tree, blackVariation.path), false);
  assert.equal(
    addOrSelectChild(tree, redMain.path, {
      uci: 'b10c8',
      notation: 'H2+3',
      state: state('ignored w - - 2 2', 'red', 2),
    }).path,
    blackVariation.path,
  );

  promote(tree, blackVariation.path, true);
  assert.equal(mainlineEndPath(tree), blackVariation.path);
  assert.equal(pathIsMainline(tree, blackVariation.path), true);
  assert.equal(deleteNode(tree, blackVariation.path), redMain.path);
  assert.equal(tree.pathExists(blackVariation.path), false);
});

test('builds a recorded game from explicit position snapshots', () => {
  const initialFen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
  const tree = fixtureTree(initialFen, ['h1g3', 'h10g8', 'g3e2'], ['H2+3', 'H8+7', 'H3-5']);
  const nodes = tree.getNodeList(mainlineEndPath(tree));

  assert.equal(nodes.length, 4);
  assert.equal(nodes[1].state.fen, 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C4NC1/9/RNBAKAB1R b - - 1 1');
  assert.equal(nodes[2].state.fen, 'rnbakab1r/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/1C4NC1/9/RNBAKAB1R w - - 2 2');
  assert.equal(nodes[3].state.turn, 'black');
  assert.equal(nodes[3].state.ply, 3);
  assert.deepEqual(
    nodes.slice(1).map(node => (node as { notation?: string }).notation),
    ['H2+3', 'H8+7', 'H3-5'],
  );
});

test('keeps capture metadata and derives transition sounds from the destination position', () => {
  const ordinaryAdvance = {
    ...state('after-advance b - - 1 1', 'black', 1),
    notation: 'H2+3',
  };
  assert.deepEqual(xiangqiMoveSound(ordinaryAdvance), {
    capture: false,
    check: false,
    mate: false,
  });

  const captureFen = '4k4/9/9/9/4p4/9/9/9/p8/R3K4 w - - 0 1';
  const captureTree = fixtureTree(captureFen, ['a1a2']);
  const capture = captureTree.root.children[0];

  assert.equal(capture.state.capture, true);
  capture.state.check = true;
  assert.deepEqual(xiangqiTransitionSound(captureTree, '', capture.path), {
    capture: true,
    check: true,
    mate: false,
  });
  assert.equal(xiangqiTransitionSound(captureTree, capture.path, ''), undefined);
  assert.equal(xiangqiTransitionSound(captureTree, capture.path, capture.path), undefined);
  assert.deepEqual(xiangqiMoveSound({ ...capture.state, checkmate: true }), {
    capture: true,
    check: true,
    mate: true,
  });
  capture.state.capture = undefined;
  assert.equal(isXiangqiCapture(captureTree.root.state.fen, capture.state.fen), true);
  assert.deepEqual(xiangqiTransitionSound(captureTree, '', capture.path), {
    capture: true,
    check: true,
    mate: false,
  });
});

test('round-trips the canonical versioned move-tree document', () => {
  const initialFen = 'root w - - 0 1';
  const tree = createMoveTree(state(initialFen, 'red', 0));
  const child = addOrSelectChild(tree, '', {
    uci: 'a4a5',
    notation: 'P9+1',
    chineseNotation: '兵九进一',
    state: state('after b - - 1 1', 'black', 1),
  });
  tree.root.comments = [{ text: 'Manual introduction', source: 'Ancient manual' }];
  tree.root.children[0].comments = [
    { text: 'Preferred continuation', author: 'Manual author', language: 'zh' },
  ];
  const stored = serializeMoveTree(tree, initialFen, child.path);
  const restored = deserializeMoveTree(JSON.parse(JSON.stringify(stored)), initialFen);

  assert.equal(restored.activePath, child.path);
  assert.deepEqual(movesToPath(restored.tree, child.path), ['a4a5']);
  assert.equal(restored.tree.root.children[0].notation, 'P9+1');
  assert.equal(restored.tree.root.comments?.[0].text, 'Manual introduction');
  assert.equal(restored.tree.root.children[0].comments?.[0].author, 'Manual author');
  const restoredChinese = deserializeMoveTree(JSON.parse(JSON.stringify(stored)), initialFen);
  assert.equal(restoredChinese.tree.root.children[0].chineseNotation, '兵九进一');
  assert.equal(restoredChinese.tree.root.children[0].notation, 'P9+1');
  const sibling = addOrSelectChild(restored.tree, '', {
    uci: 'c4c5',
    notation: 'P7+1',
    state: state('other b - - 1 1', 'black', 1),
  });
  assert.notEqual(sibling.path, child.path);
});

test('normalizes inline analysis tab titles', () => {
  assert.equal(normalizeAnalysisTabTitle('  Opening ideas  '), 'Opening ideas');
  assert.equal(normalizeAnalysisTabTitle('   '), undefined);
  assert.equal(normalizeAnalysisTabTitle('a'.repeat(MAX_ANALYSIS_TAB_TITLE_LENGTH + 1)), undefined);
});

test('exports recursive WXF variations using PGN-style parentheses', () => {
  const initialFen = 'root w - - 0 1';
  const tree = createMoveTree(state(initialFen, 'red', 0));
  const red = addOrSelectChild(tree, '', {
    uci: 'a4a5',
    notation: 'P9+1',
    state: state('after-red b - - 1 1', 'black', 1),
  });
  addOrSelectChild(tree, red.path, {
    uci: 'a7a6',
    notation: 'P1+1',
    state: state('after-main w - - 2 2', 'red', 2),
  });
  addOrSelectChild(tree, red.path, {
    uci: 'b10c8',
    notation: 'H2+3',
    state: state('after-var w - - 2 2', 'red', 2),
  });

  assert.equal(renderXiangqiMovetext(tree), '1. P9+1 P1+1 (1... H2+3)');
  assert.match(renderXiangqiNotation(tree, initialFen), /\[Variant "Xiangqi"\]/);
  assert.match(renderXiangqiNotation(tree, initialFen), /P1\+1 \(1\.\.\. H2\+3\) \*$/);
});

test('Jieqi sibling reveals remain distinguishable in every move tree layout', () => {
  const tree = createMoveTree({ ...state('root w j - 0 1', 'red', 0), variant: 'jieqi' });
  for (const reveal of ['chariot', 'horse'])
    addOrSelectChild(tree, '', {
      uci: 'c1e3',
      notation: 'E7+5',
      chineseNotation: '相七进五',
      state: { ...state(`${reveal} b j - 1 1`, 'black', 1), variant: 'jieqi', reveal },
    });
  const originalMatchMedia = window.matchMedia;
  try {
    for (const mobile of [false, true])
      for (const layout of ['two-column', 'compact'] as const)
        for (const style of ['english', 'chinese'] as const) {
          window.matchMedia = () => ({ matches: mobile }) as MediaQueryList;
          const element = document.createElement('div');
          let activePath = tree.root.children[0].path;
          const view = new MoveTreeView({
            element,
            tree: () => tree,
            activePath: () => activePath,
            setActivePath: () => undefined,
            notationLayout: () => layout,
            notationStyle: () => style,
            navigate: () => undefined,
            commit: () => undefined,
          });
          view.render({ scrollToActive: false });
          const base = style === 'english' ? 'E7+5' : '相七进五';
          assert.equal(element.querySelector('.move-notation')?.textContent, `${base}→R`);
          assert.ok(element.querySelector(`[title="${base}→R (c1e3)"]`));
          activePath = tree.root.children[1].path;
          view.render({ scrollToActive: false });
          assert.ok(element.querySelector(`[title="${base}→H (c1e3)"]`));
        }
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

test('shared move tree applies study concealment on desktop and mobile and delegates commands', () => {
  const tree = createMoveTree(state('root w - - 0 1', 'red', 0));
  const first = addOrSelectChild(tree, '', {
    uci: 'a4a5',
    notation: 'P9+1',
    state: state('first b - - 1 1', 'black', 1),
  });
  const concealed = addOrSelectChild(tree, first.path, {
    uci: 'a7a6',
    notation: 'P1+1',
    state: state('second w - - 2 2', 'red', 2),
  });
  const element = document.createElement('div');
  let contextPath = '';
  let navigatedPath = '';
  let hide = true;
  const originalMatchMedia = window.matchMedia;
  const view = new MoveTreeView({
    element,
    tree: () => tree,
    activePath: () => '',
    setActivePath: () => undefined,
    notationLayout: () => 'two-column',
    navigate: path => {
      navigatedPath = path;
    },
    commit: () => undefined,
    conceal: node => (hide && node.path === concealed.path ? 'hide' : null),
    contextMenu: path => {
      contextPath = path;
    },
  });
  try {
    for (const mobile of [false, true]) {
      window.matchMedia = () => ({ matches: mobile }) as MediaQueryList;
      view.render({ scrollToActive: false });
      assert.equal(element.querySelectorAll('.xiangqi-analysis__move').length, 1);
      const move = element.querySelector('.xiangqi-analysis__move')!;
      move.dispatchEvent(new window.MouseEvent('contextmenu', { clientX: 20, clientY: 30 }));
      assert.equal(contextPath, first.path);
      assert.equal(document.querySelector('.xiangqi-tree-menu'), null);
    }
    hide = false;
    view.render({ scrollToActive: false });
    assert.equal(element.querySelectorAll('.xiangqi-analysis__move').length, 2);
    addOrSelectChild(tree, first.path, {
      uci: 'c7c6',
      notation: 'P3+1',
      state: state('variation w - - 2 2', 'red', 2),
    });
    window.matchMedia = () => ({ matches: false }) as MediaQueryList;
    tree.nodeAtPath(first.path).collapsed = true;
    view.render({ scrollToActive: false });
    assert.equal(element.querySelectorAll('.xiangqi-analysis__move').length, 2);
    const disclosure = element.querySelector<HTMLButtonElement>('.xiangqi-analysis__disclosure')!;
    assert.equal(disclosure.parentElement?.tagName, 'SPAN');
    assert.equal(disclosure.getAttribute('aria-expanded'), 'false');
    assert.equal(element.querySelector('button button, button [role="button"]'), null);
    disclosure.click();
    assert.equal(navigatedPath, '');
    assert.equal(tree.nodeAtPath(first.path).collapsed, false);
    element.querySelector<HTMLButtonElement>('.xiangqi-analysis__move')!.click();
    assert.equal(navigatedPath, first.path);
    view.render({ scrollToActive: false });
    assert.equal(element.querySelectorAll('.xiangqi-analysis__move').length, 3);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

test('Escape dismisses the native analysis move menu', () => {
  const tree = createMoveTree(state('root w - - 0 1', 'red', 0));
  const move = addOrSelectChild(tree, '', {
    uci: 'a4a5',
    notation: 'P9+1',
    state: state('next b - - 0 1', 'black', 1),
  });
  const element = document.createElement('div');
  const view = new MoveTreeView({
    element,
    tree: () => tree,
    activePath: () => move.path,
    setActivePath() {},
    notationLayout: () => 'two-column',
    navigate() {},
    commit() {},
  });
  document.body.append(element);
  view.render({ scrollToActive: false });
  element.querySelector('button')!.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true }));
  assert.ok(document.querySelector('.xiangqi-tree-menu'));
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(document.querySelector('.xiangqi-tree-menu'), null);
  element.remove();
});

test('deleting the selected ancestor commits a valid tree, selection and serialized draft together', () => {
  for (const deleteActiveLine of [true, false]) {
    const tree = createMoveTree(state('root w - - 0 1', 'red', 0));
    const first = addOrSelectChild(tree, '', {
      uci: 'a4a5',
      notation: 'P9+1',
      state: state('first b - - 0 1', 'black', 1),
    });
    const second = addOrSelectChild(tree, first.path, {
      uci: 'a7a6',
      notation: 'P1+1',
      state: state('second w - - 0 2', 'red', 2),
    });
    const variation = addOrSelectChild(tree, '', {
      uci: 'c4c5',
      notation: 'P7+1',
      state: state('variation b - - 0 1', 'black', 1),
    });
    let active = second.path;
    let committed = false;
    const element = document.createElement('div');
    const view = new MoveTreeView({
      element,
      tree: () => tree,
      activePath: () => active,
      setActivePath: path => {
        active = path;
      },
      notationLayout: () => 'two-column',
      navigate() {},
      commit() {
        const draft = serializeMoveTree(tree, tree.root.fen, active);
        assert.equal(draft.activePath, deleteActiveLine ? '' : second.path);
        assert.equal(tree.pathExists(deleteActiveLine ? first.path : variation.path), false);
        committed = true;
        view.render({ scrollToActive: false });
      },
    });
    document.body.append(element);
    view.render({ scrollToActive: false });
    const path = deleteActiveLine ? first.path : variation.path;
    element
      .querySelector(`[data-path="${path}"]`)!
      .dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true }));
    const remove = Array.from(document.querySelectorAll<HTMLButtonElement>('.xiangqi-tree-menu button')).find(
      button => button.textContent?.startsWith('Delete'),
    )!;
    remove.click();
    assert.equal(committed, true);
    assert.equal(element.querySelectorAll('.xiangqi-analysis__move').length, deleteActiveLine ? 1 : 2);
    view.closeMenu();
    element.remove();
  }
});
