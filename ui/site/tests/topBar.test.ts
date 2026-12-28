import assert from 'node:assert/strict';
import { afterEach, before, describe, mock, test } from 'node:test';

import Mousetrap from '../src/mousetrap';

mock.module(new URL('../src/asset.ts', import.meta.url).href, {
  namedExports: { loadEsm: async () => undefined },
});
const { default: topBar } = await import('../src/topBar');
const cash = await import('../../../public/javascripts/vendor/cash.min.js');
Object.assign(globalThis, { $: cash.default });

test('account confirmation pages without the site header can finish initialization', () => {
  document.body.innerHTML = '<main id="main-wrap"><form method="post"></form></main>';
  assert.doesNotThrow(topBar);
});

describe('header search', () => {
  const header = document.createElement('header');
  header.id = 'top';
  header.innerHTML = '<div id="clinput"><a class="link"></a><input></div>';
  const input = header.querySelector('input')!;

  before(() => {
    window.matchMedia = q => ({ ...globalThis.matchMedia(q), matches: q.includes('pointer: fine') });
    site.mousetrap = new Mousetrap(document);
    document.body.replaceChildren(header);
    topBar();
  });
  afterEach(() => input.blur());

  test('search reveals the header and tracks scrolling until the field loses focus', () => {
    const scroll = (scrollY: number) => {
      Object.assign(window, { scrollY });
      window.dispatchEvent(new window.Event('scroll'));
    };
    scroll(100);
    assert(header.classList.contains('hide'));
    input.focus();
    assert(!header.classList.contains('hide'));
    scroll(300);
    assert(!header.classList.contains('hide'));
    input.blur();
    scroll(270);
    assert(!header.classList.contains('hide'));
    scroll(330);
    assert(header.classList.contains('hide'));
    scroll(0);
  });
});
