import { engineDownloadText, enginePreparing, engineProgress } from 'lib/ceval/engineProgress';
import { hl, type VNode } from 'lib/view';
import { progressBar, updateProgressBar, type ProgressBar } from 'lib/view/progressBar';

import type PuzzleCtrl from '../ctrl';
import { renderStreak, renderVote } from './after';
import { allowance } from './allowance';

interface Message {
  kind: 'play' | 'good' | 'fail' | 'win' | 'review' | 'error' | 'engine-loading';
  text: [string, string?];
  progress?: ProgressBar;
}

function message(ctrl: PuzzleCtrl): Message {
  const t = i18n.puzzle;
  const progress = ctrl.feedbackProgress.visible;
  if (ctrl.viewingSolution && ctrl.solutionBranchesUnavailable)
    return { kind: 'error', text: [i18n.site.solution, t.solutionBranchesUnavailable] };
  if (ctrl.viewingSolution || ctrl.mode === 'view')
    return ctrl.lastFeedback === 'win'
      ? { kind: 'win', text: ctrl.solvedMessage() }
      : { kind: 'review', text: [i18n.site.solution, t.reviewSolution] };
  if (ctrl.engineStatus.state === 'error')
    return { kind: 'error', text: [t.engineUnavailable, t.retryToContinue] };
  if (progress?.state === 'downloading')
    return {
      kind: 'engine-loading',
      text: [t.preparingPuzzle, engineDownloadText(progress, t)],
      progress: engineProgress(true, progress),
    };
  if (ctrl.xiangqiEngineError)
    return ctrl.xiangqiRetry === ctrl.toggleHint
      ? { kind: 'error', text: [t.hintUnavailable, t.tryAgain] }
      : { kind: 'error', text: [t.alternativeEvaluationUnavailable, t.noResultRecorded] };
  if (progress?.state === 'evaluating')
    return {
      kind: 'engine-loading',
      text: [t.evaluatingMove, progress.depth ? i18n.site.depthX(progress.depth) : ''],
      progress: {
        percent: progress.depth ? progress.percent : undefined,
        active: true,
        visible: true,
        label: t.evaluatingMove,
      },
    };
  const move = ctrl.panelMove;
  if (ctrl.lastFeedback === 'fail') {
    if (ctrl.xiangqiFailure === 'mateExceedsAllowance' && ctrl.xiangqiFailureDetail) {
      const { needed, remaining } = ctrl.xiangqiFailureDetail;
      const detail = t.movesNeeded(needed);
      return {
        kind: 'fail',
        text: [t.mateExceedsAllowance, move?.allowance ? detail : `${detail} · ${t.movesLeft(remaining)}`],
      };
    }
    return {
      kind: 'fail',
      text: [
        ctrl.failureMessage(),
        ctrl.xiangqiFailure === 'moveAllowanceExceeded' ? t.tryShorterLine : t.tryAnotherMove,
      ],
    };
  }
  if (!ctrl.waitingForMove && (move?.glyph === 'published' || move?.glyph === 'accepted')) {
    const mate = ctrl.data.puzzle.playback.objective === 'mate';
    if (move.glyph === 'published' || (mate && ctrl.xiangqiBestMove))
      return { kind: 'good', text: [t.bestMove, t.keepGoing] };
    return { kind: 'good', text: [t.goodMove, mate ? t.mateStillForced : t.advantageHeld] };
  }
  return {
    kind: 'play',
    text: [i18n.site.yourTurn, ctrl.pov === 'white' ? t.findTheBestMoveForRed : t.findTheBestMoveForBlack],
  };
}

export default function feedback(ctrl: PuzzleCtrl): VNode {
  if (ctrl.streak && ctrl.mode === 'view' && ctrl.lastFeedback !== 'win')
    return hl('div.puzzle__feedback.after', renderStreak(ctrl));

  const {
    kind,
    text: [title, detail],
    progress,
  } = message(ctrl);
  const meter = kind !== 'error' && kind !== 'review' && !ctrl.viewingSolution && allowance(ctrl);
  const general =
    kind === 'play' && hl('div.no-square', hl('piece.general.' + (ctrl.pov === 'white' ? 'red' : 'black')));
  const vote = (kind === 'win' || kind === 'review') && ctrl.data.user && !ctrl.autoNexting();
  const bar = progress && progressBar(progress);
  const description = detail !== undefined && hl('em', { key: progress ? 'progress' : 'detail' }, detail);
  if (bar && description) {
    // The first visible reading mounts these nodes through the normal render.
    // Subsequent readings leave the board, move list and controls alone.
    ctrl.feedbackProgress.refresh = () => {
      if (!bar.elm || !description.elm) return;
      const next = message(ctrl);
      if (!next.progress) return;
      description.elm.textContent = next.text[1] ?? '';
      updateProgressBar(bar.elm as HTMLElement, next.progress);
    };
  }
  return hl(
    'div.puzzle__feedback',
    {
      class: { [kind]: true },
      attrs: { 'aria-busy': String(!ctrl.viewingSolution && enginePreparing(ctrl.engineStatus)) },
    },
    [
      hl('div.player', [
        hl(
          'div.instruction',
          {
            class: { compact: title.length > 24 || (!!meter && title.length > 16) },
            attrs: { role: 'status' },
          },
          [hl('strong', title), description],
        ),
        meter && general,
        hl('div.puzzle__indicators', [!meter && general, meter, vote && renderVote(ctrl)]),
      ]),
      bar,
    ],
  );
}
