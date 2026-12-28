import { isEmpty } from 'lib';
import { displayColumns } from 'lib/device';
import { cont as contRoute } from 'lib/game/router';
import { licon } from 'lib/licon';
import { domDialog, bind, dataIcon, hl, type VNode } from 'lib/view';

import type { AutoplayDelay } from '@/autoplay';
import type AnalyseCtrl from '@/ctrl';
import { renderSaveToStudyForm } from '@/pgn/share';

import { showSettingsDialog } from './settingsView';

interface AutoplaySpeed {
  name: keyof I18n['site'];
  delay: AutoplayDelay;
}

const baseSpeeds: AutoplaySpeed[] = [
  { name: 'fast', delay: 1000 },
  { name: 'slow', delay: 5000 },
];

const realtimeSpeed: AutoplaySpeed = {
  name: 'realtimeReplay',
  delay: 'realtime',
};

const cplSpeed: AutoplaySpeed = {
  name: 'byCPL',
  delay: 'cpl',
};

function autoplayButtons(ctrl: AnalyseCtrl): VNode {
  const d = ctrl.data;
  const speeds = [
    ...baseSpeeds,
    ...(d.game.speed !== 'correspondence' && !isEmpty(d.game.moveCentis) ? [realtimeSpeed] : []),
    ...(d.analysis ? [cplSpeed] : []),
  ];
  return hl(
    'div.autoplay',
    speeds.map(speed => {
      const active = ctrl.autoplay.getDelay() === speed.delay;
      return hl(
        'button.button',
        {
          key: speed.delay,
          attrs: { type: 'button', 'aria-pressed': String(active) },
          class: { active, 'button-empty': !active },
          hook: bind('click', () => ctrl.togglePlay(speed.delay), ctrl.redraw),
        },
        String(i18n.site[speed.name]),
      );
    }),
  );
}

export function view(ctrl: AnalyseCtrl): VNode {
  const d = ctrl.data,
    canContinue = !ctrl.ongoing,
    canPractice = ctrl.isCevalAllowed() && !ctrl.isEmbed && !ctrl.isGamebook() && !ctrl.practice,
    canRetro = ctrl.hasFullComputerAnalysis() && !ctrl.isEmbed && !ctrl.retro,
    linkAttrs = { rel: ctrl.isEmbed ? '' : 'nofollow', target: ctrl.isEmbed ? '_blank' : '' };

  const tools = [
    hl('div.action-menu__tools', [
      hl(
        'button',
        {
          hook: bind('click', () => {
            ctrl.flip();
            ctrl.actionMenu.toggle();
            ctrl.redraw();
          }),
          attrs: { type: 'button', 'data-icon': licon.ChasingArrows, title: i18n.site.analysisFlipHotkey },
        },
        i18n.site.flipBoard,
      ),
      !ctrl.ongoing &&
        hl(
          'a',
          {
            attrs: {
              href: d.userAnalysis
                ? '/editor?' +
                  new URLSearchParams({
                    fen: ctrl.node.fen,
                    variant: d.game.variant.key,
                    color: ctrl.bottomColor(),
                  })
                : `/${d.game.id}/edit?fen=${ctrl.node.fen}`,
              'data-icon': licon.Pencil,
              ...linkAttrs,
            },
          },
          i18n.site.boardEditor,
        ),
      displayColumns() === 1 &&
        canPractice &&
        hl(
          'button',
          {
            key: 'practice',
            hook: bind('click', () => ctrl.togglePractice()),
            attrs: { type: 'button', ...dataIcon(licon.Bullseye) },
          },
          i18n.site.practiceWithComputer,
        ),
      canRetro &&
        hl(
          'button',
          {
            key: 'retro',
            hook: bind('click', ctrl.toggleRetro, ctrl.redraw),
            attrs: { type: 'button', ...dataIcon(licon.GraduateCap) },
          },
          i18n.site.learnFromYourMistakes,
        ),
      canContinue &&
        hl(
          'button',
          {
            key: 'continue',
            hook: bind('click', () =>
              domDialog({
                cash: $('.continue-with.g_' + d.game.id),
                modal: true,
                show: true,
                easyClose: 'clickOutside',
              }),
            ),
            attrs: { type: 'button', ...dataIcon(licon.Swords) },
          },
          i18n.site.continueFromHere,
        ),
      renderSaveToStudyForm(ctrl, 'menu'),
      ctrl.idbTree.movesDirty &&
        hl(
          'button',
          {
            key: 'clear',
            attrs: {
              type: 'button',
              title: i18n.site.clearSavedMoves,
              'data-icon': licon.Trash,
            },
            hook: bind('click', () => ctrl.idbTree.clear('moves')),
          },
          i18n.site.clearSavedMoves,
        ),
      hl(
        'button',
        {
          attrs: { type: 'button', 'data-icon': licon.Gear, title: i18n.site.settings },
          on: { click: () => showSettingsDialog(ctrl) },
        },
        i18n.site.settings,
      ),
    ]),
  ];

  return hl('div.action-menu.sub-box.reduced', [
    hl('div.title', i18n.site.analysis),
    hl('div.inner', [
      tools,
      ctrl.mainline.length > 4 && [hl('h2', i18n.site.replayMode), autoplayButtons(ctrl)],
      canContinue &&
        hl('div.continue-with.none.g_' + d.game.id, [
          hl(
            'a.button',
            {
              attrs: {
                href: d.userAnalysis
                  ? '/?fen=' + ctrl.encodeNodeFen() + '#ai'
                  : contRoute(d, 'ai') + '?fen=' + ctrl.node.fen,
                ...linkAttrs,
              },
            },
            i18n.site.playAgainstComputer,
          ),
          hl(
            'a.button',
            {
              attrs: {
                href: d.userAnalysis
                  ? '/?fen=' + ctrl.encodeNodeFen() + '#friend'
                  : contRoute(d, 'friend') + '?fen=' + ctrl.node.fen,
                ...linkAttrs,
              },
            },
            i18n.site.challengeAFriend,
          ),
        ]),
    ]),
  ]);
}
