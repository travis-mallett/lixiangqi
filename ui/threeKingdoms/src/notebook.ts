import { Tree } from './tree';
import type { RecordedAction, Rules } from './types';

/** Rebuild from authoritative events, retaining personal annotations and branches. */
export function reconcileNotebook(
  rules: Rules,
  initial: string,
  events: RecordedAction[],
  saved?: Tree,
): Tree {
  const fresh = Tree.fromEvents(rules, initial, events);
  const cursor = fresh.cursor;
  if (saved) {
    if (saved.initial !== initial) throw new Error('Incompatible game notebook');
    const indexes = new Map([[0, 0]]);
    saved.nodes.forEach((node, index) => {
      if (index) {
        fresh.cursor = indexes.get(node.parent)!;
        fresh.play(node.action, node.actor);
        indexes.set(index, fresh.cursor);
      }
      const target = fresh.nodes[indexes.get(index)!];
      target.comment = node.comment;
      target.marks = node.marks;
      target.glyphs = node.glyphs;
    });
  }
  fresh.cursor = cursor;
  return fresh;
}
