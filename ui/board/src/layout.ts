import type { BoardGeometry } from './types';

/** All piece sets use this asset contract and the same rendering scale. */
export const pieceGeometry: Readonly<{ canvasSize: number; bodyDiameter: number; scale: number }> =
  Object.freeze({ canvasSize: 100, bodyDiameter: 90, scale: 1 });

export interface JanggiPieceOctagon {
  readonly canvasSize: 92;
  readonly width: number;
  readonly height: number;
  readonly chamfer: number;
}

// Both Janggi sets use 92-unit canvases. The shared shadow was drawn for a 90% diameter face.
export function janggiShadowScale(letter: string): number {
  const diameter = letter === 'k' ? 80 : letter === 'a' || letter === 'p' ? 48 : 66;
  return diameter / 92 / (pieceGeometry.bodyDiameter / pieceGeometry.canvasSize);
}

/** Exact outer silhouette (face + 3D bottom bevel) of a Janggi piece in its 92x92 SVG canvas. */
export function janggiPieceOctagon(letter: string): JanggiPieceOctagon {
  const width = letter === 'k' ? 79.83 : letter === 'a' || letter === 'p' ? 47.4 : 65.62;
  const bevel = width * 0.09094;
  return {
    canvasSize: 92,
    width,
    height: width + bevel,
    chamfer: width * (1 - Math.SQRT1_2),
  };
}

/** Octagon polygon points in the 92x92 piece canvas, offset outward perpendicularly by `outset`. */
export function janggiOctagonPoints(letter: string, outset = 0): string {
  const { canvasSize, width, height, chamfer } = janggiPieceOctagon(letter);
  const center = canvasSize / 2;
  const hw = width / 2 + outset;
  const hh = height / 2 + outset;
  const c = chamfer + outset * (2 - Math.SQRT2);
  const x0 = center - hw,
    x1 = center + hw,
    y0 = center - hh,
    y1 = center + hh;
  const fmt = (value: number) => value.toFixed(2);
  return [
    [x0 + c, y0],
    [x1 - c, y0],
    [x1, y0 + c],
    [x1, y1 - c],
    [x1 - c, y1],
    [x0 + c, y1],
    [x0, y1 - c],
    [x0, y0 + c],
  ]
    .map(([x, y]) => `${fmt(x)},${fmt(y)}`)
    .join(' ');
}

/** Distance in cell units from piece center to the outset octagon boundary along unit ray (dx, dy). */
export function janggiOctagonRayDistance(letter: string, dx: number, dy: number, outset = 0): number {
  const { canvasSize, width, height, chamfer } = janggiPieceOctagon(letter);
  const hw = width / 2 + outset;
  const hh = height / 2 + outset;
  const c = chamfer + outset * (2 - Math.SQRT2);
  const ax = Math.abs(dx),
    ay = Math.abs(dy);
  const tx = ax > 1e-6 ? hw / ax : Infinity;
  const ty = ay > 1e-6 ? hh / ay : Infinity;
  const td = ax + ay > 1e-6 ? (hw + hh - c) / (ax + ay) : Infinity;
  return Math.min(tx, ty, td) / canvasSize;
}

interface BoardLayout {
  canvasWidth: number;
  canvasHeight: number;
  viewport: { width: number; height: number; left: number; top: number };
}

/** The renderer includes half a cell around the outer intersections. */
export function boardLayout(geometry: BoardGeometry): BoardLayout {
  if (geometry.kind === 'graph')
    return {
      canvasWidth: geometry.width,
      canvasHeight: geometry.height,
      viewport: { width: 1, height: 1, left: 0, top: 0 },
    };
  const { columns, rows, frame } = geometry;
  const { cellSize, marginX, marginY } = frame ?? { cellSize: 100, marginX: 50, marginY: 50 };
  if (
    ![cellSize, marginX, marginY].every(Number.isFinite) ||
    cellSize <= 0 ||
    marginX < cellSize / 2 ||
    marginY < cellSize / 2
  )
    throw new Error('Invalid board artwork frame');
  const canvasWidth = (columns - 1) * cellSize + marginX * 2;
  const canvasHeight = (rows - 1) * cellSize + marginY * 2;
  return {
    canvasWidth,
    canvasHeight,
    viewport: {
      width: (columns * cellSize) / canvasWidth,
      height: (rows * cellSize) / canvasHeight,
      left: (marginX - cellSize / 2) / canvasWidth,
      top: (marginY - cellSize / 2) / canvasHeight,
    },
  };
}
