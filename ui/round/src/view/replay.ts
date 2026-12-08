import { blurIfPrimaryClick, repeater } from 'lib';
import { throttle } from 'lib/async';
import { displayColumns } from 'lib/device';
import { finished, aborted, userAnalysable, playable } from 'lib/game';
import viewStatus from 'lib/game/view/status';
import { licon } from 'lib/licon';
import {
  toggleButton as boardMenuToggleButton,
  type VNode,
  type LooseVNodes,
  type LooseVNode,
  hl,
  bind,
  onInsert,
  dataIcon,
  bindReplayEvents,
} from 'lib/view';
import { horizontalMoveListScrollPosition } from 'lib/view/horizontalMoveList';

import type RoundController from '../ctrl';
import type { Step } from '../interfaces';
import * as util from '../util';
import boardMenu from './boardMenu';
import { replayNavigation, replayMoves } from './navigation';

const scrollMax = 99999,
  moveTag = 'Z7yx',
  indexTag = 'qZM',
  indexTagUC = indexTag.toUpperCase(),
  movesTag = 'aPp',
  rmovesTag = 'i5d';

const autoScroll = throttle(100, (movesEl: HTMLElement, ctrl: RoundController) =>
  window.requestAnimationFrame(() => {
    if (ctrl.data.steps.length < 7 && !finished(ctrl.data)) return;
    let st: number | undefined;
    if (ctrl.ply < 3) st = 0;
    else if (ctrl.ply === util.lastPly(ctrl.data)) st = scrollMax;
    else {
      const plyEl = movesEl.querySelector<HTMLElement>('.a1t');
      if (plyEl)
        st =
          displayColumns() === 1
            ? horizontalMoveListScrollPosition(movesEl, plyEl)
            : plyEl.offsetTop - movesEl.offsetHeight / 2 + plyEl.offsetHeight / 2;
    }
    if (typeof st === 'number') {
      if (st === scrollMax) movesEl.scrollLeft = movesEl.scrollTop = st;
      else if (displayColumns() === 1) movesEl.scrollLeft = st;
      else movesEl.scrollTop = st;
    }
  }),
);

const renderDrawOffer = () => hl('draw', { attrs: { title: i18n.site.roundDrawOffer } }, '½?');

const renderMove = (step: Step, curPly: number, orEmpty: boolean, drawOffers: Set<number>) =>
  step
    ? hl(moveTag, { class: { a1t: step.ply === curPly } }, [
        step.san,
        drawOffers.has(step.ply) ? renderDrawOffer() : undefined,
      ])
    : orEmpty && hl(moveTag, '…');

export function renderResult(ctrl: RoundController): VNode | undefined {
  let result: string | undefined;
  if (finished(ctrl.data))
    switch (ctrl.data.game.winner) {
      case 'white':
        result = '1-0';
        break;
      case 'black':
        result = '0-1';
        break;
      default:
        result = '½-½';
    }
  if (result || aborted(ctrl.data)) {
    return hl('div.result-wrap', [
      hl('p.result', result || ''),
      hl(
        'p.status',
        {
          hook: onInsert(() => {
            if (ctrl.autoScroll) ctrl.autoScroll();
            else setTimeout(() => ctrl.autoScroll(), 200);
          }),
        },
        viewStatus(ctrl.data),
      ),
    ]);
  }
  return undefined;
}

function renderMoves(ctrl: RoundController): LooseVNodes {
  const pending = ctrl.pendingStep(),
    steps = pending ? [...ctrl.data.steps, pending] : ctrl.data.steps,
    firstPly = util.firstPly(ctrl.data),
    lastPly = util.lastPly(ctrl.data),
    indexOffset = Math.trunc(firstPly / 2) + 1,
    drawPlies = new Set(ctrl.data.game.drawOffers || []);

  if (typeof lastPly === 'undefined') return [];

  const pairs: Array<Array<any>> = [];
  let startAt = 1;
  if (firstPly % 2 === 1) {
    pairs.push([null, steps[1]]);
    startAt = 2;
  }
  for (let i = startAt; i < steps.length; i += 2) pairs.push([steps[i], steps[i + 1]]);

  const els: LooseVNodes = [],
    curPly = pending ? pending.ply : ctrl.ply;
  for (let i = 0; i < pairs.length; i++) {
    els.push(hl(indexTag, i + indexOffset));
    els.push(renderMove(pairs[i][0], curPly, true, drawPlies));
    els.push(renderMove(pairs[i][1], curPly, false, drawPlies));
  }
  els.push(renderResult(ctrl));

  return els;
}

export function analysisButton(ctrl: RoundController): LooseVNode {
  if (!ctrl.data.player.spectator && playable(ctrl.data) && ctrl.data.player.user) {
    if (ctrl.data.clock) return false;
    return hl('button.fbt.analysis', {
      attrs: {
        title: i18n.site.analysis,
        'aria-label': i18n.site.analysis,
        'data-icon': licon.Microscope,
        disabled: ctrl.analysisLoading,
      },
      hook: bind('click', () => {
        void ctrl.toggleGameAnalysis();
      }),
    });
  }
  const forecastCount = ctrl.data.forecastCount;
  return (
    userAnalysable(ctrl.data) &&
    !ctrl.data.local &&
    hl(
      'a.fbt.analysis',
      {
        class: { text: !!forecastCount },
        attrs: {
          title: i18n.site.analysis,
          href: util.analysisUrl(ctrl.data, ctrl.ply),
          'data-icon': licon.Microscope,
        },
      },
      !!forecastCount && String(forecastCount),
    )
  );
}

const goThroughMoves = (ctrl: RoundController, e: Event) => {
  const targetPly = () => parseInt((e.target as HTMLElement).getAttribute('data-ply') || '');
  repeater(
    () => {
      const ply = targetPly();
      if (!isNaN(ply)) ctrl.userJump(ply);
      ctrl.redraw();
    },
    () => isNaN(targetPly()),
  );
};

const replayEvents = (ctrl: RoundController) =>
  bindReplayEvents(
    e => {
      const target = e.target as HTMLButtonElement;
      if (target.disabled) return;
      const ply = Number(target.dataset.ply);
      if (Number.isFinite(ply)) ctrl.userJump(ply);
      ctrl.redraw();
      blurIfPrimaryClick(e);
    },
    e => goThroughMoves(ctrl, e),
  );

function renderButtons(ctrl: RoundController) {
  return replayNavigation(
    util.firstPly(ctrl.data),
    ctrl.ply,
    util.lastPly(ctrl.data),
    replayEvents(ctrl),
    recordedClockPlaybackButton(ctrl) || analysisButton(ctrl),
    boardMenuToggleButton(ctrl.menu, i18n.site.menu),
    ctrl.isLate(),
  );
}

function recordedClockPlaybackButton(ctrl: RoundController): LooseVNode {
  if (!ctrl.canToggleRecordedClockPlayback()) return;
  const playing = ctrl.recordedClockPlayback?.isPlaying() ?? false;
  const label = playing ? i18n.site.roundStopRealtimeReplay : i18n.site.roundPlayRealtimeReplay;
  return hl('button.fbt.recorded-clock-playback', {
    class: { playing },
    attrs: {
      title: label,
      'aria-label': label,
      'aria-pressed': String(playing),
      ...(playing ? {} : { 'data-icon': licon.PlayTriangle }),
    },
    hook: bind('click', ctrl.toggleRecordedClockPlayback, ctrl.redraw),
  });
}

function initMessage(ctrl: RoundController) {
  const d = ctrl.data;
  return (
    (ctrl.replayEnabledByPref() || displayColumns() > 1) &&
    playable(d) &&
    d.game.turns === 0 &&
    !d.player.spectator &&
    hl('div.message', { attrs: dataIcon(licon.InfoCircle) }, [
      hl('div', [
        d.game.variant.key === 'banqi'
          ? i18n.site[d.player.color === 'white' ? 'banqiFirstSeat' : 'banqiSecondSeat']
          : d.game.variant.key === 'janggi'
            ? i18n.site[d.player.color === 'white' ? 'janggiYouPlayCho' : 'janggiYouPlayHan']
            : i18n.site[d.player.color === 'white' ? 'youPlayTheWhitePieces' : 'youPlayTheBlackPieces'],
        d.player.color === 'white' && !d.janggiSetup && [hl('br'), hl('strong', i18n.site.itsYourTurn)],
      ]),
    ])
  );
}

export function render(ctrl: RoundController): LooseVNode {
  const d = ctrl.data,
    moves =
      ctrl.replayEnabledByPref() &&
      hl(
        movesTag,
        {
          hook: onInsert(el => {
            el.addEventListener('mousedown', e => {
              let node = e.target as HTMLElement,
                offset = -2;
              if (node.tagName !== moveTag.toUpperCase()) return;
              while ((node = node.previousSibling as HTMLElement)) {
                offset++;
                if (node.tagName === indexTagUC) {
                  if (ctrl.toSubmit) ctrl.submitMove(false);
                  ctrl.userJump(2 * parseInt(node.textContent || '') + offset);
                  ctrl.redraw();
                  break;
                }
              }
            });
            ctrl.autoScroll = () => autoScroll(el, ctrl);
            if (ctrl.ply > 2) {
              ctrl.autoScroll();
              if (displayColumns() === 1) ctrl.autoScroll();
              /* On a phone, the first `autoScroll()` sometimes doesn't fully show the current move. It's possible this
               is due to some needed data not loading in time. The second `autoScroll()` fixes the issue, since the throttle
               ensures a min wait of 100ms. */
            }
          }),
        },
        renderMoves(ctrl),
      );
  const renderMovesOrResult = moves ? moves : renderResult(ctrl);
  return (
    !ctrl.nvui &&
    hl(rmovesTag, [
      renderButtons(ctrl),
      boardMenu(ctrl),
      initMessage(ctrl) ||
        replayMoves(renderMovesOrResult, ctrl.ply, util.firstPly(d), util.lastPly(d), replayEvents(ctrl)),
    ])
  );
}
