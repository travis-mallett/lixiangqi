import { h } from 'snabbdom';

import { hl, type MaybeVNodes } from 'lib/view';

import type { LobbyOpts } from '@/interfaces';

export function offerHead() {
  return h(
    'thead',
    h(
      'tr',
      [i18n.site.player, i18n.site.rank, i18n.site.time, i18n.site.variant].map(label =>
        h('th', String(label)),
      ),
    ),
  );
}

export function offerVariant(variants: LobbyOpts['offerVariants'], key = 'standard') {
  const fromPosition = key === 'fromPosition';
  const previewKey = key === 'standard' || fromPosition ? 'xiangqi' : key;
  const variant = variants[previewKey];
  return hl('span.hooks__variant', { attrs: { 'data-variant-preview': previewKey } }, [
    variant && h('span', { attrs: { 'data-icon': variant.icon, 'aria-hidden': 'true' } }),
    h('span', fromPosition ? String(i18n.variant.fromPosition) : (variant?.name ?? key)),
  ]);
}

export const isStandardVariant = (key?: string): boolean => !key || key === 'standard' || key === 'xiangqi';

export function variantDivider() {
  return h(
    'tr.hooks__variant-divider',
    { key: 'variant-divider', attrs: { 'aria-hidden': 'true' } },
    h('td', { attrs: { colspan: 4 } }, [h('span.hooks__variant-divider__label', String(i18n.site.variant))]),
  );
}

export function tds(bits: MaybeVNodes): MaybeVNodes {
  return bits.map(bit => h('td', [bit]));
}
