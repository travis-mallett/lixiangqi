import type { TestContext } from 'node:test';

import type { TreeNodeBase } from 'lib/tree/types';

export function treePosition(fen: string, ply: number): Pick<TreeNodeBase, 'fen' | 'ply' | 'state'> {
  return {
    fen,
    ply,
    state: {
      variant: 'xiangqi',
      fen,
      ply,
      turn: ply % 2 ? 'black' : 'red',
      legalMoves: [],
      check: false,
      gameResult: '*',
    },
  };
}

export function stubTranslations(
  t: TestContext,
  translations: { [K in keyof I18n]?: Partial<I18n[K]> },
  html: typeof $html = $html,
): void {
  const original = { i18n, $html };
  Object.assign(globalThis, { i18n: translations, $html: html });
  t.after(() => {
    Object.assign(globalThis, original);
  });
}
