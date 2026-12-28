import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AnalysisSuggestions,
  analysisSuggestionElements,
  createAnalysisEngineView,
  createAnalysisGauge,
} from 'lib/ceval';

const fen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const moves = ['h3e3', 'h10g8', 'h1g3'];

function withLine(run: (lines: HTMLElement, suggestions: AnalysisSuggestions, played: string[][]) => void) {
  const original = window.matchMedia;
  window.matchMedia = query => ({
    ...globalThis.matchMedia(query),
    matches: query.includes('pointer: fine'),
  });
  const engine = document.body.appendChild(createAnalysisEngineView());
  const elements = analysisSuggestionElements(engine, createAnalysisGauge());
  const suggestions = new AnalysisSuggestions(
    fen,
    () => 'red',
    () => 1,
    elements,
  );
  const played: string[][] = [];
  try {
    suggestions.renderEngine(
      {
        engine: 'Pikafish',
        depth: 12,
        nodes: 100,
        nps: 100,
        timeMs: 10,
        score: {},
        lines: [
          {
            multipv: 1,
            depth: 12,
            seldepth: 12,
            score: {},
            pvMoves: moves,
            wxfMoves: ['C2=5', 'H8+7', 'H2+3'],
          },
        ],
      },
      line => played.push(line),
    );
    run(elements.engineLines, suggestions, played);
  } finally {
    suggestions.destroy();
    engine.remove();
    window.matchMedia = original;
  }
}

test('move previews stay inside the viewport and follow their lines until dismissed', () => {
  withLine((lines, suggestions, played) => {
    const move = lines.querySelector<HTMLElement>('.pv-san')!;
    move.dataset.fen = fen;
    const { innerWidth: width, innerHeight: height } = window;
    let rect = new window.DOMRect(width - 330, 100, 320, 80);
    lines.getBoundingClientRect = () => rect;
    move.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
    const board = lines.querySelector<HTMLElement>('.pv-board')!;
    assert.equal(board.style.top, '184px');
    assert.equal(board.style.width, '240px');
    assert.ok(board.querySelector('.cg-static-preview.orientation-white'));

    rect = new window.DOMRect(width - 330, height - 120, 320, 80);
    document.dispatchEvent(new window.Event('scroll'));
    assert.ok(Math.abs(parseFloat(board.style.top) + (240 * 10) / 9 + 4 - rect.top) < 0.01);

    rect = new window.DOMRect(width - 320, 100, 320, height - 200);
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(parseFloat(board.style.left) + 240 + 4, rect.left);
    rect = new window.DOMRect(0, 100, 320, height - 200);
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(parseFloat(board.style.left), rect.right + 4);
    // Both sides fit. Prefer the outside even when there is more space over the board.
    rect = new window.DOMRect(width / 2 - 140, 100, 320, height - 200);
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(parseFloat(board.style.left), rect.right + 4);
    lines.style.direction = 'rtl';
    rect = new window.DOMRect(width / 2 - 180, 100, 320, height - 200);
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(parseFloat(board.style.left) + 240 + 4, rect.left);
    lines.dispatchEvent(new window.MouseEvent('mouseleave'));
    assert.equal(board.isConnected, false);
    move.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
    rect = new window.DOMRect(0, height + 1, 320, 80);
    window.dispatchEvent(new window.Event('scroll'));
    assert.equal(lines.querySelector('.pv-board'), null);
    rect = new window.DOMRect(0, 100, 320, 80);
    move.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
    assert.equal(lines.querySelector<HTMLElement>('.pv-board')!.style.left, '46px');
    suggestions.setPreviewEnabled(false);
    assert.equal(lines.querySelector('.pv-board'), null);
    assert.deepEqual(played, []);
  });
});

test('clicking a PV move selects that move before replay or while previews are off', () => {
  withLine((lines, suggestions, played) => {
    const third = lines.querySelector<HTMLElement>('[data-move-index="2"]')!;
    const click = () => {
      third.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
      third.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
    };
    assert.equal(third.dataset.fen, undefined);
    click();
    third.dataset.fen = fen;
    suggestions.setPreviewEnabled(false);
    click();
    assert.deepEqual(played, [moves, moves]);
    assert.equal(lines.querySelector('.pv-board'), null);
  });
});

test('wheel selection takes priority over the hovered move and wrap controls never play moves', () => {
  withLine((lines, _suggestions, played) => {
    lines.getBoundingClientRect = () => new window.DOMRect(50, 100, 320, 80);
    const row = lines.querySelector<HTMLElement>('.pv')!;
    const first = row.querySelector<HTMLElement>('.pv-san')!;
    for (const move of row.querySelectorAll<HTMLElement>('.pv-san')) move.dataset.fen = fen;
    first.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
    first.dispatchEvent(new window.WheelEvent('wheel', { bubbles: true, deltaY: 100 }));
    first.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
    assert.deepEqual(played, [moves.slice(0, 2)]);
    assert.equal(lines.querySelector('.pv-board'), null);
    const wrap = row.querySelector<HTMLButtonElement>('.pv-wrap-toggle')!;
    wrap.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
    wrap.click();
    assert.equal(wrap.getAttribute('aria-pressed'), 'true');
    assert.equal(played.length, 1);
  });
});

test('a tap or a dismissed preview cannot confirm a previous mouse wheel selection', () => {
  withLine((lines, _suggestions, played) => {
    lines.getBoundingClientRect = () => new window.DOMRect(50, 100, 320, 80);
    const first = lines.querySelector<HTMLElement>('.pv-san')!;
    for (const move of lines.querySelectorAll<HTMLElement>('.pv-san')) move.dataset.fen = fen;
    for (const pointerType of ['touch', 'mouse']) {
      first.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
      first.dispatchEvent(new window.WheelEvent('wheel', { bubbles: true, deltaY: 100 }));
      assert.ok(lines.querySelector('.pv-board'));
      if (pointerType === 'mouse') lines.dispatchEvent(new window.MouseEvent('mouseleave'));
      first.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, pointerType }));
    }
    assert.deepEqual(played, [moves.slice(0, 1), moves.slice(0, 1)]);
  });
});

test('moving off a previewed move clears its board before a different click', () => {
  withLine((lines, _suggestions, played) => {
    lines.getBoundingClientRect = () => new window.DOMRect(50, 100, 320, 80);
    const third = lines.querySelector<HTMLElement>('[data-move-index="2"]')!;
    third.dataset.fen = fen;
    for (const selector of ['.pv span:not(.pv-san)', '.pv strong', '[data-move-index="1"]']) {
      const target = lines.querySelector<HTMLElement>(selector)!;
      third.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
      assert.ok(lines.querySelector('.pv-board'));
      target.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
      assert.equal(lines.querySelector('.pv-board'), null, selector);
      target.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
    }
    assert.deepEqual(played, [moves.slice(0, 1), moves.slice(0, 1), moves.slice(0, 2)]);
  });
});
