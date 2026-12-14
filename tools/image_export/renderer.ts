import { Resvg } from '@resvg/resvg-js';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';

import { appearanceAssets, boardAssets, jungleMoveSquares } from '../../ui/board/src/catalog';
import { boardDefinitionForFen, jungle, supportedBoards } from '../../ui/board/src/definitions';
import { boardImageSvg } from '../../ui/board/src/image';
import { coordinateMove, positionFromFen } from '../../ui/board/src/position';
import type { BoardMark } from '../../ui/board/src/types';

export interface ImageFrame {
  fen: string;
  lastMove?: string;
  check?: boolean;
  delay?: number;
  glyph?: string;
  clock?: Record<string, number>;
  shapes?: { orig: string; dest?: string; brush: string }[];
}
export interface ImageRequest {
  frames: ImageFrame[];
  orientation: 'red' | 'black';
  delay?: number;
  theme?: string;
  piece?: string;
  coordinates?: boolean;
  red?: string;
  black?: string;
  size?: number;
  format: 'gif' | 'png';
}

const resources = new Map<string, string>();
const bundledMarkers = new Set<string>(jungleMoveSquares);
const catalogues = [...new Set(supportedBoards.map(def => appearanceAssets(def.id)))];
const allowedAssets = new Set([
  ...catalogues.flatMap(catalog =>
    catalog.boards.flatMap(board => [
      ...Object.values(board.geometries),
      ...Object.values(board.exportTextures ?? {}),
    ]),
  ),
  ...catalogues
    .flatMap(catalog => catalog.pieceSets)
    .flatMap(set =>
      Object.values(set.variants).flatMap(v => [
        ...Object.values(v.back),
        ...Object.values(v.faces).flatMap(Object.values),
      ]),
    ),
  jungle.coordinateImage!,
  ...jungleMoveSquares,
  boardAssets.shadows.rest,
]);

function asset(reference: string, publicRoot: string): string {
  const [path, view] = reference.split('#');
  if (!allowedAssets.has(path) || (view !== undefined && view !== 'black'))
    throw new Error('Unknown board asset');
  const key = `${publicRoot}/${reference}`;
  let data = resources.get(key);
  if (!data) {
    let source = readFileSync(
      bundledMarkers.has(path) ? new URL(path, import.meta.url) : resolve(publicRoot, path),
    );
    // Raster images cannot carry an SVG fragment. Apply the selected view before rasterizing.
    if (view) {
      let svg = source.toString('utf8').replaceAll('#black:target', '#black');
      const targetBox = /<view id="black" viewBox="([^"]+)"/.exec(svg)?.[1];
      if (targetBox) svg = svg.replace(/viewBox="[^"]+"/, `viewBox="${targetBox}"`);
      source = Buffer.from(svg);
    }
    // Render each SVG once at its canonical dimensions before composing frames.
    // Resvg drops embedded raster images in an SVG nested inside another SVG's
    // <image>. Cached PNGs also avoid reparsing each asset for every GIF frame.
    // Canonical artwork exceeds its displayed size at the 720px export limit.
    const bytes = path.endsWith('.svg')
      ? new Resvg(source, {
          font: { loadSystemFonts: path === jungle.coordinateImage, defaultFontFamily: 'Noto Sans' },
        })
          .render()
          .asPng()
      : source;
    const mime = path.endsWith('.webp') ? 'image/webp' : 'image/png';
    data = `data:${mime};base64,${bytes.toString('base64')}`;
    resources.set(key, data);
  }
  return data;
}

function validate(input: ImageRequest): void {
  if (!input || !Array.isArray(input.frames) || input.frames.length < 1 || input.frames.length > 601)
    throw new Error('An image export requires 1 to 601 frames');
  if (!['red', 'black'].includes(input.orientation)) throw new Error('Invalid Xiangqi orientation');
  if (!['gif', 'png'].includes(input.format) || (input.format === 'png' && input.frames.length !== 1))
    throw new Error('Invalid export format');
  if (input.size !== undefined && (!Number.isInteger(input.size) || input.size < 180 || input.size > 720))
    throw new Error('Image width must be between 180 and 720');
  const ratio =
    typeof input.frames[0]?.fen === 'string' && boardDefinitionForFen(input.frames[0].fen).id === 'banqi'
      ? 2.1
      : 1.3;
  if ((input.size ?? 450) ** 2 * ratio * input.frames.length > 160_000_000)
    throw new Error('Image dimensions exceed the animation resource limit');
  for (const value of [input.red, input.black])
    if (value !== undefined && (typeof value !== 'string' || value.length > 200))
      throw new Error('Invalid participant label');
}

export function renderImage(input: ImageRequest, publicRoot: string): Uint8Array {
  validate(input);
  const definition = boardDefinitionForFen(input.frames[0].fen);
  const gif = GIFEncoder();
  const hasClocks = input.frames.some(frame => frame.clock !== undefined);
  for (const frame of input.frames) {
    if (typeof frame.fen !== 'string' || frame.fen.length > 160) throw new Error('Invalid image FEN');
    const position = positionFromFen(frame.fen, definition);
    const delay = frame.delay ?? input.delay ?? 80;
    if (!Number.isFinite(delay) || delay < 1 || delay > 6000) throw new Error('Invalid frame delay');
    if (frame.glyph !== undefined && (typeof frame.glyph !== 'string' || frame.glyph.length > 8))
      throw new Error('Invalid annotation symbol');
    if (
      frame.clock &&
      Object.entries(frame.clock).some(
        ([side, value]) => !['red', 'black'].includes(side) || !Number.isFinite(value) || value < 0,
      )
    )
      throw new Error('Invalid frame clock');
    if (frame.shapes && (!Array.isArray(frame.shapes) || frame.shapes.length > 32))
      throw new Error('Too many board marks');
    const marks: BoardMark[] = (frame.shapes ?? []).map(shape => ({
      from: shape.orig,
      to: shape.dest,
      brush: shape.brush,
    }));
    const svg = boardImageSvg(
      {
        definition,
        position: {
          ...position,
          lastMove: frame.lastMove ? coordinateMove(frame.lastMove) : undefined,
          checked: frame.check
            ? [...position.pieces]
                .filter(
                  ([, p]) => p.face === 'up' && p.role === 'general' && p.participant === position.active,
                )
                .map(([square]) => square)
            : undefined,
        },
        perspective: input.orientation,
        theme: input.theme,
        coordinates: input.coordinates,
        pieceSet: input.piece,
        labels: input.red || input.black ? { red: input.red ?? '', black: input.black ?? '' } : undefined,
        clocks: frame.clock ?? (hasClocks ? {} : undefined),
        marks,
        glyph: frame.glyph,
      },
      path => asset(path, publicRoot),
    );
    const image = new Resvg(svg, {
      fitTo: { mode: 'width', value: input.size ?? 450 },
      font: { loadSystemFonts: true, defaultFontFamily: 'Noto Sans' },
    }).render();
    if (input.format === 'png') return image.asPng();
    const pixels = image.pixels;
    const palette = quantize(pixels, 256);
    gif.writeFrame(applyPalette(pixels, palette), image.width, image.height, {
      palette,
      delay: delay * 10,
      repeat: 0,
    });
  }
  gif.finish();
  return gif.bytes();
}

parentPort?.on('message', (request: ImageRequest) => {
  try {
    parentPort!.postMessage({ image: renderImage(request, workerData.publicRoot) });
  } catch (error) {
    parentPort!.postMessage({ error: error instanceof Error ? error.message : 'Image rendering failed' });
  }
});
