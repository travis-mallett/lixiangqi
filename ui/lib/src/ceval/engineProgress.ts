import type { ProgressBar } from '../view/progressBar';
import type { PikafishStatus } from './engines/pikafishBrowser';

export const enginePreparing = (status: PikafishStatus): boolean =>
  ['loading', 'downloading', 'initializing'].includes(status.state);

export function engineLoadingText(status: PikafishStatus): string {
  if (status.state === 'initializing') return i18n.site.startingEngine;
  if (status.state === 'error') return i18n.site.engineLoadingFailed;
  if (status.state !== 'downloading') return i18n.site.loadingEngine;
  return engineDownloadText(status, i18n.site);
}

export function engineDownloadText(
  status: Extract<PikafishStatus, { state: 'downloading' }>,
  labels: Pick<typeof i18n.site, 'engineDownloadProgress' | 'engineDownloadSize'>,
): string {
  const size = (bytes: number) => (bytes / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 1 });
  return status.total
    ? labels.engineDownloadProgress(
        `${Math.min(100, Math.round((status.bytes * 100) / status.total))}%`,
        size(status.bytes),
        size(status.total),
      )
    : labels.engineDownloadSize(size(status.bytes));
}

export function engineProgress(
  enabled: boolean,
  status: PikafishStatus,
  depth = 0,
  targetDepth = 1,
  nodes?: { searched: number; target: number; complete: boolean },
): ProgressBar {
  const preparing = enginePreparing(status);
  const computing = status.state === 'computing';
  let percent = nodes
    ? nodes.complete
      ? 100
      : Math.min(99, (100 * nodes.searched) / nodes.target)
    : Math.min(100, (100 * depth) / targetDepth);
  if (!nodes && percent > 0 && !computing) percent = 100;
  return {
    percent:
      status.state === 'downloading'
        ? status.total
          ? Math.min(100, (status.bytes * 100) / status.total)
          : undefined
        : preparing
          ? undefined
          : Number.isFinite(percent)
            ? percent
            : 0,
    active: preparing || computing,
    visible: enabled || preparing,
    label: preparing
      ? engineLoadingText(status)
      : nodes
        ? i18n.site.engineNodeProgress(nodes.searched.toLocaleString(), nodes.target.toLocaleString())
        : i18n.site.depthX(depth),
  };
}
