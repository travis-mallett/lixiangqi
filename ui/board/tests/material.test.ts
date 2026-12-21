import { Resvg } from '@resvg/resvg-js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import catalog from '../src/catalog.json';
import { matchingRims } from '../src/motion/appearance';
import { sidewallColors, sidewallMaterial, silhouetteSidewall } from '../src/motion/material';

const read = (path: string) => readFileSync(new URL(`../../../public/${path}`, import.meta.url));
const profile = (path: string, size = 256) => {
  const pixels = new Resvg(read(path), {
    fitTo: { mode: 'width', value: size },
    font: { loadSystemFonts: false },
  }).render().pixels;
  return sidewallColors(new Uint8ClampedArray(pixels), size);
};

test('every released face and back supplies a solid sidewall with a padded round silhouette', () => {
  for (const set of catalog.pieceSets)
    for (const path of new Set(
      Object.values(set.variants).flatMap(v => [
        ...Object.values(v.faces).flatMap(roles => Object.values(roles)),
        ...Object.values(v.back),
      ]),
    )) {
      // Native snapshots use 384 px; textured outlines must resolve there too.
      assert.equal(profile(path, 384).length, 33);
      const { image } = sidewallMaterial(profile(path));
      const svg = decodeURIComponent(image.slice('url("data:image/svg+xml,'.length, -2));
      const { pixels } = new Resvg(svg, {
        fitTo: { mode: 'width', value: 400 },
        font: { loadSystemFonts: false },
      }).render();
      for (const [x, y] of [
        [200, 375],
        [100, 340],
        [300, 340],
      ])
        assert.equal(pixels[(y * 400 + x) * 4 + 3], 255, `${path}: opaque body at ${x},${y}`);
      for (const [x, y] of [
        [200, 383],
        [100, 360],
        [300, 360],
      ])
        assert.equal(pixels[(y * 400 + x) * 4 + 3], 0, `${path}: rounded lower contour at ${x},${y}`);
    }
});

test('only identical unrotated catalog rims share a sample and never include a back or banner', () => {
  for (const set of catalog.pieceSets) {
    const groups = matchingRims(set.key);
    assert.equal(groups.flat().length, set.key === 'celestial-lacquer' ? 0 : 14);
    for (const [first, ...rest] of groups) {
      const expected = profile(first);
      for (const path of [first, ...rest]) {
        assert.ok(!Object.values(set.variants.xiangqi.back).includes(path));
        assert.doesNotMatch(path, /M\.svg$/);
        assert.deepEqual(profile(path), expected, path);
      }
    }
  }
});

test('wood sidewalls retain the actual bevel lighting, independently of the inscription', () => {
  const paths = ['default-wood/rK.svg', 'default-wood/bR.svg', 'xiangqi-western/rN.svg'];
  const colors = paths.map(p => profile(`piece/${p}`));
  assert.deepEqual(colors[0], colors[1]);
  assert.deepEqual(colors[0], colors[2]);
  assert.ok(new Set(colors[0]).size > 10, 'preserve the wood lighting and grain instead of a uniform band');
});

test('every Janggi piece supplies a silhouette sidewall matched to its own size and bevel', () => {
  const render = (svg: string | Buffer, size = 256) =>
    new Uint8ClampedArray(
      new Resvg(svg, {
        fitTo: { mode: 'width', value: size },
        font: { loadSystemFonts: false },
      }).render().pixels,
    );
  const opaqueWidth = (pixels: Uint8ClampedArray, size = 256) => {
    let minX = size,
      maxX = -1;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (pixels[(y * size + x) * 4 + 3] > 200) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
    return maxX - minX + 1;
  };
  for (const set of catalog.janggi.pieceSets) {
    const widths: Record<string, number> = {};
    for (const [role, path] of Object.entries(set.variants.janggi.faces.black)) {
      const source = render(read(path), 256);
      const { color, image } = silhouetteSidewall(source, 256);
      assert.notEqual(color, '#8f5b3d', `${path}: must not fall back to wood brown`);
      const svg = decodeURIComponent(image.slice('url("data:image/svg+xml,'.length, -2));
      const rim = render(svg, 256);
      widths[role] = opaqueWidth(rim, 256);
      assert.ok(
        Math.abs(widths[role] - opaqueWidth(source, 256)) <= 4,
        `${path}: sidewall width ${widths[role]} should match source width ${opaqueWidth(source, 256)}`,
      );
      // Verify the sidewall never bleeds outside the source piece silhouette.
      for (let y = 0; y < 256; y++)
        for (let x = 0; x < 256; x++)
          if (rim[(y * 256 + x) * 4 + 3] > 200)
            assert.ok(
              source[(y * 256 + x) * 4 + 3] > 100,
              `${path}: sidewall leaked outside piece at ${x},${y}`,
            );
    }
    assert.ok(widths.general > widths.cannon, `${set.key}: general sidewall wider than cannon`);
    assert.ok(widths.cannon > widths.soldier, `${set.key}: cannon sidewall wider than soldier`);
  }
});
