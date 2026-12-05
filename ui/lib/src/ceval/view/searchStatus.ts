export function searchStatus(depth: number, nodes: number, final = false, timedOut = false): string {
  const count =
    nodes >= 1_000_000
      ? (nodes / 1_000_000).toFixed(1) + 'M'
      : nodes >= 1000
        ? Math.round(nodes / 1000) + 'k'
        : String(nodes);
  const status = i18n.site.engineSearchStatus(i18n.site.depthX(depth), count);
  return final
    ? status + ' · ' + (timedOut ? i18n.site.banqiTimeout : i18n.site.engineSearchComplete)
    : status;
}
