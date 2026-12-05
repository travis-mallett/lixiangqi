const reportError = error => postMessage({ type: 'error', error: String(error) });

// The coordinator stays responsive while each searcher runs one WASM instance.
// Terminating a busy searcher also works in browsers without shared memory.
function searcher(module, moduleUrl, position, mb) {
  const worker = new Worker(import.meta.url, { type: 'module' });
  let pending, failure;
  const fail = error => {
    failure = error;
    pending?.reject(error);
    pending = undefined;
  };
  worker.onerror = event => fail(new Error(event.message));
  worker.onmessage = ({ data }) => {
    if (data.type === 'error') return fail(new Error(data.error));
    pending?.resolve(data);
    pending = undefined;
  };
  worker.postMessage({ type: 'searcher', module, moduleUrl, position, mb });
  return {
    get busy() {
      return !!pending;
    },
    post: data => worker.postMessage(data),
    run(args) {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        pending = { resolve, reject };
        worker.postMessage({ type: 'iteration', args });
      });
    },
    close() {
      worker.terminate();
      pending?.resolve({ complete: false, nodes: 0 });
      pending = undefined;
    },
  };
}

function parallelEngine(core, module, moduleUrl) {
  let threads = 1,
    hash = 2,
    position;
  const slots = [],
    preferredBySlot = [];
  const close = () => slots.splice(0).forEach(slot => slot?.close());
  return {
    legal: core.legal,
    setThreads(n) {
      if (threads !== n) {
        close();
        threads = n;
      }
    },
    setHash(mb) {
      if (hash !== mb) {
        close();
        hash = mb;
      }
    },
    reset() {
      close();
    },
    cancel() {
      slots.forEach((slot, i) => {
        if (slot?.busy) {
          slot.close();
          slots[i] = undefined;
        }
      });
    },
    position(fen, moves) {
      core.position(fen, moves);
      position = [fen, moves];
      preferredBySlot.length = 0;
      slots.forEach(slot => slot?.post({ type: 'position', position }));
    },
    async iteration(depth, moves, preferred, nodes, ms, alpha, beta) {
      const capacity = Math.min(threads, hash);
      const count = depth < 6 ? 1 : Math.min(capacity, moves.length, nodes);
      const deadline = ms ? performance.now() + ms : Infinity;
      const run = (i, batch, limit, low) => {
        const time = deadline - performance.now();
        if (limit < 1 || time <= 0) return { complete: false, nodes: 0 };
        const mb = Math.floor(hash / capacity) + Number(i < hash % capacity);
        const slot = (slots[i] ??= searcher(module, moduleUrl, position, mb));
        const hint = batch.includes(preferred) ? preferred : preferredBySlot[i];
        return slot.run([depth, batch, hint, limit, Number.isFinite(time) ? time : 0, low, beta]);
      };
      // Search the previous best first. Keep the other moves in stable groups
      // across depths so their workers can reuse their transposition tables.
      const leader = Math.max(0, moves.indexOf(preferred));
      let best = await run(leader % count, count === 1 ? moves : [moves[leader]], nodes, alpha);
      let visited = best.nodes,
        solved = best.solved;
      if (!best.complete) return best;
      if (count > 1 && best.score < beta) {
        const groups = Array.from({ length: count }, () => []);
        moves.forEach((move, i) => {
          if (i !== leader) groups[i % count].push(move);
        });
        const jobs = groups.map((batch, i) => ({ batch, i })).filter(job => job.batch.length);
        const left = nodes - visited,
          low = Math.max(alpha, best.score);
        const results = await Promise.all(
          jobs.map(({ batch, i }, j) =>
            run(i, batch, Math.floor(left / jobs.length) + Number(j < left % jobs.length), low),
          ),
        );
        visited += results.reduce((n, result) => n + result.nodes, 0);
        if (results.some(result => !result.complete)) return { complete: false, nodes: visited };
        solved &&= results.every(result => result.solved);
        results.forEach((result, j) => {
          preferredBySlot[jobs[j].i] = result.pv[0];
          if (result.score > best.score) best = result;
        });
      }
      // Only publish a PV that can be replayed with this branch's full
      // history, including terminal repetition and quiet-count rules.
      if (!core.validLine(best.pv)) throw Error('JungleFish returned an illegal variation');
      return { ...best, solved, nodes: visited };
    },
  };
}

let command, ready;
onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      const { createEngine, createUci } = await import(data.moduleUrl);
      const response = await fetch(data.wasmUrl);
      if (!response.ok) throw Error('JungleFish download failed (' + response.status + ')');
      const module = await WebAssembly.compile(await response.arrayBuffer());
      const engine = parallelEngine(await createEngine(module), module, data.moduleUrl);
      command = createUci(engine, line => postMessage({ type: 'line', line }), reportError);
      postMessage({ type: 'ready' });
    } else if (data.type === 'command') command(data.command);
    else if (data.type === 'searcher') {
      ready = import(data.moduleUrl).then(async ({ createEngine }) => {
        const core = await createEngine(data.module);
        core.setHash(data.mb);
        core.position(...data.position);
        return core;
      });
      await ready;
    } else if (data.type === 'position') (await ready).position(...data.position);
    else if (data.type === 'iteration') postMessage((await ready).iteration(...data.args));
  } catch (error) {
    reportError(error);
  }
};
