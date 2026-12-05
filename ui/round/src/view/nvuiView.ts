import { coordinateMove as moveLocations } from '@lixiangqi/board';
import { opposite } from 'chessops';

import { aiLevelName, type Player, type TopOrBottom, playable } from 'lib/game';
import { plyToTurn } from 'lib/game/chess';
import { renderClock } from 'lib/game/clock/clockView';
import { accessibleBoard, positionText } from 'lib/nvui/board';
import { renderSetting } from 'lib/nvui/setting';
import { formatClock as formatClockName } from 'lib/setup/timeControl';
import { type LooseVNodes, type VNode, hl, onInsert } from 'lib/view';

import { createRoundBoard } from '../board';
import renderCorresClock from '../corresClock/corresClockView';
import type RoundController from '../ctrl';
import type { Step } from '../interfaces';
import type { RoundNvuiContext } from '../round.nvui';
import { plyStep } from '../util';
import { renderResult } from './replay';
import { renderTableEnd, renderTablePlay, renderTableWatch } from './table';

const coordinateMove = /^([a-i](?:10|[1-9]))([a-i](?:10|[1-9]))$/i;

const sideName = (color: string): string => (color === 'white' || color === 'red' ? 'Red' : 'Black');
export function renderNvui(ctx: RoundNvuiContext): VNode {
  const { ctrl, notify, pageStyle, moveStyle } = ctx;
  notify.redraw = ctrl.redraw;

  if (!ctrl.board) {
    const board = createRoundBoard(document.createElement('div'), ctrl);
    board.setPresentation({
      ...board.getPresentation(),
      motion: { duration: 0 },
      drawing: false,
      coordinates: false,
    });
    ctrl.setBoard(board);
  }

  const board = renderBoard(ctx);
  const actions = renderActions(ctrl);
  const moveInput = ctrl.isPlaying() && !ctrl.data.janggiSetup && inputForm(ctx);
  const content =
    pageStyle.get() === 'board-actions' ? [board, moveInput, actions] : [moveInput, actions, board];

  return hl('div.nvui', [
    hl('h1', gameText(ctrl)),
    gameInfo(ctx),
    ...content,
    hl('h2', i18n.nvui.moveList),
    hl(
      'p.moves',
      { attrs: { role: 'log', 'aria-live': 'off' } },
      renderMoves(ctrl.data.steps.slice(1), moveStyle.get()),
    ),
    hl('h2', i18n.nvui.lastMove),
    hl(
      'p.lastMove',
      { attrs: { 'aria-live': 'assertive', 'aria-atomic': 'true' } },
      renderMove(plyStep(ctrl.data, ctrl.ply), moveStyle.get()),
    ),
    hl('h2', i18n.nvui.pieces),
    hl('p', positionText(ctrl.board)),
    hl('label', [noTrans('Move notation'), renderSetting(moveStyle, ctrl.redraw)]),
    hl('label', [noTrans('Page layout'), renderSetting(pageStyle, ctrl.redraw)]),
    notify.render(),
  ]);
}

function inputForm(ctx: RoundNvuiContext): VNode {
  const { ctrl, notify } = ctx;
  return hl(
    'form#move-form',
    {
      hook: onInsert(el => {
        const form = el as HTMLFormElement;
        const input = form.elements.namedItem('move') as HTMLInputElement;
        const submit = (stored = false) => {
          const raw = stored ? (ctrl.nvui?.premoveInput ?? '') : input.value;
          const move = raw.trim().toLowerCase();
          if (!stored) input.value = '';
          if (!coordinateMove.test(move)) {
            notify.set(`${i18n.nvui.invalidMove}: ${move || i18n.site.none}`);
            return;
          }
          if (ctrl.data.player.color !== ctrl.data.game.player) {
            if (ctrl.nvui) ctrl.nvui.premoveInput = move;
            notify.set(i18n.nvui.premoveRecorded(move));
            return;
          }
          if (!legalMove(ctrl, move)) {
            notify.set(`${i18n.nvui.invalidMove}: ${move}`);
            return;
          }
          ctrl.actualSendMove({ u: move }, { premove: stored });
          if (ctrl.nvui) ctrl.nvui.premoveInput = '';
        };
        form.addEventListener('submit', event => {
          event.preventDefault();
          submit();
        });
        if (ctrl.nvui) ctrl.nvui.submitMove = submit;
      }),
    },
    [
      hl('label', { attrs: { for: 'nvui-move' } }, noTrans('Move (for example h3h6 or a10a9)')),
      hl('input#nvui-move.move.mousetrap', {
        attrs: {
          name: 'move',
          type: 'text',
          inputmode: 'text',
          autocomplete: 'off',
          autofocus: true,
          pattern: '[a-iA-I](10|[1-9])[a-iA-I](10|[1-9])',
        },
      }),
      hl('button', { attrs: { type: 'submit' } }, noTrans('Play move')),
    ],
  );
}

function legalMove(ctrl: RoundController, uci: string): boolean {
  const [from, to] = moveLocations(uci);
  return ctrl.board.allowsMove(from, to);
}

function gameInfo({ ctrl }: RoundNvuiContext): VNode {
  const clocks = [anyClock(ctrl, 'bottom'), anyClock(ctrl, 'top')];
  return hl('section.game-info', [
    hl('h2', i18n.nvui.gameInfo),
    hl('p', [
      (ctrl.data.game.variant.key === 'banqi'
        ? i18n.site.banqiFirstSeat
        : ctrl.data.game.variant.key === 'janggi'
          ? i18n.site.janggiCho
          : i18n.site.red) + ' ',
      playerHtml(ctrl.playerByColor('white'), ctrl.data.game.variant.key),
    ]),
    hl('p', [
      (ctrl.data.game.variant.key === 'banqi'
        ? i18n.site.banqiSecondSeat
        : ctrl.data.game.variant.key === 'janggi'
          ? i18n.site.janggiHan
          : i18n.site.black) + ' ',
      playerHtml(ctrl.playerByColor('black'), ctrl.data.game.variant.key),
    ]),
    hl(
      'p',
      `${ctrl.data.game.ranked ? i18n.site.ranked : i18n.site.casual} ${transGamePerf(ctrl.data.game.perf)}`,
    ),
    ctrl.data.clock
      ? hl(
          'p',
          `${i18n.site.clock}: ${formatClockName(
            `${ctrl.data.clock.initial / 60}+${ctrl.data.clock.increment}`,
            ctrl.data.game.moveTime,
          )}`,
        )
      : undefined,
    hl('h2', i18n.nvui.gameStatus),
    hl(
      'div.status',
      { attrs: { role: 'status', 'aria-live': 'assertive', 'aria-atomic': 'true' } },
      ctrl.data.game.status.name === 'started' ? i18n.site.playingRightNow : renderResult(ctrl),
    ),
    clocks.some(Boolean)
      ? hl('div.clocks', [
          hl('h2', i18n.nvui.yourClock),
          hl('div.botc', clocks[0]),
          hl('h2', i18n.nvui.opponentClock),
          hl('div.topc', clocks[1]),
        ])
      : undefined,
  ]);
}

function renderActions(ctrl: RoundController): VNode {
  return hl('section.actions', [
    hl('h2', i18n.nvui.actions),
    ctrl.data.player.spectator
      ? renderTableWatch(ctrl)
      : playable(ctrl.data)
        ? renderTablePlay(ctrl)
        : renderTableEnd(ctrl),
    hl(
      'button',
      {
        attrs: { type: 'button' },
        hook: onInsert(el =>
          (el as HTMLButtonElement).addEventListener('click', () => {
            ctrl.flip = !ctrl.flip;
            ctrl.redraw();
          }),
        ),
      },
      i18n.site.flipBoard,
    ),
  ]);
}

function renderBoard({ ctrl, notify }: RoundNvuiContext): VNode {
  const color = ctrl.flip ? opposite(ctrl.data.player.color) : ctrl.data.player.color;
  return hl('section.xiangqi-board', [
    hl('h2', i18n.site.board),
    accessibleBoard(ctrl.board, notify.set, color === 'white' ? 'red' : 'black'),
  ]);
}

function renderMoves(steps: Step[], style: string): LooseVNodes {
  return steps.flatMap(step => [
    step.ply & 1 ? `${plyToTurn(step.ply)}. ` : '',
    `${renderMove(step, style)}, `,
    step.ply % 2 === 0 ? hl('br') : undefined,
  ]);
}

function renderMove(step: Step, style: string): string {
  if (!step.san) return i18n.nvui.gameStart;
  return style === 'uci' ? (step.uci ?? step.san) : step.san;
}

function anyClock(ctrl: RoundController, position: TopOrBottom): VNode | undefined {
  const player = ctrl.playerAt(position);
  return (
    (ctrl.clock && renderClock(ctrl.clock, player.color, position, _ => [])) ||
    (ctrl.data.correspondence && renderCorresClock(ctrl.corresClock!, player.color, position))
  );
}

function playerHtml(player: Player, variant?: string): VNode | string {
  if (player.ai) return aiLevelName(player.ai, variant);
  const user = player.user;
  const rank = player.rank ?? user?.rank ?? user?.perfs.xiangqi?.rank;
  if (!user) return i18n.site.anonymous;
  return hl('span', [
    hl(
      'a',
      { attrs: { href: `/@/${user.username}` } },
      `${user.title ? `${user.title} ` : ''}${user.username}`,
    ),
    rank ? ` ${rank}` : '',
  ]);
}

function gameText(ctrl: RoundController): string {
  const playerSide =
    ctrl.data.game.variant.key === 'banqi'
      ? i18n.site[ctrl.data.player.color === 'white' ? 'banqiFirstSeat' : 'banqiSecondSeat']
      : ctrl.data.game.variant.key === 'janggi'
        ? i18n.site[ctrl.data.player.color === 'white' ? 'janggiCho' : 'janggiHan']
        : sideName(ctrl.data.player.color);
  return [
    ctrl.data.game.status.name === 'started'
      ? ctrl.isPlaying()
        ? `You play ${playerSide}`
        : 'Spectating'
      : i18n.site.gameOver,
    ctrl.data.game.ranked ? i18n.site.ranked : i18n.site.casual,
    transGamePerf(ctrl.data.game.perf),
  ].join(' ');
}

const transGamePerf = (perf: string): string => (i18n.site[perf as keyof typeof i18n.site] as string) || perf;
const noTrans = (text: string): string => text;
