import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { defer } from 'lib/async';
import { pubsub } from 'lib/pubsub';

test('a shared profile tip measures the latest result and ignores late or dismissed requests', async t => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default });
  const requests: ReturnType<typeof defer<string>>[] = [];
  t.mock.module('lib/xhr', {
    namedExports: {
      text: () => {
        const response = defer<string>();
        requests.push(response);
        return response.promise;
      },
    },
  });
  const { default: powertip } = await import('../src/powertip');
  site.powertip = powertip;
  Object.assign(window, { scrollX: 30, pageXOffset: 30, scrollY: 900, pageYOffset: 900 });
  Object.defineProperties(document.documentElement, {
    clientWidth: { value: 800 },
    clientHeight: { value: 500 },
  });
  const trigger = (name: string) => {
    const link = document.createElement('a');
    link.href = '/@/' + name;
    document.body.append(link);
    link.getBoundingClientRect = () => new window.DOMRect(420, 320, 80, 20);
    Object.defineProperties(link, { offsetWidth: { value: 80 }, offsetHeight: { value: 20 } });
    powertip.manualUser(link);
    t.after(() => $.powerTip.destroy(link));
    return link;
  };
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const open = (link: HTMLElement) => {
    const index = requests.length;
    $.powerTip.show(link);
    assert.equal(requests.length, index + 1);
    return requests[index];
  };
  const first = trigger('first');
  const second = trigger('second');
  const tip = document.getElementById('powerTip')!;
  // The empty tip would fit below the trigger. The loaded profile fits above it.
  Object.defineProperties(tip, {
    offsetWidth: { value: 240 },
    offsetHeight: { get: () => (tip.textContent ? 220 : 0) },
  });
  tip.getBoundingClientRect = () =>
    new window.DOMRect(
      parseFloat(tip.style.left) - window.scrollX,
      parseFloat(tip.style.top) - window.scrollY,
      tip.offsetWidth,
      tip.offsetHeight,
    );
  const earlier = open(first);
  open(second).resolve('Second');
  await setImmediate();
  assert.equal(tip.textContent, 'Second');
  assert.equal(tip.style.visibility, 'visible');
  assert.equal(tip.style.top, '990px');
  assert.equal(tip.style.left, '370px');
  earlier.resolve('First');
  await setImmediate();
  assert.equal(tip.textContent, 'Second');

  const dismissed = open(first);
  $.powerTip.hide(first, true);
  open(first).resolve('Reopened');
  await setImmediate();
  dismissed.resolve('Dismissed');
  await setImmediate();
  assert.equal(tip.textContent, 'Reopened');

  $.powerTip.hide(first, true);
  open(first).reject(new Error('Offline'));
  await setImmediate();
  assert.equal(tip.style.visibility, 'hidden');
  open(first).resolve('Retry');
  await setImmediate();
  assert.equal(tip.textContent, 'Retry');

  const removed = open(second);
  second.remove();
  removed.resolve('Removed');
  await setImmediate();
  assert.equal(tip.style.visibility, 'hidden');
  assert.equal(tip.textContent, 'Retry');

  await t.test('only a visible tip can stay open during the close delay', async () => {
    const pending = open(first);
    $.powerTip.hide(first);
    pending.resolve('Too late');
    await setImmediate();
    assert.equal(tip.style.visibility, 'hidden');

    open(first).resolve('Visible');
    await setImmediate();
    $.powerTip.hide(first);
    $.powerTip.show(first);
    t.mock.timers.tick(150);
    assert.equal(tip.style.visibility, 'visible');
    assert.equal(tip.textContent, 'Visible');

    const stale = trigger('stale');
    $.powerTip.show(stale, new window.MouseEvent('mouseenter'));
    stale.remove();
    t.mock.timers.tick(150);
    assert.equal(tip.style.visibility, 'visible');
    $.powerTip.hide(first, true);
  });

  const renderWith = async (link: HTMLElement, callback: () => void) => {
    const once = () => {
      pubsub.off('content-loaded', once);
      callback();
    };
    pubsub.on('content-loaded', once);
    open(link).resolve('Partial');
    await setImmediate();
    assert.equal(tip.style.visibility, 'hidden');
  };

  await t.test('a failed render releases the trigger for retry', async () => {
    const link = trigger('retry');
    await renderWith(link, () => {
      throw new Error('Rendering failed');
    });
    open(link).resolve('Recovered');
    await setImmediate();
    assert.equal(tip.style.visibility, 'visible');
    assert.equal(tip.textContent, 'Recovered');
  });

  await t.test('a stale render failure leaves a newer request alone', async () => {
    const link = trigger('replace');
    await renderWith(link, () => {
      $.powerTip.hide(link, true);
      $.powerTip.show(link);
      throw new Error('Old render failed');
    });
    requests.at(-1)!.resolve('Replacement');
    await setImmediate();
    assert.equal(tip.style.visibility, 'visible');
    assert.equal(tip.textContent, 'Replacement');
  });

  await t.test('a detached trigger cannot display or keep a tip', async () => {
    const link = trigger('detached');
    await renderWith(link, () => link.remove());
    document.body.append(link);
    open(link).resolve('Reattached');
    await setImmediate();
    assert.equal(tip.style.visibility, 'visible');
    link.remove();
    t.mock.timers.tick(500);
    assert.equal(tip.style.visibility, 'hidden');
  });
});

test('keyboard focus keeps a shared site tooltip when an older hover is still pending', async t => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default });
  const { default: powertip } = await import('../src/powertip');
  site.powertip = powertip;
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const body = document.body;
  const matchMedia = window.matchMedia;
  const desktop = { ...globalThis.matchMedia(''), matches: true };
  window.matchMedia = () => desktop;
  document.body = document.createElement('body');
  document.body.innerHTML = `
    <button class="site-tooltip-trigger" data-tooltip-id="rating"></button><span id="rating">Rating</span>
    <button class="site-tooltip-trigger" data-tooltip-id="rank"></button><span id="rank">Rank</span>`;
  const [rating, rank] = document.querySelectorAll('button');
  t.after(() => {
    $.powerTip.destroy(rating);
    $.powerTip.destroy(rank);
    document.body = body;
    window.matchMedia = matchMedia;
  });
  powertip.watchMouse();
  const mouse = (type: string) => rating.dispatchEvent(new window.MouseEvent(type, { bubbles: true }));
  mouse('mouseover');
  rank.focus();
  await setImmediate();
  const tip = document.getElementById('siteTooltip')!;
  assert.equal(tip.textContent, 'Rank');
  t.mock.timers.tick(150);
  await setImmediate();
  assert.equal(tip.textContent, 'Rank');
  mouse('mouseout');
  t.mock.timers.tick(150);
  assert.equal(document.activeElement, rank);
  assert.equal(tip.textContent, 'Rank');
  assert.equal(tip.style.visibility, 'visible');

  rank.blur();
  mouse('mouseover');
  t.mock.timers.tick(150);
  await setImmediate();
  assert.equal(tip.textContent, 'Rating');
  assert.equal(tip.style.visibility, 'visible');
});
