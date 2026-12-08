import { isMobile } from '../../device';
import { licon } from '../../licon';
import { jieqiEngines, jieqiEngineId, type JieqiEngineId } from '../engines/jieqiEngines';
import { safeThreads } from '../threads';
import type { AnalysisEngineConfig } from './engineConfig';
import { analysisThreadLimit, loadEngineSettings, type EngineSettings } from './engineSettings';
import type { AnalysisSuggestionElements } from './suggestions';

export function createJieqiEngineSelection(change: (id: JieqiEngineId) => void): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'xiangqi-engine-settings__selection';
  const caption = document.createElement('span');
  caption.textContent = i18n.site.analysisEngine;
  const select = document.createElement('select');
  select.dataset.setting = 'engine';
  for (const [id, engine] of Object.entries(jieqiEngines)) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = engine.name;
    select.append(option);
  }
  select.addEventListener('change', () => change(jieqiEngineId(select.value)));
  label.append(caption, select);
  return label;
}

export function updateAnalysisEngineIdentity(
  engine: HTMLElement,
  gauge: HTMLElement,
  config: AnalysisEngineConfig,
): void {
  engine.querySelector('.xiangqi-engine__name')!.textContent = i18n.site.engineOnDevice(config.name);
  engine.setAttribute('aria-label', i18n.site.engineAnalysisName(config.name));
  gauge.setAttribute('aria-label', i18n.site.engineRedEvaluation(config.name));
  const settings = engine.querySelector<HTMLButtonElement>('.xiangqi-icon-button')!;
  settings.title = settings.ariaLabel = i18n.site.engineSettingsName(config.name);
  let help = engine.querySelector<HTMLElement>('.xiangqi-engine__help');
  if (!help) {
    help = document.createElement('p');
    help.className = 'xiangqi-engine__help';
    engine.querySelector('.xiangqi-engine-settings')!.prepend(help);
  }
  help.hidden = !config.candidateMoves;
  help.textContent = i18n.site.jieqiEngineHelp;
  for (const input of engine.querySelectorAll<HTMLInputElement>('.xiangqi-engine-settings input'))
    input.closest('label')!.hidden =
      config.hiddenSettings.includes(input.dataset.setting!) ||
      (input.dataset.setting === 'threads' && Number(input.max) <= Number(input.min));
  const candidateLabel = engine
    .querySelector('[data-setting="multipv"]')
    ?.closest('label')?.firstElementChild;
  if (candidateLabel) candidateLabel.textContent = i18n.site.multipleLines;
  engine
    .querySelector('.xiangqi-engine__lines')!
    .setAttribute(
      'aria-label',
      config.candidateMoves ? i18n.site.engineCandidateMoves : i18n.site.multipleLines,
    );
}

export interface AnalysisSetting {
  name: string;
  label: string;
  type: 'range' | 'checkbox';
  value: number | boolean;
  min?: number;
  max?: number;
  step?: number;
  recommended?: number;
  format?: (value: number) => string;
  change?: (value: number | boolean) => void;
}

export function bindEngineSettings(button: HTMLButtonElement, panel: HTMLElement): void {
  const lifetime = new window.AbortController();
  const close = (): void => {
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  };
  button.addEventListener(
    'click',
    () => {
      panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
    },
    { signal: lifetime.signal },
  );
  document.addEventListener(
    'pointerdown',
    event => {
      if (!panel.hidden && !panel.contains(event.target as Node) && !button.contains(event.target as Node))
        close();
    },
    { signal: lifetime.signal },
  );
  panel.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Escape') {
        close();
        button.focus();
      }
    },
    { signal: lifetime.signal },
  );
  window.addEventListener('pagehide', () => lifetime.abort(), { once: true });
}

export function updateThreadSlider(
  input: HTMLInputElement,
  recommended: number = safeThreads(Number(input.max)),
): void {
  const wrap = input.closest<HTMLElement>('.xiangqi-thread-range');
  if (!wrap) return;
  const min = Number(input.min),
    max = Number(input.max);
  const ratio = max > min ? (recommended - min) / (max - min) : 0;
  wrap.style.setProperty('--thread-tick', String(ratio * 100) + '%');
  wrap.style.setProperty('--thumb-offset', String((0.5 - ratio) * 16) + 'px');
  wrap.dataset.recommended = String(recommended);
  wrap.classList.toggle('recommended', Number(input.value) === recommended);
  const label = input.closest('label')!;
  label.hidden = max <= min;
  const value = label.querySelector('.xiangqi-engine-settings__value');
  if (value) value.textContent = input.value + ' / ' + max;
}

/** Both clients supply state/callbacks; layout and interaction are owned here. */
export function createAnalysisSettings(settings: AnalysisSetting[]): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'xiangqi-engine-settings';
  panel.hidden = true;
  for (const setting of settings) {
    const label = document.createElement('label');
    label.classList.toggle('xiangqi-engine-settings__preview-toggle', setting.name === 'lines-preview');
    const text = document.createElement('span');
    text.textContent = setting.label;
    const input = document.createElement('input');
    input.type = setting.type;
    input.dataset.setting = setting.name;
    label.append(text, input);
    if (setting.type === 'checkbox') {
      label.classList.add('xiangqi-engine-settings__toggle');
      input.checked = Boolean(setting.value);
      const toggle = document.createElement('span');
      toggle.className = 'xiangqi-engine-settings__toggle-control';
      toggle.setAttribute('aria-hidden', 'true');
      label.append(toggle);
    } else {
      if (setting.min !== undefined) input.min = String(setting.min);
      if (setting.max !== undefined) input.max = String(setting.max);
      if (setting.step !== undefined) input.step = String(setting.step);
      input.value = String(setting.value);
      const value = document.createElement('span');
      value.className = 'xiangqi-engine-settings__value';
      const update = (): void => {
        value.textContent = setting.format?.(Number(input.value)) ?? input.value;
      };
      update();
      input.addEventListener('input', update);
      label.append(value);
      if (setting.name === 'threads') {
        label.title = isMobile() ? i18n.site.threadsDescriptionMobile : i18n.site.threadsDescription;
        const wrap = document.createElement('span');
        wrap.className = 'xiangqi-thread-range';
        input.before(wrap);
        wrap.append(input);
        const tick = document.createElement('span');
        tick.className = 'xiangqi-thread-tick';
        tick.setAttribute('aria-hidden', 'true');
        wrap.append(tick);
        tick.addEventListener('click', event => {
          event.preventDefault();
          input.value = wrap.dataset.recommended!;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.focus();
        });
        const refresh = (): void => updateThreadSlider(input, setting.recommended);
        input.addEventListener('input', refresh);
        refresh();
      }
    }
    input.addEventListener('change', () =>
      setting.change?.(setting.type === 'checkbox' ? input.checked : Number(input.value)),
    );
    panel.append(label);
  }
  return panel;
}

export interface SharedAnalysisSettingsOptions {
  variant?: string;
  values?: Partial<EngineSettings>;
  maxThreads?: number;
  recommendedThreads?: number;
  maxHash?: number;
  maxMultiPv?: number;
  onChange?: <K extends keyof EngineSettings>(setting: K, value: EngineSettings[K]) => void;
  analyseLine?: {
    id?: string;
    disabled?: boolean;
    onClick?: () => void;
  };
}

/** Canonical engine settings dropdown shared by the Analysis Board and Study. */
export function createSharedAnalysisSettings(options: SharedAnalysisSettingsOptions = {}): HTMLElement {
  const variant = options.variant ?? 'xiangqi';
  const values: EngineSettings = { ...loadEngineSettings(variant), ...options.values };
  const maxThreads = options.maxThreads ?? analysisThreadLimit(variant);
  const maxHash = options.maxHash ?? 256;
  const maxMultiPv = options.maxMultiPv ?? 5;
  const panel = createAnalysisSettings([
    {
      name: 'use-cloud',
      label: i18n.site.useCloudDatabase,
      type: 'checkbox',
      value: values.useCloud,
      change: value => options.onChange?.('useCloud', Boolean(value)),
    },
    {
      name: 'lines-preview',
      label: i18n.site.showEngineLinesPreview,
      type: 'checkbox',
      value: values.showLinesPreview,
      change: value => options.onChange?.('showLinesPreview', Boolean(value)),
    },
    {
      name: 'depth',
      label: i18n.site.engineSearchDepth,
      type: 'range',
      min: 10,
      max: 30,
      value: values.depth,
      change: value => options.onChange?.('depth', Number(value)),
    },
    {
      name: 'arrow-updates',
      label: i18n.site.arrowUpdates,
      type: 'range',
      min: 1,
      max: 4,
      value: values.arrowUpdates,
      change: value => options.onChange?.('arrowUpdates', Number(value)),
    },
    {
      name: 'multipv',
      label: i18n.site.multipleLines,
      type: 'range',
      min: 1,
      max: maxMultiPv,
      value: Math.min(maxMultiPv, Math.max(1, values.multiPv)),
      format: value => value + ' / ' + maxMultiPv,
      change: value => options.onChange?.('multiPv', Number(value)),
    },
    {
      name: 'threads',
      label: i18n.site.threads,
      type: 'range',
      min: 1,
      max: maxThreads,
      value: Math.min(maxThreads, Math.max(1, values.threads)),
      recommended: options.recommendedThreads,
      change: value => options.onChange?.('threads', Number(value)),
    },
    {
      name: 'hash',
      label: i18n.site.memory,
      type: 'range',
      min: 16,
      max: maxHash,
      step: 16,
      value: Math.min(maxHash, Math.max(16, values.hashSize)),
      format: value => value + ' MB',
      change: value => options.onChange?.('hashSize', Number(value)),
    },
  ]);

  if (options.analyseLine) {
    const button = document.createElement('button');
    if (options.analyseLine.id) button.id = options.analyseLine.id;
    button.className = 'button button-empty';
    button.type = 'button';
    button.dataset.action = 'analyse-line';
    button.textContent = i18n.site.analyseSelectedLine;
    button.disabled = Boolean(options.analyseLine.disabled);
    if (options.analyseLine.onClick) button.addEventListener('click', options.analyseLine.onClick);
    panel.append(button);
  }

  return panel;
}

export function createAnalysisGauge(): HTMLElement {
  const gauge = document.createElement('div');
  gauge.className = 'xiangqi-eval';
  gauge.setAttribute('role', 'meter');
  gauge.setAttribute('aria-label', i18n.site.pikafishRedPerspectiveEvaluation);
  gauge.setAttribute('aria-valuemin', '0');
  gauge.setAttribute('aria-valuemax', '100');
  gauge.setAttribute('aria-valuenow', '50');
  gauge.innerHTML = '<div class="xiangqi-eval__red"></div><span class="xiangqi-eval__score">—</span>';
  return gauge;
}

export function createAnalysisEngineView(): HTMLElement {
  const engine = document.createElement('section');
  engine.className = 'xiangqi-engine';
  engine.setAttribute('aria-label', i18n.site.pikafishAnalysis);
  engine.innerHTML = `<div class="bar" aria-hidden="true"><span></span></div>
    <div class="xiangqi-engine__summary">
      <label class="xiangqi-engine__switch"><input type="checkbox" checked><span aria-hidden="true"></span></label>
      <strong class="xiangqi-engine__headline-score">—</strong>
      <div class="xiangqi-engine__identity"><span class="xiangqi-engine__name">Pikafish</span><span class="xiangqi-analysis__substatus" aria-live="polite"></span></div>
      <span class="xiangqi-cloud-badge" hidden>CLOUD</span>
      <button class="xiangqi-icon-button" type="button" aria-expanded="false"></button>
    </div>
    <div class="xiangqi-engine-settings" hidden></div>
    <div class="xiangqi-engine__lines pv_box" hidden></div>
    <button class="xiangqi-engine__more" type="button" hidden aria-expanded="false"></button>`;
  engine.querySelector('label')!.title = i18n.site.toggleLocalEvaluation;
  engine.querySelector('input')!.setAttribute('aria-label', i18n.site.toggleLocalEvaluation);
  const settings = engine.querySelector<HTMLButtonElement>('.xiangqi-icon-button')!;
  settings.dataset.icon = licon.Gear;
  settings.title = settings.ariaLabel = i18n.site.pikafishSettings;
  return engine;
}

export function analysisSuggestionElements(
  engine: HTMLElement,
  gauge: HTMLElement,
): AnalysisSuggestionElements {
  return {
    eval: gauge,
    evalFill: gauge.querySelector<HTMLElement>('.xiangqi-eval__red')!,
    evalScore: gauge.querySelector<HTMLElement>('.xiangqi-eval__score')!,
    engineLines: engine.querySelector<HTMLElement>('.xiangqi-engine__lines')!,
    engineScore: engine.querySelector<HTMLElement>('.xiangqi-engine__headline-score')!,
    engineStatus: engine.querySelector<HTMLElement>('.xiangqi-analysis__substatus')!,
    cloudBadge: engine.querySelector<HTMLElement>('.xiangqi-cloud-badge')!,
    moreLines: engine.querySelector<HTMLButtonElement>('.xiangqi-engine__more')!,
  };
}
