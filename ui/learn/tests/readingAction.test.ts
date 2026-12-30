import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, h, init } from 'snabbdom';

document.documentElement.lang = 'en';
const { readingAction } = await import('../src/course/runView');

for (const leave of [false, true])
  test(`board validation respects reading focus when the reader ${leave ? 'leaves' : 'stays'}`, t => {
    const patch = init([attributesModule]);
    document.body.innerHTML = '<div></div><button>Elsewhere</button>';
    const other = document.querySelector('button')!;
    const render = (ready: boolean) =>
      h(
        'button',
        readingAction(() => {}, true, ready),
        'I understand',
      );
    const loading = patch(document.querySelector('div')!, render(false));
    const button = loading.elm as HTMLButtonElement;
    assert.equal(document.activeElement, button);
    assert.equal(button.getAttribute('aria-disabled'), 'true');
    let frame!: FrameRequestCallback;
    t.mock.method(globalThis, 'requestAnimationFrame', (callback: FrameRequestCallback) => {
      frame = callback;
      return 1;
    });
    const reveal = t.mock.fn();
    button.scrollIntoView = reveal;
    const ready = patch(loading, render(true));
    assert.equal(ready.elm, button);
    assert.equal(button.hasAttribute('aria-disabled'), false);
    if (leave) other.focus();
    frame(0);
    assert.equal(document.activeElement, leave ? other : button);
    assert.equal(reveal.mock.callCount(), leave ? 0 : 1);
    if (!leave) assert.deepEqual(reveal.mock.calls[0].arguments, [{ block: 'nearest' }]);
  });
