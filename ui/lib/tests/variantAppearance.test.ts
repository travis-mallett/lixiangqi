import { boardDefinition, type BoardView } from '@lixiangqi/board';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  registerVariantBoard,
  scopeVariantAppearance,
  syncJanggiBoardTheme,
  variantAppearance,
} from '../src/variantAppearance';

test('syncJanggiBoardTheme updates mounted Janggi boards across bundles and preserves the Janggi piece set', async () => {
  const dom = new JSDOM('<!doctype html><html><body data-board="lixiangqi-default"></body></html>', {
    url: 'http://lixiangqi.localhost:9663/',
  });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    site: (globalThis as any).site,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    localStorage: dom.window.localStorage,
    site: { asset: { url: (path: string) => `http://lixiangqi.localhost:9663/assets/${path}` } },
  });
  const decode = dom.window.HTMLImageElement.prototype.decode;
  dom.window.HTMLImageElement.prototype.decode = () => Promise.resolve();
  try {
    localStorage.setItem(
      'variant.appearance.janggi',
      JSON.stringify({ boardTheme: 'lixiangqi-default', pieceSet: 'janggi-symbol-blue' }),
    );
    const element = document.createElement('div');
    document.body.append(element);
    const definition = boardDefinition('janggi');
    const cleanups: Array<() => void> = [];
    const board = {
      element,
      getDefinition: () => definition,
      onDestroy: (fn: () => void) => cleanups.push(fn),
    } as unknown as BoardView;
    scopeVariantAppearance(element, definition);
    registerVariantBoard(board);
    assert.equal(element.dataset.board, 'lixiangqi-default');
    assert.equal(element.dataset.pieceSet, 'janggi-symbol-blue');

    await syncJanggiBoardTheme('paper-board');
    assert.equal(element.dataset.board, 'paper-board');
    assert.equal(element.dataset.pieceSet, 'janggi-symbol-blue');
    assert.match(element.style.getPropertyValue('---board-image-janggi-9x10'), /paper-board-janggi\.svg/);
    assert.equal(element.style.getPropertyValue('---board-texture-janggi-9x10'), 'none');
    assert.deepEqual(variantAppearance('janggi'), {
      boardTheme: 'paper-board',
      pieceSet: 'janggi-symbol-blue',
    });

    await syncJanggiBoardTheme('xiangqi-cracked-stone');
    assert.equal(element.dataset.board, 'xiangqi-cracked-stone');
    assert.match(
      element.style.getPropertyValue('---board-image-janggi-9x10'),
      /xiangqi-cracked-stone-janggi\.svg/,
    );

    for (const cleanup of cleanups) cleanup();
  } finally {
    dom.window.HTMLImageElement.prototype.decode = decode;
    Object.assign(globalThis, previous);
    dom.window.close();
  }
});
