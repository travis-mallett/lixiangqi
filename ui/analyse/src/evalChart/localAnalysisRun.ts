import { jieqiEngineId, type JieqiEngineId } from 'lib/ceval/engines/jieqiEngines';
import { PikafishBrowserEngine, type PikafishStatus } from 'lib/ceval/engines/pikafishBrowser';
import type { EngineVariant, PikafishWork } from 'lib/ceval/engines/pikafishProtocol';
import type { Search } from 'lib/ceval/types';
import { analyseBanqiPosition } from 'lib/game/banqi';
import { jieqiObservation } from 'lib/game/jieqi';
import { childById, mainlineChild, mainlineFirst } from 'lib/tree/ops';
import { append as appendPath, ids as pathIds, root as rootPath } from 'lib/tree/path';
import type { TreeNode, TreePath } from 'lib/tree/types';

import type { AnalysisBatch, AnalysisScope, Evaluation, NodeEvaluation } from '../persistence/types';

export type { AnalysisBatch, AnalysisScope, Evaluation, NodeEvaluation };

export interface AnalysisTarget {
  path: TreePath;
  moves: string[];
  historyFens: string[];
  node: TreeNode;
}

export interface ChapterEngine {
  prepare(): Promise<void>;
  start(work: Omit<PikafishWork, 'stopRequested'>): void;
  destroy(): void;
}

export interface LocalAnalysisOptions {
  threads?: number;
  hashSize?: number;
  search?: Search;
  engineId?: string;
  includeAdviceBranches?: boolean;
  onEvaluation?: (target: AnalysisTarget, evaluation: Evaluation) => void;
}

function moveStep(node: TreeNode, banqi: boolean): string {
  return banqi ? node.id : (node.uci ?? node.id);
}

/**
 * Collect ordered unique tree positions to analyze for the requested scope:
 * - 'mainline': root + mainline moves
 * - 'currentLine': root + moves along currentPath up to the current move
 * - 'all': root + mainline + every user variation and nested sub-variation (skipping comp-only refutations)
 */
export function collectAnalysisTargets(
  root: TreeNode,
  scope: AnalysisScope,
  currentPath: TreePath = rootPath,
): AnalysisTarget[] {
  const banqi = root.state.variant === 'banqi';
  const targets: AnalysisTarget[] = [
    {
      path: rootPath,
      moves: [],
      historyFens: [root.fen],
      node: root,
    },
  ];

  if (scope === 'mainline') {
    let cur: TreeNode | undefined = root;
    let curPath = rootPath;
    const moves: string[] = [];
    const fens: string[] = [root.fen];
    while ((cur = mainlineChild(cur))) {
      const id = cur.id || moveStep(cur, banqi);
      curPath = appendPath(curPath, id);
      moves.push(moveStep(cur, banqi));
      fens.push(cur.fen);
      targets.push({
        path: curPath,
        moves: [...moves],
        historyFens: [...fens],
        node: cur,
      });
    }
    return targets;
  }

  if (scope === 'currentLine') {
    let cur: TreeNode = root;
    let curPath = rootPath;
    const moves: string[] = [];
    const fens: string[] = [root.fen];
    for (const id of pathIds(currentPath)) {
      const next = childById(cur, id);
      if (!next) break;
      curPath = appendPath(curPath, next.id || id);
      moves.push(moveStep(next, banqi));
      fens.push(next.fen);
      targets.push({
        path: curPath,
        moves: [...moves],
        historyFens: [...fens],
        node: next,
      });
      cur = next;
    }
    return targets;
  }

  // 'all': pre-order DFS (mainline first, then variations in order), skipping comp-generated refutation subtrees
  const visit = (node: TreeNode, curPath: TreePath, moves: string[], fens: string[], onMainline: boolean) => {
    const ordered = onMainline ? mainlineFirst(node.children ?? []) : (node.children ?? []);
    const main = onMainline ? mainlineChild(node) : undefined;
    for (const child of ordered) {
      if (child.comp) continue;
      const id = child.id || moveStep(child, banqi);
      const nextPath = appendPath(curPath, id);
      const nextMoves = [...moves, moveStep(child, banqi)];
      const nextFens = [...fens, child.fen];
      targets.push({
        path: nextPath,
        moves: nextMoves,
        historyFens: nextFens,
        node: child,
      });
      visit(child, nextPath, nextMoves, nextFens, onMainline && child === main);
    }
  };
  visit(root, rootPath, [], [root.fen], true);
  return targets;
}

function toEngineVariant(variant?: string): EngineVariant {
  return variant === 'jieqi' ||
    variant === 'minixiangqi' ||
    variant === 'manchu' ||
    variant === 'janggi' ||
    variant === 'jungle'
    ? variant
    : 'xiangqi';
}

// One search per position, including the root. Keep full history for repetition rules.
export class LocalAnalysisRun {
  private reject?: (error: Error) => void;
  private readonly abort = new AbortController();
  private cancelled = false;
  constructor(
    private readonly makeEngine = (
      status: (s: PikafishStatus) => void,
      options: { threads: number; hashSize: number },
      variant: EngineVariant = 'xiangqi',
      jieqiEngine?: JieqiEngineId,
    ): ChapterEngine => new PikafishBrowserEngine(status, options, variant, jieqiEngine),
  ) {}

  cancel = () => {
    this.cancelled = true;
    this.abort.abort();
    this.reject?.(new Error('Cancelled'));
  };

  async run(
    targets: readonly AnalysisTarget[],
    ruleset: string,
    progress: (done: number, status?: PikafishStatus) => void,
    options: LocalAnalysisOptions = {},
  ): Promise<AnalysisBatch> {
    if (!targets.length) throw new Error('No positions to analyze');
    const rootNode = targets[0].node;
    const banqi = rootNode.state.variant === 'banqi';
    const jieqi = rootNode.state.variant === 'jieqi';
    const engineVariant = toEngineVariant(rootNode.state.variant);
    const threads = jieqi ? 1 : Math.max(1, options.threads ?? 1);
    const hashSize = Math.max(16, options.hashSize ?? 32);
    const { by, multiPv } = options.search ?? { by: { depth: 20 }, multiPv: 1 };
    const batch: AnalysisBatch = {
      initialFen: rootNode.fen,
      ruleset,
      nodes: [],
      includeAdviceBranches: options.includeAdviceBranches ?? true,
    };

    const engine = banqi
      ? undefined
      : this.makeEngine(
          status => {
            if (status.state === 'error') this.reject?.(new Error(status.error));
            progress(batch.nodes.length, status);
          },
          { threads, hashSize },
          engineVariant,
          jieqiEngineId(options.engineId),
        );
    try {
      if (engine) await this.bounded(() => engine.prepare(), 120000);
      for (const target of targets) {
        if (this.cancelled) throw new Error('Cancelled');
        const node = target.node;
        const outcome = node.outcome();
        const evaluation = outcome
          ? {
              ...(outcome.winner ? { mate: outcome.winner === 'red' ? 1 : -1 } : { cp: 0 }),
              depth: 0,
              variation: [],
            }
          : !engine
            ? await this.bounded(async () => {
                const analysis = await analyseBanqiPosition(
                  target.historyFens,
                  node.state.legalMoves,
                  multiPv,
                  this.abort.signal,
                  threads,
                );
                const action = analysis.bestMove!;
                // A flip has no single continuation until its face is revealed.
                return {
                  cp: analysis.score.redCp,
                  depth: analysis.depth,
                  variation: action.slice(0, 2) === action.slice(2) ? [] : [action],
                };
              }, 30000)
            : await this.bounded(
                () =>
                  new Promise<Evaluation>(resolve => {
                    engine.start({
                      fen: node.fen,
                      observation: jieqi ? jieqiObservation(node.state) : undefined,
                      history: { initialFen: batch.initialFen, ruleset, moves: target.moves },
                      legalMoves: node.state.legalMoves,
                      search: by,
                      multiPv,
                      threads,
                      hashSize,
                      emit: (analysis, final) => {
                        if (!final) return;
                        const score = analysis.score;
                        if (score.redCp === undefined && score.redMate === undefined) {
                          this.reject?.(new Error('Engine returned no evaluation'));
                          return;
                        }
                        resolve({
                          cp: score.redCp,
                          mate: score.redMate,
                          depth: analysis.depth,
                          variation: analysis.lines[0]?.pvMoves.slice(0, jieqi ? 1 : 12) ?? [],
                        });
                      },
                    });
                  }),
                'movetime' in by && Number.isFinite(by.movetime)
                  ? Math.max(30000, by.movetime + 5000)
                  : undefined,
              );
        batch.nodes.push({ path: target.path, evaluation });
        options.onEvaluation?.(target, evaluation);
        progress(batch.nodes.length);
      }
      return batch;
    } finally {
      this.abort.abort();
      engine?.destroy();
    }
  }

  private bounded<T>(work: () => Promise<T>, milliseconds?: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return new Promise<T>((resolve, reject) => {
      if (milliseconds !== undefined)
        timer = setTimeout(() => reject(new Error('Pikafish timed out')), milliseconds);
      this.reject = reject;
      Promise.resolve().then(work).then(resolve, reject);
    }).finally(() => {
      clearTimeout(timer);
      this.reject = undefined;
    });
  }
}
