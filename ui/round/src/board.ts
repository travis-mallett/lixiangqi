import { type BoardView, type BoardInteraction, type BoardTransition } from '@lixiangqi/board';
import { h, type VNode } from 'snabbdom';

import { createXiangqiBoard, xiangqiPosition, websiteBoardPresentation, makeBoardResizable } from 'lib/board';
import { plyColor } from 'lib/game';
import { armyOfSeat } from 'lib/game/banqi';
import { janggiPremoveTargets } from 'lib/game/janggi';
import { junglePremoveTargets } from 'lib/game/jungle';
import { xiangqiPremoveTargets } from 'lib/game/xiangqiPremove';
import { ShowResizeHandle, Coords, MoveEvent } from 'lib/prefs';

import type RoundController from './ctrl';
import type { RoundData, Step } from './interfaces';
import * as util from './util';

const participant = (color: Color): string => (color === 'white' ? 'red' : 'black');

export const premovesEnabled = (data: RoundData): boolean =>
  data.pref.enablePremove && data.game.variant.key !== 'banqi';

export function playerArmy(ctrl: RoundController): string {
  const seat = ctrl.data.player.color === 'white' ? 'red' : 'black';
  return ctrl.data.game.variant.key === 'banqi' ? armyOfSeat(ctrl.stepAt(ctrl.ply).fen, seat) : seat;
}

export function interaction(ctrl: RoundController, playing: boolean = ctrl.isPlaying()): BoardInteraction {
  const { data } = ctrl;
  return playing &&
    !ctrl.analysisActive &&
    !ctrl.analysisLoading &&
    !data.janggiSetup &&
    !ctrl.replaying() &&
    !ctrl.myTimeIsUp()
    ? {
        mode: 'play',
        participant: playerArmy(ctrl),
        destinations: util.parsePossibleMoves(data.possibleMoves),
        input:
          data.pref.moveEvent === MoveEvent.Click
            ? 'click'
            : data.pref.moveEvent === MoveEvent.Drag
              ? 'drag'
              : 'both',
        showDestinations: data.pref.destination && !ctrl.blindfold(),
        onMove: ctrl.onBoardMove,
        premove: premovesEnabled(data)
          ? {
              destinations: (position, from) =>
                position.board === 'janggi'
                  ? janggiPremoveTargets(position, from)
                  : position.board === 'jungle'
                    ? junglePremoveTargets(position, from)
                    : xiangqiPremoveTargets(position, from, data.game.variant.key === 'jieqi'),
            }
          : undefined,
      }
    : { mode: 'display' };
}

function presentation(ctrl: RoundController) {
  return {
    ...websiteBoardPresentation(
      ctrl.data.pref,
      'interactive',
      participant(boardOrientation(ctrl.data, ctrl.flip)),
    ),
    coordinates: ctrl.data.pref.coords !== Coords.Hidden,
    ...(site.blindMode ? { motion: { duration: 0 }, drawing: false, coordinates: false } : {}),
  };
}

export function createRoundBoard(element: HTMLElement, ctrl: RoundController): BoardView {
  const step = util.plyStep(ctrl.data, ctrl.ply);
  const board = createXiangqiBoard(
    element,
    xiangqiPosition(step.fen, step.uci, !!step.check),
    presentation(ctrl),
    interaction(ctrl),
  );
  const firstPly = util.firstPly(ctrl.data);
  const showUntil = firstPly + 2 + Number(plyColor(firstPly) !== ctrl.data.player.color);
  makeBoardResizable(
    board,
    ctrl.isPlaying() ? ctrl.data.pref.resizeHandle : ShowResizeHandle.Always,
    ctrl.ply,
    ply => ctrl.data.game.variant.key === 'jieqi' || ply <= showUntil,
  );
  return board;
}

export function reload(ctrl: RoundController): void {
  ctrl.board.setPresentation(presentation(ctrl));
  sync(ctrl, util.plyStep(ctrl.data, ctrl.ply), ctrl.isPlaying(), { kind: 'correction' });
}

export function sync(
  ctrl: RoundController,
  step: Step,
  playing: boolean,
  transition: BoardTransition = { kind: 'confirmation' },
): void {
  ctrl.board.display(xiangqiPosition(step.fen, step.uci, !!step.check), transition);
  ctrl.board.setInteraction(interaction(ctrl, playing));
}

export const boardOrientation = (data: RoundData, flip: boolean): Color =>
  flip ? data.opponent.color : data.player.color;

export const render = (ctrl: RoundController): VNode | undefined =>
  site.blindMode
    ? undefined
    : h('div.cg-wrap.xiangqi9x10', {
        hook: {
          insert: vnode => {
            const board = createRoundBoard(vnode.elm as HTMLElement, ctrl);
            vnode.data!.board = board;
            ctrl.setBoard(board);
          },
          postpatch: (old, vnode) => {
            vnode.data!.board = old.data!.board;
          },
          destroy: vnode => (vnode.data!.board as BoardView).destroy(),
        },
      });
