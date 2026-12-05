import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

import { createEngine, startFen } from '../../../public/junglefish/engine.js';

const wasm = readFileSync(new URL('../../../public/junglefish/junglefish.wasm', import.meta.url));
const engine = await createEngine(wasm);
const branch = await createEngine(wasm);
const square = s => (Number(s[1]) - 1) * 7 + s.charCodeAt(0) - 97;
const initial = startFen
  .split(' ')[0]
  .split('/')
  .reverse()
  .join('')
  .replace(/\d/g, c => '.'.repeat(Number(c)));
const den = ply => (ply % 2 === 0 ? 'd9' : 'd1');
const sgfSquare = s => s[0] + (9 - (s.charCodeAt(1) - 97));

class Game {
  constructor() {
    this.board = [...initial];
    this.moves = [];
    this.quiet = 0;
    this.lastCapture = null;
    engine.position(startFen);
  }
  fen(quiet = this.quiet) {
    const ranks = this.board
      .join('')
      .match(/.{7}/g)
      .reverse()
      .map(r => r.replace(/\.+/g, s => s.length));
    return (
      ranks.join('/') +
      ' ' +
      (this.moves.length % 2 ? 'b' : 'w') +
      ' jungle - ' +
      quiet +
      ' ' +
      (1 + Math.floor(this.moves.length / 2))
    );
  }
  play(m) {
    assert(engine.play(m), 'Illegal move ' + m + ' after ' + this.moves.join(' '));
    const f = square(m.slice(0, 2)),
      t = square(m.slice(2));
    this.lastCapture = this.board[t] === '.' ? null : m.slice(2);
    this.quiet = this.lastCapture ? 0 : this.quiet + 1;
    this.board[t] = this.board[f];
    this.board[f] = '.';
    this.moves.push(m);
  }
  outcome() {
    if (engine.legal().length) return null;
    branch.position(this.fen(0));
    if (!branch.legal().length)
      return {
        winner: this.moves.length % 2 ? 'red' : 'black',
        reason: this.board[square(den(this.moves.length - 1))] !== '.' ? 'den' : 'elimination/immobilization',
      };
    return { winner: 'draw', reason: this.quiet >= 100 ? 'quiet limit' : 'threefold' };
  }
  // All legal replies are checked with the original history, including draw precedence.
  certificate(kind, legal) {
    const landing = den(this.moves.length + 1);
    for (const m of legal) {
      branch.position(startFen, this.moves);
      assert(branch.play(m));
      const replies = branch.legal();
      if (kind === 'denLoss' && !replies.some(r => r.slice(2) === landing)) return false;
      if (kind === 'quietDraw') {
        if (
          this.quiet !== 99 ||
          replies.length ||
          this.board[square(m.slice(2))] !== '.' ||
          m.slice(2) === den(this.moves.length)
        )
          return false;
        branch.position(this.fen(0), [m]);
        if (!branch.legal().length) return false;
      }
    }
    return legal.length > 0;
  }
}

if (process.argv[2] === 'collect') {
  const bytes = readFileSync(process.argv[3]);
  const cases = [],
    seen = new Set(),
    counts = {};
  for (const record of bytes.toString().trim().split(/\r?\n/)) {
    const id = record.match(/gameHash=([A-F0-9]+)/)[1];
    const bucket = parseInt(id.slice(0, 4), 16) % 4;
    const split = ['train', 'train', 'dev', 'test'][bucket];
    const cap = split === 'train' ? 32 : 16;
    const game = new Game(),
      used = new Set();
    const tokens = [...record.matchAll(/;[BW]\[([a-g][a-i])\]/g)].map(m => sgfSquare(m[1]));
    const controlPly = 7 + (parseInt(id.slice(4, 8), 16) % 54);
    for (let i = 0; i < tokens.length; i += 2) {
      const ply = i / 2;
      const legal = engine.legal();
      assert(legal.length);
      const mine = ply % 2 ? ['c9', 'e9', 'd8'] : ['c1', 'e1', 'd2'];
      const invader = mine.some(s => {
        const p = game.board[square(s)];
        return p !== '.' && (p === p.toUpperCase()) === Boolean(ply % 2);
      });
      const conditions = {
        control: ply === controlPly,
        trade: !!game.lastCapture && legal.some(m => m.slice(2) === game.lastCapture),
        river:
          ply >= 10 &&
          legal.some(
            m =>
              Math.abs(square(m.slice(2)) - square(m.slice(0, 2))) > 7 ||
              Math.abs(m.charCodeAt(2) - m.charCodeAt(0)) > 1,
          ),
        quietDraw: game.quiet === 99,
        denLoss: invader,
      };
      for (const [kind, hit] of Object.entries(conditions)) {
        const key = split + '/' + kind,
          fen = game.fen();
        if (!hit || used.has(kind) || seen.has(fen) || (counts[key] || 0) >= cap) continue;
        if ((kind === 'denLoss' || kind === 'quietDraw') && !game.certificate(kind, legal)) continue;
        cases.push({ id, split, kind, fen, moves: game.moves.join(' ') });
        used.add(kind);
        seen.add(fen);
        counts[key] = (counts[key] || 0) + 1;
      }
      game.play(tokens[i] + tokens[i + 1]);
    }
    if (Object.values(counts).reduce((a, b) => a + b, 0) === 320) break;
  }
  writeFileSync(
    process.argv[4],
    JSON.stringify({ sourceSha256: createHash('sha256').update(bytes).digest('hex'), cases }, null, 2) + '\n',
  );
  console.log(counts);
} else if (process.argv[2] === 'audit') {
  for (const row of JSON.parse(readFileSync(process.argv[3], 'utf8')).cases) {
    const g = new Game();
    for (const m of row.moves.split(' ')) g.play(m);
    assert.equal(g.fen(), row.fen);
    if (['denLoss', 'quietDraw'].includes(row.kind)) assert(g.certificate(row.kind, engine.legal()));
  }
  console.log('All positions replayed and all tactical certificates verified.');
} else {
  let game = new Game();
  for await (const line of createInterface({ input: process.stdin })) {
    if (line === 'reset') game = new Game();
    else game.play(line);
    console.log(JSON.stringify({ legal: engine.legal(), outcome: game.outcome(), fen: game.fen() }));
  }
}
