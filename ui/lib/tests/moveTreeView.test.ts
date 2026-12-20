import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  extractCommentBodies,
  extractInlineTitles,
  formatEvaluation,
  formatMoveComment,
  formatMoveNotation,
  formatMovePrefix,
  moveTurnMeta,
  parseMoveComment,
  UNKNOWN_EVALUATION,
} from 'lib/notation';
import { addOrSelectChild, createMoveTree, type RulesState } from 'lib/tree/native';
import { MoveTreeView } from 'lib/treeView';

const BASE_BOARD = '4k4/9/9/9/4p4/9/9/9/9/R3K4';

function state(turn: 'red' | 'black', ply: number, fullmove: number, tag = 0): RulesState {
  const fen = `${BASE_BOARD} ${turn === 'red' ? 'w' : 'b'} - - ${tag} ${fullmove}`;
  return {
    fen,
    turn,
    ply,
    check: false,
    legalMoves: [],
    gameResult: '*',
  };
}

test('formatMoveNotation preserves English WXF soldier prefix, handles Chinese style, and appends reveal suffix', () => {
  assert.equal(formatMoveNotation('P7+1', '兵七进一', 'english'), 'P7+1');
  assert.equal(formatMoveNotation('P7+1', '兵七进一', 'chinese'), '兵七进一');
  assert.equal(formatMoveNotation('E7+5', '相七进五', 'english', 'chariot'), 'E7+5→R');
  assert.deepEqual(moveTurnMeta({ turn: 'black', fen: `${BASE_BOARD} b - - 0 1` }), {
    mover: 'red',
    number: 1,
  });
  assert.deepEqual(moveTurnMeta({ turn: 'red', fen: `${BASE_BOARD} w - - 0 2` }), {
    mover: 'black',
    number: 1,
  });
  assert.equal(formatMovePrefix({ mover: 'red', number: 1 }, true), '1.');
  assert.equal(formatMovePrefix({ mover: 'black', number: 1 }, true), '1...');
  assert.equal(formatMovePrefix({ mover: 'black', number: 1 }, false), '');
  assert.equal(formatEvaluation(undefined), '—');
  assert.deepEqual(UNKNOWN_EVALUATION, {});
});

test('mobile navigation retains the current line and refreshes changes without looking up ancestors', t => {
  const tree = createMoveTree(state('red', 0, 1));
  const first = addOrSelectChild(tree, '', { uci: 'c4c5', notation: 'P7+1', state: state('black', 1, 1) });
  const second = addOrSelectChild(tree, first.path, {
    uci: 'h10g8',
    notation: 'H8+7',
    state: state('red', 2, 2),
  });
  const other = addOrSelectChild(tree, first.path, {
    uci: 'b10c8',
    notation: 'H2+3',
    state: state('red', 2, 2),
  });
  const mount = document.createElement('div');
  let active = first.path;
  const view = new MoveTreeView({
    element: mount,
    tree: () => tree,
    activePath: () => active,
    preset: 'readonly',
    conceal: (node, main) => {
      assert.equal(main, node.path !== other.path);
      return null;
    },
    navigate: path => {
      active = path;
    },
  });
  const render = () => view.render({ scrollToActive: false });
  t.mock.method(tree, 'parentNode', () => assert.fail('parent lookup'));
  t.mock.method(tree, 'pathIsMainline', () => assert.fail('mainline lookup'));
  const original = window.matchMedia;
  window.matchMedia = () => ({ matches: true }) as MediaQueryList;
  try {
    render();
    const [a, b] = mount.querySelectorAll('button');
    b.click();
    render();
    assert.equal(active, second.path);
    assert.equal(mount.querySelector('[aria-current]'), b);
    assert.equal(mount.querySelector('button'), a);
    assert.ok(!a.classList.contains('active'));
    tree.nodeAtPath(second.path).eval = { cp: 65 };
    render();
    assert.equal(mount.querySelector('.move-eval')?.textContent, '+0.65');
    active = other.path;
    render();
    assert.equal(mount.querySelector('[aria-current]')?.getAttribute('data-path'), other.path);
    assert.equal(mount.querySelector('.move-eval'), null);
    tree.nodeAtPath(first.path).children = [];
    active = first.path;
    render();
    assert.equal(mount.querySelectorAll('button').length, 1);
    assert.equal(mount.querySelector('.branch-point'), null);
  } finally {
    window.matchMedia = original;
  }
});

test('MoveTreeView renders 2-column mainline variation splits, parity classes, inline titles, and canonical evals', () => {
  (globalThis as any).i18n = {
    site: {
      expandVariations: 'Expand variations',
      collapseVariations: 'Collapse variations',
      edit: 'Edit',
      delete: 'Delete',
    },
  };
  const author = { kind: 'external' as const, name: 'tester' };
  const tree = createMoveTree(state('red', 0, 1));
  const m1Ref = addOrSelectChild(tree, '', {
    uci: 'c4c5',
    notation: 'P7+1',
    state: state('black', 1, 1, 1),
  });
  const m1 = tree.nodeAtPath(m1Ref.path);
  m1.eval = { cp: 45 };
  m1.comments = [{ id: 'c1', by: author, text: formatMoveComment('Soldier opening', 'Controls the file.') }];

  // Variation at ply 2 (sibling of Black's move 1)
  const m2MainRef = addOrSelectChild(tree, m1.path, {
    uci: 'h10g8',
    notation: 'H8+7',
    state: state('red', 2, 2, 2),
  });
  const m2Main = tree.nodeAtPath(m2MainRef.path);
  m2Main.ceval = {
    fen: m2Main.fen,
    nodes: 1000,
    depth: 10,
    pvs: [{ moves: ['h3e3'], cp: 12 }],
    cp: 12,
  };

  addOrSelectChild(tree, m1.path, {
    uci: 'c7c6',
    notation: 'P3+1',
    state: state('red', 2, 2, 3),
  });

  const m3Ref = addOrSelectChild(tree, m2Main.path, {
    uci: 'h3e3',
    notation: 'C2=5',
    state: state('black', 3, 2, 4),
  });
  const m4Ref = addOrSelectChild(tree, m3Ref.path, {
    uci: 'b10c8',
    notation: 'H2+3',
    state: state('red', 4, 3, 5),
  });
  const m4 = tree.nodeAtPath(m4Ref.path);
  m4.comments = [{ id: 'c2', by: author, text: '[%title Screen horses]' }];

  const originalMatchMedia = window.matchMedia;
  window.matchMedia = () => ({ matches: false }) as MediaQueryList;
  try {
    const mount = document.createElement('div');
    const view = new MoveTreeView({
      element: mount,
      tree: () => tree,
      activePath: () => m2Main.path,
      setActivePath() {},
      notationLayout: () => 'two-column',
      navigate() {},
      commit() {},
    });
    view.render({ scrollToActive: false });

    const rows = Array.from(mount.querySelectorAll<HTMLElement>('.xiangqi-analysis__move-row'));
    assert.equal(rows.length, 4);

    // Row 0 is turn 1 (odd parity): Red's P7+1 + trailing ellipsis placeholder before comment split
    assert.ok(rows[0].classList.contains('move-parity-odd'));
    assert.equal(rows[0].querySelector('.red-move .move-notation')?.textContent, 'P7+1');
    assert.equal(rows[0].querySelector('.red-move .move-eval')?.textContent, '+0.45');
    assert.equal(rows[0].querySelector('.black-move.move-row-ellipsis')?.textContent, '...');

    // Inline titles extracted to title blocks and stripped from body comments
    const titleTexts = Array.from(mount.querySelectorAll('.xiangqi-analysis__inline-title-text')).map(
      el => el.textContent,
    );
    assert.deepEqual(titleTexts, ['Soldier opening', 'Screen horses']);
    const commentTexts = Array.from(mount.querySelectorAll('.xiangqi-analysis__comments p span')).map(
      el => el.textContent,
    );
    assert.deepEqual(commentTexts, ['Controls the file.']);
    assert.deepEqual(extractInlineTitles(m1.comments), [
      { comment: m1.comments[0], title: 'Soldier opening' },
    ]);
    assert.deepEqual(extractCommentBodies(m1.comments), [
      { comment: m1.comments[0], body: 'Controls the file.' },
    ]);
    assert.deepEqual(parseMoveComment(m4.comments[0].text), { title: 'Screen horses', body: '' });

    // Row 1 resumes turn 1 Black move: leading ellipsis + Black's H8+7 (still turn 1 odd parity)
    assert.ok(rows[1].classList.contains('move-parity-odd'));
    assert.equal(rows[1].querySelector('.red-move.move-row-ellipsis')?.textContent, '...');
    assert.equal(rows[1].querySelector('.black-move .move-notation')?.textContent, 'H8+7');
    assert.equal(rows[1].querySelector('.black-move .move-eval')?.textContent, '+0.12');

    // Variation branch on Black move 1 inherits turn 1 odd parity
    const branch = mount.querySelector<HTMLElement>('.xiangqi-analysis__branch:not(.mainline)')!;
    assert.ok(branch.classList.contains('move-parity-odd'));

    // Row 2 is turn 2 Red move split before Black's inline title: Red's C2=5 + trailing ellipsis (even parity)
    assert.ok(rows[2].classList.contains('move-parity-even'));
    assert.equal(rows[2].querySelector('.red-move .move-notation')?.textContent, 'C2=5');
    assert.equal(rows[2].querySelector('.black-move.move-row-ellipsis')?.textContent, '...');

    // Row 3 resumes turn 2 Black move after inline title: leading ellipsis + Black's H2+3 (even parity)
    assert.ok(rows[3].classList.contains('move-parity-even'));
    assert.equal(rows[3].querySelector('.red-move.move-row-ellipsis')?.textContent, '...');
    assert.equal(rows[3].querySelector('.black-move .move-notation')?.textContent, 'H2+3');
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

test('a move precedes its alternatives and the mainline resumes after the variation block', () => {
  const tree = createMoveTree(state('red', 0, 1));
  for (const uci of ['c4c5', 'a4a5', 'i4i5'])
    addOrSelectChild(tree, '', { uci, notation: uci, state: state('black', 1, 1) });
  for (const uci of ['h10g8', 'b10c8'])
    addOrSelectChild(tree, 'c4c5', { uci, notation: uci, state: state('red', 2, 2) });
  const mount = document.createElement('div');
  const view = new MoveTreeView({
    element: mount,
    tree: () => tree,
    activePath: () => '',
    navigate() {},
    reorderSibling() {},
    canReorder: () => true,
  });
  view.render({ scrollToActive: false });
  const row = mount.querySelector('.xiangqi-analysis__move-row')!;
  const paths = (root: Element, selector: string) =>
    Array.from(root.querySelectorAll<HTMLButtonElement>(selector), button => button.dataset.path);
  assert.deepEqual(paths(row, 'button[data-path]'), ['c4c5']);
  assert.deepEqual(paths(mount, 'button[data-path]'), ['c4c5', 'a4a5', 'i4i5', 'c4c5/h10g8', 'c4c5/b10c8']);
  const rows = mount.querySelectorAll('.xiangqi-analysis__move-row');
  assert.deepEqual(
    Array.from(rows, row => row.querySelector('.move-row-number')?.textContent),
    ['1.', '1.'],
  );
  assert.equal(rows[0].querySelector('.black-move.move-row-ellipsis')?.textContent, '...');
  assert.equal(rows[1].querySelector('.red-move.move-row-ellipsis')?.textContent, '...');
  assert.deepEqual(
    paths(mount, 'button[data-path]').filter(
      path => mount.querySelector<HTMLButtonElement>(`button[data-path="${path}"]`)!.draggable,
    ),
    ['a4a5', 'i4i5'],
  );
});

test('nested forks follow their own primary move, restore the reply prefix, and respect collapse', () => {
  const tree = createMoveTree(state('red', 0, 1));
  function add(parent: string, uci: string) {
    const ply = parent ? parent.split('/').length + 1 : 1;
    return addOrSelectChild(tree, parent, {
      uci,
      notation: uci,
      state: state(ply % 2 ? 'black' : 'red', ply, Math.floor(ply / 2) + 1),
    }).path;
  }
  add('', 'h3e3');
  const redAlt = add('', 'c4c5');
  const reply = add(redAlt, 'g7g6');
  const forced = add(reply, 'a4a5');
  const primary = add(reply, 'b3e3');
  tree.forceVariationAt(forced, true);
  const resumed = add(primary, 'b10c8');
  const forcedOnly = add(forced, 'a7a6');
  tree.forceVariationAt(forcedOnly, true);
  for (const layout of ['compact', 'two-column'] as const) {
    const element = document.createElement('div');
    const view = new MoveTreeView({
      element,
      tree: () => tree,
      activePath: () => '',
      navigate() {},
      notationLayout: () => layout,
    });
    const moves = () =>
      Array.from(element.querySelectorAll<HTMLButtonElement>('button[data-path]'), b => b.dataset.path);
    tree.nodeAtPath(reply).collapsed = false;
    view.render({ scrollToActive: false });
    assert.deepEqual(moves(), ['h3e3', redAlt, reply, primary, forced, forcedOnly, resumed]);
    assert.equal(element.querySelector(`[data-path="${resumed}"] .move-number`)?.textContent, '2...');
    assert.equal(
      element
        .querySelector(`[data-path="${forcedOnly}"]`)
        ?.closest('.xiangqi-analysis__branch')
        ?.getAttribute('data-branch-path'),
      forcedOnly,
    );
    tree.nodeAtPath(reply).collapsed = true;
    view.render({ scrollToActive: false });
    assert.deepEqual(moves(), ['h3e3', redAlt, reply, primary, resumed]);
    assert.equal(element.querySelector(`[data-path="${resumed}"] .move-number`)?.textContent, '');
  }
});

test('MoveTreeView readonly preset suppresses context menu and mutation actions', () => {
  const tree = createMoveTree(state('red', 0, 1));
  const move = addOrSelectChild(tree, '', {
    uci: 'c4c5',
    notation: 'P7+1',
    state: state('black', 1, 1, 1),
  });
  const mount = document.createElement('div');
  document.body.append(mount);
  try {
    const view = new MoveTreeView({
      element: mount,
      preset: 'readonly',
      tree: () => tree,
      activePath: () => move.path,
      setActivePath() {},
      navigate() {},
      commit() {},
    });
    view.render({ scrollToActive: false });
    mount
      .querySelector('button.xiangqi-analysis__move')!
      .dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true }));
    assert.equal(document.querySelector('.xiangqi-tree-menu'), null);
  } finally {
    mount.remove();
  }
});

test('an incomplete escaped inline title remains ordinary commentary', () => {
  const raw = '[%title ' + String.raw`Left \] file` + ' open';
  assert.deepEqual(parseMoveComment(raw), { title: '', body: raw });
});

test('a forced continuation ends the mainline in compact and two-column layouts', () => {
  const tree = createMoveTree(state('red', 0, 1));
  const first = addOrSelectChild(tree, '', { uci: 'c4c5', notation: 'P7+1', state: state('black', 1, 1) });
  const reply = addOrSelectChild(tree, first.path, {
    uci: 'h10g8',
    notation: 'H8+7',
    state: state('red', 2, 2),
  });
  tree.forceVariationAt(reply.path, true);
  for (const layout of ['two-column', 'compact'] as const) {
    const element = document.createElement('div');
    const view = new MoveTreeView({
      element,
      tree: () => tree,
      activePath: () => first.path,
      navigate() {},
      notationLayout: () => layout,
    });
    view.render({ scrollToActive: false });
    assert.equal(
      element
        .querySelector(`[data-path="${reply.path}"]`)
        ?.closest('.xiangqi-analysis__branch')
        ?.classList.contains('mainline'),
      false,
    );
    assert.equal(element.querySelectorAll('[data-path]').length, 2);
  }
});

test('a Study indicator has its own keyboard stop and restores focus when its action removes it', () => {
  const tree = createMoveTree(state('red', 0, 1));
  const first = addOrSelectChild(tree, '', { uci: 'c4c5', notation: 'P7+1', state: state('black', 1, 1) });
  const element = document.createElement('div');
  document.body.append(element);
  let collapsed = true;
  const view = new MoveTreeView({
    element,
    tree: () => tree,
    activePath: () => first.path,
    navigate() {
      assert.fail('indicator navigated');
    },
    moveIndicators: () =>
      collapsed
        ? [
            {
              kind: 'variation',
              title: 'Expand',
              ariaLabel: 'Expand',
              svg: '',
              onClick() {
                collapsed = false;
                view.render({ scrollToActive: false });
              },
            },
          ]
        : [],
  });
  try {
    view.render({ scrollToActive: false });
    const indicator = element.querySelector<HTMLButtonElement>('button[aria-label="Expand"]')!;
    assert.equal(indicator.tabIndex, 0);
    assert.equal(indicator.parentElement?.closest('button'), null);
    indicator.focus();
    indicator.click();
    assert.equal(document.activeElement, element.querySelector('button[data-path]'));
  } finally {
    element.remove();
  }
});

test('Study desktop navigation scrolls the outer move panel', () => {
  const tree = createMoveTree(state('red', 0, 1));
  const first = addOrSelectChild(tree, '', { uci: 'c4c5', notation: 'P7+1', state: state('black', 1, 1) });
  const panel = document.createElement('div'),
    element = document.createElement('div');
  panel.append(element);
  const view = new MoveTreeView({
    element,
    verticalScrollContainer: panel,
    tree: () => tree,
    activePath: () => first.path,
    navigate() {},
  });
  view.render({ scrollToActive: false });
  panel.getBoundingClientRect = () => ({ top: 10, bottom: 100 }) as DOMRect;
  element.querySelector<HTMLElement>('.active')!.getBoundingClientRect = () =>
    ({ top: 160, bottom: 180 }) as DOMRect;
  view.scrollToActive();
  assert.equal(panel.scrollTop, 80);
  assert.equal(element.scrollTop, 0);
});

test('latest position precedes the recorded move and never edits comments', () => {
  const original = globalThis.i18n,
    media = window.matchMedia;
  Object.assign(globalThis, {
    i18n: { site: { notebookLatestMove: 'Latest Move', notebookLatestPosition: 'Latest Position:' } },
  });
  window.matchMedia = () => ({ matches: false }) as MediaQueryList;
  try {
    const tree = createMoveTree(state('red', 0, 1));
    const first = addOrSelectChild(tree, '', {
      uci: 'c4c5',
      notation: 'P7+1',
      state: state('black', 1, 1, 1),
    });
    const second = addOrSelectChild(tree, first.path, {
      uci: 'h10g8',
      notation: 'H8+7',
      state: state('red', 2, 2, 2),
    });
    const saved = JSON.stringify(tree.root);
    const element = document.createElement('div');
    let latest = first.path;
    const view = new MoveTreeView({
      element,
      tree: () => tree,
      activePath: () => first.path,
      latestMove: n => n.path === latest,
      navigate() {},
      commit() {},
      setActivePath() {},
    });
    for (latest of [first.path, second.path]) {
      view.render({ scrollToActive: false });
      assert.equal(element.querySelectorAll('.latest-move').length, 1);
      const move = element.querySelector<HTMLElement>('.latest-move')!;
      assert.equal(move.title, 'Latest Move');
      assert.equal(move.dataset.path, latest);
      assert.equal(move.classList.contains('latest-move-cell'), true);
      assert.equal(element.querySelectorAll('.xiangqi-analysis__inline-title').length, 1);
      assert.equal(move.parentElement!.previousElementSibling?.textContent, 'Latest Position:');
    }
    assert.equal(JSON.stringify(tree.root), saved);
    addOrSelectChild(tree, first.path, {
      uci: 'b10c8',
      notation: 'H2+3',
      state: state('red', 2, 2, 3),
    });
    view.render({ scrollToActive: false });
    const groupedMove = element.querySelector<HTMLElement>('.latest-move')!;
    const cell = groupedMove.closest('.xiangqi-analysis__move-group')!;
    assert.ok(cell);
    assert.equal(cell.classList.contains('latest-move-cell'), true);
    assert.equal(groupedMove.classList.contains('latest-move-cell'), false);
    assert.equal(element.querySelectorAll('.latest-move-cell').length, 1);
  } finally {
    globalThis.i18n = original;
    window.matchMedia = media;
  }
});
