import { standardXiangqi } from '@lixiangqi/board';

import type { EngineAnalysis } from '../ceval/engines/pikafishProtocol';
import { banqiEngineName } from './aiLevel';
import type { RevealChoice } from './jieqi';

export type Army = 'red' | 'black';

export function banqiActionLabel(action: string): string {
  const from = action.slice(0, 2),
    to = action.slice(2);
  return from === to ? i18n.site.banqiFlip(from) : from + '-' + to;
}
export const banqiInventory = 'KAABBRRNNCCPPPPPkaabbrrnnccppppp';
export const BANQI_START_FEN: string = Array(8).fill('****').join('/') + ' w banqi - 0 1 ' + banqiInventory;

export const armyOfSeat = (fen: string, seat: Army): Army =>
  fen.split(' ')[3] === 'b' ? (seat === 'red' ? 'black' : 'red') : seat;

export function banqiRevealChoices(fen: string, move: string): RevealChoice[] {
  if (move.slice(0, 2) !== move.slice(2)) return [];
  const bag = fen.split(' ')[6];
  return [...new Set(bag)]
    .filter(c => c !== '-')
    .map(identity => {
      const count = [...bag].filter(c => c === identity).length;
      return {
        role: identity,
        pieceRole: Object.keys(standardXiangqi.roles).find(
          r => standardXiangqi.roles[r] === identity.toLowerCase(),
        ),
        army: identity === identity.toUpperCase() ? 'red' : 'black',
        count,
        probability: count / bag.length,
        total: bag.length,
      };
    });
}

export interface BanqiLine {
  move: string;
  score: number;
  depth: number;
}
interface SearchResult {
  nodes: number;
  move?: string;
  lines: BanqiLine[];
}

let idleWorker: Worker | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

async function loadBanqiModule(signal: AbortSignal): Promise<WebAssembly.Module> {
  const response = await fetch(site.asset.url('banqi-engine/banqifish-v1.wasm', { documentOrigin: true }), {
    signal,
  });
  if (!response.ok) throw new Error('BanqiFish asset request failed: ' + response.status);
  const mime = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  return mime === 'application/wasm'
    ? WebAssembly.compileStreaming(response)
    : WebAssembly.compile(await response.arrayBuffer());
}

export function searchBanqi(
  history: string[],
  level: number,
  signal: AbortSignal,
  seed = 0,
  multiPv = 1,
  analysis?: { threads: number; rootMoves?: readonly string[]; progress?: (result: SearchResult) => void },
): Promise<SearchResult> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const quiet = Number(history[history.length - 1].split(' ')[4]);
    clearTimeout(idleTimer);
    const loading = idleWorker ? undefined : new AbortController();
    const worker =
      idleWorker ??
      new Worker(site.asset.url('banqi-engine/banqifish-worker-v1.js', { documentOrigin: true }), {
        type: 'module',
      });
    idleWorker = undefined;
    const release = (reuse: boolean) => {
      loading?.abort();
      signal.removeEventListener('abort', abort);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      if (reuse && !idleWorker) {
        idleWorker = worker;
        idleTimer = setTimeout(() => {
          worker.terminate();
          idleWorker = undefined;
        }, 30_000);
      } else worker.terminate();
    };
    const abort = () => {
      release(false);
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.progress) {
        analysis?.progress?.(data.progress);
        return;
      }
      release(!data.error);
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = event => {
      release(false);
      reject(new Error(event.message));
    };
    worker.onmessageerror = () => {
      release(false);
      reject(new Error('Invalid BanqiFish worker response'));
    };
    const request = {
      history: history.slice(-Math.min(31, quiet + 1)),
      level,
      seed,
      multiPv,
      ...(analysis && {
        threads: analysis.threads,
        rootMoves: analysis.rootMoves,
        poolUrl: site.asset.url('variant-engine/root-search.js'),
      }),
    };
    if (!loading) worker.postMessage(request);
    else {
      void loadBanqiModule(loading.signal)
        .then(module => {
          if (!loading.signal.aborted) worker.postMessage({ ...request, module });
        })
        .catch((error: unknown) => {
          if (loading.signal.aborted) return;
          release(false);
          reject(error);
        });
    }
  });
}

export async function analyseBanqiPosition(
  history: string[],
  legalMoves: readonly string[],
  multiPv: number,
  signal: AbortSignal,
  threads = 1,
  progress?: (result: EngineAnalysis) => void,
): Promise<EngineAnalysis> {
  const started = performance.now();
  const convert = (result: SearchResult): EngineAnalysis => {
    const lines = result.lines
      .filter(line => legalMoves.includes(line.move))
      .slice(0, multiPv)
      .map((line, i) => {
        return {
          multipv: i + 1,
          depth: line.depth,
          seldepth: line.depth,
          pvMoves: [line.move],
          wxfMoves: [banqiActionLabel(line.move)],
          score: {
            cp: line.score,
            redCp: history[history.length - 1].split(' ')[1] === 'w' ? line.score : -line.score,
          },
        };
      });
    if (!lines.length) throw Error(banqiEngineName + ' returned no legal action');
    return {
      engine: banqiEngineName,
      bestMove: lines[0].pvMoves[0],
      depth: lines[0].depth,
      nodes: result.nodes,
      nps: (result.nodes * 1000) / Math.max(1, performance.now() - started),
      timeMs: performance.now() - started,
      score: lines[0].score,
      lines,
    };
  };
  return convert(
    await searchBanqi(history, 10, signal, 0, multiPv, {
      threads,
      rootMoves: legalMoves,
      progress: progress && (r => progress(convert(r))),
    }),
  );
}
