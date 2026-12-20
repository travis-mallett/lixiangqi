// SPDX-License-Identifier: GPL-3.0-or-later
// Playback timing with the real browser evaluator and a local rules referee.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

import { build } from '../../../ui/.build/node_modules/esbuild/lib/main.js';

export async function application(assets) {
  const bundle = await build({
    stdin: {
      contents: [
        "export {default as Engine, puzzleEngineThreads} from './ui/puzzle/src/xiangqiPuzzleEngine';",
        "export {PikafishProtocol} from './ui/lib/src/ceval/engines/pikafishProtocol';",
        "export {evaluateAlternative} from './ui/puzzle/src/alternative';",
        "export {requestXiangqi} from './ui/lib/src/game/xiangqiApi';",
        "export {defenderDelay, puzzleMateDeadlineMs, puzzleReplyMs} from './ui/puzzle/src/solutions';",
      ].join('\n'),
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'esm',
    conditions: ['source'],
    alias: { lib: resolve('ui/lib/src'), xiangqi: resolve('ui/lib/src/game/xiangqiApi.ts') },
    write: false,
  });
  assets.set('/player.js', ['text/javascript', bundle.outputFiles[0].contents]);
  return localRules();
}

export function localRules() {
  const classpath = process.env.XIANGQI_CP;
  if (!classpath) throw Error('Set XIANGQI_CP to the Xiangqi test classpath');
  const file = fileURLToPath(new URL('../verify/PlaybackVerifier.java', import.meta.url));
  const referee = spawn(
    process.env.JAVA || 'java',
    ['-XX:ActiveProcessorCount=2', '-cp', classpath, file, '--serve'],
    {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  );
  const closed = once(referee, 'exit');
  const lines = createInterface({ input: referee.stdout })[Symbol.asyncIterator]();
  let pending,
    calls = 0;
  async function replay(fields) {
    if (fields.some(f => /[\r\n\t]/.test(f))) throw Error('Invalid replay fields');
    referee.stdin.write(fields.join('\t') + '\n');
    const answer = await lines.next();
    if (answer.done) throw Error('Local referee stopped');
    return JSON.parse(answer.value);
  }
  return {
    replay,
    async position(fen, moves, legal) {
      const prefix = moves.map(m => m.replace(/\d/g, rank => String(Number(rank) + 1))).join(' ');
      // Start the JVM once, outside the timed player path. Each actual move
      // still has to make the round trip and run through the referee.
      if (!pending) await replay([fen, prefix]);
      pending = { fen, prefix, legal, played: false };
      calls = 0;
    },
    async variation(request, response) {
      try {
        if (request.method !== 'POST' || request.headers.origin !== 'http://' + request.headers.host)
          return response.writeHead(403).end();
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 16000) throw Error('Oversize variation');
        }
        const { ruleset, initialFen, moves, move, variation } = JSON.parse(body);
        if (!pending || ruleset !== 'unrestricted-v1' || initialFen !== pending.fen)
          throw Error('Unexpected puzzle request');
        if (request.url === '/api/analysis/move') {
          if (pending.played || [...moves, move].join(' ') !== pending.prefix)
            throw Error('Unexpected player move');
          pending.played = true;
          const state = await replay([initialFen, pending.prefix]);
          if (pending.legal && [...pending.legal].sort().join() !== [...state.legalMoves].sort().join())
            throw Error('Legal moves differ from the corpus');
          return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(state));
        }
        if (!pending.played || moves.join(' ') !== pending.prefix || !variation.length || ++calls !== 1)
          throw Error('Unexpected variation request');
        const result = await replay([initialFen, pending.prefix, variation.join(' ')]);
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
      } catch (error) {
        console.error(error);
        response.writeHead(400).end();
      }
    },
    get calls() {
      return calls;
    },
    async close() {
      referee.stdin.end();
      const [code] = await closed;
      if (code !== 0) throw Error('Local referee failed');
    },
  };
}

// Evaluated in the browser. Only engine preparation and fixture transfer
// precede the clock. Include both referee calls, all validation and grading.
export async function preparePlayer({ remaining, paced }) {
  globalThis.site = { asset: { url: path => location.origin + '/' + path } };
  const {
    Engine,
    PikafishProtocol,
    puzzleEngineThreads,
    evaluateAlternative,
    requestXiangqi,
    defenderDelay,
    puzzleReplyMs,
    puzzleMateDeadlineMs,
  } = await import('/player.js');
  if (puzzleReplyMs !== 1000 || puzzleMateDeadlineMs !== 2000) throw Error('Unexpected puzzle timing');
  // Observe the production protocol without replacing the search, timers or rules.
  // A worker resize queued before "go" may be outside the native engine clock.
  const { connected, received } = PikafishProtocol.prototype;
  let threads = 1,
    timing;
  PikafishProtocol.prototype.connected = function (send) {
    return connected.call(this, command => {
      const option = command.match(/^setoption name Threads value (\d+)$/);
      if (option) threads = Number(option[1]);
      if (timing && command.startsWith('go ')) {
        timing.dispatchMs = performance.now() - timing.start;
        timing.movetime = Number(command.match(/\bmovetime (\d+)/)?.[1]);
      }
      send(command);
    });
  };
  PikafishProtocol.prototype.received = function (command) {
    if (timing && command.startsWith('bestmove ')) timing.bestmoveMs = performance.now() - timing.start;
    return received.call(this, command);
  };
  const engine = new Engine();
  await engine.prepare(remaining);
  window.closePlayer = () => engine.destroy();
  window.playback = async ({ fen, moves, left, played = moves.length / 2 }) => {
    const history = {
      initialFen: fen,
      moves: moves.map(m => m.replace(/\d/g, n => String(Number(n) + 1))),
      ruleset: 'unrestricted-v1',
    };
    const begin = performance.now();
    timing = { start: begin, previousThreads: threads };
    const state = await requestXiangqi('/api/analysis/move', {
      ...history,
      moves: history.moves.slice(0, -1),
      move: history.moves.at(-1),
    });
    const inputMs = performance.now() - begin;
    const objective = {
      mate: true,
      player: state.turn === 'red' ? 'black' : 'red',
      allowance: played + left,
    };
    const result = await evaluateAlternative(
      engine,
      objective,
      state,
      played,
      history,
      () => true,
      undefined,
      begin,
    );
    const ms = performance.now() - begin;
    const { dispatchMs, bestmoveMs, movetime, previousThreads } = timing;
    timing = undefined;
    if (threads !== puzzleEngineThreads(undefined, left) || !(bestmoveMs >= dispatchMs && movetime > 0))
      throw Error('Missing dispatch or incorrect worker count');
    const { evaluation, decision, continuation, exhausted } = result;
    const convert = move => move.replace(/\d+/g, n => String(Number(n) - 1));
    const pv = evaluation.lines[0].pvMoves;
    const ok = decision.result === 'continue';
    if (
      !state.legalMoves.includes(evaluation.bestMove) ||
      pv[0] !== evaluation.bestMove ||
      evaluation.replayed?.[0]?.move !== evaluation.bestMove ||
      (ok && (!continuation || continuation.moves.join() !== pv.join() || pv.length > left * 2))
    )
      throw Error('Decision does not match the returned line');
    if (paced) {
      const due = exhausted ? puzzleMateDeadlineMs : puzzleReplyMs;
      await new Promise(resolve => setTimeout(resolve, defenderDelay(0, performance.now() - begin, due)));
    }
    return {
      current: {
        ms,
        inputMs,
        exhausted,
        replyMs: paced ? performance.now() - begin : undefined,
        threads,
        previousThreads,
        dispatchMs,
        bestmoveMs,
        movetime,
        nodes: evaluation.nodes,
        proof: evaluation.score.noMate === left,
        time: evaluation.timeMs,
        depth: evaluation.depth,
        ...evaluation.score,
        best: convert(evaluation.bestMove),
        pv: pv.map(convert),
        decision,
        ok,
      },
    };
  };
}
