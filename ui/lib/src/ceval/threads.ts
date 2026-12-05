export const logicalProcessors = (): number => globalThis.navigator?.hardwareConcurrency || 4;

export function localThreadLimit(engineLimit?: number, cores: number = logicalProcessors()): number {
  return Math.max(1, Math.min(engineLimit ?? Infinity, cores));
}

export function safeThreads(max: number, cores: number = logicalProcessors(), min = 1): number {
  return Math.min(max, Math.max(min, cores % 2 ? cores : cores - 1));
}
