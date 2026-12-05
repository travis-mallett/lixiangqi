// The host compiles the module while the worker starts and supplies it on its first request.
export const workerProtocol = 2;

const symbols = 'KABRNCPkabrncp';
const square = s => String.fromCharCode(97 + (s % 4)) + (1 + Math.floor(s / 4));

// One entry per public level. Slips choose among all legal actions. Otherwise
// the score window controls which near-best decisions a learner can play.
const levels = [
  // nodes, depth, capture extensions, slip probability, score window
  [600, 1, 0, 0.96, 350],
  [800, 1, 0, 0.78, 260],
  [1100, 2, 1, 0.6, 195],
  [1450, 3, 2, 0.43, 145],
  [1900, 4, 3, 0.29, 100],
  [2450, 5, 4, 0.18, 68],
  [3000, 7, 5, 0.1, 40],
  [3700, 9, 5, 0.05, 22],
  [4600, 12, 6, 0.02, 9],
  [5000, 16, 6, 0, 0],
];
const analysisBudget = 27000;

function frame(fen) {
  const [placement, seat, variant, army, quiet, full, bag, extra] = fen.split(' ');
  if (
    extra !== undefined ||
    !bag ||
    variant !== 'banqi' ||
    !['w', 'b'].includes(seat) ||
    !['-', 'r', 'b'].includes(army) ||
    !/^\d+$/.test(quiet) ||
    Number(quiet) > 30 ||
    !/^[1-9]\d*$/.test(full) ||
    (army === '-' && (seat !== 'w' || quiet !== '0' || full !== '1'))
  )
    throw Error('Invalid public Banqi position');
  const rows = placement.split('/');
  if (rows.length !== 8) throw Error('Invalid board height');
  const data = new Int16Array(48);
  data.fill(14, 0, 32);
  rows.forEach((row, y) => {
    let file = 0;
    for (const c of row) {
      if (c >= '1' && c <= '4') file += Number(c);
      else {
        const code = c === '*' ? 15 : symbols.indexOf(c);
        if (code < 0 || file >= 4) throw Error('Invalid Banqi cell');
        data[(7 - y) * 4 + file++] = code;
      }
    }
    if (file !== 4) throw Error('Invalid board width');
  });
  if (bag !== '-')
    for (const c of bag) {
      const index = symbols.indexOf(c);
      if (index < 0 || bag.length > 32) throw Error('Invalid Banqi inventory');
      ++data[32 + index];
    }
  data[46] = army === '-' ? 2 : Number((army === 'r') !== (seat === 'w'));
  data[47] = Number(quiet);
  return data;
}

function random(seed) {
  return () => {
    seed = (seed + 0x9e3779b9) >>> 0;
    let n = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
    n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
    return ((n ^ (n >>> 15)) >>> 0) / 0x100000000;
  };
}

function loadHistory(engine, history) {
  const latest = frame(history.at(-1));
  const suffix = history.slice(-Math.min(31, latest[47] + 1));
  const input = new Int16Array(engine.memory.buffer, engine.input(), suffix.length * 48);
  suffix.forEach((fen, i) => input.set(i + 1 === suffix.length ? latest : frame(fen), i * 48));
  return suffix;
}

export function search(engine, history, level, seed = 0, multiPv = 1) {
  if (!history.length || !Number.isInteger(level) || level < 1 || level > levels.length)
    throw Error('Invalid BanqiFish search request');
  const suffix = loadHistory(engine, history);
  const [budget, depth, captures, slip, window] = levels[level - 1];
  const count = engine.analyse(suffix.length, budget, depth, captures, multiPv);
  if (count < 0) throw Error('Invalid public Banqi history');
  const records = new Int32Array(engine.memory.buffer, engine.lines(), count * 4);
  const lines = Array.from({ length: count }, (_, i) => ({
    move: square(records[4 * i]) + square(records[4 * i + 1]),
    score: engine.scoreCp(records[4 * i + 2]),
    depth: records[4 * i + 3],
  }));
  let move = lines[0]?.move;
  if (move && level < 10) {
    const rng = random(seed);
    const pool =
      rng() < slip
        ? lines
        : lines.filter(line => line.depth === lines[0].depth && line.score >= lines[0].score - window);
    move = pool[Math.floor(rng() * pool.length)].move;
  }
  return { move, lines, nodes: engine.nodes() };
}

function prepare(engine, history) {
  const count = engine.prepareRoot(loadHistory(engine, history).length);
  if (count < 0) throw Error('Invalid public Banqi history');
  const records = new Int32Array(engine.memory.buffer, engine.lines(), count * 4);
  const roots = Array.from({ length: count }, (_, i) => square(records[4 * i]) + square(records[4 * i + 1]));
  const indices = new Map(roots.map((move, i) => [move, i]));
  return {
    roots,
    solved: Boolean(count && engine.rootSolved()),
    opening(multiPv, allowed) {
      const depth = count && engine.openingLines();
      if (!depth) return;
      const lines = Array.from({ length: count }, (_, i) => ({
        move: square(records[4 * i]) + square(records[4 * i + 1]),
        score: engine.scoreCp(records[4 * i + 2]),
        depth,
      }))
        .filter(line => !allowed || allowed.has(line.move))
        .slice(0, multiPv);
      return { lines, nodes: engine.nodes(), depth };
    },
    run({ moves, depth, limit, staticPass }) {
      new Int32Array(engine.memory.buffer, engine.rootInput(), moves.length).set(
        moves.map(m => indices.get(m)),
      );
      const n = engine.searchGroup(moves.length, depth, limit, staticPass ? 0 : levels[9][2]);
      if (n < 0) throw Error('Invalid Banqi root group');
      return {
        complete: n === moves.length,
        solved: Boolean(engine.rootSolved()),
        nodes: engine.nodes(),
        lines: Array.from({ length: n }, (_, i) => ({
          move: square(records[i * 4]) + square(records[i * 4 + 1]),
          score: engine.scoreCp(records[i * 4 + 2]),
          depth,
        })),
      };
    },
    close() {},
  };
}

if (typeof self !== 'undefined' && typeof document === 'undefined') {
  let module, bot, child;
  self.onmessage = async ({ data }) => {
    try {
      if (data.init) {
        child = prepare(new WebAssembly.Instance(data.init.module).exports, data.init.history);
        return;
      }
      if (data.step) {
        self.postMessage(child.run(data.step));
        return;
      }
      module ??= data.module;
      if (!module) throw Error('Missing BanqiFish module');
      if (!data.poolUrl) {
        bot ??= new WebAssembly.Instance(module).exports;
        self.postMessage(search(bot, data.history, data.level, data.seed, data.multiPv));
        return;
      }
      const local = prepare(new WebAssembly.Instance(module).exports, data.history);
      const allowed = data.rootMoves && new Set(data.rootMoves);
      const roots = allowed ? local.roots.filter(move => allowed.has(move)) : local.roots;
      if (!roots.length) {
        self.postMessage({ lines: [], nodes: 0, depth: 0 });
        return;
      }
      const book = local.opening(data.multiPv, allowed);
      if (book) {
        self.postMessage({ progress: book });
        self.postMessage(book);
        return;
      }
      const { searchRoots, workerLane } = await import(data.poolUrl);
      const limit = analysisBudget,
        depth = levels[9][1];
      const result = await searchRoots({
        roots,
        threads: local.solved ? 1 : data.threads,
        nodes: limit,
        depth,
        multiPv: data.multiPv,
        stages: Array.from({ length: depth + 1 }, (_, i) => i),
        lane: (_, count) =>
          count === 1 ? local : workerLane(import.meta.url, { module, history: data.history }),
        compare: (a, b) => b.score - a.score || roots.indexOf(a.move) - roots.indexOf(b.move),
        selectRoots: (stage, lines, active) => {
          if (stage !== 1) return active;
          let flips = 0;
          return lines
            .filter(l => l.move.slice(0, 2) !== l.move.slice(2) || ++flips <= Math.max(4, data.multiPv))
            .map(l => l.move);
        },
        emit: r => self.postMessage({ progress: r }),
      });
      self.postMessage(result);
    } catch (error) {
      self.postMessage({ error: String(error) });
    }
  };
}
