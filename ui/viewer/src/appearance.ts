import {
  boardAssets,
  prepareScopedBoardAppearance,
  scopeBoardAppearance,
  supportsAppearance,
  type BoardDefinition,
} from '@lixiangqi/board';

/** Decode the exact URLs the scoped viewer will paint before publishing its appearance. */
export async function prepareViewerAppearance(
  doc: Document,
  definition: BoardDefinition,
  assetUrl: (path: string) => string,
  boardKey: string = boardAssets.defaultBoard,
  pieceKey: string = boardAssets.defaultPieces,
): Promise<(root: HTMLElement) => void> {
  if (!supportsAppearance(definition, boardKey, pieceKey)) throw new Error(i18n.site.viewerUnknownTheme);
  await prepareScopedBoardAppearance(doc, definition, assetUrl, boardKey, pieceKey);

  return root => {
    scopeBoardAppearance(root, definition, assetUrl, boardKey, pieceKey);
    for (const name of ['opacity', 'brightness', 'contrast', 'saturation'])
      root.style.setProperty(`---board-${name}`, '100');
    root.style.setProperty('---board-hue', '0');
  };
}
