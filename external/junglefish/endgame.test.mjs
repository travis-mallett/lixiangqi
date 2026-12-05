import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createEngine } from '../../public/junglefish/engine.js';

// Independent forward minimax oracle. Each pass proves one additional ply.
// Comparing every legal pair catches reversed edges and incorrect conversion
// of rank, trap, swimming or jump exceptions in the retrograde solver.
test('every two-animal position agrees with forward minimax', async () => {
  const e = await createEngine(
    readFileSync(
      process.env.JUNGLEFISH_TEST_WASM || new URL('../../public/junglefish/junglefish.wasm', import.meta.url),
    ),
  );
  const roles = 'rcdwptle',
    size = 63 * 63 * 2;
  const pond = q => q >= 21 && q < 42 && [1, 2, 4, 5].includes(q % 7);
  const trap = (q, den) => Math.abs((q % 7) - (den % 7)) + Math.abs(((q / 7) | 0) - ((den / 7) | 0)) === 1;
  const square = q => String.fromCharCode(97 + (q % 7)) + (1 + ((q / 7) | 0));
  let checked = 0;
  for (let r = 0; r < 8; r++)
    for (let b = 0; b < 8; b++) {
      const states = [],
        scores = new Int16Array(size),
        edges = new Int16Array(size * 4).fill(-1);
      for (let red = 0; red < 63; red++)
        for (let black = 0; black < 63; black++) {
          if (
            red === black ||
            [3, 59].includes(red) ||
            [3, 59].includes(black) ||
            (r && pond(red)) ||
            (b && pond(black))
          )
            continue;
          const board = Array(63).fill('.');
          board[red] = roles[r].toUpperCase();
          board[black] = roles[b];
          const rows = [];
          for (let i = 0; i < 63; i += 7)
            rows.unshift(
              board
                .slice(i, i + 7)
                .join('')
                .replace(/\.+/g, s => s.length),
            );
          const placement = rows.join('/');
          for (let side = 0; side < 2; side++) {
            const from = side ? black : red,
              foe = side ? red : black,
              a = side ? b : r,
              v = side ? r : b;
            const goal = side ? 3 : 59,
              home = 62 - goal,
              id = side * 3969 + red * 63 + black;
            const legal = [];
            for (const [dx, dy] of [
              [0, 1],
              [0, -1],
              [1, 0],
              [-1, 0],
            ]) {
              let x = (from % 7) + dx,
                y = ((from / 7) | 0) + dy,
                to = y * 7 + x;
              if (x < 0 || x > 6 || y < 0 || y > 8) continue;
              if (a !== 0 && pond(to)) {
                if (a !== 5 && a !== 6) continue;
                while (pond(to) && to !== foe) {
                  x += dx;
                  y += dy;
                  to = y * 7 + x;
                }
                if (pond(to)) continue;
              }
              if (to === home) continue;
              if (
                to === foe &&
                (pond(from) !== pond(to) ||
                  (!trap(to, home) &&
                    (trap(from, goal) || (a === 7 && v === 0) || (a < v && !(a === 0 && v === 7)))))
              )
                continue;
              if (to === goal || to === foe) scores[id] = 2;
              else
                edges[id * 4 + legal.length] =
                  (1 - side) * 3969 + (side ? red : to) * 63 + (side ? to : black);
              legal.push(square(from) + square(to));
            }
            if (!legal.length) scores[id] = -1;
            states.push([id, placement + ' ' + (side ? 'b' : 'w') + ' jungle - 0 1', legal]);
          }
        }
      for (let horizon = 2; ; horizon++) {
        let changes = 0;
        for (const [id] of states) {
          if (scores[id]) continue;
          let longest = 0,
            canDraw = false;
          for (let i = id * 4; i < id * 4 + 4 && edges[i] >= 0; i++) {
            const child = scores[edges[i]];
            if (child < 0 && -child <= horizon) {
              scores[id] = 1 - child;
              break;
            }
            if (child <= 0 || child > horizon) canDraw = true;
            longest = Math.max(longest, child);
          }
          if (!scores[id] && !canDraw) scores[id] = -1 - longest;
          if (scores[id]) changes++;
        }
        if (!changes) break;
      }
      for (const [id, fen, moves] of states) {
        e.position(fen);
        assert.deepEqual(e.legal().sort(), moves.sort(), fen);
        if (moves.length) {
          const result = e.iteration(1, moves, null, 0, 0);
          const expected = scores[id];
          assert.equal(result.score, expected ? Math.sign(expected) * (30001 - Math.abs(expected)) : 0, fen);
          assert(result.solved, fen);
        }
        checked++;
      }
    }
  assert(checked > 300000);
  console.log('Verified ' + checked + ' legal positions across all 64 material pairs');
});
