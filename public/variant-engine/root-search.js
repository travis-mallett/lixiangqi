// One worker owns each group of legal root moves for the duration of a search.
// Only a depth completed by every group can supply a new ranking.
export async function searchRoots({
  roots,
  threads,
  nodes: budget,
  depth,
  multiPv,
  lane,
  compare,
  emit,
  until = Infinity,
  stages,
  selectRoots,
}) {
  if (!roots.length) return { lines: [], depth: 0, nodes: 0 };
  const count = Math.max(1, Math.min(threads || 1, roots.length, budget));
  const lanes = [];
  let result = { lines: [], depth: 0, nodes: 0 };
  let active = roots;
  try {
    for (let i = 0; i < count; i++) lanes.push(lane(i, count));
    for (const stage of stages ?? Array.from({ length: depth }, (_, i) => i + 1)) {
      const remaining = budget - result.nodes;
      const width = Math.min(count, active.length);
      if (remaining < active.length || Date.now() >= until) break;
      const groups = Array.from({ length: width }, () => []);
      active.forEach((m, i) => groups[i % width].push(m));
      const batches = [];
      let pending = groups.map((moves, i) => ({ moves, i }));
      // A tactical root can cost much more than its siblings. Give unfinished
      // groups the unused budget without repeating any completed group.
      while (pending.length && Date.now() < until) {
        const available = budget - result.nodes;
        const rootsLeft = pending.reduce((n, group) => n + group.moves.length, 0);
        if (available < rootsLeft) break;
        let offset = 0;
        const next = await Promise.all(
          pending.map(({ moves, i }) => {
            const begin = Math.floor((available * offset) / rootsLeft);
            offset += moves.length;
            const limit = Math.floor((available * offset) / rootsLeft) - begin;
            return lanes[i].run({
              moves,
              depth: Math.max(1, stage),
              staticPass: stage === 0,
              limit,
              ms: Math.max(1, until - Date.now()),
            });
          }),
        );
        next.forEach((batch, i) => {
          batches[pending[i].i] = batch;
          result.nodes += batch.nodes;
        });
        const unfinished = pending.filter(({ i }) => !batches[i].complete);
        if (unfinished.length === pending.length) break;
        pending = unfinished;
      }
      if (batches.length !== width) break;
      if (batches.some(b => !b.complete)) {
        if (!result.depth)
          result.lines = batches
            .flatMap(b => b.lines)
            .sort(compare)
            .slice(0, multiPv);
        break;
      }
      const lines = batches.flatMap(b => b.lines).sort(compare);
      result = { nodes: result.nodes, depth: Math.max(1, stage), lines: lines.slice(0, multiPv) };
      emit?.({ ...result });
      if (selectRoots) active = selectRoots(stage, lines, active);
      if (batches.every(b => b.solved)) break;
    }
    if (Date.now() >= until) result.timedOut = true;
    return result;
  } finally {
    await Promise.all(lanes.map(item => item.close()));
  }
}

// A module and position are cloned once per worker. The browser shares compiled
// WASM code, while search memory and history remain private to that worker.
export function workerLane(url, init) {
  const worker = new Worker(url, { type: 'module' });
  let failure, pending;
  const fail = message => {
    failure = new Error(message);
    pending?.reject(failure);
    pending = undefined;
  };
  worker.onerror = event => fail(event.message);
  worker.onmessageerror = () => fail('Invalid engine worker message');
  worker.onmessage = ({ data }) => {
    if (data.error) return fail(data.error);
    pending?.resolve(data);
    pending = undefined;
  };
  worker.postMessage({ init });
  return {
    run(step) {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        pending = { resolve, reject };
        worker.postMessage({ step });
      });
    },
    close() {
      return worker.terminate();
    },
  };
}
