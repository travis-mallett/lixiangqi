import { castlingSide, Chess, normalizeMove } from 'chessops/chess';
import { makeBoardFen, parseFen } from 'chessops/fen';
import { makeUci, opposite, parseUci, squareFile, squareRank } from 'chessops/util';
// Optional transfer test. Feed the Python ranker the same board facts using chessops.
// Run via research/transfer.py with two local byte ranges of the CC0 Lichess database.
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';

const value = { king: 0, pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9 };
const distance = (x, y) => Math.abs(squareFile(x) - squareFile(y)) + Math.abs(squareRank(x) - squareRank(y));

// Lichess uses independently decodable frames preceded by a small skippable frame.
// Drop any partial record across the boundary between development and evaluation.
function* records(path, continuation) {
  const buffer = readFileSync(path);
  let partial = '';
  let offset = 0;
  while (offset + 12 <= buffer.length) {
    if (buffer.readUInt32LE(offset) !== 0x184d2a50 || buffer.readUInt32LE(offset + 4) !== 4)
      throw new Error('Expected the framed Lichess .zst puzzle archive');
    const end = offset + 12 + buffer.readUInt32LE(offset + 8);
    if (end > buffer.length) break;
    const frame = zstdDecompressSync(buffer.subarray(offset + 12, end));
    const lines = (partial + frame.toString()).split('\n');
    partial = lines.pop();
    if (!offset && continuation) lines.shift();
    offset = end;
    for (const line of lines) {
      if (!line || line.startsWith('PuzzleId,')) continue;
      const [id, fen, sequence, rating, rd, , plays, , link] = line.split(',');
      if (Number(plays) < 1000 || Number(rd) > 80) continue;
      const position = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      const moves = sequence.split(' ').map(parseUci);
      const setup = moves.shift();
      if (!position.isLegal(setup)) throw new Error(id + ' has illegal setup');
      position.play(setup);
      const game = link.split('/game/').pop().split(/[/#]/)[0];
      yield { id, game, position, moves, rating: Number(rating), plays: Number(plays) };
    }
  }
  if (!offset) throw new Error('No complete data frames');
  console.error(offset + ' complete compressed bytes from ' + path);
}

function canonical(pos) {
  let board = makeBoardFen(pos.board).split('/');
  if (pos.turn === 'black')
    board = board
      .reverse()
      .map(row => row.replace(/[a-z]/gi, x => (x.toUpperCase() === x ? x.toLowerCase() : x.toUpperCase())));
  return [board.join('/'), board.map(row => [...row].reverse().join('')).join('/')].sort()[0];
}

function* legal(pos) {
  for (const [from, targets] of pos.allDests())
    for (const to of targets) {
      if (pos.board.pawn.has(from) && [0, 7].includes(squareRank(to))) {
        for (const promotion of ['queen', 'rook', 'knight', 'bishop']) yield { from, to, promotion };
      } else yield { from, to };
    }
}

function canTake(pos, target, ctx) {
  for (const from of pos.board[pos.turn]) if (pos.dests(from, ctx).has(target)) return true;
  return false;
}

function captured(pos, move) {
  if (pos.board.getColor(move.to) === opposite(pos.turn)) return value[pos.board.getRole(move.to)];
  return pos.epSquare === move.to && pos.board.pawn.has(move.from) ? 1 : 0;
}

function counterchecks(pos) {
  if (pos.isCheck()) return 0;
  const other = pos.clone();
  other.turn = opposite(pos.turn);
  other.epSquare = undefined;
  let count = 0;
  for (const move of legal(other)) {
    const child = other.clone();
    child.play(move);
    if (child.isCheck()) count++;
  }
  return count;
}

function decision(pos, moves, ply) {
  const king = pos.board.kingOf(opposite(pos.turn));
  const step = { checked: pos.isCheck(), choices: [], branches: [] };
  const key = makeUci(normalizeMove(pos, moves[ply]));
  for (const move of legal(pos)) {
    const code = makeUci(move);
    const after = pos.clone();
    after.play(move);
    const ctx = after.ctx();
    const check = ctx.checkers.nonEmpty();
    const hidden = ctx.checkers.size() > Number(ctx.checkers.has(move.to));
    step.choices.push([
      code,
      value[move.promotion || pos.board.getRole(move.from)],
      captured(pos, move),
      check,
      canTake(after, move.to, ctx),
      hidden,
      (squareRank(move.to) - squareRank(move.from)) * (pos.turn === 'white' ? 1 : -1),
      distance(move.from, king) - distance(move.to, king),
    ]);
    if (code !== key && !after.isCheckmate(ctx)) continue;

    const replies = [...legal(after)];
    let direct = 0;
    let elsewhere = 0;
    for (const reply of replies) {
      let gain = captured(after, reply);
      if (!gain) continue;
      const next = after.clone();
      next.play(reply);
      if (canTake(next, reply.to, next.ctx()))
        gain -= value[reply.promotion || after.board.getRole(reply.from)];
      if (reply.to === move.to) direct = Math.max(direct, gain);
      else elsewhere = Math.max(elsewhere, gain);
    }
    const defense = code === key ? moves[ply + 1] : undefined;
    const branch = {
      move: code,
      replies: replies.length,
      reply: defense ? makeUci(defense) : null,
      captured: defense ? captured(after, defense) : 0,
      direct,
      elsewhere,
      next: null,
    };
    if (defense) {
      after.play(defense);
      if (moves[ply + 2]) branch.next = decision(after, moves, ply + 2);
    }
    if (code === key) step.branches.unshift(branch);
    else step.branches.push(branch);
  }
  if (step.branches[0]?.move !== key) throw new Error('Unrecognized solution move ' + key);
  return step;
}

function comparable(position, moves) {
  const pos = position.clone();
  for (const move of moves) {
    if (!pos.isLegal(move)) throw new Error('Illegal chess solution');
    if (
      move.promotion ||
      castlingSide(pos, move) ||
      (pos.epSquare === move.to && pos.board.pawn.has(move.from))
    )
      return false;
    pos.play(move);
  }
  return !pos.isStalemate();
}

const games = new Set();
const boards = new Set();
for (const { game, position } of records(process.argv[2], false)) {
  games.add(game);
  boards.add(canonical(position));
}
console.error('Development games', games.size, 'canonical positions', boards.size);

let repeated = 0;
let special = 0;
let n = 0;
for (const { id, game, position, moves, rating, plays } of records(process.argv[3], true)) {
  const key = canonical(position);
  if (games.has(game) || boards.has(key)) {
    repeated++;
    continue;
  }
  games.add(game);
  boards.add(key);
  if (!comparable(position, moves)) {
    special++;
    continue;
  }
  const root = decision(position, moves, 0);
  const trace = { root, counterchecks: moves.length > 2 ? counterchecks(position) : 0 };
  // Labels travel separately and never enter the ranking function.
  const row = JSON.stringify({ id, rating, plays, trace });
  if (!process.stdout.write(row + '\n')) await once(process.stdout, 'drain');
  n++;
}
console.error({ repeated, special, n });
