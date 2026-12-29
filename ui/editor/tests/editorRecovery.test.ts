import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { XIANGQI_START_FEN } from 'lib/game/xiangqi';

import EditorCtrl from '../src/ctrl';
import EditorView from '../src/view';

test('editor restores sharing and playable links only after a corrected draft validates on retry', async t => {
  Object.assign(globalThis, { location: window.location, history: window.history });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const { fen } = JSON.parse(String(init.body));
    requests.push(fen);
    if (requests.length === 2) return new Response('<html>Gateway unavailable</html>', { status: 502 });
    return Response.json({ fen, playable: true });
  });
  const root = document.createElement('main');
  document.body.append(root);
  const ctrl = new EditorCtrl(
    { baseUrl: '/editor', startFen: XIANGQI_START_FEN, animation: { duration: 0 } },
    () => view.update(),
  );
  const view = new EditorView(root, ctrl);
  t.after(() => {
    view.destroy();
    root.remove();
    window.history.replaceState(null, '', '/');
  });
  view.mount();
  const fen = root.querySelector<HTMLInputElement>('#editor-fen')!;
  const share = root.querySelector<HTMLInputElement>('#editor-url')!;
  const actions = () =>
    [...root.querySelectorAll<HTMLAnchorElement>('.actions a[href]')].map(a => new URL(a.href));
  const submit = (value: string) => {
    fen.focus();
    fen.value = value;
    fen.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
  };
  const validate = async () => {
    t.mock.timers.tick(200);
    await setImmediate();
  };
  await validate();
  assert.equal(actions().length, 3);
  submit('incomplete');
  assert.equal(fen.getAttribute('aria-invalid'), 'true');
  assert.equal(share.value, '');
  assert.equal(actions().length, 0);

  const corrected = XIANGQI_START_FEN.replace('w - - 0 1', 'b - - 17 42');
  submit(corrected);
  assert.equal(fen.getAttribute('aria-invalid'), 'false');
  assert.equal(actions().length, 0);
  await validate();
  assert.equal(actions().length, 0);
  const retry = [...root.querySelectorAll('button')].find(b => b.textContent === String(i18n.site.retry))!;
  assert.equal(retry.hidden, false);
  retry.click();
  await validate();
  assert.ok(retry.hidden);
  assert.deepEqual(requests, [XIANGQI_START_FEN, corrected, corrected]);
  assert.equal(new URL(share.value).searchParams.get('fen'), corrected);
  const restored = actions();
  assert.deepEqual(restored.map(link => link.pathname + link.hash).sort(), [
    '/#ai',
    '/#friend',
    '/analysis#0',
  ]);
  for (const link of restored) assert.equal(link.searchParams.get('fen'), corrected);
});
