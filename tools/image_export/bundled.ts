import { boardAssets, jungleMoveSquares } from '../../ui/board/src/catalog.ts';

// Deployment copies geometries and export textures into public/. These extra
// inputs travel beside the renderer, including the unbaked source for exports.
export const bundledAssets = new Set<string>([
  ...jungleMoveSquares,
  ...[boardAssets, boardAssets.janggi, boardAssets.jungle].flatMap(catalog =>
    catalog.boards.flatMap(board => Object.values(board.masters ?? {})),
  ),
]);
