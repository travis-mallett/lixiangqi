// no side effects allowed due to re-export by index.ts

import type { ClientEval } from '@/tree/types';
import { domDialog } from '@/view';

import { escapeHtml } from '../index';

export function isFirstEvalBetter(candidate: ClientEval, current: ClientEval, desiredPvs: number): boolean {
  const enoughLines = candidate.pvs.length >= desiredPvs;
  if (enoughLines !== current.pvs.length >= desiredPvs) return enoughLines;
  if (candidate.depth !== current.depth) return candidate.depth > current.depth;
  if (candidate.nodes !== current.nodes) return candidate.nodes > current.nodes;
  // The final bestmove can arrive with the counters from the last progress sample.
  return !!candidate.bestmove && !current.bestmove;
}

export function renderEval(e: number): string {
  e = Math.max(Math.min(Math.round(e / 10) / 10, 99), -99);
  return (e > 0 ? '+' : '') + e.toFixed(1);
}

export const sharedWasmMemory = (lo: number, hi = 32767): WebAssembly.Memory => {
  let shrink = 4; // 32767 -> 24576 -> 16384 -> 12288 -> 8192 -> 6144 -> etc
  while (true) {
    try {
      return new WebAssembly.Memory({ shared: true, initial: lo, maximum: hi });
    } catch (e) {
      if (hi <= lo || !(e instanceof RangeError)) throw e;
      hi = Math.max(lo, Math.ceil(hi - hi / shrink));
      shrink = shrink === 4 ? 3 : 4;
    }
  }
};

export function showEngineError(engine: string, error: string): void {
  const heading = i18n.site.analysisEngineError
    .asArray(
      { html: escapeHtml(engine) },
      { html: `<bad>${escapeHtml(i18n.site.analysisEngineErrorBadge)}</bad>` },
    )
    .map(part => (typeof part === 'string' ? escapeHtml(part) : part.html))
    .join('');
  domDialog({
    class: 'engine-error',
    modal: true,
    easyClose: 'clickOutside',
    htmlText:
      `<h2>${heading}</h2>` +
      (error.includes('Status 503')
        ? $html`
          <p>${escapeHtml(i18n.site.externalEngineDisconnected)}</p>
          <p>${escapeHtml(i18n.site.externalEngineReconnectHint)}</p>`
        : $html`
          <pre>${escapeHtml(error)}</pre>
          <h2>${escapeHtml(i18n.site.engineTroubleshootingHints)}</h2>
          <ul>
            <li>${escapeHtml(i18n.site.engineTroubleshootingDecreaseMemory)}</li>
            <li>${escapeHtml(i18n.site.engineTroubleshootingClearSiteData)}</li>
            <li>${escapeHtml(i18n.site.engineTroubleshootingSelectEngine)}</li>
            <li>${escapeHtml(i18n.site.engineTroubleshootingUpdateBrowser)}</li>
          </ul>`),
  }).then(dlg => {
    const select = () =>
      setTimeout(() => {
        const range = document.createRange();
        range.selectNodeContents(dlg.view.querySelector('.err')!);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
      }, 0);
    dlg.view.querySelector('.err')?.addEventListener('focus', select);
    dlg.show();
  });
}
