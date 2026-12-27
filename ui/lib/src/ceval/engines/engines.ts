import { banqiEngineName } from '../../game/aiLevel';
import { analyseBanqiPosition } from '../../game/banqi';
import { json } from '../../xhr';
import type { CevalCtrl } from '../ctrl';
import { localThreadLimit } from '../threads';
import {
  CevalState,
  type BrowserEngineInfo,
  type CevalEngine,
  type EngineInfo,
  type EngineNotifier,
  type EngineTrust,
  type ExternalEngineInfo,
  type Work,
} from '../types';
import { ExternalEngine } from './external';
import { jieqiEngines, type JieqiEngineId } from './jieqiEngines';
import { PikafishBrowserEngine, type PikafishStatus } from './pikafishBrowser';
import { type EngineVariant, toLocalEval } from './pikafishProtocol';

function browserEngineVariant(variant: string): EngineVariant {
  return variant === 'jieqi' ||
    variant === 'minixiangqi' ||
    variant === 'manchu' ||
    variant === 'janggi' ||
    variant === 'jungle'
    ? variant
    : 'xiangqi';
}

class PikafishCevalEngine implements CevalEngine {
  private state = CevalState.Loading;
  private started = false;
  private readonly engine: PikafishBrowserEngine;

  constructor(
    private readonly info: BrowserEngineInfo,
    private readonly status?: EngineNotifier,
    variant: EngineVariant = 'xiangqi',
    jieqiEngine: JieqiEngineId = 'abjchess',
  ) {
    this.engine = new PikafishBrowserEngine(this.onStatus, undefined, variant, jieqiEngine);
  }

  getInfo(): BrowserEngineInfo {
    return this.info;
  }

  getState(): CevalState {
    return this.state;
  }

  start(work: Work): void {
    this.started = true;
    this.engine.start({
      fen: work.currentFen,
      observation: work.observation,
      legalMoves: work.legalMoves,
      history: { initialFen: work.initialFen, moves: work.moves, ruleset: work.ruleset },
      search: 'nodes' in work.search ? { nodes: work.search.nodes } : work.search,
      multiPv: work.multiPv,
      threads: work.threads,
      hashSize: work.hashSize ?? 16,
      emit: analysis => {
        if (!this.started || work.stopRequested || !analysis.lines.length) return;
        work.emit(toLocalEval(analysis, work.currentFen), work);
      },
    });
  }

  stop(): void {
    this.started = false;
    this.engine.stop();
    if (this.state !== CevalState.Failed && this.state !== CevalState.Loading) this.state = CevalState.Idle;
  }

  destroy(): void {
    this.started = false;
    this.engine.destroy();
  }

  private readonly onStatus = (status: PikafishStatus): void => {
    switch (status.state) {
      case 'loading':
      case 'initializing':
        this.state = CevalState.Loading;
        break;
      case 'downloading':
        this.state = CevalState.Loading;
        this.status?.({ download: { bytes: status.bytes, total: status.total } });
        break;
      case 'ready':
        this.state = CevalState.Idle;
        this.status?.();
        break;
      case 'computing':
        this.state = CevalState.Computing;
        this.status?.();
        break;
      case 'error':
        this.state = CevalState.Failed;
        this.status?.({ error: status.error });
        break;
    }
  };
}

class BanqiCevalEngine implements CevalEngine {
  private search?: AbortController;
  private state = CevalState.Idle;
  constructor(
    private readonly info: BrowserEngineInfo,
    private readonly notify: EngineNotifier,
  ) {}
  getInfo() {
    return this.info;
  }
  getState() {
    return this.state;
  }
  start(work: Work): void {
    this.stop();
    const search = (this.search = new AbortController());
    this.state = CevalState.Computing;
    void analyseBanqiPosition(
      work.publicPositions!,
      work.legalMoves!,
      work.multiPv,
      search.signal,
      work.threads,
      result => {
        if (!search.signal.aborted) work.emit(toLocalEval(result, work.currentFen), work);
      },
    )
      .then(result => {
        if (search.signal.aborted) return;
        this.state = CevalState.Idle;
        work.emit(toLocalEval(result, work.currentFen), work);
        this.notify();
      })
      .catch(error => {
        if (search.signal.aborted) return;
        this.state = CevalState.Failed;
        this.notify({ error: String(error) });
      });
  }
  stop(): void {
    this.search?.abort();
    this.state = CevalState.Idle;
  }
  destroy(): void {
    this.stop();
  }
}

export class Engines {
  readonly externalEngines: ExternalEngineInfo[];
  private readonly browserEngines: BrowserEngineInfo[];
  private activeEngine: EngineInfo;

  constructor(private readonly ctrl: CevalCtrl) {
    const variantKey = ctrl.opts.variant.key;
    this.externalEngines = (ctrl.opts.externalEngines ?? []).map(engine => ({
      ...engine,
      tech: 'EXTERNAL',
      capabilities: engine.officialPikafish ? ['staticAnalysis', 'cloudEval'] : ['staticAnalysis'],
    }));
    this.browserEngines =
      variantKey === 'banqi'
        ? [
            {
              id: 'banqifish',
              name: banqiEngineName,
              short: banqiEngineName,
              tech: 'HCE',
              variants: ['banqi'],
              requires: ['wasm'],
              assets: {},
              minThreads: 1,
              maxThreads: localThreadLimit(),
              maxHash: 16,
              capabilities: ['staticAnalysis'],
            },
          ]
        : variantKey === 'jieqi'
          ? (Object.keys(jieqiEngines) as JieqiEngineId[]).map(id => ({
              id,
              name: jieqiEngines[id].name,
              short: jieqiEngines[id].name,
              tech: jieqiEngines[id].network ? 'NNUE' : 'HCE',
              variants: ['jieqi'],
              requires: ['wasm', 'sharedMem'],
              assets: { root: 'jieqi-engine' },
              minThreads: 1,
              maxThreads: 1,
              maxHash: 256,
              capabilities: ['staticAnalysis'],
            }))
          : variantKey === 'jungle'
            ? [
                {
                  id: 'junglefish',
                  name: 'JungleFish',
                  short: 'JungleFish',
                  tech: 'HCE',
                  variants: ['jungle'],
                  requires: ['wasm'],
                  assets: { root: 'junglefish' },
                  minThreads: 1,
                  maxThreads: localThreadLimit(),
                  maxHash: 256,
                  capabilities: ['staticAnalysis'],
                },
              ]
            : variantKey === 'minixiangqi' || variantKey === 'manchu' || variantKey === 'janggi'
              ? [
                  {
                    id: 'fairy-stockfish',
                    name: 'Fairy-Stockfish',
                    short: 'Fairy-Stockfish',
                    tech: 'HCE',
                    variants: [variantKey],
                    requires: ['wasm', 'sharedMem'],
                    assets: { root: 'fairy-stockfish-engine' },
                    minThreads: 1,
                    maxThreads: localThreadLimit(),
                    maxHash: 256,
                    capabilities: ['staticAnalysis'],
                  },
                ]
              : [
                  {
                    id: 'pikafish-web',
                    name: 'Pikafish',
                    short: 'Pikafish',
                    tech: 'NNUE',
                    variants: [variantKey],
                    requires: ['wasm', 'sharedMem'],
                    assets: {
                      root: 'pikafish-web',
                      js: 'pikafish.js',
                      wasm: 'pikafish.wasm',
                      nnue: ['pikafish.nnue'],
                    },
                    minThreads: 1,
                    maxThreads: localThreadLimit(),
                    maxHash: 256,
                    capabilities: ['staticAnalysis', 'cloudEval'],
                  },
                ];
    this.activeEngine = this.browserEngines[0];
  }

  getEngine(selector?: { id?: string; variant?: VariantKey; capability?: EngineTrust }): EngineInfo {
    const engines = this.supporting(selector?.variant ?? this.ctrl.opts.variant.key, selector?.capability);
    const engine =
      (selector?.id ? engines.find(engine => engine.id === selector.id) : undefined) ?? engines[0];
    if (!engine) throw new Error('Selected native engine is unavailable');
    return engine;
  }

  active(): EngineInfo {
    return this.activeEngine;
  }

  setActive(id: string): EngineInfo {
    this.activeEngine = this.getEngine({ id });
    return this.activeEngine;
  }

  get defaultId(): string {
    return this.browserEngines[0].id;
  }

  get external(): ExternalEngineInfo | undefined {
    return this.activeEngine.tech === 'EXTERNAL' ? this.activeEngine : undefined;
  }

  async deleteExternal(id: string): Promise<boolean> {
    await json(`/api/external-engine/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const index = this.externalEngines.findIndex(engine => engine.id === id);
    if (index >= 0) this.externalEngines.splice(index, 1);
    if (this.activeEngine.id === id) this.ctrl.selectEngine(this.defaultId);
    return true;
  }

  supporting(
    variant: VariantKey,
    capability?: EngineTrust,
    filter: 'browser' | 'external' | 'all' = 'all',
  ): EngineInfo[] {
    const engines =
      filter === 'browser'
        ? this.browserEngines
        : filter === 'external'
          ? this.externalEngines
          : [...this.browserEngines, ...this.externalEngines];
    return engines.filter(
      engine =>
        engine.variants?.includes(variant) && (!capability || engine.capabilities?.includes(capability)),
    );
  }

  makeEngine(selector?: { id?: string; variant?: VariantKey }): CevalEngine {
    const variantKey = selector?.variant ?? this.ctrl.opts.variant.key;
    const info = this.getEngine(selector);
    const notify: EngineNotifier = status => {
      if (status?.error) return this.ctrl.engineFailed(status.error);
      this.ctrl.download = status?.download;
      this.ctrl.opts.redraw();
    };
    const jieqiId: JieqiEngineId = info.id in jieqiEngines ? (info.id as JieqiEngineId) : 'abjchess';
    return info.tech === 'EXTERNAL'
      ? new ExternalEngine(info, notify)
      : info.id === 'banqifish'
        ? new BanqiCevalEngine(info, notify)
        : new PikafishCevalEngine(info, notify, browserEngineVariant(variantKey), jieqiId);
  }
}
