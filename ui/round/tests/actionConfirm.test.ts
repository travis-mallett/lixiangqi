import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, h, init, type VNode } from 'snabbdom';

import { bindNonPassive } from 'lib/view';

import type RoundController from '../src/ctrl';
import { actionKeydown, drawConfirm, resignConfirm } from '../src/view/button';

Object.assign(globalThis, { HTMLButtonElement: window.HTMLButtonElement });

for (const [action, confirm] of [
  ['resign', resignConfirm],
  ['draw-yes', drawConfirm],
] as const) {
  test(`${action} keeps keyboard focus and requires a fresh Enter to confirm`, () => {
    const choices: boolean[] = [];
    const choose = (v: boolean) => choices.push(v);
    const ctrl = { resign: choose, offerDraw: choose } as unknown as RoundController;
    const patch = init([attributesModule]);
    const host = document.createElement('section');
    const mount = document.createElement('div');
    const other = document.createElement('button');
    host.append(mount, other);
    document.body.append(host);
    const controls = (item: VNode) =>
      h('div.ricons', { hook: bindNonPassive('keydown', actionKeydown) }, [item]);
    const normal = () => controls(h(`button.${action}`, { key: action }));
    let tree = patch(mount, normal());
    const prevented: boolean[] = [];
    host.onkeydown = event => {
      prevented.push(event.defaultPrevented);
    };
    const enter = (repeat: boolean) =>
      new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, repeat });
    try {
      const first = host.querySelector('button')!;
      first.focus();
      assert.equal(first.dispatchEvent(enter(false)), true);
      tree = patch(tree, controls(confirm(ctrl)));
      const yes = host.querySelector<HTMLButtonElement>('.yes')!;
      assert.equal(document.activeElement, yes);
      assert.equal(yes.dispatchEvent(enter(true)), false);
      assert.equal(yes.dispatchEvent(enter(false)), true);
      assert.deepEqual(prevented, [false, true, false]);
      const cancel = host.querySelectorAll('button')[1];
      cancel.focus();
      cancel.click();
      assert.deepEqual(choices, [false]);
      tree = patch(tree, normal());
      assert.equal(document.activeElement, host.querySelector('button'));

      tree = patch(tree, controls(confirm(ctrl)));
      other.focus();
      patch(tree, normal());
      assert.equal(document.activeElement, other);
    } finally {
      host.remove();
    }
  });
}
