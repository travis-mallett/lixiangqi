import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import createEngine from '../../public/three-kingdoms-engine/kingdomfish.js';
import { ThreeKingdoms as rules } from '../../public/three-kingdoms-engine/main.js';
import incidentMoves from './fixtures/0g30k6YQ.json' with { type: 'json' };

// Compare the independently compiled rules implementations through full games,
// including the invisible TK1 history that determines later adjudications.
const wasm = await WebAssembly.compile(
  await readFile(new URL('../../public/three-kingdoms-engine/kingdomfish.wasm', import.meta.url)),
);
const engine = await createEngine({
  instantiateWasm(imports, receive) {
    const instance = new WebAssembly.Instance(wasm, imports);
    receive(instance, wasm);
    return instance.exports;
  },
});
function command(text) {
  engine.ccall('kf_command', null, ['string'], [text]);
  let output;
  for (;;) {
    const line = engine.ccall('kf_output', 'string', [], []);
    if (!line) return output;
    engine._kf_pop();
    assert(!line.startsWith('info string error'), line);
    output = line;
  }
}
let seed = 23030;
function index(length) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return Math.floor((seed * length) / 2 ** 32);
}
const incident = incidentMoves.reduce((p, move) => rules.play(p, move), rules.initial());
const colors = ['black', 'green', 'red'];
const counts = { positions: 0, checkedTurns: 0, noSafeEscape: 0, duelTurns: 0 };
for (let game = 0; game < 14; game++) {
  let position = game % 2 ? incident : rules.initial();
  command('position tk1 ' + position);
  for (let ply = 0; ; ply++) {
    const context = `game ${game}, ply ${ply}`;
    assert(ply <= 1500, context);
    assert.equal(command('state'), 'info string state ' + position, context);
    const state = rules.inspect(position);
    const legal = command('legal').split(' ').slice(3);
    assert.deepEqual(legal.sort(), state.moves.toSorted(), context);
    if (state.ending) break;
    assert(state.moves.length, context);
    counts.positions++;
    if (state.checked.includes(state.turn)) counts.checkedTurns++;
    if (state.noSafeEscape) counts.noSafeEscape++;
    if (state.active.length === 2) counts.duelTurns++;
    let actor = state.turn;
    let action = state.moves[index(state.moves.length)];
    if (game % 3 === 1 && ply === 20) {
      action = 'resign';
      actor = state.active[index(state.active.length)];
    } else if (game % 3 === 2 && ply === 18) action = 'timeout';
    command(`event ${colors.indexOf(actor)} ${action}`);
    position = rules.event(position, actor, action);
  }
}
console.log(counts);
