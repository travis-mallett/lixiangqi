import type { AcplChart, ChartGame, PlyChart } from 'chart';
import { h, type VNode } from 'snabbdom';

import { requestIdleCallbackSafe } from 'lib';
import type { ServerEval, TreeNode } from 'lib/tree/types';
import { bind } from 'lib/view';

import type AnalyseCtrl from '../ctrl';
import type { EvalChartDisplayMode } from './evalBranches';
import { EvalChart, type EvalChartState } from './evalChart';
import {
  LocalAnalysisRun,
  collectAnalysisTargets,
  type AnalysisBatch,
  type AnalysisScope,
  type Evaluation,
} from './localAnalysisRun';
import { hasStoredEvaluations, hasTreeEvaluations } from './sourceGameAnalysis';

export default class LocalAnalysis {
  chart?: AcplChart;
  showMoveTimes = false;
  studyChart?: EvalChart;
  displayMode: EvalChartDisplayMode = 'all';
  reanalyzeOpen = false;
  running = false;
  saving = false;
  failed = false;
  activeScope?: AnalysisScope;
  done = 0;
  total = 0;
  download?: number;
  private run?: LocalAnalysisRun;
  private pending?: {
    scopeId: string;
    scope: AnalysisScope;
    settings: string;
    batch: AnalysisBatch;
    nodes: TreeNode[];
  };
  private snapshots?: Map<TreeNode, ServerEval | undefined>;
  private generation = 0;
  private saveAbort?: AbortController;
  private readonly previewScores = new WeakMap<ServerEval, ServerEval | undefined>();

  storedEvaluation = (score: ServerEval): ServerEval | undefined =>
    this.previewScores.has(score) ? this.previewScores.get(score) : score;

  constructor(
    readonly root: AnalyseCtrl,
    readonly scopeId: () => string = () => root.persistence.scopeId(),
    private readonly makeRun: () => LocalAnalysisRun = () => new LocalAnalysisRun(),
  ) {}

  canContribute = (): boolean => this.root.persistence.canContribute() && this.root.isCevalAllowed();

  reset = () => {
    this.generation++;
    this.saveAbort?.abort();
    this.saveAbort = undefined;
    this.run?.cancel();
    this.run = undefined;
    this.restoreSnapshots();
    this.running = this.saving = this.failed = false;
    this.activeScope = undefined;
    this.pending = undefined;
    this.download = undefined;
  };

  cancel = () => {
    this.reset();
    this.root.redraw();
  };

  setDisplayMode = (mode: EvalChartDisplayMode) => {
    if (this.displayMode === mode) return;
    this.displayMode = mode;
    this.root.redraw();
  };

  toggleReanalyze = (open?: boolean) => {
    const next = open ?? !this.reanalyzeOpen;
    if (this.reanalyzeOpen === next) return;
    this.reanalyzeOpen = next;
    this.root.redraw();
  };

  openEngineSettings = () => {
    const next = !this.root.ceval.showEnginePrefs();
    this.root.ceval.showEnginePrefs(next);
    this.root.redraw();
    if (next) {
      requestAnimationFrame(() => {
        const panel = document.querySelector<HTMLElement>('.analyse__engine .xiangqi-engine-settings');
        panel?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }
  };

  available = () =>
    this.root.study?.relay || this.root.isEmbed
      ? hasStoredEvaluations(this.root.mainline)
      : hasTreeEvaluations(this.root.tree.root);

  hasAnyMoves = () => (this.root.tree.root.children?.length ?? 0) > 0;

  private restoreSnapshots(): void {
    if (!this.snapshots) return;
    for (const [node, prev] of this.snapshots) {
      if (!node.eval || !this.previewScores.has(node.eval)) continue;
      if (prev === undefined) delete node.eval;
      else node.eval = prev;
    }
    this.snapshots = undefined;
  }

  private applyLiveEvaluation(node: TreeNode, evaluation: Evaluation): void {
    const evalObj: ServerEval = {
      ...(evaluation.cp !== undefined ? { cp: evaluation.cp } : {}),
      ...(evaluation.mate !== undefined ? { mate: evaluation.mate } : {}),
      best: evaluation.variation[0],
      fen: node.fen,
      knodes: 0,
      depth: evaluation.depth,
      pvs: [],
    };
    this.previewScores.set(evalObj, node.eval);
    node.eval = evalObj;
  }

  request = async (scope: AnalysisScope = 'mainline') => {
    if (this.running || !this.canContribute()) return;
    const targets = collectAnalysisTargets(this.root.tree.root, scope, this.root.path);
    if (targets.length < 2) return;

    const generation = ++this.generation;
    const scopeId = this.scopeId();
    this.running = true;
    this.failed = false;
    this.activeScope = scope;
    this.done = 0;
    this.total = targets.length;
    this.root.cevalEnabled(false);
    this.root.ceval.reset();
    this.root.redraw();

    const { engine, search, threads, hashSize } = this.root.ceval.info();
    const settings = JSON.stringify([engine.id, search, threads, hashSize]);

    const cancelOnLeave = () => this.reset();
    window.addEventListener('pagehide', cancelOnLeave);
    try {
      if (
        !this.pending ||
        this.pending.scopeId !== scopeId ||
        this.pending.scope !== scope ||
        this.pending.settings !== settings ||
        this.pending.nodes.length !== targets.length ||
        targets.some((t, i) => t.node !== this.pending!.nodes[i])
      ) {
        this.pending = undefined;
        this.snapshots = new Map(targets.map(t => [t.node, t.node.eval]));
        this.run = this.makeRun();
        const batch = await this.run.run(
          targets,
          this.root.tree.root.ruleset!,
          (done, status) => {
            if (generation !== this.generation) return;
            this.done = done;
            this.download =
              status?.state === 'downloading' && status.total
                ? Math.floor((status.bytes * 100) / status.total)
                : undefined;
            this.root.redraw();
          },
          {
            threads,
            hashSize,
            search,
            engineId: engine.id,
            includeAdviceBranches: scope === 'mainline',
            onEvaluation: (target, evaluation) => {
              if (generation !== this.generation) return;
              this.applyLiveEvaluation(target.node, evaluation);
            },
          },
        );
        if (generation !== this.generation) return;
        this.pending = { scopeId, scope, settings, batch, nodes: targets.map(t => t.node) };
      }
      const tree = this.root.tree;
      if (
        scopeId !== this.scopeId() ||
        !this.canContribute() ||
        targets.some(({ path, node }) => !tree.pathExists(path) || tree.nodeAtPath(path) !== node)
      ) {
        this.pending = undefined;
        throw new Error('Analysis position changed');
      }
      this.saving = true;
      this.root.redraw();
      this.saveAbort = new AbortController();
      await this.root.persistence.saveBatchEvaluations(
        scopeId,
        scope,
        this.pending.batch,
        this.saveAbort.signal,
      );
      if (generation !== this.generation) return;
      this.pending = undefined;
      this.snapshots = undefined;
    } catch {
      if (generation === this.generation) {
        this.restoreSnapshots();
        this.failed = true;
      }
    } finally {
      window.removeEventListener('pagehide', cancelOnLeave);
      if (generation === this.generation) {
        this.running = this.saving = false;
        this.run = undefined;
        this.root.redraw();
      }
    }
  };
}

function svgIcon(paths: VNode[], viewBox = '0 0 24 24', className = 'study-eval-icon'): VNode {
  return h(
    `svg.${className}`,
    {
      attrs: {
        viewBox,
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.85',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
      },
    },
    paths,
  );
}

const mainLineCardIcon = () =>
  svgIcon([
    h('path', { attrs: { d: 'M3 16.5L8.5 11.5L13 14L20.5 6.5' } }),
    h('circle', { attrs: { cx: '8.5', cy: '11.5', r: '1.8', fill: 'currentColor' } }),
    h('circle', { attrs: { cx: '20.5', cy: '6.5', r: '2', fill: 'currentColor' } }),
    h('line', { attrs: { x1: '3', y1: '19.5', x2: '21', y2: '19.5', 'stroke-opacity': '0.35' } }),
  ]);

const allVariationsCardIcon = () =>
  svgIcon([
    h('path', { attrs: { d: 'M3 13H8.5C11 13 12 7.5 15 7.5H20.5' } }),
    h('path', { attrs: { d: 'M8.5 13C11 13 12 18 15 18H20.5', 'stroke-opacity': '0.82' } }),
    h('path', { attrs: { d: 'M8.5 13H20.5', 'stroke-opacity': '0.6' } }),
    h('circle', { attrs: { cx: '8.5', cy: '13', r: '2', fill: 'currentColor' } }),
    h('circle', { attrs: { cx: '20.5', cy: '7.5', r: '1.8', fill: 'currentColor' } }),
    h('circle', { attrs: { cx: '20.5', cy: '13', r: '1.6', fill: 'currentColor' } }),
    h('circle', { attrs: { cx: '20.5', cy: '18', r: '1.8', fill: 'currentColor' } }),
  ]);

const settingsCardIcon = () =>
  svgIcon([
    h('line', { attrs: { x1: '4', y1: '6', x2: '20', y2: '6' } }),
    h('line', { attrs: { x1: '4', y1: '12', x2: '20', y2: '12' } }),
    h('line', { attrs: { x1: '4', y1: '18', x2: '20', y2: '18' } }),
    h('circle', { attrs: { cx: '9', cy: '6', r: '2.1', fill: 'currentColor' } }),
    h('circle', { attrs: { cx: '15.5', cy: '12', r: '2.1', fill: 'currentColor' } }),
    h('circle', { attrs: { cx: '10.5', cy: '18', r: '2.1', fill: 'currentColor' } }),
  ]);

const refreshMiniIcon = () =>
  svgIcon(
    [
      h('path', { attrs: { d: 'M20 11a8 8 0 0 0-14.5-4.5L3 9' } }),
      h('path', { attrs: { d: 'M3 4v5h5' } }),
      h('path', { attrs: { d: 'M4 13a8 8 0 0 0 14.5 4.5L21 15' } }),
      h('path', { attrs: { d: 'M21 20v-5h-5' } }),
    ],
    '0 0 24 24',
    'study-eval-mini-icon',
  );

function buildChartState(ctrl: LocalAnalysis): EvalChartState {
  return {
    root: ctrl.root.tree.root,
    currentPly: ctrl.root.node.ply,
    activePath: ctrl.root.path,
    displayMode: ctrl.displayMode,
    notationStyle: ctrl.root.data.pref.notationStyle ?? 'english',
    labels: {
      mainLine: i18n.study.evalGraphMainLine,
      variation: n => i18n.study.variationNumber(n),
      clickToJump: i18n.study.clickToJump,
      currentMove: i18n.study.currentMove,
    },
  };
}

function progressLabel(ctrl: LocalAnalysis): string {
  if (ctrl.saving) return i18n.study.savingAnalysis;
  if (ctrl.download !== undefined) return `${i18n.study.evaluating} ${ctrl.download}%`;
  return `${i18n.study.evaluating} ${ctrl.done}/${ctrl.total}`;
}

function progressPercent(ctrl: LocalAnalysis): number {
  if (ctrl.saving) return 100;
  if (ctrl.download !== undefined) return ctrl.download;
  if (!ctrl.total) return 0;
  return Math.round((ctrl.done / ctrl.total) * 100);
}

function renderEmptyState(ctrl: LocalAnalysis): VNode {
  const root = ctrl.root;
  const canContribute = ctrl.canContribute();
  const hasMainline = root.mainline.length >= 2;
  const hasMoves = ctrl.hasAnyMoves();
  const settingsOpen = root.ceval.showEnginePrefs();

  if (!canContribute) {
    return h('div.study__eval-empty-readonly', [h('span', i18n.study.onlyContributorsCanRequestAnalysis)]);
  }

  return h('div.study__eval-empty', [
    ctrl.failed
      ? h('div.study__eval-error', { attrs: { role: 'alert' } }, [
          h('span', i18n.study.localAnalysisFailed),
          h(
            'button.study__eval-error-btn',
            {
              attrs: { type: 'button' },
              hook: bind('click', () => ctrl.request(ctrl.activeScope ?? 'mainline')),
            },
            i18n.site.retry,
          ),
          h(
            'button.study__eval-error-btn.is-muted',
            { attrs: { type: 'button' }, hook: bind('click', ctrl.cancel) },
            i18n.site.cancel,
          ),
        ])
      : undefined,
    h('div.study__eval-cards', [
      h(
        'button.button.button-metal.study__eval-card--mainline',
        {
          attrs: {
            type: 'button',
            disabled: !hasMainline,
            title: i18n.study.analyzeMainLine,
          },
          hook: bind('click', () => ctrl.request('mainline')),
        },
        [h('span', { attrs: { 'aria-hidden': 'true' } }, [mainLineCardIcon()]), i18n.study.analyzeMainLine],
      ),
      h(
        'button.button.button-metal.study__eval-card--all',
        {
          attrs: {
            type: 'button',
            disabled: !hasMoves,
            title: i18n.study.analyzeAllVariations,
          },
          hook: bind('click', () => ctrl.request('all')),
        },
        [
          h('span', { attrs: { 'aria-hidden': 'true' } }, [allVariationsCardIcon()]),
          i18n.study.analyzeAllVariations,
        ],
      ),
      h(
        'button.button.button-metal.study__eval-card--settings',
        {
          class: { active: settingsOpen },
          attrs: {
            type: 'button',
            'aria-expanded': String(settingsOpen),
            title: i18n.study.analysisSettings,
          },
          hook: bind('click', ctrl.openEngineSettings),
        },
        [h('span', { attrs: { 'aria-hidden': 'true' } }, [settingsCardIcon()]), i18n.study.analysisSettings],
      ),
    ]),
  ]);
}

function renderRunningEmpty(ctrl: LocalAnalysis): VNode {
  const pct = progressPercent(ctrl);
  return h('div.study__eval-progress-card', { attrs: { role: 'status' } }, [
    h('div.study__eval-progress-card__top', [
      h('span.study__eval-progress-card__text', progressLabel(ctrl)),
      h('span.study__eval-progress-card__pct', `${pct}%`),
    ]),
    h('div.study__eval-progress-track', [
      h('div.study__eval-progress-fill', { style: { width: `${Math.max(4, pct)}%` } }),
    ]),
    !ctrl.saving
      ? h(
          'button.study__eval-cancel-btn',
          { attrs: { type: 'button' }, hook: bind('click', ctrl.cancel) },
          i18n.site.cancel,
        )
      : undefined,
  ]);
}

function renderPopulatedGraph(ctrl: LocalAnalysis): VNode {
  const root = ctrl.root;
  const canContribute = ctrl.canContribute();
  const hasMainline = root.mainline.length >= 2;
  const hasCurrentLine = root.path !== '';
  const hasMoves = ctrl.hasAnyMoves();

  const triggerReanalyze = (scope: AnalysisScope) => {
    ctrl.reanalyzeOpen = false;
    void ctrl.request(scope);
  };

  const toolbarRight: VNode[] = [];
  if (ctrl.running) {
    const pct = progressPercent(ctrl);
    toolbarRight.push(
      h('div.study__eval-inline-progress', { attrs: { role: 'status' } }, [
        h('div.study__eval-inline-bar', [
          h('div.study__eval-inline-bar__fill', { style: { width: `${Math.max(5, pct)}%` } }),
        ]),
        h('span.study__eval-inline-text', progressLabel(ctrl)),
        !ctrl.saving
          ? h(
              'button.study__eval-pill-btn.is-cancel',
              { attrs: { type: 'button' }, hook: bind('click', ctrl.cancel) },
              i18n.site.cancel,
            )
          : undefined,
      ]),
    );
  } else if (canContribute) {
    toolbarRight.push(
      h('div.study__eval-reanalyze', { class: { 'is-open': ctrl.reanalyzeOpen } }, [
        h(
          'button.study__eval-reanalyze__toggle',
          {
            class: { 'is-active': ctrl.reanalyzeOpen },
            attrs: {
              type: 'button',
              title: i18n.study.reanalyze,
              'aria-label': i18n.study.reanalyze,
              'aria-expanded': String(ctrl.reanalyzeOpen),
            },
            hook: bind('click', () => ctrl.toggleReanalyze()),
          },
          [refreshMiniIcon()],
        ),
        h('div.study__eval-reanalyze__drawer', { attrs: { 'aria-hidden': String(!ctrl.reanalyzeOpen) } }, [
          h('div.study__eval-reanalyze__items', [
            h('span.study__eval-reanalyze__label', i18n.study.reanalyze),
            h(
              'button.study__eval-pill-btn',
              {
                attrs: {
                  type: 'button',
                  disabled: !hasMainline,
                  tabindex: ctrl.reanalyzeOpen ? '0' : '-1',
                  title: i18n.study.reanalyzeMainLine,
                },
                hook: bind('click', () => triggerReanalyze('mainline')),
              },
              i18n.study.evalGraphMainLine,
            ),
            h(
              'button.study__eval-pill-btn',
              {
                attrs: {
                  type: 'button',
                  disabled: !hasCurrentLine,
                  tabindex: ctrl.reanalyzeOpen ? '0' : '-1',
                  title: i18n.study.reanalyzeCurrentLine,
                },
                hook: bind('click', () => triggerReanalyze('currentLine')),
              },
              i18n.study.currentLine,
            ),
            h(
              'button.study__eval-pill-btn',
              {
                attrs: {
                  type: 'button',
                  disabled: !hasMoves,
                  tabindex: ctrl.reanalyzeOpen ? '0' : '-1',
                  title: i18n.study.reanalyzeAll,
                },
                hook: bind('click', () => triggerReanalyze('all')),
              },
              i18n.study.allVariations,
            ),
          ]),
        ]),
      ]),
      h(
        'button.study__eval-settings-btn',
        {
          class: { 'is-active': root.ceval.showEnginePrefs() },
          attrs: {
            type: 'button',
            title: i18n.study.analysisSettings,
            'aria-label': i18n.study.analysisSettings,
            'aria-expanded': String(root.ceval.showEnginePrefs()),
          },
          hook: bind('click', ctrl.openEngineSettings),
        },
        [settingsCardIcon()],
      ),
    );
  }

  return h('div.study__eval-panel', [
    h('div.study__eval-toolbar', [
      h(
        'div.study__eval-segmented',
        { attrs: { role: 'radiogroup', 'aria-label': i18n.site.analysisEvaluationGraphView } },
        [
          h(
            'button.study__eval-seg-btn',
            {
              class: { active: ctrl.displayMode === 'mainline' },
              attrs: {
                type: 'button',
                role: 'radio',
                'aria-checked': String(ctrl.displayMode === 'mainline'),
                title: i18n.study.evalGraphMainLine,
              },
              hook: bind('click', () => ctrl.setDisplayMode('mainline')),
            },
            i18n.study.evalGraphMainLine,
          ),
          h(
            'button.study__eval-seg-btn',
            {
              class: { active: ctrl.displayMode === 'currentLine' },
              attrs: {
                type: 'button',
                role: 'radio',
                'aria-checked': String(ctrl.displayMode === 'currentLine'),
                title: i18n.study.currentLine,
              },
              hook: bind('click', () => ctrl.setDisplayMode('currentLine')),
            },
            i18n.study.currentLine,
          ),
          h(
            'button.study__eval-seg-btn',
            {
              class: { active: ctrl.displayMode === 'all' },
              attrs: {
                type: 'button',
                role: 'radio',
                'aria-checked': String(ctrl.displayMode === 'all'),
                title: i18n.study.evalGraphAllVariants,
              },
              hook: bind('click', () => ctrl.setDisplayMode('all')),
            },
            i18n.study.allVariations,
          ),
        ],
      ),
      h('div.study__eval-toolbar-right', toolbarRight),
    ]),
    ctrl.failed
      ? h('div.study__eval-error.study__eval-error--compact', { attrs: { role: 'alert' } }, [
          h('span', i18n.study.localAnalysisFailed),
          h(
            'button.study__eval-error-btn',
            {
              attrs: { type: 'button' },
              hook: bind('click', () => ctrl.request(ctrl.activeScope ?? 'mainline')),
            },
            i18n.site.retry,
          ),
          h(
            'button.study__eval-error-btn.is-muted',
            { attrs: { type: 'button' }, hook: bind('click', ctrl.cancel) },
            i18n.site.cancel,
          ),
        ])
      : undefined,
    h('div.study__eval-canvas', {
      key: `study-eval-canvas-${ctrl.scopeId()}`,
      hook: {
        insert: vnode => {
          const el = vnode.elm as HTMLElement;
          ctrl.studyChart?.destroy();
          ctrl.studyChart = new EvalChart(el, buildChartState(ctrl), path => {
            root.userJumpIfCan(path);
            root.redraw();
          });
        },
        update: () => {
          ctrl.studyChart?.update(buildChartState(ctrl));
        },
        destroy: () => {
          ctrl.studyChart?.destroy();
          ctrl.studyChart = undefined;
        },
      },
    }),
  ]);
}

function legacyView(ctrl: LocalAnalysis): VNode {
  const root = ctrl.root;
  const controls: VNode[] = [h('p', i18n.study.browserAnalysisDescription)];
  if (ctrl.running) {
    controls.push(h('p', { attrs: { role: 'status' } }, progressLabel(ctrl)));
    if (!ctrl.saving)
      controls.push(h('button.button', { hook: bind('click', ctrl.cancel) }, i18n.site.cancel));
  } else if (ctrl.canContribute()) {
    if (ctrl.failed) controls.push(h('p', { attrs: { role: 'alert' } }, i18n.study.localAnalysisFailed));
    controls.push(
      h(
        'button.button',
        {
          attrs: { type: 'button', disabled: root.mainline.length < 2 },
          hook: bind('click', () => ctrl.request('mainline')),
        },
        ctrl.failed ? i18n.site.retry : i18n.site.requestAComputerAnalysis,
      ),
    );
    if (ctrl.failed)
      controls.push(h('button.button.button-empty', { hook: bind('click', ctrl.cancel) }, i18n.site.cancel));
  } else controls.push(h('p', i18n.study.onlyContributorsCanRequestAnalysis));
  const content: VNode[] = [h('div.study__message', controls)];
  if (root.settings.showStaticAnalysis && ctrl.available())
    content.unshift(
      h('div.study__analysis-chart', [
        h('canvas', {
          key: ctrl.scopeId(),
          hook: {
            insert: vnode => {
              const canvas = vnode.elm as HTMLCanvasElement;
              requestIdleCallbackSafe(async () => {
                const module = await site.asset.loadEsm<ChartGame>('chart.game');
                if (canvas.isConnected) ctrl.chart = await module.acpl(canvas, root.data, root.mainline);
              }, 100);
            },
            update: () => ctrl.chart?.updateData(root.data, root.mainline),
            destroy: vnode => {
              const chart = ctrl.chart;
              if (chart && chart.canvas === vnode.elm) {
                chart.destroy();
                ctrl.chart = undefined;
              }
            },
          },
        }),
      ]),
    );
  return h('div.study__server-eval', content);
}

export function view(ctrl: LocalAnalysis): VNode {
  const root = ctrl.root;
  if (root.study?.relay || root.isEmbed) return legacyView(ctrl);

  const hasTimes =
    root.data.game.moveCentis?.length ||
    root.mainline.some(n => n.elapsed !== undefined || (n.clock !== undefined && n !== root.tree.root));
  if (!hasTimes) return evaluationView(ctrl);
  const timing = ctrl.showMoveTimes;
  return h('div.study__server-eval', [
    h('div.study__eval-toolbar', [
      h(
        'div.study__eval-segmented',
        [i18n.site.computerAnalysis, i18n.site.moveTimes].map((label, index) =>
          h(
            'button.study__eval-seg-btn',
            {
              class: { active: timing === Boolean(index) },
              attrs: { type: 'button', 'aria-pressed': String(timing === Boolean(index)) },
              hook: bind('click', () => {
                ctrl.showMoveTimes = Boolean(index);
                root.redraw();
              }),
            },
            label,
          ),
        ),
      ),
    ]),
    timing ? moveTimeView(ctrl) : evaluationView(ctrl),
  ]);
}

function moveTimeView(ctrl: LocalAnalysis): VNode {
  const root = ctrl.root;
  const control = root.persistence.getTags().find(([key]) => key.toLowerCase() === 'timecontrol')?.[1];
  type ChartCanvas = HTMLCanvasElement & { moveChart?: PlyChart };
  return h(
    'div.study__analysis-chart.move-times-chart',
    {
      key: JSON.stringify([ctrl.scopeId(), control, root.mainline.map(n => [n.id, n.elapsed, n.clock])]),
    },
    [
      h('canvas', {
        attrs: { role: 'img', 'aria-label': i18n.site.moveTimes },
        hook: {
          insert: async vnode => {
            const canvas = vnode.elm as ChartCanvas;
            const module = await site.asset.loadEsm<ChartGame>('chart.game');
            if (canvas.isConnected)
              canvas.moveChart = await module.movetime(
                canvas,
                { ...root.data, tree: root.tree.root },
                false,
                control,
              );
          },
          destroy: vnode => (vnode.elm as ChartCanvas).moveChart?.destroy(),
        },
      }),
    ],
  );
}

function evaluationView(ctrl: LocalAnalysis): VNode {
  const root = ctrl.root;
  const hasGraph = root.settings.showStaticAnalysis && ctrl.available();
  if (hasGraph) return h('div.study__server-eval.study__server-eval--graph', [renderPopulatedGraph(ctrl)]);
  if (ctrl.running)
    return h('div.study__server-eval.study__server-eval--running', [renderRunningEmpty(ctrl)]);
  return h('div.study__server-eval.study__server-eval--empty', [renderEmptyState(ctrl)]);
}
