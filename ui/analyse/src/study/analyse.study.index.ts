import type { FilterPickerVariant } from 'lib/view/variantChoices';
import { VariantPicker } from 'lib/view/variantPicker';

const validStudyFilterVariants = new Set<FilterPickerVariant>([
  'all',
  'xiangqi',
  'jieqi',
  'banqi',
  'minixiangqi',
  'manchu',
  'janggi',
  'jungle',
]);

site.load.then(() => {
  for (const container of document.querySelectorAll<HTMLElement>('.study-variant-filter')) {
    const raw = (container.dataset.variant || 'all') as FilterPickerVariant;
    const current: FilterPickerVariant = validStudyFilterVariants.has(raw) ? raw : 'all';
    const baseUrl = container.dataset.baseUrl || location.pathname + location.search;
    const picker = new VariantPicker<'all'>(
      current,
      next => {
        if (next === current) return;
        const url = new URL(baseUrl, location.origin);
        url.searchParams.delete('page');
        if (next === 'all') url.searchParams.delete('variant');
        else url.searchParams.set('variant', next);
        location.href = url.pathname + url.search;
      },
      {
        id: 'study-variant-filter',
        includeAll: true,
        excludeVariants: ['threeKingdoms'],
      },
    );
    container.replaceChildren(picker.element);
  }
});
