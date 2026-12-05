// After the first reveal the other seat must flip. Exhaust all 31 replies,
// every remaining identity, then every legal response (including all flips).
// Use the normal capture search at the leaves. No shuffled deal is involved.
export function makeOpening(engine) {
  const stock = [1, 2, 2, 2, 2, 2, 5],
    reply = [],
    first = [];
  const frame = new Int16Array(engine.memory.buffer, engine.input(), 48);
  const index = new Int32Array(engine.memory.buffer, engine.rootInput(), 1);
  const lines = new Int32Array(engine.memory.buffer, engine.lines(), 96 * 4);
  for (let region = 0; region < 8; ++region) {
    const sq = 4 * (region >> 1) + (region % 2);
    let expected = 0;
    for (let rank = 0; rank < 7; ++rank) {
      frame.fill(15, 0, 32);
      frame[sq] = rank;
      frame.set([...stock, ...stock, 1, 0], 32);
      --frame[32 + rank];
      const n = engine.prepareRoot(1);
      if (n !== 31) throw Error('Expected 31 public replies');
      const scores = Array(32).fill(0);
      let best = -Infinity;
      for (let i = 0; i < n; ++i) {
        index[0] = i;
        if (engine.searchGroup(1, 2, 1000000, 6) !== 1) throw Error('Unfinished public opening tree');
        scores[lines[1]] = lines[2];
        best = Math.max(best, lines[2]);
      }
      reply.push(...scores);
      expected -= stock[rank] * best;
    }
    first.push(Math.trunc(expected / 16));
  }
  return (
    'constexpr int16_t firstFlip[] = {' + first + '};\nconstexpr int16_t replyFlip[] = {' + reply + '};\n'
  );
}
