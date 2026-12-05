// LiXiangQi's TK1 rules own legality; KingdomFish supplies three-player utilities.
async function kernel(init) {
  const { default: create } = await import(init.engineUrl);
  const engine = await create({
    instantiateWasm(imports, receive) {
      const instance = new WebAssembly.Instance(init.module, imports);
      receive(instance, init.module);
      return instance.exports;
    },
  });
  function command(text) {
    engine.ccall('kf_command', null, ['string'], [text]);
  }
  function drain(callback) {
    for (;;) {
      const line = engine.ccall('kf_output', 'string', [], []);
      if (!line) break;
      engine._kf_pop();
      if (line.startsWith('info string error')) throw Error(line);
      callback?.(line);
    }
  }
  command('setoption name Hash value 4');
  command('setoption name UCI_AnalyseMode value true');
  command('setoption name MultiPV value ' + init.multiPv);
  command('position tk1 ' + init.position);
  drain();
  return ({ moves, depth, limit, ms }) => {
    const lines = new Map();
    let bestMove,
      nodes = 0,
      completed = 0;
    function parse(line) {
      if (line.startsWith('bestmove ')) bestMove = line.slice(9);
      else if (line.startsWith('info string kf v1 multipv ')) {
        const words = line.split(' '),
          entry = lines.get(Number(words[5]));
        if (entry) {
          entry.utility = words.slice(9, 12).map(Number);
          entry.exact = words.at(-3) === 'exact' && words.at(-1) === 'false';
        }
      } else if (/^info (depth|seldepth) /.test(line)) {
        const words = line.split(' ');
        const val = key => Number(words[words.indexOf(key) + 1]);
        completed = words.includes('depth') ? val('depth') : 0;
        nodes = val('nodes');
        const rank = val('multipv');
        if (rank === 1) lines.clear();
        lines.set(rank, { pvMoves: words.slice(words.indexOf('pv') + 1) });
      }
    }
    command(
      'go depth ' +
        depth +
        ' nodes ' +
        limit +
        (Number.isFinite(ms) ? ' movetime ' + Math.max(1, Math.floor(ms)) : '') +
        ' searchmoves ' +
        moves.join(' '),
    );
    drain(parse);
    while (engine._kf_active()) {
      engine._kf_tick();
      drain(parse);
    }
    const ranked = [...lines.values()].filter(
      line => line.utility && line.pvMoves.length && line.exact && line.utility.some(value => value > 0),
    );
    return { bestMove, nodes, complete: completed >= depth && ranked.length > 0, lines: ranked };
  };
}

let work;
self.onmessage = async ({ data }) => {
  try {
    if (data.init) {
      work = kernel(data.init);
      await work;
      return;
    }
    if (data.step) {
      self.postMessage((await work)(data.step));
      return;
    }
    const { ThreeKingdoms: rules } = await import(data.moduleUrl);
    const state = rules.inspect(data.position),
      roots = state.moves;
    const response = await fetch(data.wasmUrl);
    if (!response.ok) throw Error('KingdomFish download failed');
    const module = await WebAssembly.compile(await response.arrayBuffer());
    const init = { position: data.position, multiPv: data.multiPv, engineUrl: data.engineUrl, module };
    if (data.play) {
      const search = await kernel(init);
      const { bestMove } = search({
        moves: roots,
        depth: data.depth,
        limit: data.nodes,
        ms: data.until - Date.now(),
      });
      // A budget-limited bestmove can be legal before a scored PV exists.
      if (!roots.includes(bestMove)) throw Error('KingdomFish returned no legal bestmove');
      self.postMessage({ result: bestMove, final: true });
      return;
    }
    const { searchRoots, workerLane } = await import(data.poolUrl);
    const actor = ['black', 'green', 'red'].indexOf(state.turn);
    const validate = result => {
      const lines = result.lines.map(({ utility, pvMoves }) => {
        let position = data.position;
        for (const move of pvMoves) position = rules.play(position, move);
        return { pvMoves, utility };
      });
      return { ...result, lines };
    };
    const result = await searchRoots({
      roots,
      depth: data.depth,
      nodes: data.nodes,
      multiPv: data.multiPv,
      threads: data.threads,
      until: data.until,
      lane: (_, count) => {
        if (count > 1) return workerLane(import.meta.url, init);
        const runner = kernel(init);
        return { run: async step => (await runner)(step), close() {} };
      },
      compare: (a, b) =>
        b.utility[actor] - a.utility[actor] || roots.indexOf(a.pvMoves[0]) - roots.indexOf(b.pvMoves[0]),
      emit: result => self.postMessage({ result: validate(result), final: false }),
    });
    self.postMessage({ result: validate(result), final: true });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
