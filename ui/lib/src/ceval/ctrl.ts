// no side effects allowed due to re-export by index.ts

import { clamp } from '@/algo';
import { throttleWithFlush } from '@/async';
import { jieqiObservation } from '@/game/jieqi';
import { pubsub } from '@/pubsub';
import { storedIntProp, storedStringProp, storage } from '@/storage';
import type { LocalEval, TreePath } from '@/tree/types';

import { prop, type Prop, type Toggle, toggle } from '../index';
import { Engines } from './engines/engines';
import { localThreadLimit, safeThreads } from './threads';
import {
  type CevalOpts,
  type CevalEngine,
  type EvalMeta,
  type Work,
  type Step,
  type Hovering,
  type PvBoard,
  type Search,
  type CustomSearch,
  type EngineInfo,
  CevalState,
} from './types';
import { showEngineError } from './util';
import { povChances } from './winningChances';

interface SearchInfo {
  search: Search;
  engine: EngineInfo;
  threads: number;
  hashSize: number;
}

interface Started {
  path: TreePath;
  steps: Step[];
  gameId?: string;
  threatMode: boolean;
}

export class CevalCtrl {
  analysable: boolean;
  engines: Engines;
  storedEngine: Prop<string>;
  storedPv: Prop<number> = storedIntProp('ceval.multipv', 1);
  storedMovetime: Prop<number> = storedIntProp('ceval.search-ms', 8000); // may be 'Infinity'
  download?: { bytes: number; total: number };
  hovering: Prop<Hovering | null> = prop<Hovering | null>(null);
  pvBoard: Prop<PvBoard | null> = prop<PvBoard | null>(null);
  isDeeper: Toggle = toggle(false);
  curEval: LocalEval | null = null;
  lastStarted?: Started;
  wasUnloaded = false;
  showEnginePrefs: Toggle = toggle(false);

  private worker?: CevalEngine;
  private unloadedState = CevalState.Initial;
  private readonly listeners = new AbortController();
  private readonly stopListening: () => void;

  constructor(public opts: CevalOpts) {
    this.engines = new Engines(this);
    this.storedEngine = storedStringProp(`ceval.engine.${opts.variant.key}`, this.engines.defaultId);
    this.init();

    // another tab has started ceval, we should stop:
    this.stopListening = storage.make('ceval.fen').listen(() => {
      if (this.lastStarted) {
        this.wasUnloaded = true;
        this.lastStarted = undefined;
      }
      this.unload();
      this.opts.redraw();
    });

    document.addEventListener(
      'visibilitychange',
      () => {
        if (this.engines.external || !this.worker) return;
        if (this.curEval?.bestmove) return;
        if (!this.lastStarted) return;
        if (!this.analysable) return;

        if (document.hidden) this.worker.stop();
        else this.doStart(this.lastStarted);
      },
      { signal: this.listeners.signal },
    );
  }

  destroy(): void {
    this.listeners.abort();
    this.stopListening();
    this.reset();
    this.unload();
  }

  init(opts?: CevalOpts): void {
    if (opts && opts.variant.key !== this.opts.variant.key) {
      this.unload();
      this.opts = opts;
      this.engines = new Engines(this);
      this.storedEngine = storedStringProp(`ceval.engine.${opts.variant.key}`, this.engines.defaultId);
    } else if (opts) this.opts = opts;
    this.reset();
    this.analysable = true;
    this.engines.setActive(this.opts.custom?.engine?.id ?? this.storedEngine());
    if (this.worker?.getInfo().id !== this.engines.active().id) this.unload();
  }

  available(): boolean {
    return !document.hidden && this.analysable;
  }

  goDeeper = (): void => {
    if (!this.lastStarted) return;
    this.isDeeper(true);
    this.doStart(this.lastStarted);
  };

  reset = (): void => {
    this.worker?.stop();
    this.unloadedState = CevalState.Initial;
    this.wasUnloaded = false;
    this.curEval = null;
    this.lastStarted = undefined;
    this.download = undefined;
  };

  start = (path: string, steps: Step[], gameId: string | undefined, threatMode = false): boolean => {
    if (!this.available() || this.wasUnloaded) return false;
    this.isDeeper(false);
    this.doStart({ path, steps, gameId, threatMode });
    return true;
  };

  setThreads = (threads: number): void => storage.set('ceval.threads', threads.toString());

  info(custom: CustomSearch | undefined = this.opts.custom): SearchInfo {
    const maybeSearch = custom?.search?.();
    const maxTime = Number(maybeSearch) || this.engines.active().maxMovetime;
    return {
      threads: clamp(
        custom?.engine?.threads ?? (Number(storage.get('ceval.threads')) || this.recommendedThreads),
        { min: this.engines.active().minThreads, max: this.maxThreads },
      ),
      hashSize: clamp(custom?.engine?.hashSize ?? Number(storage.get('ceval.hash-size')), {
        min: 16,
        max: this.engines.active().maxHash,
      }),
      engine: (custom?.engine && this.engines.getEngine({ id: custom.engine.id })) || this.engines.active(),
      search:
        typeof maybeSearch === 'object'
          ? maybeSearch
          : {
              multiPv: this.storedPv(),
              by: { movetime: clamp(this.isDeeper() ? Infinity : this.storedMovetime(), { max: maxTime }) },
            },
    };
  }

  get search(): Search {
    return this.info().search;
  }

  get recommendedThreads(): number {
    return (
      this.engines.external?.maxThreads ??
      safeThreads(this.maxThreads, undefined, this.engines.active().minThreads)
    );
  }

  get maxThreads(): number {
    return this.engines.external?.maxThreads ?? localThreadLimit(this.engines.active().maxThreads);
  }

  get isInfinite(): boolean {
    return (
      this.storedMovetime() === Number.POSITIVE_INFINITY &&
      !Number.isFinite(this.engines.active().maxMovetime)
    );
  }

  get state(): CevalState {
    return this.worker?.getState() ?? this.unloadedState;
  }

  get canGoDeeper(): boolean {
    return this.state !== CevalState.Computing && (this.curEval?.depth ?? 0) < 99;
  }

  get isComputing(): boolean {
    return this.state === CevalState.Computing;
  }

  get isCacheable(): boolean {
    return !!this.engines.active().capabilities?.includes('cloudEval');
  }

  get showingCloud(): boolean {
    if (!this.lastStarted) return false;
    const curr = this.lastStarted.steps[this.lastStarted.steps.length - 1];
    return !!curr.ceval?.cloud;
  }

  setHashSize = (hash: number): void => storage.set('ceval.hash-size', hash.toString());

  selectEngine = (id: string): void => {
    this.storedEngine(id);
    this.engines.setActive(id);
    this.opts.onSelectEngine?.();
  };

  setPvBoard = (pvBoard: PvBoard | null): void => {
    this.pvBoard(pvBoard);
    this.opts.redraw();
  };

  engineFailed(msg: string): void {
    if (msg.includes('Blocking on the main thread')) return; // mostly harmless
    showEngineError(this.engines.active().name, msg);
    this.reset();
    this.unload();
    this.unloadedState = CevalState.Failed;
    this.opts.redraw();
  }

  private readonly doStart = (s: Started) => {
    this.lastStarted = s;
    const step = s.steps[s.steps.length - 1];
    const { search, threads, hashSize } = this.info();
    const cached = s.threatMode ? step.threat : step.ceval;
    if (
      !this.isDeeper() &&
      'movetime' in search.by &&
      cached &&
      !cached.cloud &&
      cached.millis >= search.by.movetime &&
      cached.pvs.length === search.multiPv
    )
      return;
    const work: Work = {
      // Engine principal variations are board analysis. Keep the complete
      // branch history for the starting position, but do not apply live-game
      // adjudication (such as Tiantian repetition restrictions) to future PV
      // moves that the engine is exploring.
      ruleset: 'unrestricted-v1',
      variant: this.opts.variant.key,
      threads,
      hashSize,
      gameId: s.gameId,
      stopRequested: false,
      initialFen: s.steps[0].fen,
      moves: [],
      currentFen: step.fen,
      observation:
        this.opts.variant.key === 'jieqi' && !s.threatMode ? jieqiObservation(step.state) : undefined,
      publicPositions: this.opts.variant.key === 'banqi' ? s.steps.map(node => node.fen) : undefined,
      legalMoves: s.threatMode ? undefined : step.state.legalMoves,
      path: s.path,
      ply: step.ply,
      search: search.by,
      multiPv: search.multiPv,
      threatMode: s.threatMode,
      emit: this.makeThrottledEmitter(),
    };

    if (s.threatMode) {
      const c = step.ply % 2 === 1 ? 'w' : 'b';
      const fen = step.fen.replace(/ (w|b) /, ' ' + c + ' ');
      work.currentFen = fen;
      work.initialFen = fen;
    } else {
      work.moves = s.steps.slice(1).map(step => {
        if (!step.uci) throw new Error('Engine history contains a move without coordinate identity');
        return step.uci;
      });
    }

    if (this.worker?.getInfo().id !== this.engines.active().id) this.unload();
    this.worker ??= this.engines.makeEngine({ id: this.engines.active().id, variant: this.opts.variant.key });
    this.worker.start(work);
  };

  private unload(): void {
    this.worker?.stop();
    this.worker?.destroy();
    this.worker = undefined;
    this.download = undefined;
  }

  private makeThrottledEmitter() {
    // 'working' properties are bound for closure
    const working = {
      started: this.lastStarted!,
      fen: undefined as string | undefined,
      emit: this.opts.emit,
      movetime: 'movetime' in this.search.by && this.search.by.movetime,
      dontStop: Boolean(this.engines.external || this.opts.custom || this.isDeeper() || this.isInfinite),
    };
    const emitter = throttleWithFlush(125, (ev: LocalEval, meta: EvalMeta) => {
      if (working.started !== this.lastStarted) return;
      if (working.fen && working.fen !== ev.fen) return emitter.clear();

      this.curEval = ev;

      if (!working.fen) {
        working.fen = this.curEval.fen;
        storage.fire('ceval.fen', this.curEval.fen); // will pause other tabs
      }
      const color = meta.ply % 2 === (meta.threatMode ? 1 : 0) ? 'red' : 'black';
      this.curEval.pvs.sort((a, b) => povChances(color, b) - povChances(color, a));

      if (this.lastStarted && !working.dontStop) {
        const evNode = working.started.steps[working.started.steps.length - 1];
        if (working.movetime && evNode.ceval?.cloud && ev.millis > 500) {
          const targetNodes = evNode.ceval.nodes;
          const likelyNodes = Math.round((working.movetime * ev.nodes) / ev.millis);

          if (likelyNodes < targetNodes) this.worker?.stop();
        }
      }
      working.emit(this.curEval, meta);
    });
    return (ev: LocalEval, meta: EvalMeta) => {
      pubsub.emit('analysis.eval', structuredClone(ev), meta);
      if (working.started !== this.lastStarted) emitter.clear();
      else if (ev.bestmove) emitter.flush(ev, meta);
      else emitter(ev, meta);
    };
  }
}
