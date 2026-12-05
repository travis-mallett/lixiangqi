import { h, type VNode } from 'snabbdom';

import { blurIfPrimaryClick, prop } from 'lib';
import type { Glyph, GlyphId, TreeNode, TreePath } from 'lib/tree/types';
import { bind, hl } from 'lib/view';
import { json as xhrJson } from 'lib/xhr';

import type AnalyseCtrl from '../ctrl';

export interface AllGlyphs {
  move: Glyph[];
  observation: Glyph[];
  position: Glyph[];
}

export const loadLocalizedGlyphs = (): Promise<AllGlyphs> =>
  xhrJson(`/study/glyphs/${document.documentElement.lang}.json`, {
    cache: 'default',
    signal: AbortSignal.timeout(15000),
  });

const DEFAULT_GLYPHS_BY_ID: Record<number, Glyph> = {
  3: { id: 3, symbol: '!!', name: 'Brilliant move' },
  1: { id: 1, symbol: '!', name: 'Good move' },
  5: { id: 5, symbol: '!?', name: 'Interesting move' },
  6: { id: 6, symbol: '?!', name: 'Dubious move' },
  2: { id: 2, symbol: '?', name: 'Mistake' },
  4: { id: 4, symbol: '??', name: 'Blunder' },
  7: { id: 7, symbol: '□', name: 'Only move' },
  22: { id: 22, symbol: '⨀', name: 'Zugzwang' },
  18: { id: 18, symbol: '+-', name: 'Red is winning' },
  16: { id: 16, symbol: '±', name: 'Red is better' },
  14: { id: 14, symbol: '⩲', name: 'Red is slightly better' },
  10: { id: 10, symbol: '=', name: 'Equal position' },
  13: { id: 13, symbol: '∞', name: 'Unclear position' },
  15: { id: 15, symbol: '⩱', name: 'Black is slightly better' },
  17: { id: 17, symbol: '∓', name: 'Black is better' },
  19: { id: 19, symbol: '-+', name: 'Black is winning' },
  146: { id: 146, symbol: 'N', name: 'Novelty' },
  32: { id: 32, symbol: '↑↑', name: 'Development' },
  36: { id: 36, symbol: '↑', name: 'Initiative' },
  40: { id: 40, symbol: '→', name: 'Attack' },
  132: { id: 132, symbol: '⇆', name: 'Counterplay' },
  138: { id: 138, symbol: '⊕', name: 'Time trouble' },
  44: { id: 44, symbol: '=∞', name: 'With compensation' },
  140: { id: 140, symbol: '∆', name: 'With the idea' },
};

const CONTEXT_MENU_GLYPHS = (): { id: GlyphId; symbol: string; name: string }[] => [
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

const renderGlyph = (ctrl: GlyphForm, node: TreeNode) => (glyph: Glyph) =>
  h(
    'button',
    {
      hook: bind('click', e => {
        ctrl.toggleGlyph(glyph.id);
        blurIfPrimaryClick(e);
      }),
      attrs: { 'data-symbol': glyph.symbol, type: 'button' },
      class: { active: !!node.glyphs && node.glyphs.some(g => g.id === glyph.id) },
    },
    [glyph.name],
  );

export class GlyphForm {
  all = prop<AllGlyphs | null>(null);
  loading = false;
  failed = false;

  constructor(readonly root: AnalyseCtrl) {}

  private resolveGlyph(id: GlyphId): Glyph {
    const loaded = this.all();
    if (loaded) {
      const found =
        loaded.move.find(g => g.id === id) ??
        loaded.position.find(g => g.id === id) ??
        loaded.observation.find(g => g.id === id);
      if (found) return found;
    }
    return DEFAULT_GLYPHS_BY_ID[id] ?? { id, symbol: `$${id}`, name: `$${id}` };
  }

  loadGlyphs = async () => {
    if (this.all() || this.loading) return;
    this.loading = true;
    this.failed = false;
    try {
      this.all(await loadLocalizedGlyphs());
    } catch {
      this.failed = true;
    } finally {
      this.loading = false;
      this.root.redraw();
    }
  };

  toggleGlyph = (id: GlyphId) => {
    this.toggleGlyphAt(id, this.root.path);
  };

  toggleGlyphAt = (id: GlyphId, path: TreePath) => {
    const persistence = this.root.persistence;
    persistence.toggleGlyph(persistence.scopeId(), path, this.resolveGlyph(id));
    this.root.redraw();
  };
}

export function renderContextMenuGlyphs(ctrl: GlyphForm, path: TreePath, node: TreeNode): VNode {
  const activeIds = new Set((node.glyphs ?? []).map(g => g.id));
  return hl(
    'div.study-cm-glyphs',
    { attrs: { role: 'group', 'aria-label': i18n.study.annotateWithGlyphs } },
    CONTEXT_MENU_GLYPHS().map(glyph =>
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
          hook: bind('click', () => ctrl.toggleGlyphAt(glyph.id, path)),
        },
        glyph.symbol,
      ),
    ),
  );
}

export const viewDisabled = (why: string): VNode => h('div.study__glyphs', [h('div.study__message', why)]);

export function view(ctrl: GlyphForm): VNode {
  const all = ctrl.all(),
    node = ctrl.root.node;

  return h(
    'div.study__glyphs' + (all ? '' : '.empty'),
    { hook: { insert: ctrl.loadGlyphs } },
    all
      ? [
          h('div.move', all.move.map(renderGlyph(ctrl, node))),
          h('div.position', all.position.map(renderGlyph(ctrl, node))),
          h('div.observation', all.observation.map(renderGlyph(ctrl, node))),
        ]
      : [
          h(
            'div.study__message',
            { attrs: { role: 'status' } },
            ctrl.failed
              ? [
                  h('p', i18n.study.glyphsFailedToLoad),
                  h(
                    'button.button',
                    {
                      attrs: { type: 'button' },
                      hook: bind('click', ctrl.loadGlyphs, ctrl.root.redraw),
                    },
                    i18n.site.retry,
                  ),
                ]
              : i18n.site.loading,
          ),
        ],
  );
}
