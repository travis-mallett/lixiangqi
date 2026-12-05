export const startFen = 'l5t/1d3c1/r1p1w1e/7/7/7/E1W1P1R/1C3D1/T5L w jungle - 0 1';
const letters = 'rcdwptle';
const square = q => String.fromCharCode(97 + (q % 7)) + (1 + Math.floor(q / 7));
const notation = m => square(m >> 6) + square(m & 63);
function encode(s) {
  if (!/^[a-g][1-9][a-g][1-9]$/.test(s)) throw Error('Invalid Jungle move ' + s);
  const index = i => (s.charCodeAt(i + 1) - 49) * 7 + s.charCodeAt(i) - 97;
  return index(0) * 64 + index(2);
}

export async function createEngine(bytes) {
  const imports = { env: { now: () => performance.now() } };
  const instance =
    bytes instanceof WebAssembly.Module
      ? new WebAssembly.Instance(bytes, imports)
      : (await WebAssembly.instantiate(bytes, imports)).instance;
  const core = instance.exports;
  let input = new Int32Array(core.memory.buffer, core.input(), 256);
  let output = new Int32Array(core.memory.buffer, core.output(), 85);
  let hasHash = false;
  function setHash(mb) {
    if (!core.resizeHash(mb)) throw Error('Could not allocate JungleFish hash table');
    hasHash = true;
    input = new Int32Array(core.memory.buffer, core.input(), 256);
    output = new Int32Array(core.memory.buffer, core.output(), 85);
  }
  return {
    setHash,
    reset: () => core.reset(),
    position(fen, moves = []) {
      const [board, side, marker, dash, quiet, full] = fen.split(' ');
      const rows = board.split('/').reverse();
      if (
        rows.length !== 9 ||
        !['w', 'b'].includes(side) ||
        marker !== 'jungle' ||
        dash !== '-' ||
        !/^\d+$/.test(quiet) ||
        !/^[1-9]\d*$/.test(full)
      )
        throw Error('Invalid Jungle position');
      input.fill(0, 0, 63);
      rows.forEach((row, rank) => {
        let file = 0;
        for (const ch of row) {
          if (/[1-7]/.test(ch)) file += Number(ch);
          else {
            const role = letters.indexOf(ch.toLowerCase()) + 1;
            if (!role || file >= 7) throw Error('Invalid Jungle animal');
            input[rank * 7 + file++] = ch === ch.toLowerCase() ? -role : role;
          }
        }
        if (file !== 7) throw Error('Invalid Jungle rank');
      });
      if (!core.setup(side === 'w' ? 1 : -1, Number(quiet))) throw Error('Invalid Jungle setup');
      for (const move of moves) if (!core.play(encode(move))) throw Error('Illegal Jungle move ' + move);
    },
    play(move) {
      return !!core.play(encode(move));
    },
    validLine(moves) {
      if (moves.length > 80) return false;
      input.set(moves.map(encode));
      return !!core.validLine(moves.length);
    },
    legal() {
      const n = core.legal();
      return Array.from(input.subarray(0, n), notation);
    },
    iteration(depth, moves, preferred, nodes, ms, alpha = -31000, beta = 31000) {
      if (!hasHash) setHash(2);
      input.set(moves.map(encode));
      const complete = !!core.iteration(
        depth,
        Number.isFinite(nodes) ? nodes : 0,
        ms,
        moves.length,
        preferred ? encode(preferred) : 0,
        alpha,
        beta,
      );
      return {
        complete,
        solved: !!output[83],
        nodes: (output[0] >>> 0) + output[84] * 4294967296,
        score: output[1],
        pv: complete ? Array.from(output.subarray(3, 3 + output[2]), notation) : [],
      };
    },
  };
}

// Both entry points share the UCI limits, iterative deepening and PV ordering.
export function createUci(
  engine,
  send,
  onError = error => {
    throw error;
  },
) {
  let active,
    lines = 1;
  const discard = () => {
    active = undefined;
    engine.cancel?.();
  };
  function finish(job) {
    if (active !== job) return;
    discard();
    send('bestmove ' + (job.best || '(none)'));
  }
  async function search(job) {
    while (active === job && job.allowed.length) {
      const rank = job.lines.length;
      const choices = job.allowed.filter(m => !job.lines.includes(m));
      const previous = job.previous[rank];
      let window = job.depth >= 5 && previous ? 24 : 31000;
      let result;
      for (;;) {
        const left = job.nodes - job.visited,
          time = job.until - performance.now();
        if (left <= 0 || time <= 0) return finish(job);
        const alpha = Math.max(-31000, (previous?.score ?? 0) - window);
        const beta = Math.min(31000, (previous?.score ?? 0) + window);
        result = await engine.iteration(
          job.depth,
          choices,
          previous?.move,
          left,
          Number.isFinite(time) ? time : 0,
          alpha,
          beta,
        );
        if (active !== job) return;
        job.visited += result.nodes;
        if (!result.complete) return finish(job);
        if (result.score > alpha && result.score < beta) break;
        window = window >= 384 ? 62000 : window * 4;
      }
      const move = result.pv[0];
      job.lines.push(move);
      job.scores.push({ move, score: result.score });
      job.solved &&= result.solved;
      if (!rank) job.best = move;
      const mate = 30000 - Math.abs(result.score);
      const score =
        mate < 80 ? 'mate ' + Math.sign(result.score) * Math.ceil(mate / 2) : 'cp ' + result.score;
      const elapsed = Math.round(performance.now() - job.start);
      const nps = Math.round((job.visited * 1000) / Math.max(1, elapsed));
      send(
        [
          'info depth',
          job.depth,
          'multipv',
          rank + 1,
          'score',
          score,
          'nodes',
          job.visited,
          'nps',
          nps,
          'time',
          elapsed,
          'pv',
          ...result.pv,
        ].join(' '),
      );
      if (job.lines.length >= Math.min(lines, job.allowed.length)) {
        if (job.solved || job.depth >= job.maxDepth || (lines === 1 && mate < 80)) break;
        job.previous = job.scores;
        job.solved = true;
        job.lines = [];
        job.scores = [];
        job.depth++;
      }
      // The server searches synchronously in WASM. Yield for incoming commands.
      if (!engine.setThreads)
        await new Promise(resolve => (globalThis.setImmediate ?? setTimeout)(resolve, 0));
    }
    finish(job);
  }
  return command => {
    if (command === 'uci') {
      send('id name JungleFish');
      send('id author LiXiangQi');
      send('option name MultiPV type spin default 1 min 1 max 5');
      send('option name Hash type spin default 2 min 1 max 256');
      if (engine.setThreads) send('option name Threads type spin default 1 min 1 max 32');
      send('uciok');
    } else if (command === 'isready') send('readyok');
    else if (command === 'stop') {
      if (active) finish(active);
    } else if (command === 'quit') discard();
    else if (command === 'ucinewgame') {
      discard();
      engine.reset();
    } else if (command.startsWith('setoption name ')) {
      const option = /^setoption name (Threads|MultiPV|Hash) value (\d+)$/.exec(command);
      if (!option) return;
      const value = Math.max(1, Number(option[2]));
      if (option[1] === 'MultiPV') lines = Math.min(5, value);
      else if (option[1] === 'Threads') engine.setThreads?.(Math.min(32, value));
      else engine.setHash(Math.min(256, value));
    } else if (command.startsWith('position ')) {
      discard();
      const [position, sequence] = command.slice(9).split(' moves ');
      engine.position(
        position === 'startpos' ? startFen : position.replace(/^fen /, ''),
        sequence?.split(' '),
      );
    } else if (command.startsWith('go')) {
      discard();
      const words = command.trim().split(/\s+/);
      const value = (key, fallback) => {
        const i = words.indexOf(key);
        return i < 0 ? fallback : Math.max(1, Number(words[i + 1]) || fallback);
      };
      const i = words.indexOf('searchmoves'),
        allowed = engine.legal().filter(m => i < 0 || words.slice(i + 1).includes(m));
      const start = performance.now();
      const job = (active = {
        allowed,
        start,
        until: start + value('movetime', Infinity),
        maxDepth: Math.min(40, value('depth', 40)),
        nodes: value('nodes', Infinity),
        visited: 0,
        depth: 1,
        solved: true,
        lines: [],
        scores: [],
        previous: [],
        best: allowed[0],
      });
      search(job).catch(error => {
        if (active === job) {
          discard();
          onError(error);
        }
      });
    }
  };
}
