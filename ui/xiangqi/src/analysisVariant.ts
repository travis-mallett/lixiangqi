import type { AnalysisVariant } from 'lib/game';
import { VariantPicker } from 'lib/view/variantPicker';

export type { AnalysisVariant };

/** Shared variant switcher row for Three Kingdoms analysis. */
export function analysisVariantPicker(
  variant: AnalysisVariant,
  change: (variant: AnalysisVariant) => void,
): VariantPicker {
  const row = document.createElement('div');
  row.className = 'xiangqi-analysis-variant';
  const label = document.createElement('label');
  label.textContent = i18n.site.variant;
  const picker = new VariantPicker(variant, value => change(value as AnalysisVariant));
  label.htmlFor = picker.button.id;
  row.append(label, picker.element);
  document.querySelector('.xiangqi-analysis-panel')!.prepend(row);
  return picker;
}
