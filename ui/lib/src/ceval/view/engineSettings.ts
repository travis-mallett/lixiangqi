import { defaultJieqiEngine, type JieqiEngineId } from '../engines/jieqiEngines';
import { logicalProcessors, localThreadLimit, safeThreads } from '../threads';

export const ENGINE_SETTINGS_KEY = 'lixiangqi.analysis.engine.v1';
export const engineSettingsKey = (variant: string): string =>
  variant === 'jungle'
    ? 'lixiangqi.analysis.engine.jungle.v2'
    : variant === 'banqi' || variant === 'threeKingdoms'
      ? `lixiangqi.analysis.engine.${variant}.v2`
      : variant === 'xiangqi'
        ? ENGINE_SETTINGS_KEY
        : `lixiangqi.analysis.engine.${variant}.v1`;

export interface EngineSettings {
  jieqiEngine?: JieqiEngineId;
  useCloud: boolean;
  showLinesPreview: boolean;
  depth: number;
  arrowUpdates: number;
  multiPv: number;
  threads: number;
  hashSize: number;
}

export function analysisThreadLimit(variant: string, cores: number = logicalProcessors()): number {
  // Each Jungle animal has at most four moves; at most 32 root moves can run in parallel.
  return localThreadLimit(
    variant === 'jieqi'
      ? 1
      : variant === 'jungle'
        ? 32
        : variant === 'minixiangqi' || variant === 'manchu' || variant === 'janggi'
          ? 512
          : Infinity,
    cores,
  );
}

export function loadEngineSettings(variant = 'xiangqi'): EngineSettings {
  const kingdoms = variant === 'threeKingdoms';
  const defaults: EngineSettings = {
    useCloud: true,
    showLinesPreview: true,
    depth: kingdoms ? 3 : 20,
    arrowUpdates: 4,
    multiPv: 1,
    threads: safeThreads(analysisThreadLimit(variant)),
    hashSize: 64,
  };
  // The former single-thread variant engines saved a placeholder count when
  // saving other preferences. Preserve those preferences.
  const legacy = ['jungle', 'banqi', 'threeKingdoms'].includes(variant)
    ? readStoredSettings<Partial<EngineSettings>>(`lixiangqi.analysis.engine.${variant}.v1`, {})
    : {};
  const stored = readStoredSettings<Partial<EngineSettings>>(engineSettingsKey(variant), {
    ...legacy,
    threads: undefined,
  });
  return {
    ...(variant === 'jieqi' ? { jieqiEngine: defaultJieqiEngine } : {}),
    useCloud: stored.useCloud !== false,
    showLinesPreview: stored.showLinesPreview !== false,
    depth: clampNumber(stored.depth, kingdoms ? 1 : 10, kingdoms ? 6 : 30, defaults.depth),
    arrowUpdates: clampNumber(stored.arrowUpdates, 1, 4, defaults.arrowUpdates),
    multiPv: clampNumber(stored.multiPv, 1, 5, defaults.multiPv),
    threads: clampNumber(stored.threads, 1, analysisThreadLimit(variant), defaults.threads),
    hashSize: clampNumber(stored.hashSize, 16, 256, defaults.hashSize, 16),
  };
}

export function saveEngineSettings(variant: string, settings: EngineSettings): void {
  try {
    localStorage.setItem(engineSettingsKey(variant), JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function readStoredSettings<T extends object>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? { ...fallback, ...(parsed as Partial<T>) }
      : fallback;
  } catch {
    return fallback;
  }
}

function clampNumber(value: unknown, min: number, max: number, fallback: number, step = 1): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const stepped = step > 1 ? Math.round(n / step) * step : Math.round(n);
  return Math.max(min, Math.min(max, stepped));
}
