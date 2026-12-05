import {
  appearanceAssets,
  boardDefinition,
  supportsAppearance,
  scopeBoardAppearance,
  clearScopedBoardAppearance,
  prepareScopedBoardAppearance,
  type BoardView,
  type BoardDefinition,
} from '@lixiangqi/board';

import * as xhr from './xhr';

export type VariantAppearance = {
  boardTheme: string;
  pieceSet: string;
  animalCalls?: boolean;
  coordinates?: boolean;
};

export const jungleAnimalCallsEnabled = (appearance: VariantAppearance): boolean =>
  appearance.animalCalls ??
  (appearance.boardTheme === 'jungle-bamboo' && appearance.pieceSet === 'jungle-portraits');

const variantAppearanceChanged = 'variant-appearance-changed';

export function variantAppearance(variant: 'jungle' | 'janggi'): VariantAppearance {
  const boardAssets = appearanceAssets(variant);
  const defaults = {
    boardTheme:
      variant === 'janggi' && boardAssets.boards.some(b => b.key === document.body.dataset.board)
        ? document.body.dataset.board!
        : boardAssets.defaultBoard,
    pieceSet: boardAssets.defaultPieces,
  };
  try {
    const saved = document.body.dataset.user
      ? JSON.parse(document.body.dataset.variantAppearance ?? '{}')[variant]
      : JSON.parse(localStorage.getItem('variant.appearance.' + variant) ?? 'null');
    return saved && supportsAppearance(boardDefinition(variant), saved.boardTheme, saved.pieceSet)
      ? saved
      : defaults;
  } catch {
    return defaults;
  }
}

export function exportAppearance(variant: string): { theme?: string; piece?: string; coordinates?: boolean } {
  if (variant === 'jungle' || variant === 'janggi') {
    const appearance = variantAppearance(variant);
    return { theme: appearance.boardTheme, piece: appearance.pieceSet, coordinates: appearance.coordinates };
  }
  return { theme: document.body.dataset.board, piece: document.body.dataset.pieceSet };
}

export function scopeVariantAppearance(element: HTMLElement, definition: BoardDefinition): void {
  if (definition.id !== 'jungle' && definition.id !== 'janggi') {
    delete element.dataset.jungleCoordinates;
    delete element.dataset.animalCalls;
    clearScopedBoardAppearance(element);
    return;
  }
  const appearance = variantAppearance(definition.id);
  if (definition.id === 'jungle') {
    element.dataset.jungleCoordinates = String(appearance.coordinates ?? true);
    const animalCalls = jungleAnimalCallsEnabled(appearance);
    element.dataset.animalCalls = String(animalCalls);
    if (animalCalls) site.sound?.preloadJungleSounds?.(true);
  } else {
    delete element.dataset.jungleCoordinates;
    delete element.dataset.animalCalls;
  }
  scopeBoardAppearance(
    element,
    definition,
    path => site.asset.url(path),
    appearance.boardTheme,
    appearance.pieceSet,
  );
}

export function registerVariantBoard(board: BoardView): void {
  const id = board.getDefinition().id;
  if (id !== 'janggi' && id !== 'jungle') return;
  const doc = board.element.ownerDocument;
  const onChanged = (event: Event) => {
    if ((event as CustomEvent<string>).detail === id && board.element.isConnected)
      scopeVariantAppearance(board.element, board.getDefinition());
  };
  doc.addEventListener(variantAppearanceChanged, onChanged);
  board.onDestroy(() => {
    doc.removeEventListener(variantAppearanceChanged, onChanged);
    clearScopedBoardAppearance(board.element);
  });
}

export async function saveVariantAppearance(
  variant: 'jungle' | 'janggi',
  appearance: VariantAppearance,
): Promise<void> {
  if (!supportsAppearance(boardDefinition(variant), appearance.boardTheme, appearance.pieceSet))
    throw new Error('Unsupported variant appearance');
  await prepareScopedBoardAppearance(
    document,
    boardDefinition(variant),
    path => site.asset.url(path),
    appearance.boardTheme,
    appearance.pieceSet,
  );
  if (document.body.dataset.user) {
    await xhr.text('/pref/variant/' + variant, { method: 'POST', body: xhr.form(appearance) });
    const saved = JSON.parse(document.body.dataset.variantAppearance ?? '{}');
    saved[variant] = appearance;
    document.body.dataset.variantAppearance = JSON.stringify(saved);
  } else localStorage.setItem('variant.appearance.' + variant, JSON.stringify(appearance));
  // Notify mounted boards across every page bundle (e.g. dasher updating round/analyse boards).
  document.dispatchEvent(
    new document.defaultView!.CustomEvent(variantAppearanceChanged, { detail: variant }),
  );
}

export async function syncJanggiBoardTheme(boardTheme: string): Promise<void> {
  const current = variantAppearance('janggi');
  if (!supportsAppearance(boardDefinition('janggi'), boardTheme, current.pieceSet)) return;
  await saveVariantAppearance('janggi', { ...current, boardTheme });
}
