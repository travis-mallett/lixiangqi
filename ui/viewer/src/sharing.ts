import { escapeHtml } from 'lib/common';

import { loadViewerTree, type ViewerSource, type ViewerNode } from './model';

/** External embeds have a narrower product scope than the reusable internal viewer. */
export async function loadEmbedTree(source: ViewerSource, signal?: AbortSignal): Promise<ViewerNode> {
  const root = await loadViewerTree(source, signal);
  const pending = [root];
  while (pending.length) {
    const node = pending.pop()!;
    if (
      node.position.board === 'jungle' ||
      node.position.board === 'janggi' ||
      node.position.board === 'manchu' ||
      node.position.board === 'threeKingdoms'
    )
      throw new Error(i18n.site.unsupportedEmbeddedVariant);
    pending.push(...node.children);
  }
  return root;
}

/** Fragments keep externally authored examples out of request logs and require no account or publication. */
export function embedUrl(source: ViewerSource, origin: string = location.origin): string {
  return `${origin}/embed/xiangqi#${encodeURIComponent(JSON.stringify(source))}`;
}

export function embedCode(source: ViewerSource, origin: string = location.origin): string {
  const url = embedUrl(source, origin).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  return `<iframe src="${url}" title="${escapeHtml(i18n.site.embeddedXiangqiGameTitle)}" loading="lazy" style="width:100%;max-width:900px;height:600px;border:0" allowfullscreen></iframe>`;
}
