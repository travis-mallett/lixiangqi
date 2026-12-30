import { h, type VNode } from 'snabbdom';

import {
  abortable,
  aiLevelName,
  playable,
  drawableSwiss,
  resignable,
  takebackable,
  type TopOrBottom,
} from 'lib/game';
import { renderAdjudication } from 'lib/game/view/adjudication';
import { licon, type LiconValue } from 'lib/licon';
import {
  type LooseVNodes,
  hl,
  bind,
  bindSubmit,
  bindNonPassive,
  preventRepeatedEnter,
  toggleButton as boardMenuToggleButton,
  dataIcon,
} from 'lib/view';

import { interaction } from '../board';
import type RoundController from '../ctrl';
import * as button from './button';
import { anyClockView, banqiTimedArmyView, janggiPointsView } from './clock';
import renderExpiration from './expiration';
import { renderPlayGuideMobileButton } from './playGuide';
import { render as renderReplay, analysisButton } from './replay';
import { tableView } from './room';
import { userHtml } from './user';

function renderPlayer(ctrl: RoundController, position: TopOrBottom) {
  if (ctrl.nvui) return undefined;
  const player = ctrl.playerAt(position);
  return player.ai
    ? h('div.user-link.online.ruser.ruser-' + position, [
        h('icon.line'),
        h('name', aiLevelName(player.ai, ctrl.data.game.variant.key)),
      ])
    : userHtml(ctrl, player, position);
}

const isLoading = (ctrl: RoundController): boolean => ctrl.loading || ctrl.redirecting;

const loader = () => h('icon.ddloader');

function janggiFormation(ctrl: RoundController) {
  const { player, game, janggiSetup } = ctrl.data;
  if (player.color !== janggiSetup) return hl('p.janggi-formation', i18n.site.janggiWaiting);
  return hl(
    'form.janggi-formation',
    {
      hook: bindSubmit(async event => {
        const form = event.currentTarget as HTMLFormElement;
        const button = form.querySelector('button')!;
        button.disabled = true;
        const choice = (form.elements.namedItem('left') as HTMLInputElement).checked ? 1 : 0;
        const right = (form.elements.namedItem('right') as HTMLInputElement).checked ? 2 : 0;
        try {
          const result = await fetch(`/round/${game.id}${player.id}/janggi-formation/${choice + right}`, {
            method: 'POST',
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
          });
          if (!result.ok) throw new Error();
          site.reload();
        } catch {
          button.disabled = false;
          form.querySelector('[role="status"]')!.textContent = i18n.site.janggiSetupFailed;
        }
      }),
    },
    [
      hl('fieldset', [
        hl('legend', i18n.site.janggiFormation),
        hl('label', [
          hl('input', { attrs: { type: 'checkbox', name: 'left' } }),
          ' ',
          i18n.site.janggiSwapLeft,
        ]),
        hl('label', [
          hl('input', { attrs: { type: 'checkbox', name: 'right' } }),
          ' ',
          i18n.site.janggiSwapRight,
        ]),
      ]),
      hl('button.button', { attrs: { type: 'submit' } }, i18n.site.save),
      hl('p', { attrs: { role: 'status' } }),
    ],
  );
}

const renderTableWith = (ctrl: RoundController, buttons: LooseVNodes[]) => {
  const notice = renderAdjudication(
    ctrl.data.game,
    !ctrl.replaying() && ctrl.data.game.termination !== 'janggi-points',
  );
  return [
    renderReplay(ctrl),
    (notice || buttons.find(x => !!x)) && hl('div.rcontrols', [notice, ...buttons]),
  ];
};

export const renderTableEnd = (ctrl: RoundController): LooseVNodes =>
  renderTableWith(ctrl, [
    isLoading(ctrl)
      ? loader()
      : button.backToTournament(ctrl) || button.backToSwiss(ctrl) || button.followUp(ctrl),
  ]);

export const renderTableWatch = (ctrl: RoundController): LooseVNodes =>
  renderTableWith(ctrl, [
    isLoading(ctrl) ? loader() : playable(ctrl.data) ? undefined : button.watcherFollowUp(ctrl),
  ]);

export const renderQuestion = (ctrl: RoundController): { promptVNode?: VNode; isQuestion?: boolean } => {
  const o = ctrl.question();
  if (!o) return {};

  const btn = (tpe: 'yes' | 'no', icon: LiconValue, text: string, action: () => void) =>
    ctrl.nvui
      ? hl('button', { hook: bind('click', action) }, text)
      : hl(`a.${tpe}`, { attrs: dataIcon(icon), hook: bind('click', action) });

  const noBtn = o.no && btn('no', o.no.icon || licon.X, o.no.text || i18n.site.decline, o.no.action);
  const yesBtn =
    o.yes && btn('yes', o.yes.icon || licon.Checkmark, o.yes.text || i18n.site.accept, o.yes.action);

  return {
    promptVNode: hl('div.question', { key: o.key ?? o.prompt }, [noBtn, hl('p', o.prompt), yesBtn]),
    isQuestion: o.no !== undefined || o.yes !== undefined,
  };
};

export const renderTablePlay = (ctrl: RoundController): LooseVNodes => {
  if (ctrl.analysisActive) return [ctrl.gameAnalysis!.panel()];
  const passSquare = () => {
    const play = interaction(ctrl);
    return play.mode === 'play'
      ? [...play.destinations].find(([from, destinations]) => destinations.includes(from))?.[0]
      : undefined;
  };
  const d = ctrl.data,
    loading = isLoading(ctrl),
    { promptVNode, isQuestion } = renderQuestion(ctrl),
    icons =
      loading || isQuestion
        ? []
        : [
            abortable(d)
              ? button.standard(ctrl, undefined, licon.X, i18n.site.abortGame, 'abort')
              : ['banqi', 'jieqi'].includes(d.game.variant.key)
                ? undefined
                : button.standard(
                    ctrl,
                    d => ({ enabled: takebackable(d) }),
                    licon.Back,
                    i18n.site.proposeATakeback,
                    'takeback-yes',
                    ctrl.takebackYes,
                  ),
            d.game.variant.key === 'janggi'
              ? h(
                  'button.fbt',
                  {
                    attrs: { disabled: !passSquare() },
                    hook: bind('click', () => {
                      const from = passSquare();
                      if (from) ctrl.onBoardMove({ from, to: from, premove: false, controlKey: false });
                    }),
                  },
                  i18n.site.passTurn,
                )
              : ctrl.drawConfirm
                ? button.drawConfirm(ctrl)
                : ctrl.data.game.threefold
                  ? button.claimThreefold(ctrl, d => {
                      const threefoldable = drawableSwiss(d);
                      return {
                        enabled: threefoldable,
                        overrideHint: threefoldable ? undefined : i18n.site.noDrawBeforeSwissLimit,
                      };
                    })
                  : button.standard(
                      ctrl,
                      d => ({
                        enabled: ctrl.canOfferDraw(),
                        overrideHint: drawableSwiss(d) ? undefined : i18n.site.noDrawBeforeSwissLimit,
                      }),
                      licon.OneHalf,
                      i18n.site.offerDraw,
                      'draw-yes',
                      () => ctrl.offerDraw(true),
                    ),
            ctrl.resignConfirm
              ? button.resignConfirm(ctrl)
              : button.standard(
                  ctrl,
                  d => ({ enabled: resignable(d) }),
                  licon.FlagOutline,
                  i18n.site.resign,
                  'resign',
                  () => ctrl.resign(true),
                ),
            analysisButton(ctrl),
            renderPlayGuideMobileButton(ctrl),
            boardMenuToggleButton(ctrl.menu, i18n.site.menu),
          ],
    buttons = loading
      ? [loader()]
      : [promptVNode, button.opponentGone(ctrl), button.threefoldSuggestion(ctrl)];
  return [
    ctrl.data.janggiSetup ? janggiFormation(ctrl) : renderReplay(ctrl),
    hl('div.rcontrols', [
      renderAdjudication(ctrl.data.game, !ctrl.replaying()),
      hl(
        'div.ricons',
        {
          class: { confirm: !!(ctrl.drawConfirm || ctrl.resignConfirm), empty: !icons.length },
          hook: bindNonPassive('keydown', preventRepeatedEnter),
        },
        icons,
      ),
      buttons,
    ]),
  ];
};

export const renderTable = (ctrl: RoundController): LooseVNodes =>
  tableView([
    renderExpiration(ctrl),
    renderPlayer(ctrl, 'top'),
    ctrl.analysisActive
      ? [ctrl.gameAnalysis!.panel()]
      : ctrl.data.player.spectator
        ? renderTableWatch(ctrl)
        : playable(ctrl.data)
          ? renderTablePlay(ctrl)
          : renderTableEnd(ctrl),
    renderPlayer(ctrl, 'bottom'),
    /* render clocks after players so they display on top of them in col1,
     * since they occupy the same grid cell. This is required to avoid
     * having two columns with min-content, which causes the horizontal moves
     * to overflow: it couldn't be contained in the parent anymore */
    anyClockView(ctrl, 'top'),
    anyClockView(ctrl, 'bottom'),
    janggiPointsView(ctrl, 'top'),
    janggiPointsView(ctrl, 'bottom'),
    banqiTimedArmyView(ctrl),
  ]);
