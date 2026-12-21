import assert from 'node:assert/strict';
import { test } from 'node:test';

import resizeHandle from '../src/boardResize';
import { ShowResizeHandle } from '../src/prefs';

test('zoom updates once per changed frame, flushes before teardown and saves the last gesture', t => {
  const container = document.createElement('div');
  const { body } = document;
  body.append(container);
  body.style.setProperty('---zoom', '50');
  const destroy = resizeHandle({ container }, ShowResizeHandle.Always, 0);
  const handle = container.querySelector('cg-resize')!;
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  t.mock.method(globalThis, 'requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++id, callback);
    return id;
  });
  t.mock.method(globalThis, 'cancelAnimationFrame', (id: number) => frames.delete(id));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const saved: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    saved.push(url);
    return new Response();
  });
  const frame = () => {
    for (const [id, callback] of frames) {
      frames.delete(id);
      callback(0);
    }
  };
  const zooms: string[] = [];
  const resize = () => zooms.push(body.style.getPropertyValue('---zoom'));
  window.addEventListener('resize', resize);
  const mouse = (type: string, clientX = 0) =>
    handle.dispatchEvent(new window.MouseEvent(type, { clientX, bubbles: true }));
  const touch = (type: string, clientX = 0) => {
    const event = new window.Event(type, { bubbles: true });
    Object.defineProperty(event, 'targetTouches', { value: [{ clientX, clientY: 0 }] });
    handle.dispatchEvent(event);
  };
  try {
    mouse('mousedown');
    for (let x = 0; x <= 100; x++) mouse('mousemove', x);
    assert.deepEqual(zooms, []);
    assert.equal(frames.size, 1);
    frame();
    mouse('mousemove', 100);
    assert.equal(frames.size, 0);
    mouse('mousemove', 150);
    mouse('mousemove', 100);
    frame();
    assert.deepEqual(zooms, ['60']);
    mouse('mousemove', 111);
    frame();
    assert.equal(body.style.getPropertyValue('---zoom'), '61.1');
    mouse('mouseup');
    assert.ok(!body.classList.contains('resizing'));
    touch('touchstart');
    touch('touchmove', 20);
    touch('touchcancel');
    touch('touchmove', 100);
    assert.ok(!body.classList.contains('resizing'));
    mouse('mousedown');
    mouse('mousemove', -10);
    window.dispatchEvent(new window.Event('blur'));
    mouse('mousedown');
    mouse('mousemove', 500);
    destroy();
    mouse('mousemove', 0);
    assert.ok(!body.classList.contains('resizing'));
    assert.equal(frames.size, 0);
    assert.deepEqual(zooms, ['60', '61.1', '61', '63', '62', '100']);
    t.mock.timers.tick(700);
    assert.deepEqual(saved, ['/pref/zoom?v=100']);
  } finally {
    destroy();
    window.removeEventListener('resize', resize);
    container.remove();
    body.style.removeProperty('---zoom');
  }
});
