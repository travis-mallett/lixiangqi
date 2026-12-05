// A boundary is measured against the whole variation, including its continuations.
// The open gap is itself a drop target as it grows underneath the pointer.
export function startVariationDrag(
  list: HTMLElement,
  source: HTMLElement,
  paths: readonly string[],
  finish: (target?: string) => void,
): void {
  const sourceIndex = paths.indexOf(source.dataset.path!);
  const rows = paths.map(path => {
    const escaped = CSS.escape(path);
    return (
      list.querySelector<HTMLElement>(
        `.xiangqi-analysis__branch:not(.mainline)[data-branch-path="${escaped}"]`,
      ) ??
      list
        .querySelector<HTMLElement>(`button[data-path="${escaped}"]`)
        ?.closest<HTMLElement>('.xiangqi-analysis__move-row') ??
      list.querySelector<HTMLElement>(`button[data-path="${escaped}"]`)
    );
  });
  const gaps = new Map<number, HTMLElement>();
  let activeSlot: number | undefined;
  const marker = document.createElement('div');
  marker.className = 'variation-insertion-line';
  marker.setAttribute('aria-hidden', 'true');
  const listeners = new AbortController();
  const options = { signal: listeners.signal };

  function locate(event: DragEvent) {
    const bounds = list.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right) return;
    if (activeSlot !== undefined) {
      const rect = gaps.get(activeSlot)!.getBoundingClientRect();
      if (event.clientY >= rect.top - 2 && event.clientY <= rect.bottom + 2) return destination(activeSlot);
    }
    const edges = rows.flatMap((row, index) => {
      if (!row) return [];
      const rect = row.getBoundingClientRect();
      const result = [{ slot: index, y: rect.top, rect }];
      if (index === rows.length - 1) result.push({ slot: index + 1, y: rect.bottom, rect });
      return result;
    });
    if (edges.length < 2 || event.clientY < edges[0].y - 8 || event.clientY > edges[edges.length - 1].y + 8)
      return;
    const edge = edges.reduce((a, b) =>
      Math.abs(event.clientY - a.y) <= Math.abs(event.clientY - b.y) ? a : b,
    );
    // Long annotations and nested branches have their own interior; only their edges accept a drop.
    if (Math.abs(edge.y - event.clientY) > 20) return;
    return destination(edge.slot);
  }
  function destination(slot: number) {
    const destination = slot > sourceIndex ? slot - 1 : slot;
    if (destination === sourceIndex) return;
    return { slot, target: paths[destination] };
  }

  function showGap(slot?: number) {
    if (activeSlot === slot) return;
    if (activeSlot !== undefined) gaps.get(activeSlot)!.classList.remove('open');
    activeSlot = slot;
    marker.remove();
    if (slot === undefined) return;
    let gap = gaps.get(slot);
    if (!gap) {
      const last = slot === rows.length;
      const row = rows[last ? slot - 1 : slot]!;
      const anchor = row.closest('.xiangqi-analysis__move-group') ?? row;
      gap = document.createElement('div');
      gap.className = 'variation-insertion-gap';
      gap.setAttribute('aria-hidden', 'true');
      anchor.insertAdjacentElement(last ? 'afterend' : 'beforebegin', gap);
      gaps.set(slot, gap);
      // Establish the collapsed size before starting its first transition.
      gap.getBoundingClientRect();
    }
    gap.append(marker);
    gap.classList.add('open');
  }

  function end(target?: string) {
    listeners.abort();
    for (const gap of gaps.values()) gap.remove();
    marker.remove();
    source.classList.remove('variation-dragging');
    finish(target);
  }

  list.addEventListener(
    'dragover',
    event => {
      const edge = locate(event);
      if (!edge) {
        showGap();
        return;
      }
      event.preventDefault();
      event.dataTransfer!.dropEffect = 'move';
      source.classList.add('variation-dragging');
      showGap(edge.slot);
    },
    options,
  );
  list.addEventListener(
    'dragleave',
    event => {
      if (!(event.relatedTarget instanceof Node && list.contains(event.relatedTarget))) showGap();
    },
    options,
  );
  list.addEventListener(
    'drop',
    event => {
      const edge = locate(event);
      event.preventDefault();
      end(edge?.target);
    },
    options,
  );
  source.addEventListener('dragend', () => end(), options);
}
