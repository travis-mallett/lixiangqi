import { type VNodeData } from 'snabbdom';

import { displayLocale } from 'lib/i18n';
import { div, table, tbody, td, th, thead, tr } from 'lib/view';

import type Ctrl from './ctrl';

const percent = new Intl.NumberFormat(displayLocale, { style: 'percent', maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat(displayLocale, { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat(displayLocale);

export function formatNumber(dt: string, n: number) {
  return dt === 'percent' ? percent.format(n / 100) : decimal.format(n);
}

export function formatCategory(dt: string, n: number) {
  return dt === 'date' ? date.format(n * 1000) : n;
}

export function vert(ctrl: Ctrl, attrs: VNodeData | null = null) {
  const answer = ctrl.vm.answer;
  if (!answer || answer.series.length === 0) return null;
  return div(
    '.hscroll',
    attrs,
    table('.slist', [
      thead(
        tr([th(answer.xAxis.name), answer.series.map(serie => th(serie.name)), th(answer.sizeYaxis.name)]),
      ),
      tbody(
        answer.xAxis.categories.map((c, i) =>
          tr([
            th(formatCategory(answer.xAxis.dataType, c)),
            answer.series.map(serie => td('.data', formatNumber(serie.dataType, serie.data[i]))),
            td('.size', formatNumber(answer.sizeSerie.dataType, answer.sizeSerie.data[i])),
          ]),
        ),
      ),
    ]),
  );
}
