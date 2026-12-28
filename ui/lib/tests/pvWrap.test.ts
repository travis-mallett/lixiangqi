import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AnalysisSuggestions,
  analysisSuggestionElements,
  createAnalysisEngineView,
  createAnalysisGauge,
} from 'lib/ceval';
import { XIANGQI_START_FEN } from 'lib/game/xiangqi';

test('engine updates keep wrapping and focus on the same move in the same position', () => {
  const original = window.matchMedia;
  window.matchMedia = query => ({
    ...globalThis.matchMedia(query),
    matches: query.includes('pointer: fine'),
  });
  const engine = document.body.appendChild(createAnalysisEngineView());
  const elements = analysisSuggestionElements(engine, createAnalysisGauge());
  const suggestions = new AnalysisSuggestions(
    XIANGQI_START_FEN,
    () => 'red',
    () => 2,
    elements,
  );
  const played: string[][] = [];
  const render = (...moves: string[]) =>
    suggestions.renderEngine(
      {
        engine: 'Pikafish',
        depth: 12,
        nodes: 100,
        nps: 100,
        timeMs: 10,
        score: {},
        lines: moves.map((move, index) => ({
          multipv: index + 1,
          depth: 12,
          seldepth: 12,
          score: {},
          pvMoves: [move],
          wxfMoves: [],
        })),
      },
      line => played.push(line),
    );
  const button = (move: string) =>
    elements.engineLines.querySelector<HTMLButtonElement>(`.pv[data-uci="${move}"] .pv-wrap-toggle`)!;
  try {
    render('h3e3', 'h1g3');
    const toggle = button('h3e3');
    const originalRow = toggle.parentElement!;
    let blurs = 0;
    toggle.focus();
    const enter = (repeat: boolean) =>
      toggle.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', repeat, cancelable: true }));
    assert.equal(enter(false), true);
    assert.equal(enter(true), false);
    toggle.click();
    toggle.addEventListener('blur', () => blurs++);
    render('h3e3', 'h1g3');
    render('h1g3', 'h3e3');
    assert.equal(blurs, 0, 'losing focus cancels native Space activation');
    assert.equal(button('h3e3'), toggle);
    assert.equal(toggle.parentElement, originalRow);
    assert.equal(elements.engineLines.lastElementChild, originalRow);
    assert.equal(document.activeElement, button('h3e3'));
    assert.equal(button('h3e3').getAttribute('aria-pressed'), 'true');
    assert.ok(!button('h3e3').closest('.pv')!.classList.contains('pv--nowrap'));
    assert.equal(button('h1g3').getAttribute('aria-pressed'), 'false');

    button('h3e3').click();
    render('h3e3');
    assert.equal(button('h3e3').getAttribute('aria-pressed'), 'false');
    button('h3e3').click();
    assert.deepEqual(played, []);
    originalRow
      .querySelector('.pv-san')!
      .dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
    assert.deepEqual(played, [['h3e3']], 'a retained row must not accumulate listeners');
    suggestions.setPosition(
      'rnbakabnr/9/1c5c1/p3p1p1p/2p6/2P6/P3P1P1P/1C5C1/9/RNBAKABNR w - - 2 2',
      { initialFen: XIANGQI_START_FEN, moves: ['c4c5', 'c7c6'], ruleset: 'unrestricted-v1' },
      () => {},
    );
    render('h3e3');
    assert.notEqual(document.activeElement, button('h3e3'));
    assert.equal(button('h3e3').getAttribute('aria-pressed'), 'false');
  } finally {
    suggestions.destroy();
    engine.remove();
    window.matchMedia = original;
  }
});
