export const INTERFACE_SETTINGS_KEY = 'lixiangqi.analysis.interface.v1';

export interface InterfaceSettings {
  notationLayout: 'two-column' | 'compact';
  inline: boolean;
  annotations: boolean;
  gauge: boolean;
  lockPanels: boolean;
  bestArrow: boolean;
  variationArrows: boolean;
  coordinates: boolean;
}

export function loadInterfaceSettings(): InterfaceSettings {
  const stored = readStoredSettings<Partial<InterfaceSettings>>(INTERFACE_SETTINGS_KEY, {});
  return {
    inline: false,
    annotations: true,
    gauge: true,
    lockPanels: false,
    bestArrow: true,
    variationArrows: false,
    coordinates: true,
    ...stored,
    notationLayout: stored.notationLayout === 'compact' ? 'compact' : 'two-column',
  };
}

export function applyInterfaceSettingsClasses(settings: InterfaceSettings, page: HTMLElement): void {
  page.classList.toggle('two-column-notation', settings.notationLayout === 'two-column');
  page.classList.toggle('inline-notation', settings.inline);
  page.classList.toggle('annotations-hidden', !settings.annotations);
  page.classList.toggle('gauge-hidden', !settings.gauge);
  page.classList.toggle('panels-locked', settings.lockPanels);
}

function readStoredSettings<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}
