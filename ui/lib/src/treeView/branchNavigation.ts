/** Study's branch traversal uses the selected continuation, then follows its first children.
 * At a leaf it goes to the mainline end or exits the current variation. */
type BranchNode<N> = { path: string; children: N[] };

export function previousBranch<N extends BranchNode<N>>(
  node: N,
  parent: (path: string) => N,
  children: (n: N) => N[],
): N {
  let target = parent(node.path);
  while (target.path && children(target).length < 2) target = parent(target.path);
  return target;
}

export function nextBranch<N extends BranchNode<N>>(
  node: N,
  selected: N | undefined,
  parent: (path: string) => N,
  onMainline: boolean,
  last: () => N,
): N | undefined {
  let child = selected;
  while (child && child.children.length < 2) child = child.children[0];
  if (child) return child;
  if (onMainline) return last();
  let ancestor = parent(node.path);
  while (ancestor.path && ancestor.children.length < 2) ancestor = parent(ancestor.path);
  return ancestor.path ? ancestor : undefined;
}
