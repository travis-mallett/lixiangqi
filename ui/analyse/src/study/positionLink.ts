import type { TreeWrapper } from 'lib/tree';
import type { TreeNode } from 'lib/tree/types';

// A study can contain several positions at the same ply. Never jump to a
// different annotation if the chapter has since been edited.
export function studyPositionLink(tree: TreeWrapper, hash: string): TreeNode | undefined {
  const params = new URLSearchParams(hash.slice(1));
  const fen = params.get('position');
  const ply = params.get('ply');
  if (ply !== null && !/^(0|[1-9]\d*)$/.test(ply)) return;
  const matches = (node: TreeNode) => node.fen === fen && (ply === null || String(node.ply) === ply);
  const path = params.get('path');
  if (path !== null) {
    try {
      const node = tree.findNode(path);
      return node && matches(node) ? node : undefined;
    } catch {
      // Malformed URL fragments are not valid native move paths.
      return;
    }
  }

  return fen === null ? undefined : uniqueStudyPosition(tree, fen, ply === null ? undefined : Number(ply));
}

export function uniqueStudyPosition(tree: TreeWrapper, fen: string, ply?: number): TreeNode | undefined {
  // Older saved positions have a snapshot but no path. Only resolve an
  // unambiguous match in the already authorized chapter.
  const pending = [tree.root];
  let found: TreeNode | undefined;
  while (pending.length) {
    const node = pending.pop()!;
    if (node.fen === fen && (ply === undefined || node.ply === ply)) {
      if (found) return;
      found = node;
    }
    if (ply === undefined || node.ply < ply) pending.push(...node.children);
  }
  return found;
}
