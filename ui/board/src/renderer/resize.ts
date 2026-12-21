// ResizeObserver runs after layout, before paint. Read every affected board
// before writing to any of them, including mixed grids of the two adapters.
// A second animation frame here would show the new artwork with old positions.
type Measure = () => () => void;
const batches = new WeakMap<Document, ReturnType<typeof createBatch>>();
const pinned = new WeakMap<Element, DOMRect>();

/** Local drawing coordinates stay fixed while CSS scales the entire surface.
 * A scroll can invalidate the screen-space bounds used for pointer input. */
export function pinnedBoardBounds(target: Element): DOMRect | undefined {
  return pinned.get(target);
}

/** A preview can end and restart before ResizeObserver runs. Reconcile the
 * retained nodes against the unscaled grid before freezing a new layout. */
export function pinBoardResize(target: Element, grid: Element): () => void {
  const sync = () => {
    const measure = batches.get(target.ownerDocument)?.measures.get(target);
    if (measure && target.isConnected) measure()();
  };
  sync();
  pinned.set(target, grid.getBoundingClientRect());
  return () => {
    pinned.delete(target);
    // Restore native coordinates before an incoming move or another gesture.
    sync();
  };
}

function createBatch() {
  const measures = new WeakMap<Element, Measure>();
  const observer = new ResizeObserver(entries => {
    const pending = new Set<Measure>();
    for (const entry of entries) {
      const measure = measures.get(entry.target);
      if (measure) pending.add(measure);
    }
    const paints = Array.from(pending, measure => measure());
    for (const paint of paints) paint();
  });
  return { measures, observer, count: 0 };
}

/** Targets belong to a single board. Its wrapper and inset can change together. */
export function observeBoardResize(targets: Element[], measure: Measure): () => void {
  const [root] = targets;
  const doc = root.ownerDocument;
  // A game card's wrapper still follows its grid track while its inner
  // surface is pinned. Ignore both targets for the duration of the preview.
  const measureNative = () => (pinned.has(root) ? () => {} : measure());
  let batch = batches.get(doc);
  if (!batch) batches.set(doc, (batch = createBatch()));
  const { measures, observer } = batch;
  for (const target of targets) {
    if (!measures.has(target)) batch.count++;
    measures.set(target, measureNative);
    observer.observe(target);
  }
  return () => {
    for (const target of targets) {
      if (measures.get(target) !== measureNative) continue;
      observer.unobserve(target);
      measures.delete(target);
      batch.count--;
      if (!batch.count) {
        observer.disconnect();
        batches.delete(doc);
      }
    }
  };
}
