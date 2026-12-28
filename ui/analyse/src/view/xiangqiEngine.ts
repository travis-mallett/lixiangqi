import {
  AnalysisSuggestions,
  analysisEngineConfig,
  analysisSuggestionElements,
  createAnalysisEngineView,
  createAnalysisGauge,
  createJieqiEngineSelection,
  createSharedAnalysisSettings,
  loadEngineSettings,
  saveEngineSettings,
  updateAnalysisEngineIdentity,
  type EngineSettings,
} from 'lib/ceval';
import { jieqiEngines, type JieqiEngineId } from 'lib/ceval/engines/jieqiEngines';
import { CevalState } from 'lib/ceval/types';
import { banqiActionLabel } from 'lib/game/banqi';
import { hl, type VNode } from 'lib/view';
import { updateProgressBar } from 'lib/view/progressBar';

import type AnalyseCtrl from '@/ctrl';

class StudyEngineView {
  readonly engine = createAnalysisEngineView();
  readonly gauge = createAnalysisGauge();
  private readonly elements = analysisSuggestionElements(this.engine, this.gauge);
  private readonly suggestions: AnalysisSuggestions;
  private readonly lifetime = new window.AbortController();
  private positionKey = '';
  private chapterKey = '';
  private settingsKey = '';
  private engineSettings: EngineSettings;
  mounts = 0;

  constructor(private readonly ctrl: AnalyseCtrl) {
    this.engineSettings = loadEngineSettings(this.variantKey());
    this.suggestions = new AnalysisSuggestions(
      ctrl.node.fen,
      () => ctrl.getOrientation(),
      () => ctrl.ceval.search.multiPv,
      this.elements,
    );
    this.suggestions.setPreviewEnabled(this.engineSettings.showLinesPreview);
    this.engine
      .querySelector<HTMLInputElement>('input')!
      .addEventListener('change', event => ctrl.cevalEnabled((event.target as HTMLInputElement).checked));
    this.engine.querySelector('button')!.addEventListener('click', () => {
      ctrl.ceval.showEnginePrefs.toggle();
      ctrl.redraw();
    });
    this.elements.moreLines.addEventListener('click', () => this.suggestions.toggleExpanded());

    document.addEventListener(
      'pointerdown',
      event => {
        if (!ctrl.ceval.showEnginePrefs()) return;
        const target = event.target as Element | null;
        if (
          !target ||
          this.engine.contains(target) ||
          target.closest('.study__eval-card--settings, .study__eval-settings-btn')
        )
          return;
        ctrl.ceval.showEnginePrefs(false);
        ctrl.redraw();
      },
      { signal: this.lifetime.signal },
    );
    this.engine.addEventListener(
      'keydown',
      event => {
        if (event.key === 'Escape' && ctrl.ceval.showEnginePrefs()) {
          ctrl.ceval.showEnginePrefs(false);
          ctrl.redraw();
          this.engine.querySelector<HTMLButtonElement>('.xiangqi-icon-button')?.focus();
        }
      },
      { signal: this.lifetime.signal },
    );
  }

  private variantKey(): string {
    return this.ctrl.variantKey ?? this.ctrl.ceval.opts?.variant?.key ?? 'xiangqi';
  }

  update(): void {
    const ctrl = this.ctrl;
    const variant = this.variantKey();
    const position = ctrl.tree.positionAt(ctrl.path);
    const key = JSON.stringify(position);
    if (key !== this.positionKey) {
      this.positionKey = key;
      this.suggestions.setPosition(ctrl.node.fen, position, moves => ctrl.playUciList(moves));
    }
    const chapterKey = ctrl.study?.currentChapter()?.id ?? ctrl.tree.root.fen;
    if (chapterKey !== this.chapterKey) {
      this.chapterKey = chapterKey;
      this.suggestions.resetEvaluation();
    }
    const settingsKey = `${variant}:${ctrl.ceval.engines.active().id}`;
    if (settingsKey !== this.settingsKey) {
      this.settingsKey = settingsKey;
      this.engineSettings = loadEngineSettings(variant);
      this.suggestions.setPreviewEnabled(this.engineSettings.showLinesPreview);
      const restart = () => {
        ctrl.clearCeval();
        ctrl.redraw();
      };
      const activeEngine = ctrl.ceval.engines.active();
      const jieqiId: JieqiEngineId =
        activeEngine.id in jieqiEngines ? (activeEngine.id as JieqiEngineId) : 'abjchess';
      const config = analysisEngineConfig(variant, jieqiId);
      const settings = createSharedAnalysisSettings({
        variant,
        values: {
          ...this.engineSettings,
          multiPv: Math.min(ctrl.ceval.storedPv(), config.maxMultiPv),
          threads: ctrl.ceval.info().threads,
          hashSize: ctrl.ceval.info().hashSize,
        },
        maxThreads: ctrl.ceval.maxThreads,
        recommendedThreads: ctrl.ceval.recommendedThreads,
        maxHash: activeEngine.maxHash ?? 256,
        maxMultiPv: config.maxMultiPv,
        onChange: (setting, value) => {
          this.engineSettings = { ...this.engineSettings, [setting]: value };
          saveEngineSettings(variant, this.engineSettings);
          switch (setting) {
            case 'showLinesPreview':
              this.suggestions.setPreviewEnabled(Boolean(value));
              break;
            case 'multiPv':
              ctrl.ceval.storedPv(Number(value));
              restart();
              break;
            case 'threads':
              ctrl.ceval.setThreads(Number(value));
              restart();
              break;
            case 'hashSize':
              ctrl.ceval.setHashSize(Number(value));
              restart();
              break;
            case 'depth':
            case 'useCloud':
              restart();
              break;
            case 'arrowUpdates':
              ctrl.redraw();
              break;
          }
        },
        analyseLine: !ctrl.isEmbed
          ? {
              disabled: !ctrl.localAnalysis.canContribute() || ctrl.path === '',
              onClick: () => {
                ctrl.ceval.showEnginePrefs(false);
                ctrl.redraw();
                void ctrl.localAnalysis.request('currentLine');
              },
            }
          : undefined,
      });
      if (variant === 'jieqi') {
        const engineSelection = createJieqiEngineSelection(ctrl.ceval.selectEngine);
        engineSelection.querySelector('select')!.value = jieqiId;
        settings.prepend(engineSelection);
      }
      this.engine.querySelector('.xiangqi-engine-settings')!.replaceWith(settings);
      updateAnalysisEngineIdentity(this.engine, this.gauge, config);
    }

    const settings = this.engine.querySelector<HTMLElement>('.xiangqi-engine-settings')!;
    settings.hidden = !ctrl.ceval.showEnginePrefs();
    const analyseLineBtn = settings.querySelector<HTMLButtonElement>('button[data-action="analyse-line"]');
    if (analyseLineBtn) {
      analyseLineBtn.disabled =
        !ctrl.localAnalysis.canContribute() || ctrl.path === '' || ctrl.localAnalysis.running;
    }

    const enabled = !!ctrl.cevalEnabled();
    this.engine.querySelector<HTMLInputElement>('input')!.checked = enabled;
    this.engine.querySelector('button')!.setAttribute('aria-expanded', String(ctrl.ceval.showEnginePrefs()));
    const outcome = ctrl.node.outcome();
    const allowed = ctrl.isCevalAllowed();
    const canReveal = allowed && !ctrl.study?.hideMoves() && !ctrl.retro?.isSolving();
    const evaluation =
      !outcome && enabled && !ctrl.awaitingBook
        ? ctrl.threatMode()
          ? ctrl.node.threat
          : ctrl.node.ceval
        : undefined;
    if (outcome && canReveal && ctrl.showEvaluation()) this.suggestions.setOutcome(outcome);
    else {
      const score = !outcome && allowed && !ctrl.awaitingBook && ctrl.allowedEval();
      if (outcome || ctrl.awaitingBook || (!score && (!allowed || !enabled)))
        this.suggestions.resetEvaluation();
      this.suggestions.setEvaluation(score ? { redCp: score.cp, redMate: score.mate } : undefined);
    }
    const bookResult = !outcome && enabled && canReveal && !ctrl.practice && ctrl.bookResult;
    const name = ctrl.ceval.engines.active().name;
    const source = bookResult ? 'ChessDB' : name;
    this.engine.querySelector('.xiangqi-engine__name')!.textContent = bookResult
      ? i18n.site.cloudAnalysis
      : i18n.site.engineOnDevice(name);
    this.gauge.setAttribute('aria-label', i18n.site.engineRedEvaluation(source));
    if (bookResult) {
      this.suggestions.renderExplorer(bookResult, moves => ctrl.playUciList(moves));
      this.elements.engineStatus.textContent = i18n.study.openingBook;
      this.elements.cloudBadge.textContent = 'ChessDB';
      this.elements.cloudBadge.title = bookResult.source;
    } else if (evaluation && canReveal && !ctrl.practice) {
      this.suggestions.renderEngine(
        {
          engine: ctrl.ceval.engines.active().name,
          depth: evaluation.depth,
          nodes: evaluation.nodes ?? 0,
          nps: 0,
          timeMs: 'millis' in evaluation ? (evaluation.millis ?? 0) : 0,
          score: { redCp: evaluation.cp, redMate: evaluation.mate },
          lines: evaluation.pvs.map((pv, index) => ({
            multipv: index + 1,
            depth: evaluation.depth,
            seldepth: evaluation.depth,
            score: { redCp: pv.cp, redMate: pv.mate },
            pvMoves: pv.moves,
            wxfMoves: ctrl.variantKey === 'banqi' ? pv.moves.map(banqiActionLabel) : [],
          })),
        },
        moves => ctrl.playUciList(moves),
        ctrl.ceval.state === CevalState.Idle,
      );
      this.elements.cloudBadge.textContent = 'CLOUD';
      this.elements.cloudBadge.removeAttribute('title');
      this.elements.cloudBadge.hidden = !('cloud' in evaluation && evaluation.cloud);
    } else {
      this.elements.cloudBadge.hidden = true;
      this.suggestions.clearResults();
      this.elements.engineStatus.textContent = ctrl.ceval.isComputing
        ? i18n.site.calculatingMoves
        : i18n.site.inLocalBrowser;
    }
    const search = ctrl.ceval.search.by;
    const download = ctrl.ceval.download;
    const percent = download
      ? download.total
        ? (download.bytes / download.total) * 100
        : undefined
      : ctrl.ceval.state === CevalState.Loading
        ? undefined
        : !ctrl.ceval.isComputing && evaluation
          ? 100
          : 'movetime' in search
            ? (100 * (evaluation && 'millis' in evaluation ? (evaluation.millis ?? 0) : 0)) / search.movetime
            : 'depth' in search
              ? (100 * (evaluation?.depth ?? 0)) / search.depth
              : (100 * (evaluation?.nodes ?? 0)) / search.nodes;
    updateProgressBar(this.engine.querySelector<HTMLElement>('.bar')!, {
      visible: !bookResult && (!!ctrl.cevalEnabled() || !!download),
      active: ctrl.ceval.isComputing || ctrl.ceval.state === CevalState.Loading,
      label: ctrl.ceval.state === CevalState.Loading ? i18n.site.loadingEngine : i18n.site.calculatingMoves,
      percent,
      threat: ctrl.threatMode(),
    });
    if (bookResult) return;
    if (ctrl.ceval.state === CevalState.Failed)
      this.elements.engineStatus.textContent = i18n.site.engineLoadingFailed;
    else if (ctrl.ceval.state === CevalState.Loading)
      this.elements.engineStatus.textContent = i18n.site.loadingEngine;
  }

  destroy(): void {
    this.ctrl.cancelBook();
    this.lifetime.abort();
    this.suggestions.destroy();
  }
}

const views = new WeakMap<AnalyseCtrl, StudyEngineView>();
function view(ctrl: AnalyseCtrl): StudyEngineView {
  let result = views.get(ctrl);
  if (!result) {
    result = new StudyEngineView(ctrl);
    views.set(ctrl, result);
  }
  return result;
}

function release(ctrl: AnalyseCtrl): void {
  const shared = views.get(ctrl);
  if (shared && --shared.mounts === 0) {
    shared.destroy();
    views.delete(ctrl);
  }
}

export function renderXiangqiEngine(ctrl: AnalyseCtrl): VNode[] {
  const update = (vnode: VNode) => {
    const shared = view(ctrl);
    if (shared.engine.parentElement !== vnode.elm) (vnode.elm as HTMLElement).append(shared.engine);
    shared.update();
  };
  return [
    hl('div.analyse__engine', {
      hook: {
        insert: vnode => {
          view(ctrl).mounts++;
          update(vnode);
        },
        postpatch: (_old, vnode) => update(vnode),
        destroy: () => release(ctrl),
      },
    }),
  ];
}

export function renderXiangqiGauge(ctrl: AnalyseCtrl): VNode {
  const update = (vnode: VNode) => {
    const shared = view(ctrl);
    shared.gauge.classList.add('eval-gauge');
    if (vnode.elm !== shared.gauge) (vnode.elm as HTMLElement).replaceWith(shared.gauge);
    vnode.elm = shared.gauge;
    shared.update();
  };
  return hl('div.eval-gauge.xiangqi-eval', {
    hook: {
      insert: vnode => {
        view(ctrl).mounts++;
        update(vnode);
      },
      postpatch: (_old, vnode) => update(vnode),
      destroy: () => release(ctrl),
    },
  });
}
