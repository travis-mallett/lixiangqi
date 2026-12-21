import { appearanceAssets, boardAssets, jungleMoveSquares, usesJungleMoveSquares } from './catalog';
import { boardLayout, janggiShadowScale, pieceGeometry } from './layout';
import { graphCoordinates } from './renderer/graphCoordinates';
import { graphPoint } from './renderer/graphGeometry';
import type { BoardDefinition, BoardMark, BoardPosition, Participant } from './types';

export interface BoardImageOptions {
  definition: BoardDefinition;
  position: BoardPosition;
  perspective: Participant;
  theme?: string;
  pieceSet?: string;
  marks?: readonly BoardMark[];
  labels?: Readonly<Record<Participant, string>>;
  clocks?: Readonly<Record<Participant, number>>;
  glyph?: string;
  coordinates?: boolean;
}

const escapeXml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!,
  );

/** Shared static board composition for downloads, thumbnails, and animated frames. */
export function boardImageSvg(options: BoardImageOptions, assetUrl: (path: string) => string): string {
  const { definition, position, perspective } = options;
  const geometry = definition.geometry;
  const { id } = geometry;
  const reversed = definition.participants.indexOf(perspective);
  if (reversed < 0 || (geometry.kind !== 'graph' && reversed > 1))
    throw new Error('Invalid image perspective');
  const assets = appearanceAssets(definition.id);
  const board = assets.boards.find(b => b.key === (options.theme ?? assets.defaultBoard));
  const pieces = assets.pieceSets.find(p => p.key === (options.pieceSet ?? assets.defaultPieces));
  const faces = pieces?.variants[definition.pieceFamily ?? definition.id];
  if (!board?.geometries[id] || !faces) throw new Error('Unsupported board image theme');
  const band = options.labels || options.clocks ? 52 : 0;
  const {
    canvasWidth: width,
    canvasHeight: boardHeight,
    viewport: layout,
  } = boardLayout(definition.geometry);
  const imageHeight = boardHeight + band * 2;
  const pieceSize =
    (geometry.kind === 'graph' ? geometry.pieceSize : pieceGeometry.canvasSize) * pieceGeometry.scale;
  const rotation =
    geometry.kind === 'graph'
      ? ` transform="rotate(${geometry.rotations[perspective]} ${width / 2} ${band + boardHeight / 2})"`
      : '';
  const margin = options.coordinates && geometry.kind === 'graph' ? geometry.pieceSize * 0.65 : 0;
  const boardUrl = assetUrl(
    (board.masters?.[id] ?? board.geometries[id]) +
      (board.key === 'jungle-bamboo' && reversed ? '#black' : ''),
  );
  const texturePath = board.exportTextures?.[id] ?? board.textures?.[id];
  const scale = geometry.kind === 'graph' ? 1 : (geometry.frame?.cellSize ?? 100) / pieceGeometry.canvasSize;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width + margin * 2}" height="${imageHeight + margin * 2}" viewBox="${-margin} ${-margin} ${width + margin * 2} ${imageHeight + margin * 2}">`,
    `<rect x="${-margin}" y="${-margin}" width="100%" height="100%" fill="#f6f1e8"/>`,
    ...(texturePath
      ? [
          `<image href="${escapeXml(assetUrl(texturePath))}" x="0" y="${band}" width="${width}" height="${boardHeight}" preserveAspectRatio="none"${rotation}/>`,
        ]
      : []),
    `<image href="${escapeXml(boardUrl)}" x="0" y="${band}" width="${width}" height="${boardHeight}"${rotation}/>`,
  ];
  if (definition.coordinates === 'janggi' && geometry.kind !== 'graph' && (options.coordinates ?? true)) {
    const { marginX, marginY, cellSize } = geometry.frame!;
    const darkBorder = board.key === 'xiangqi-wudang' || board.key === 'xiangqi-cracked-stone';
    const sideX = 17;
    const bottomY = boardHeight - 15;
    const fill = darkBorder ? board.coordinateLight : board.coordinateDark;
    parts.push(
      `<g fill="${escapeXml(fill)}" text-anchor="middle" dominant-baseline="central" font-family="sans-serif" font-weight="600" font-size="13">`,
    );
    for (let file = 0; file < geometry.columns; file++)
      parts.push(
        `<text x="${marginX + file * cellSize}" y="${band + bottomY}">${reversed ? geometry.columns - file : file + 1}</text>`,
      );
    for (let row = 0; row < geometry.rows; row++)
      parts.push(
        `<text x="${sideX}" y="${band + marginY + row * cellSize}">${(reversed ? geometry.rows - row : row + 1) % 10}</text>`,
      );
    parts.push('</g>');
  }
  parts.push(
    `<g transform="translate(${layout.left * width} ${band + layout.top * boardHeight}) scale(${scale} ${scale})">`,
  );
  const point = (square: string): readonly [number, number] => {
    if (geometry.kind === 'graph') return graphPoint(geometry, square, perspective);
    const { columns, rows } = geometry;
    const match = /^([a-p])([1-9]|1[0-6])$/.exec(square);
    if (!match) throw new Error(`Invalid image intersection: ${square}`);
    const file = match[1].charCodeAt(0) - 97;
    const rank = Number(match[2]);
    if (file >= columns || rank > rows) throw new Error(`Intersection outside board: ${square}`);
    return [
      (reversed ? columns - 1 - file : file) * 100 + 50,
      (reversed ? rank - 1 : rows - rank) * 100 + 50,
    ];
  };
  for (const [index, square] of (position.lastMove ?? []).entries()) {
    const [x, y] = point(square);
    if (usesJungleMoveSquares(board.key)) {
      parts.push(
        `<image href="${escapeXml(assetUrl(jungleMoveSquares[index]))}" x="${x - 50}" y="${y - 50}" width="100" height="100"/>`,
      );
      continue;
    }
    const size = 96 * pieceGeometry.scale;
    parts.push(
      `<rect x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" rx="${10 * pieceGeometry.scale}" fill="#d4aa00" opacity=".3"/>`,
    );
  }
  for (const [square, piece] of position.pieces) {
    const [x, y] = point(square);
    const path =
      piece.face === 'down'
        ? faces.back[piece.participant ?? 'neutral']
        : faces.faces[piece.participant]?.[piece.role];
    if (!path) throw new Error('Unknown board image piece');
    const pieceRotation =
      geometry.kind === 'graph' && definition.pieceRotation
        ? ` transform="rotate(${definition.pieceRotation(square, piece) + geometry.rotations[perspective]} ${x} ${y})"`
        : '';
    const shadowSize =
      definition.id === 'janggi' && piece.face === 'up'
        ? pieceSize * janggiShadowScale(definition.roles[piece.role])
        : pieceSize;
    parts.push(
      `<image href="${escapeXml(assetUrl(boardAssets.shadows.rest))}" x="${x - shadowSize}" y="${y - shadowSize}" width="${shadowSize * 2}" height="${shadowSize * 2}"/>`,
    );
    parts.push(
      `<image href="${escapeXml(assetUrl(path))}" x="${x - pieceSize / 2}" y="${y - pieceSize / 2}" width="${pieceSize}" height="${pieceSize}"${piece.face === 'up' && piece.inactive ? ' opacity=".5"' : ''}${pieceRotation}/>`,
    );
  }
  for (const square of position.checked ?? []) {
    const [x, y] = point(square);
    parts.push(
      `<circle cx="${x}" cy="${y}" r="${(pieceGeometry.bodyDiameter * pieceGeometry.scale) / 2}" fill="none" stroke="#be2626" stroke-width="${8 * pieceGeometry.scale}"/>`,
    );
  }
  const brushes: Record<string, string> = {
    green: '#15781b',
    red: '#882020',
    blue: '#003088',
    yellow: '#e68f00',
  };
  for (const mark of options.marks ?? []) {
    const color = brushes[mark.brush ?? 'green'];
    if (!color) throw new Error('Unknown annotation brush');
    const [x, y] = point(mark.from);
    if (mark.to) {
      const [dx, dy] = point(mark.to);
      const length = Math.hypot(dx - x, dy - y);
      if (!length) throw new Error('An arrow needs distinct endpoints');
      const ux = (dx - x) / length;
      const uy = (dy - y) / length;
      const endX = dx - ux * 24;
      const endY = dy - uy * 24;
      parts.push(
        `<g opacity=".8"><path d="M${x} ${y}L${endX} ${endY}" stroke="${color}" stroke-width="10" fill="none"/><path d="M${dx - ux * 5} ${dy - uy * 5}L${endX - uy * 15} ${endY + ux * 15}L${endX + uy * 15} ${endY - ux * 15}Z" fill="${color}"/></g>`,
      );
    } else
      parts.push(
        `<circle cx="${x}" cy="${y}" r="43" stroke="${color}" stroke-width="8" fill="none" opacity=".8"/>`,
      );
  }
  if (options.glyph && position.lastMove) {
    const [x, y] = point(position.lastMove[1]);
    parts.push(
      `<circle cx="${x + 31}" cy="${y - 30}" r="24" fill="#f6f1e8"/><text x="${x + 31}" y="${y - 22}" text-anchor="middle" font-family="sans-serif" font-size="29" fill="#222">${escapeXml(options.glyph)}</text>`,
    );
  }
  parts.push('</g>');
  if (definition.id === 'jungle' && definition.coordinateImage && (options.coordinates ?? true)) {
    const coordinates = assetUrl(definition.coordinateImage + (reversed ? '#black' : ''));
    parts.push(
      `<image href="${escapeXml(coordinates)}" x="0" y="${band}" width="${width}" height="${boardHeight}"/>`,
    );
  }
  if (options.coordinates && geometry.kind === 'graph')
    for (const label of graphCoordinates(geometry, perspective)) {
      const [x, y] = label.point;
      parts.push(
        `<text x="${x}" y="${band + y}" text-anchor="middle" dominant-baseline="central" font-family="sans-serif" font-size="40" fill="#333" stroke="#f6f1e8" stroke-width="4" paint-order="stroke">${escapeXml(label.text)}</text>`,
      );
    }
  if (band) {
    const bottom = perspective;
    const opponents = definition.participants.filter(side => side !== bottom);
    const labels: Array<readonly [string, number, number, number]> = opponents.map((side, i) => [
      side,
      36,
      (i * width) / opponents.length,
      width / opponents.length,
    ]);
    labels.push([bottom, imageHeight - 15, 0, width]);
    for (const [side, y, left, span] of labels) {
      const clock = options.clocks?.[side];
      const clockText =
        clock === undefined
          ? ''
          : `${Math.floor(clock / 6000)}:${String(Math.floor(clock / 100) % 60).padStart(2, '0')}`;
      parts.push(
        `<text x="${left + 18}" y="${y}" font-family="sans-serif" font-size="28" fill="#222">${escapeXml((options.labels?.[side] ?? '').slice(0, 52))}</text>`,
      );
      parts.push(
        `<text x="${left + span - 18}" y="${y}" text-anchor="end" font-family="sans-serif" font-size="28" fill="#222">${clockText}</text>`,
      );
    }
  }
  return parts.join('') + '</svg>';
}
