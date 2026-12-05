import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Supply an independently built v0.0.7 classical MistyJungle WASM with the benchmark adapter.
const args = process.argv.slice(2);
const ownSource =
  args[0] === '--engine'
    ? pathToFileURL(resolve(args.splice(0, 2)[1]))
    : new URL('../../public/junglefish/junglefish.wasm', import.meta.url);
const { createEngine, createUci, startFen } = await import(new URL('engine.js', ownSource));
const replay = args[0] === '--replay-losses' ? args.splice(0, 2)[1] : undefined;
const jungleOpponent = args[0] === '--jungle';
if (jungleOpponent) args.shift();
const [baseline, pairsArg = '24', oursArg = '15000', theirsArg = '30000', offsetArg = '0'] = args;
const own = await createEngine(readFileSync(ownSource));
const opponentBytes = readFileSync(baseline);
// Compare archived binaries through their own JS ABI.
const archive = jungleOpponent
  ? await import(new URL('engine.js', pathToFileURL(resolve(baseline))))
  : undefined;
const opponent = archive && (await archive.createEngine(opponentBytes));
const mist = jungleOpponent ? undefined : (await WebAssembly.instantiate(opponentBytes)).instance.exports;
const [pairs, ourBudget, theirBudget, offset] = [pairsArg, oursArg, theirsArg, offsetArg].map(Number);
let seed = 46271;
const random = n => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
};
const sq = i => String.fromCharCode(97 + (i % 7)) + (1 + Math.floor(i / 7));
const idx = s => (Number(s[1]) - 1) * 7 + s.charCodeAt(0) - 97;
const initial = startFen
  .split(' ')[0]
  .split('/')
  .reverse()
  .join('')
  .replace(/[1-7]/g, n => '.'.repeat(Number(n)))
  .split('');
const timers = [0, 0],
  counts = [0, 0],
  turns = [0, 0];
// Use the shipping UCI search policy for both JungleFish versions. Count
// every WASM call, including aborted iterations and aspiration re-searches.
function uciMove(engine, protocol, budget) {
  let nodes = 0,
    ms = 0,
    info;
  const measured = {
    ...engine,
    iteration(...args) {
      const start = performance.now();
      const result = engine.iteration(...args);
      ms += performance.now() - start;
      nodes += result.nodes;
      return result;
    },
  };
  return new Promise(resolve => {
    const command = protocol(measured, line => {
      if (replay && line.startsWith('info ')) info = line;
      if (line.startsWith('bestmove ')) resolve({ move: line.slice(9), nodes, ms, info });
    });
    command('go nodes ' + budget);
  });
}
async function game(opening, side, trace) {
  own.reset();
  own.position(startFen);
  opponent?.reset();
  opponent?.position(startFen);
  const board = initial.slice();
  let ply = 0,
    quiet = 0;
  const past = [];
  function fen() {
    const rows = [];
    for (let i = 0; i < 9; i++)
      rows.unshift(
        board
          .slice(i * 7, i * 7 + 7)
          .join('')
          .replace(/\.+/g, x => String(x.length)),
      );
    return rows.join('/') + ' ' + (ply % 2 ? 'b' : 'r') + ' ' + quiet + ' ' + (1 + (ply >> 1));
  }
  function play(m) {
    if (!own.play(m)) throw Error('Illegal opening or engine move ' + m);
    if (opponent && !opponent.play(m)) throw Error('JungleFish versions disagree on move ' + m);
    const a = idx(m.slice(0, 2)),
      b = idx(m.slice(2)),
      capture = board[b] !== '.';
    if (capture) past.length = 0;
    else past.push(fen());
    board[b] = board[a];
    board[a] = '.';
    quiet = capture ? 0 : quiet + 1;
    ply++;
  }
  for (const m of opening) play(m);
  for (;;) {
    const legal = own.legal();
    if (!legal.length) {
      const mover = 1 - (ply % 2);
      // Replay just the board without its draw clock/history. A decisive
      // terminal (including immobilization on ply 100) still has no moves.
      own.position(fen().split(' ')[0] + (ply % 2 ? ' b' : ' w') + ' jungle - 0 1');
      if (own.legal().length) return 'D';
      return mover === side ? 'W' : 'L';
    }
    let m,
      nodes = 0,
      info;
    const whose = ply % 2 === side ? 0 : 1;
    if (whose === 0 || opponent) {
      const result =
        whose === 0
          ? await uciMove(own, createUci, ourBudget)
          : await uciMove(opponent, archive.createUci, theirBudget);
      m = result.move;
      info = result.info;
      nodes = result.nodes;
      timers[whose] += result.ms;
    } else {
      const t = performance.now();
      const data = new TextEncoder().encode([fen(), ...past].join('\n'));
      new Uint8Array(mist.memory.buffer, mist.input(), data.length).set(data);
      const code = mist.search(data.length, theirBudget);
      nodes = new DataView(mist.memory.buffer).getUint32(mist.input(), true);
      m = sq(code >> 6) + sq(code & 63);
      timers[whose] += performance.now() - t;
    }
    counts[whose] += nodes;
    turns[whose]++;
    if (!legal.includes(m)) {
      console.error('rules disagreement', fen(), m);
      return 'X';
    }
    trace?.push({ fen: fen(), move: m, info });
    play(m);
  }
}
const total = { W: 0, D: 0, L: 0, X: 0 };
if (replay) {
  const records = readFileSync(replay, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map(line => JSON.parse(line));
  for (const { pair, opening, outcome } of records)
    for (const [side, result] of outcome.entries())
      if (result === 'L') {
        const trace = [];
        const replayed = await game(opening.split(' '), side, trace);
        console.log(JSON.stringify({ pair, side, opening, replayed, trace }));
      }
}
for (let pair = 0; !replay && pair < pairs + offset; pair++) {
  own.position(startFen);
  const opening = [];
  const letters = 'rcdwptle';
  const layout = initial.slice();
  const boardRole = m => layout[idx(m.slice(0, 2))].toLowerCase();
  for (let n = 0; n < 4 + (pair % 9); n++) {
    // Keep the original seeded corpus independent of engine move ordering.
    const direction = m => {
      const delta = idx(m.slice(2)) - idx(m.slice(0, 2));
      return delta <= -7 ? 0 : delta >= 7 ? 1 : delta < 0 ? 2 : 3;
    };
    const list = own
      .legal()
      .sort(
        (a, b) =>
          letters.indexOf(boardRole(a)) - letters.indexOf(boardRole(b)) || direction(a) - direction(b),
      );
    const m = list[random(list.length)];
    opening.push(m);
    layout[idx(m.slice(2))] = layout[idx(m.slice(0, 2))];
    layout[idx(m.slice(0, 2))] = '.';
    own.play(m);
  }
  if (pair < offset) continue;
  const outcome = [await game(opening, 0), await game(opening, 1)];
  outcome.forEach(x => total[x]++);
  console.log(
    JSON.stringify({
      pair,
      opening: opening.join(' '),
      outcome,
      total,
      ms: timers.map(Math.round),
      nodes: counts,
      turns,
    }),
  );
}
