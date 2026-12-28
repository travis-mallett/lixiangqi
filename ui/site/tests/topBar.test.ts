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
  const wrap = header.querySelector('#clinput')!;
  const icon = header.querySelector('a')!;
  const pointer = (type: string, pointerType = 'mouse') =>
    wrap.dispatchEvent(new window.PointerEvent(type, { pointerType }));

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

  test('a touch and its compatibility mouseover do not open the mouse preview', () => {
    pointer('pointerenter', 'touch');
    icon.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
    assert.notEqual(document.activeElement, input);
    pointer('pointerenter');
    assert.equal(document.activeElement, input);
    pointer('pointerleave', 'touch');
    assert.equal(document.activeElement, input);
    pointer('pointerleave');
    assert.notEqual(document.activeElement, input);
  });

  test('clicking the icon or field keeps an empty search focused on pointer leave', () => {
    pointer('pointerenter');
    icon.click();
    pointer('pointerleave');
    assert.equal(document.activeElement, input);
    icon.click();
    assert.notEqual(document.activeElement, input);

    pointer('pointerenter');
    input.dispatchEvent(new window.PointerEvent('pointerdown', { pointerType: 'mouse' }));
    pointer('pointerleave');
    assert.equal(document.activeElement, input);
  });
});
