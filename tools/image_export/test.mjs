import { Resvg } from '@resvg/resvg-js';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { renderImage } from './dist/renderer.mjs';

const root = fileURLToPath(new URL('../../public/', import.meta.url));
const catalog = JSON.parse(readFileSync(new URL('../../ui/board/src/catalog.json', import.meta.url)));
const fen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const request = { format: 'png', orientation: 'red', size: 180, frames: [{ fen }] };
const pngSize = image => [Buffer.from(image).readUInt32BE(16), Buffer.from(image).readUInt32BE(20)];

test('the release bundle contains the editable source of each baked overlay', () => {
  for (const family of [catalog, catalog.jungle, catalog.janggi])
    for (const board of family.boards)
      for (const master of Object.values(board.masters ?? {}))
        assert.deepEqual(
          readFileSync(new URL('./dist/' + master, import.meta.url)),
          readFileSync(new URL('../../public/' + master, import.meta.url)),
        );
});

function gifFrames(image) {
  const data = Buffer.from(image);
  assert.equal(data.subarray(0, 6).toString(), 'GIF89a');
  let index = 13 + (data[10] & 128 ? 3 * 2 ** ((data[10] & 7) + 1) : 0),
    count = 0;
  const blocks = () => {
    while (data[index]) index += data[index] + 1;
    index++;
  };
  while (data[index] !== 0x3b) {
    assert(index < data.length, 'GIF has a complete trailer');
    if (data[index] === 0x21) {
      index += 2;
      blocks();
    } else {
      assert.equal(data[index], 0x2c);
      count++;
      const packed = data[index + 9];
      index += 10 + (packed & 128 ? 3 * 2 ** ((packed & 7) + 1) : 0);
      index++;
      blocks();
    }
  }
  return count;
}

test('every native board theme and piece set renders all ten ranks', () => {
  for (const theme of catalog.boards) {
    for (const orientation of ['red', 'black'])
      assert.deepEqual(pngSize(renderImage({ ...request, theme: theme.key, orientation }, root)), [180, 200]);
  }
  for (const piece of catalog.pieceSets)
    assert.deepEqual(pngSize(renderImage({ ...request, piece: piece.key }, root)), [180, 200]);
});

test('every piece set rasterizes distinct red and black concealed backs', () => {
  for (const piece of catalog.pieceSets) {
    const images = ['X', 'x'].map(token =>
      renderImage(
        { ...request, piece: piece.key, frames: [{ fen: `9/9/9/9/4${token}4/9/9/9/9/9 w` }] },
        root,
      ),
    );
    for (const image of images) assert.deepEqual(pngSize(image), [180, 200]);
    assert.notDeepEqual(images[0], images[1], piece.key);
  }
});

test('Banqi export uses the cell board and the same neutral backs for either seat', () => {
  const covered = '****/****/****/****/****/****/****/**** w banqi - 0 1 KAABBRRNNCCPPPPPkaabbrrnnccppppp';
  const opened = covered.replace('****', 'n***').replace(' w banqi - ', ' b banqi b ').replace('nncc', 'ncc');
  const image = renderImage({ ...request, frames: [{ fen: covered }] }, root);
  const [width, height] = pngSize(image);
  assert.equal(width, request.size);
  assert.equal(height, Math.round((width * 896) / 496));
  assert.notDeepEqual(image, renderImage({ ...request, frames: [{ fen: opened }] }, root));
  for (const orientation of ['red', 'black'])
    assert.equal(
      gifFrames(
        renderImage(
          { ...request, orientation, format: 'gif', frames: [{ fen: covered }, { fen: opened }] },
          root,
        ),
      ),
      2,
    );
});

test('each Janggi board exports both scoped piece sets', () => {
  const fen = 'rnba1abnr/4k4/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/4K4/RNBA1ABNR w janggi - 0 1';
  const images = new Set();
  for (const board of catalog.janggi.boards)
    for (const pieces of catalog.janggi.pieceSets) {
      const image = renderImage({ ...request, theme: board.key, piece: pieces.key, frames: [{ fen }] }, root);
      assert.equal(pngSize(image)[0], request.size);
      images.add(Buffer.from(image).toString('base64'));
    }
  assert.equal(images.size, 12);
});

test('Jungle frames export both perspectives, the selected artwork and independent border coordinates', () => {
  const jungle = {
    ...request,
    size: 420,
    frames: [{ fen: 'l5t/1d3c1/r1p1w1e/7/7/7/E1W1P1R/1C3D1/T5L w jungle - 0 1' }],
  };
  const bmp = bytes =>
    new Resvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="526"><image width="420" height="526" href="data:image/png;base64,${Buffer.from(bytes).toString('base64')}"/></svg>`,
    ).render().pixels;
  for (const theme of catalog.jungle.boards) {
    const positioned = [];
    for (const orientation of ['red', 'black']) {
      const options = { ...jungle, theme: theme.key, piece: theme.matchingPieceSet, orientation };
      const show = bmp(renderImage(options, root)),
        hide = bmp(renderImage({ ...options, coordinates: false }, root));
      const moved = bmp(
        renderImage(
          {
            ...options,
            frames: [{ fen: 'l5t/1d3c1/r1p1w1e/7/7/7/E1W1P1R/TC3D1/6L b jungle - 0 1', lastMove: 'a1a2' }],
          },
          root,
        ),
      );
      const squares = theme.key !== 'jungle-bamboo';
      assert.equal(Buffer.from(moved).includes(Buffer.from([0x35, 0xb7, 0xcf, 255])), squares, theme.key);
      assert.equal(Buffer.from(moved).includes(Buffer.from([0x04, 0x5f, 0x77, 255])), squares, theme.key);
      const border = show.subarray(0, 20 * 420 * 4);
      assert.notDeepEqual(border, hide.subarray(0, border.length), theme.key + ' coordinate visibility');
      assert.equal(
        Buffer.compare(
          Buffer.from(show.subarray(250 * 420 * 4 + 120 * 4, 250 * 420 * 4 + 200 * 4)),
          Buffer.from(hide.subarray(250 * 420 * 4 + 120 * 4, 250 * 420 * 4 + 200 * 4)),
        ),
        0,
      );
      positioned.push(border);
    }
    assert.notDeepEqual(positioned[0], positioned[1], theme.key + ' coordinate direction');
  }
  assert.equal(
    gifFrames(renderImage({ ...jungle, format: 'gif', frames: [jungle.frames[0], jungle.frames[0]] }, root)),
    2,
  );
});

test('Cracked Stone exports retain the embedded texture beneath the vector grid', () => {
  const image = renderImage(
    { ...request, theme: 'xiangqi-cracked-stone', size: 450, frames: [{ fen: '9/9/9/9/9/9/9/9/9/9 w' }] },
    root,
  );
  const actual = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="450" height="500"><image width="450" height="500" href="data:image/png;base64,${Buffer.from(image).toString('base64')}"/></svg>`,
  ).render().pixels;
  const expected = new Resvg(
    readFileSync(new URL('../../public/images/board/svg/xiangqi-cracked-stone.svg', import.meta.url)),
    { fitTo: { mode: 'width', value: 450 } },
  ).render().pixels;
  for (const [x, y] of [
    [160, 220],
    [320, 330],
    [360, 400],
  ]) {
    const offset = (y * 450 + x) * 4;
    assert.equal(actual[offset + 3], 255, 'stone material is opaque');
    for (let channel = 0; channel < 3; channel++)
      assert.ok(
        Math.abs(actual[offset + channel] - expected[offset + channel]) <= 6,
        'export retains the approved stone color and texture',
      );
  }
});

test('orientation, native rank-ten marks, clocks and labels survive rasterization', () => {
  const input = {
    ...request,
    size: 450,
    red: '红方 · Red',
    black: '黑方 · Black',
    frames: [
      {
        fen,
        lastMove: 'i10i9',
        check: true,
        glyph: '!?',
        clock: { red: 6543, black: 6000 },
        shapes: [
          { orig: 'i10', dest: 'a1', brush: 'green' },
          { orig: 'a10', brush: 'red' },
        ],
      },
    ],
  };
  const red = renderImage(input, root),
    black = renderImage({ ...input, orientation: 'black' }, root);
  assert.deepEqual(pngSize(red), [450, 552]);
  assert.notDeepEqual(red, black);
  const artifacts = new URL('../../.tools/image-export-check/', import.meta.url);
  mkdirSync(artifacts, { recursive: true });
  writeFileSync(new URL('red.png', artifacts), red);
  writeFileSync(new URL('black.png', artifacts), black);
});

test('animated frames retain frame count and stable dimensions with optional clocks', () => {
  const gif = renderImage(
    {
      ...request,
      format: 'gif',
      frames: [{ fen }, { fen, clock: { red: 1234 } }, { fen, lastMove: 'a10i10', delay: 500 }],
    },
    root,
  );
  assert.equal(gifFrames(gif), 3);
});

test('invalid input is rejected without substituting a board or truncating frames', () => {
  for (const input of [
    { ...request, frames: [{ fen: 'invalid' }] },
    { ...request, theme: 'chess' },
    { ...request, orientation: 'white' },
    { ...request, frames: [{ fen, lastMove: 'i:i9' }] },
    { ...request, frames: [{ fen, shapes: [{ orig: 'j10', brush: 'red' }] }] },
    { ...request, format: 'gif', frames: Array(602).fill({ fen }) },
    { ...request, size: 5000 },
  ])
    assert.throws(() => renderImage(input, root));
});
