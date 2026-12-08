import type { GlyphId } from '../tree/types';
import { bind, hl, type VNode } from '../view';

export const contextMenuGlyphs = (): { id: GlyphId; symbol: string; name: string }[] => [
  { id: 3, symbol: '!!', name: i18n.study.brilliantMove },
  { id: 1, symbol: '!', name: i18n.study.goodMove },
  { id: 5, symbol: '!?', name: i18n.study.interestingMove },
  { id: 6, symbol: '?!', name: i18n.study.dubiousMove },
  { id: 2, symbol: '?', name: i18n.study.mistake },
  { id: 4, symbol: '??', name: i18n.study.blunder },
  { id: 7, symbol: '□', name: i18n.study.onlyMove },
  { id: 22, symbol: '⨀', name: i18n.study.zugzwang },
  { id: 18, symbol: '+-', name: i18n.study.redIsWinning },
  { id: 16, symbol: '±', name: i18n.study.redIsBetter },
  { id: 14, symbol: '⩲', name: i18n.study.redIsSlightlyBetter },
  { id: 10, symbol: '=', name: i18n.study.equalPosition },
  { id: 13, symbol: '∞', name: i18n.study.unclearPosition },
  { id: 15, symbol: '⩱', name: i18n.study.blackIsSlightlyBetter },
  { id: 17, symbol: '∓', name: i18n.study.blackIsBetter },
  { id: 19, symbol: '-+', name: i18n.study.blackIsWinning },
  { id: 146, symbol: 'N', name: i18n.study.novelty },
  { id: 32, symbol: '↑↑', name: i18n.study.development },
  { id: 36, symbol: '↑', name: i18n.study.initiative },
  { id: 40, symbol: '→', name: i18n.study.attack },
  { id: 132, symbol: '⇆', name: i18n.study.counterplay },
  { id: 138, symbol: '⊕', name: i18n.study.timeTrouble },
  { id: 44, symbol: '=∞', name: i18n.study.withCompensation },
  { id: 140, symbol: '∆', name: i18n.study.withTheIdea },
];

export function renderGlyphPicker(activeIds: ReadonlySet<number>, toggle: (id: GlyphId) => void): VNode {
  return hl(
    'div.study-cm-glyphs',
    { attrs: { role: 'group', 'aria-label': i18n.study.annotateWithGlyphs } },
    contextMenuGlyphs().map(glyph =>
      hl(
        'button.study-cm-glyph',
        {
          class: { active: activeIds.has(glyph.id) },
          attrs: {
            type: 'button',
            title: glyph.name,
            'aria-label': glyph.name,
            'aria-pressed': String(activeIds.has(glyph.id)),
          },
          hook: bind('click', () => toggle(glyph.id)),
        },
        glyph.symbol,
      ),
    ),
  );
}
