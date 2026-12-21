import catalog from './catalog.json' with { type: 'json' };
import type { BoardDefinition } from './types';

interface ThemeAssets {
  defaultBoard: string;
  defaultPieces: string;
  boards: Array<{
    key: string;
    name: string;
    coordinateLight: string;
    coordinateDark: string;
    matchingPieceSet: string;
    preview?: string;
    geometries: Record<string, string>;
    /** Editable overlays used for native snapshots and static exports when the web asset is baked. */
    masters?: Record<string, string>;
    textures?: Record<string, string>;
    exportTextures?: Record<string, string>;
  }>;
  pieceSets: Array<{
    key: string;
    name: string;
    category: string;
    variants: Record<string, { back: Record<string, string>; faces: Record<string, Record<string, string>> }>;
  }>;
}

export interface BoardAssetCatalog extends ThemeAssets {
  version: number;
  jungle: ThemeAssets;
  janggi: ThemeAssets;
  effects: Record<string, { path: string; duration: number }>;
  shadows: { rest: string; airborne: string };
  sounds: {
    defaultSet: string;
    files: Record<string, string>;
    checkmateEffect: { path: string; volume: number };
  };
}

/** Shared by the asset build, server preference catalog, and standalone viewers. */
export const boardAssets: BoardAssetCatalog = catalog;

export const jungleMoveSquares = [
  'images/jungle/last-move-origin.svg',
  'images/jungle/last-move-destination.svg',
] as const;

export const usesJungleMoveSquares = (theme?: string): boolean =>
  theme === 'jungle-traditional' || theme === 'jungle-hong-kong';

export function appearanceAssets(id: string): ThemeAssets {
  return id === 'jungle' || id === 'janggi' ? boardAssets[id] : boardAssets;
}

export function supportsAppearance(definition: BoardDefinition, board: string, pieces: string): boolean {
  const assets = appearanceAssets(definition.id);
  const theme = assets.boards.find(b => b.key === board);
  const set = assets.pieceSets.find(p => p.key === pieces)?.variants[definition.pieceFamily ?? definition.id];
  return (
    !!theme?.geometries[definition.geometry.id] &&
    !!set &&
    definition.participants.every(
      side => !!set.back[side] && Object.keys(definition.roles).every(role => !!set.faces[side]?.[role]),
    )
  );
}

/** Every theme must cover all boards and roles that inherit it. */
export function validateBoardAssets(
  assets: BoardAssetCatalog,
  definitions: readonly BoardDefinition[],
  exists: (path: string) => boolean,
): void {
  const fail = (message: string): never => {
    throw new Error(`Board assets: ${message}`);
  };
  const file = (path: string | undefined) => {
    if (
      !path ||
      !/^[a-zA-Z0-9_./-]+$/.test(path) ||
      path.startsWith('/') ||
      path.split('/').includes('..') ||
      !exists(path)
    )
      fail(`missing or invalid asset ${path}`);
  };
  for (const group of [assets.boards, assets.pieceSets]) {
    if (new Set(group.map(item => item.key)).size !== group.length) fail('duplicate theme key');
    if (group.some(item => !/^[a-z0-9-]+$/.test(item.key))) fail('invalid theme key');
  }
  if (
    !assets.boards.some(board => board.key === assets.defaultBoard) ||
    !assets.pieceSets.some(pieces => pieces.key === assets.defaultPieces)
  )
    fail('missing default theme');
  for (const theme of [assets, assets.jungle, assets.janggi]) {
    const applicable = definitions.filter(
      d => theme === (d.id === 'janggi' || d.id === 'jungle' ? assets[d.id] : assets),
    );
    for (const board of theme.boards) {
      if (!theme.pieceSets.some(pieces => pieces.key === board.matchingPieceSet))
        fail(`unknown matching pieces for ${board.key}`);
      if (board.preview) file(board.preview);
      for (const [id, path] of Object.entries(board.masters ?? {})) {
        if (!board.geometries[id]) fail(`unexpected master for ${board.key} / ${id}`);
        file(path);
      }
      for (const path of Object.values(board.textures ?? {})) file(path);
      for (const path of Object.values(board.exportTextures ?? {})) file(path);
      for (const definition of applicable) file(board.geometries[definition.geometry.id]);
    }
    for (const collection of theme.pieceSets)
      for (const definition of applicable) {
        const pieces = collection.variants[definition.pieceFamily ?? definition.id];
        if (!pieces) fail(`${collection.key} does not cover ${definition.id}`);
        if (definition.id === 'banqi') file(pieces.back.neutral);
        for (const participant of definition.participants) file(pieces.back[participant]);
        for (const participant of definition.participants)
          for (const role of Object.keys(definition.roles)) file(pieces.faces[participant]?.[role]);
      }
  }
  for (const name of ['capture', 'check', 'checkmate']) {
    const effect = assets.effects[name];
    file(effect?.path);
    if (!effect || !Number.isFinite(effect.duration) || effect.duration <= 0)
      fail(`invalid ${name} duration`);
  }
  Object.values(assets.shadows).forEach(file);
  for (const name of ['move', 'capture', 'check', 'checkmate'])
    file(`sound/${assets.sounds.defaultSet}/${assets.sounds.files[name]}`);
  file(assets.sounds.checkmateEffect.path);
  if (!(assets.sounds.checkmateEffect.volume >= 0 && assets.sounds.checkmateEffect.volume <= 1))
    fail('invalid sound volume');
}
