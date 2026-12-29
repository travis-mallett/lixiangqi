import {
  PikafishBrowserEngine,
  type PikafishBrowserWork,
  type PikafishStatus,
} from 'lib/ceval/engines/pikafishBrowser';
import {
  minPuzzleSearchMs,
  type EngineAnalysis,
  type PikafishHistory,
} from 'lib/ceval/engines/pikafishProtocol';

import { puzzleMateDeadlineMs, puzzleReplyMs } from './solutions';

export const XIANGQI_PUZZLE_ENGINE_MOVETIME_MS = puzzleReplyMs;
export const XIANGQI_PUZZLE_ENGINE_MULTIPV = 1;
export function puzzleEngineThreads(
  cpus = globalThis.navigator?.hardwareConcurrency ?? 1,
  remaining = 0,
): number {
  return Math.max(1, remaining > 3 ? cpus - 1 : Math.floor(cpus / 2));
}
export const XIANGQI_PUZZLE_ENGINE_HASH_SIZE = 16;
export const XIANGQI_PUZZLE_ENGINE_TIMEOUT_MS = 60_000;

export interface XiangqiPuzzleEngineLike {
  prepare(): Promise<void>;
  start(work: PikafishBrowserWork): void;
  stop(): void;
  destroy(): void;
}

export type XiangqiPuzzleEngineFactory = (
  status: (status: PikafishStatus) => void,
  threads: number,
) => XiangqiPuzzleEngineLike;

type Pending = {
  fen: string;
  history?: PikafishHistory;
  root?: { remaining?: number; legalMoves: readonly string[]; startedAt?: number };
  validationMs: number;
  onProgress?: (analysis: EngineAnalysis) => void;
  resolve: (analysis: EngineAnalysis) => void;
  reject: (error: Error) => void;
};

const defaultFactory: XiangqiPuzzleEngineFactory = (status, threads) =>
  new PikafishBrowserEngine(status, {
    threads,
    hashSize: XIANGQI_PUZZLE_ENGINE_HASH_SIZE,
  });

/** A single, sequential, bounded Pikafish evaluator for puzzle adjudication. */
export default class XiangqiPuzzleEngine {
  private engine?: XiangqiPuzzleEngineLike;
  private readonly queue: Pending[] = [];
  private active?: Pending;
  private timer?: ReturnType<typeof setTimeout>;
  private finishActive?: (error?: Error, analysis?: EngineAnalysis) => void;
  private generation = 0;
  private destroyed = false;
  private engineGeneration = 0;
  private preparation?: Promise<void>;

  constructor(
    private readonly factory: XiangqiPuzzleEngineFactory = defaultFactory,
    private readonly onStatus: (status: PikafishStatus) => void = () => {},
  ) {}

  prepare(remaining?: number): Promise<void> {
    if (this.destroyed) return Promise.reject(new Error('Pikafish puzzle engine is destroyed'));
    if (this.preparation) return this.preparation;
    const generation = ++this.engineGeneration;
    try {
      this.engine = this.factory(
        status => {
          // A failed constructor can notify before the factory returns.
          queueMicrotask(() => {
            if (generation === this.engineGeneration) this.handleStatus(status);
          });
        },
        puzzleEngineThreads(undefined, remaining),
      );
      this.preparation = this.engine.prepare().catch(error => {
        if (generation === this.engineGeneration) this.handleStatus({ state: 'error', error: String(error) });
        throw error;
      });
      return this.preparation;
    } catch (error) {
      this.handleStatus({ state: 'error', error: String(error) });
      return Promise.reject(error);
    }
  }

  evaluate(
    fen: string,
    history?: PikafishHistory,
    onProgress?: (analysis: EngineAnalysis) => void,
    root?: Pending['root'],
  ): Promise<EngineAnalysis> {
    if (this.destroyed) return Promise.reject(new Error('Pikafish puzzle engine is destroyed'));
    // The final referee request checks a whole variation. Estimate its cost
    // from the submitted move, before queueing or resizing the worker pool.
    // Keep the reserve for an already spent allowance separate from the mate deadline.
    const reserveCap = root?.remaining === 0 ? 400 : puzzleMateDeadlineMs / 10;
    const inputMs =
      root?.startedAt === undefined ? 0 : Math.max(0, Math.floor(performance.now() - root.startedAt));
    const promise = new Promise<EngineAnalysis>((resolve, reject) => {
      this.queue.push({
        fen,
        history: history && { ...history, moves: [...history.moves] },
        root: root && { ...root, legalMoves: [...root.legalMoves] },
        validationMs: Math.min(2 * inputMs, reserveCap),
        onProgress,
        resolve,
        reject,
      });
    });
    this.runNext();
    return promise;
  }

  stop(): void {
    this.generation++;
    this.clearTimer();
    this.engine?.stop();
    const error = new Error('Pikafish puzzle evaluation cancelled');
    this.active?.reject(error);
    this.active = undefined;
    this.finishActive = undefined;
    this.queue.splice(0).forEach(request => request.reject(error));
  }

  destroy(): void {
    if (this.destroyed) return;
    this.stop();
    this.destroyed = true;
    this.engineGeneration++;
    this.engine?.destroy();
    this.engine = undefined;
    this.preparation = undefined;
  }

  private runNext(): void {
    if (this.active || !this.queue.length || this.destroyed) return;
    this.active = this.queue.shift();
    const request = this.active!;
    const generation = this.generation;
    this.clearTimer();

    const finish = (error?: Error, analysis?: EngineAnalysis): void => {
      if (generation !== this.generation || this.active !== request) return;
      this.clearTimer();
      this.active = undefined;
      this.finishActive = undefined;
      if (error) request.reject(error);
      else if (!analysis) request.reject(new Error('Pikafish returned no puzzle analysis'));
      else request.resolve(analysis);
      this.runNext();
    };
    this.finishActive = finish;
    void this.prepare(request.root?.remaining)
      .then(() => {
        if (generation !== this.generation || this.active !== request) return;
        // One native search. It ends on a qualifying mate or a proved escape
        // and retains all search work across the one-second reply boundary.
        const elapsed =
          request.root?.startedAt === undefined
            ? 0
            : Math.max(0, Math.floor(performance.now() - request.root.startedAt));
        // An unfinished board with no player turns left is already decided.
        // Use the first second only to select and validate the best defense.
        // Ordinary UCI does not include the native 60 ms reporting margin.
        const remaining = request.root?.remaining;
        let movetime = XIANGQI_PUZZLE_ENGINE_MOVETIME_MS;
        if (remaining === 0)
          movetime = Math.max(minPuzzleSearchMs, puzzleReplyMs - elapsed - request.validationMs - 60);
        else if (remaining !== undefined) movetime = puzzleMateDeadlineMs - elapsed - request.validationMs;
        if (movetime < minPuzzleSearchMs)
          throw new Error('Pikafish could not start before the puzzle deadline');
        this.timer = setTimeout(() => {
          // A hung native search cannot safely service the next request.
          this.handleStatus({ state: 'error', error: 'Pikafish puzzle evaluation timed out' });
        }, XIANGQI_PUZZLE_ENGINE_TIMEOUT_MS);
        this.engine!.start({
          fen: request.fen,
          history: request.history,
          legalMoves: request.root?.legalMoves,
          validateFinalOnly: !!request.root,
          search: {
            movetime,
            puzzleMate: remaining || undefined,
            ...(request.root && !remaining && { puzzleExact: true }),
          },
          multiPv: XIANGQI_PUZZLE_ENGINE_MULTIPV,
          threads: puzzleEngineThreads(undefined, remaining),
          hashSize: XIANGQI_PUZZLE_ENGINE_HASH_SIZE,
          emit: (analysis, final) => {
            if (generation !== this.generation || this.active !== request) return;
            if (final) finish(undefined, analysis);
            else request.onProgress?.(analysis);
          },
        });
      })
      .catch(error => {
        finish(error instanceof Error ? error : new Error(String(error)));
      });
  }

  private readonly handleStatus = (status: PikafishStatus): void => {
    if (status.state === 'error') {
      this.engineGeneration++;
      this.engine?.destroy();
      this.engine = undefined;
      this.preparation = undefined;
    }
    this.onStatus(status);
    if (status.state === 'error') this.finishActive?.(new Error(status.error));
  };

  private clearTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }
}
