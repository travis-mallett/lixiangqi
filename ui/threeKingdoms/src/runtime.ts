import type { EngineResult, Rules, SearchOptions } from './types';

let rulesPromise: Promise<Rules> | undefined;
export function loadRules(
  moduleUrl: string = site.asset.url('three-kingdoms-engine/main.js'),
): Promise<Rules> {
  return (rulesPromise ??= import(moduleUrl)
    .then(module => module.ThreeKingdoms as Rules)
    .catch(error => {
      rulesPromise = undefined;
      throw error;
    }));
}

/** Worker termination cancels obsolete analysis immediately, including during a search. */
export class Engine {
  private worker?: Worker;
  private reject?: (error: Error) => void;
  private timer?: ReturnType<typeof setTimeout>;

  play(position: string, level: number, until?: number): Promise<string> {
    return this.run(
      position,
      {
        depth: level < 3 ? 2 : level < 5 ? 3 : 4,
        nodes: [100, 400, 1600, 5000, 12000][level - 1],
      },
      true,
      until,
    );
  }

  analyze(position: string, options: SearchOptions): Promise<EngineResult> {
    return this.run(position, options, false);
  }

  private run(position: string, search: SearchOptions, play: true, until?: number): Promise<string>;
  private run(position: string, search: SearchOptions, play: false): Promise<EngineResult>;
  private run(
    position: string,
    search: SearchOptions,
    play: boolean,
    until = Infinity,
  ): Promise<string | EngineResult> {
    this.stop();
    return new Promise((resolve, reject) => {
      let latest: EngineResult | undefined;
      this.reject = reject;
      const worker = (this.worker = new Worker(
        site.asset.url('three-kingdoms-engine/worker.js', { documentOrigin: true }),
        { type: 'module' },
      ));
      const finish = () => {
        clearTimeout(this.timer);
        this.reject = undefined;
        worker.terminate();
        if (this.worker === worker) this.worker = undefined;
      };
      worker.onerror = event => {
        if (this.worker !== worker) return;
        finish();
        reject(new Error(event.message));
      };
      worker.onmessageerror = () => {
        if (this.worker !== worker) return;
        finish();
        reject(new Error('Invalid KingdomFish worker message'));
      };
      worker.onmessage = ({ data }) => {
        if (this.worker !== worker) return;
        if (!data.error && !data.final) {
          latest = data.result as EngineResult;
          search.emit?.(data.result as EngineResult, false);
          return;
        }
        finish();
        if (data.error) reject(new Error(data.error));
        else if (play) resolve(data.result as string);
        else {
          search.emit?.(data.result as EngineResult, true);
          resolve(data.result as EngineResult);
        }
      };
      this.timer = setTimeout(() => {
        finish();
        if (latest) {
          const partial = { ...latest, timedOut: true };
          search.emit?.(partial, true);
          resolve(partial);
        } else reject(new Error('Engine timeout'));
      }, 60000);
      worker.postMessage({
        id: 1,
        play,
        position,
        moduleUrl: site.asset.url('three-kingdoms-engine/main.js', { documentOrigin: true }),
        engineUrl: site.asset.url('three-kingdoms-engine/kingdomfish.js'),
        wasmUrl: site.asset.url('three-kingdoms-engine/kingdomfish.wasm'),
        poolUrl: site.asset.url('variant-engine/root-search.js'),
        until: Math.min(until, Date.now() + 59000),
        threads: search.threads ?? 1,
        depth: search.depth,
        nodes: search.nodes,
        multiPv: search.multiPv ?? 1,
      });
    });
  }

  stop(): void {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = undefined;
    this.reject?.(new DOMException('Search cancelled', 'AbortError'));
    this.reject = undefined;
  }
}
