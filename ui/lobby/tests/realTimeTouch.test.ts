import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, classModule, init } from 'snabbdom';

import type LobbyController from '../src/ctrl';
import type { Hook } from '../src/interfaces';
import { render } from '../src/view/realTime/list';

window.matchMedia = globalThis.matchMedia;

function fixture(me = true, action: Hook['action'] = 'join', variant = 'standard') {
  const clicks: string[] = [];
  const ctrl = {
    opts: { offerVariants: {} },
    me: me ? { username: 'Viewer' } : undefined,
    redraw() {},
    clickHook: (id: string) => clicks.push(id),
  } as unknown as LobbyController;
  const hook = { id: 'fixture1', u: 'Fixture', action, variant, clock: '5+0', t: 300 } as Hook;
  const patch = init([attributesModule, classModule]);
  const node = patch(document.createElement('section'), render(ctrl, [hook]));
  return {
    root: node.elm as HTMLElement,
    clicks,
    disable: () => patch(node, render(ctrl, [{ ...hook, disabled: true }])),
  };
}

const keyDown = (el: HTMLElement, key: string, repeat = false) =>
  el.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, repeat }));

for (const action of ['join', 'cancel'] as const)
  test(`Enter and Space each ${action} a real-time offer once`, () => {
    const { root, clicks } = fixture(true, action);
    const row = root.querySelector<HTMLElement>('tr[data-id]')!;
    assert.equal(row.tabIndex, 0);
    assert.equal(keyDown(row, 'Enter'), false);
    assert.equal(keyDown(row, 'Enter', true), false);
    assert.equal(keyDown(row, ' '), false);
    assert.equal(keyDown(row, ' ', true), false);
    assert.equal(keyDown(row, 'Escape'), true);
    assert.equal(keyDown(row.querySelector<HTMLElement>('.mobile-powertip')!, 'Enter'), true);
    assert.deepEqual(clicks, ['fixture1', 'fixture1']);
  });

test('a disabled real-time offer loses keyboard activation on redraw', () => {
  const { root, clicks, disable } = fixture();
  const row = root.querySelector<HTMLElement>('tr[data-id]')!;
  assert.equal(row.tabIndex, 0);
  disable();
  assert.equal(root.querySelector('tr[data-id]'), row);
  assert.equal(row.tabIndex, -1);
  assert.equal(keyDown(row, 'Enter'), true);
  assert.equal(keyDown(row, ' '), true);
  assert.deepEqual(clicks, []);
});

for (const action of ['join', 'cancel'] as const)
  test(`touch username and descendants do not ${action} a real-time offer`, () => {
    const { root, clicks } = fixture(true, action);
    const username = root.querySelector<HTMLElement>('.mobile-powertip')!;
    username.click();
    const child = username.appendChild(document.createElement('strong'));
    child.textContent = 'Fixture';
    child.click();
    // Powertip initialization removes ulpt; the touch guard must still apply.
    username.classList.remove('ulpt');
    child.click();
    assert.deepEqual(clicks, []);
    root.querySelector<HTMLElement>('tr[data-id] td:nth-child(3) span')!.click();
    assert.deepEqual(clicks, ['fixture1']);
  });

test('a mouse click on a touch-first device still selects the offer', () => {
  const { root, clicks } = fixture();
  root
    .querySelector('.mobile-powertip')!
    .dispatchEvent(new window.PointerEvent('click', { bubbles: true, pointerType: 'mouse' }));
  assert.deepEqual(clicks, ['fixture1']);
});

for (const variant of [
  'standard',
  'xiangqi',
  'jieqi',
  'banqi',
  'minixiangqi',
  'manchu',
  'jungle',
  'janggi',
  'fromPosition',
])
  test(`touch preserves deliberate ${variant} row selection`, () => {
    const { root, clicks } = fixture(true, 'join', variant);
    root.querySelector<HTMLElement>('.mobile-powertip')!.click();
    assert.deepEqual(clicks, []);
    root.querySelector<HTMLElement>('tr[data-id] td:nth-child(2)')!.click();
    assert.deepEqual(clicks, ['fixture1']);
    root.querySelector<HTMLElement>('.hooks__variant-divider td')?.click();
    assert.deepEqual(clicks, ['fixture1']);
  });

test('anonymous row retains its existing selection behavior', () => {
  const { root, clicks } = fixture(false);
  assert.equal(root.querySelector('.mobile-powertip'), null);
  root.querySelector<HTMLElement>('tr[data-id] td')!.click();
  assert.deepEqual(clicks, ['fixture1']);
});
