import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyBoardAppearance, boardImage, preloadBoardImages } from '../src/appearance';

function fixture() {
  const dom = new JSDOM('<body data-board="wood" data-piece-set="wood">', { url: 'https://board.test/' });
  const doc = dom.window.document;
  const requests = new Map<string, ReturnType<typeof Promise.withResolvers<void>>>();
  Object.defineProperty(dom.window.HTMLImageElement.prototype, 'decode', {
    value(this: HTMLImageElement) {
      const pending = Promise.withResolvers<void>();
      requests.set(new URL(this.src).pathname, pending);
      return pending.promise;
    },
  });
  const select = (key: string) =>
    applyBoardAppearance(
      doc,
      {
        '---board-image': `url("/${key}/board.svg")`,
        '---red-banner': `url("/${key}/banner.svg")`,
      },
      key,
      key,
      { '---cg-ccw': key },
    );
  return { doc, requests, select };
}

test('the previous appearance remains complete while rapidly selecting board and piece themes', async () => {
  const { doc, requests, select } = fixture();
  const first = select('first');
  const second = select('second');
  requests.get('/second/board.svg')!.resolve();
  assert.equal(doc.body.dataset.board, 'wood');
  requests.get('/second/banner.svg')!.resolve();
  assert.equal(await second, true);
  requests.get('/first/board.svg')!.resolve();
  requests.get('/first/banner.svg')!.resolve();
  assert.equal(await first, false);
  assert.equal(doc.body.dataset.board, 'second');
  assert.equal(doc.body.dataset.pieceSet, 'second');
  assert.equal(doc.body.style.getPropertyValue('---red-banner'), 'url("/second/banner.svg")');
  assert.equal(doc.body.style.getPropertyValue('---cg-ccw'), 'second');
});

test('reselecting the displayed theme cancels a pending replacement', async () => {
  const { doc, requests, select } = fixture();
  const pending = select('paper');
  assert.equal(await select('wood'), false);
  for (const request of requests.values()) request.resolve();
  assert.equal(await pending, false);
  assert.equal(doc.body.dataset.board, 'wood');
});

test('appearance switches wait for newly mounted geometries and publish even unused variables atomically', async () => {
  const { doc, requests } = fixture();
  doc.body.innerHTML = '<div class="lixiangqi-board" data-board-definition="xiangqi"></div>';
  const pending = applyBoardAppearance(
    doc,
    {
      '---board-image-xiangqi-9x10': 'url(/standard.svg)',
      '---board-image-banqi-4x8': 'url(/banqi.svg)',
      '---board-image-minixiangqi-7x7': 'url(/mini.svg)',
      '---red-general': 'url(/face.svg)',
      '---threeKingdoms-green-general': 'url(/third.svg)',
    },
    'paper',
    'paper',
    {},
  );
  assert.deepEqual([...requests.keys()], ['/standard.svg', '/face.svg']);
  doc.body.insertAdjacentHTML(
    'beforeend',
    '<div class="lixiangqi-board" data-board-definition="banqi"></div>',
  );
  for (const request of requests.values()) request.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(doc.body.dataset.board, 'wood');
  requests.get('/banqi.svg')!.resolve();
  assert.equal(await pending, true);
  assert.equal(requests.size, 3);
  assert.equal(doc.body.style.getPropertyValue('---board-image-minixiangqi-7x7'), 'url(/mini.svg)');
});

test('failed replacements retain the displayed artwork and retry only the failed image', async () => {
  const { doc, requests, select } = fixture();
  const pending = select('paper');
  const art = requests.get('/paper/board.svg')!;
  art.resolve();
  requests.get('/paper/banner.svg')!.reject(new Error('image unavailable'));
  await assert.rejects(pending, /image unavailable/);
  assert.equal(doc.body.dataset.board, 'wood');
  assert.equal(doc.body.style.getPropertyValue('---board-image'), '');
  const retry = select('paper');
  requests.get('/paper/banner.svg')!.resolve();
  assert.equal(await retry, true);
  assert.equal(requests.get('/paper/board.svg'), art);
});

test('multiple boards share inflight and decoded images by resolved URL', async () => {
  const { doc, requests } = fixture();
  const a = preloadBoardImages(doc, ['url("/face.svg")']);
  const request = requests.get('/face.svg')!;
  const b = preloadBoardImages(doc, ['url(https://board.test/face.svg)']);
  assert.equal(requests.get('/face.svg'), request);
  request.resolve();
  await Promise.all([a, b]);
  await preloadBoardImages(doc, ['url(face.svg)']);
  assert.equal(requests.get('/face.svg'), request);
});

test('materials share the face decode locally and request anonymous access for remote samples', async () => {
  const { doc, requests } = fixture();
  const local = new URL('https://board.test/face.svg');
  const remote = new URL('https://assets.test/texture.svg');
  const face = boardImage(doc, local);
  assert.equal(boardImage(doc, local, true), face);
  requests.get(local.pathname)!.resolve();
  await face;
  const display = boardImage(doc, remote);
  requests.get(remote.pathname)!.resolve();
  const material = boardImage(doc, remote, true);
  requests.get(remote.pathname)!.resolve();
  assert.equal((await display).crossOrigin, null);
  assert.equal((await material).crossOrigin, 'anonymous');
});

test('required artwork cannot be omitted, empty or a non-image CSS value', async () => {
  const { doc, requests } = fixture();
  for (const image of ['none', '', 'url("")', 'unset', 'url("https://[")'])
    await assert.rejects(preloadBoardImages(doc, [image]), /Invalid board image/);
  assert.equal(requests.size, 0);
});
