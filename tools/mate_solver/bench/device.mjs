// SPDX-License-Identifier: GPL-3.0-or-later
// Run with integration_test/puzzle_benchmark_test.dart in the adult app.
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    android: { type: 'string' },
    corpus: { type: 'string' },
    warm: { type: 'string' },
    output: { type: 'string' },
    port: { type: 'string', default: '19423' },
  },
});
const { android, corpus, warm, output, port } = values;
if (!/^emulator-\d+$/.test(android) || !corpus || !warm || !output || !/^\d+$/.test(port))
  throw Error('Provide --android emulator-N, --corpus, --warm and a new --output file');
const cases = JSON.parse(readFileSync(corpus, 'utf8'));
const first = JSON.parse(readFileSync(warm, 'utf8'))[0];
if (!cases.length || !first || cases.some(c => c.game === first.game))
  throw Error('Use an unrelated development game for the warm-up');
const ui = m => m.replace(/\d/g, r => String(Number(r) + 1));
const adb = (...args) => execFileSync('adb', ['-s', android, ...args], { windowsHide: true });
const server = createServer();

let mapped = false,
  socket;
try {
  writeFileSync(output, '', { flag: 'wx' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const connection = once(server, 'connection', { signal: AbortSignal.timeout(30 * 60 * 1000) });
  adb('reverse', '--no-rebind', 'tcp:' + port, 'tcp:' + server.address().port);
  mapped = true;
  console.log('Ready for', android, '--dart-define=MATE_BENCH_PORT=' + port);
  [socket] = await connection;
  server.close();
  socket.setTimeout(120000, () => socket.destroy(new Error('App stalled')));
  const replies = createInterface({ input: socket })[Symbol.asyncIterator]();
  let n = 0,
    wins = 0;
  for (const c of [first, ...cases]) {
    const { id, fen, moves, legal, remaining } = c;
    socket.write(JSON.stringify({ id, fen, moves, legal, remaining }) + '\n');
    const { done, value } = await replies.next();
    if (done) throw Error('App disconnected at ' + id);
    const r = JSON.parse(value);
    if (
      r.id !== id ||
      !Number.isFinite(r.ms) ||
      r.ms < 0 ||
      r.budget !== 4000 ||
      !r.best ||
      !legal.includes(ui(r.best)) ||
      r.pv?.[0] !== r.best ||
      (r.noMate !== undefined && (r.noMate !== remaining || r.pv.length !== 1))
    )
      throw Error('Invalid app response at ' + id);
    if (c === first) continue;
    const ok = r.mate < 0 && -r.mate <= remaining && r.pv.length % 2 === 0 && r.pv.length <= remaining * 2;
    const row = { ...r, run: 1, android, mode: 'flutter', history: 'reuse', group: c.group, ok };
    appendFileSync(output, JSON.stringify(row) + '\n');
    if (ok) wins++;
    if (++n % 100 === 0) console.log(n, wins);
  }
  socket.end('end\n');
  await once(socket, 'finish');
  console.log('Finished', n, 'wins', wins);
} finally {
  socket?.destroy();
  if (server.listening) server.close();
  if (mapped) adb('reverse', '--remove', 'tcp:' + port);
}
