import { completeNode } from 'lib/tree/node';
import { structuredCloneLite } from 'lib/tree/ops';
import type { TreeNode } from 'lib/tree/types';

// Apply personal edits to a fresh recorded tree. The server owns the recorded
// positions, clocks and current analysis, even when the played line is unchanged.
export function restoreReplayDraft(
  recorded: TreeNode,
  saved: TreeNode,
  originalMetadata?: Record<string, string>,
  gamePath?: string,
  originalGlyphs?: Record<string, number[]>,
): TreeNode {
  const fresh = completeNode(structuredCloneLite(recorded));
  const hasServerAnalysis = fresh.children.some(child => child.eval || child.comp);
  function merge(node: TreeNode, draft: TreeNode) {
    if (node.fen !== draft.fen || node.ply !== draft.ply)
      throw new Error('Incompatible saved replay position');
    if (gamePath !== undefined) {
      // Older snapshots also record deliberate deletions of played moves and
      // annotations. Keep those edits when the underlying game still matches.
      node.children = node.children.filter(
        child =>
          child.comp || !gamePath.startsWith(child.path) || draft.children.some(d => d.id === child.id),
      );
      if (node.comments) {
        node.comments = node.comments.filter(
          c => c.by.kind === 'site' || draft.comments?.some(d => d.id === c.id),
        );
        if (!node.comments.length) delete node.comments;
      }
    }
    const comments = (draft.comments ?? []).filter(
      c => c.by.kind !== 'site' && !node.comments?.some(existing => existing.id === c.id),
    );
    if (comments.length) node.comments = [...(node.comments ?? []), ...comments];
    if (node.glyphs || draft.glyphs) {
      const original = originalGlyphs?.[node.path] ?? [];
      const personal = (draft.glyphs ?? []).filter(g => !original.includes(g.id));
      const current = (node.glyphs ?? []).filter(
        g => !original.includes(g.id) || draft.glyphs?.some(d => d.id === g.id),
      );
      node.glyphs = [...current, ...personal.filter(g => !current.some(c => c.id === g.id))];
    }
    if (draft.shapes) node.shapes = draft.shapes;
    if (draft.collapsed !== undefined) node.collapsed = draft.collapsed;
    if (draft.forceVariation !== undefined && gamePath !== undefined)
      node.forceVariation = draft.forceVariation;
    node.eval ??= draft.eval;
    node.ceval ??= draft.ceval;
    const order: TreeNode[] = [];
    for (const child of draft.children) {
      const existing = node.children.find(n => n.id === child.id);
      if (existing) {
        merge(existing, child);
        order.push(existing);
      } else if (!child.comp || !hasServerAnalysis) {
        const added = completeNode(structuredCloneLite(child), node.path);
        node.children.push(added);
        order.push(added);
      }
    }
    if (gamePath !== undefined)
      node.children = [...order, ...node.children.filter(child => !order.includes(child))];
  }
  merge(fresh, saved);
  const metadata = (fresh.metadata ??= {});
  for (const [key, value] of Object.entries(saved.metadata ?? {})) {
    if (originalMetadata ? originalMetadata[key] !== value : !(key in metadata)) metadata[key] = value;
  }
  for (const key of Object.keys(originalMetadata ?? {}))
    if (!(key in (saved.metadata ?? {}))) delete metadata[key];
  return fresh;
}
