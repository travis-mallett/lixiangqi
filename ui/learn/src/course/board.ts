import type { BoardView } from '@lixiangqi/board';
import { h, type VNode } from 'snabbdom';

import { createXiangqiBoard, makeBoardResizable, websiteBoardPresentation, xiangqiPosition } from 'lib/board';

import type { RunCtrl } from './runCtrl';

export default function courseBoard(ctrl: RunCtrl): VNode {
  const { course } = ctrl.opts;
  const level = ctrl.level;
  const classes = ['learn-xiangqi-board', 'main-board'];
  if (course.boardClass) classes.push(course.boardClass);
  const wrapClasses = ['cg-wrap'];
  if (course.boardClass) wrapClasses.push(course.boardClass);

  return h(
    `section.${classes.join('.')}`,
    {
      key: `${ctrl.stage.id}-${level.id}`,
      attrs: {
        'data-course-board': course.id,
        style: `--board-aspect-ratio: ${course.boardAspectRatio}`,
      },
    },
    [
      h(`div.${wrapClasses.join('.')}`, {
        attrs: {
          role: 'application',
          'aria-label': `${level.title}. ${ctrl.currentGoal}`,
        },
        hook: {
          insert: vnode => {
            const element = vnode.elm as HTMLElement;
            const presentation = websiteBoardPresentation(ctrl.opts.pref, 'practice', level.color);
            const ground = createXiangqiBoard(element, xiangqiPosition(ctrl.fen), {
              ...presentation,
              feedback: { ...presentation.feedback, audio: false },
            });
            if (ground.getDefinition().id === 'jungle') element.dataset.jungleCoordinates = 'true';
            makeBoardResizable(ground);

            let pointerStart: string | undefined;
            let selectedBeforeDown: string | undefined;
            let attemptsBeforeDown = 0;
            const location = (event: PointerEvent) => ground.locationAt([event.clientX, event.clientY]);
            const gradeRejectedMove = (move: string) => {
              // The board reports legal moves asynchronously. Grade only attempts it rejects here.
              if (!ctrl.currentFrame?.legalMoves.includes(move)) ctrl.onMove(move);
            };
            const onPointerDown = (event: PointerEvent) => {
              if (!event.isPrimary || event.button !== 0) return;
              pointerStart = location(event);
              selectedBeforeDown = ground.selectedLocation();
              attemptsBeforeDown = ctrl.moveAttemptCount;
            };
            const onPointerUp = (event: PointerEvent) => {
              if (!event.isPrimary || event.button !== 0) return;
              const from = pointerStart;
              const priorSelected = selectedBeforeDown;
              const handledByBoard = ctrl.moveAttemptCount !== attemptsBeforeDown;
              pointerStart = undefined;
              selectedBeforeDown = undefined;
              if (handledByBoard) return;
              const to = location(event);
              if (!from || !to || ctrl.completed || ctrl.starting || ctrl.failed) return;

              const step = ctrl.currentStep;
              if (!step) return;
              if (step.kind === 'square') {
                if (from === to) ctrl.onSelectSquare(to);
                return;
              }
              if (step.kind !== 'move') return;

              const currentPos = ground.position();
              const active = currentPos.active;
              if (from !== to) {
                if (currentPos.pieces.get(from)?.participant === active) {
                  gradeRejectedMove(`${from}${to}`);
                }
                return;
              }

              if (priorSelected && priorSelected !== to) {
                const attempted = `${priorSelected}${to}`;
                const targetPiece = currentPos.pieces.get(to);
                const switchingFriendlySelection =
                  targetPiece?.face === 'up' &&
                  targetPiece.participant === active &&
                  !step.wrongMoves?.includes(attempted);
                if (!switchingFriendlySelection) {
                  gradeRejectedMove(attempted);
                  return;
                }
              }

              ctrl.setSelectedSquare(ground.selectedLocation());
            };

            element.addEventListener('pointerdown', onPointerDown, true);
            element.addEventListener('pointerup', onPointerUp);
            ground.onDestroy(() => {
              element.removeEventListener('pointerdown', onPointerDown, true);
              element.removeEventListener('pointerup', onPointerUp);
            });

            vnode.data!.board = ground;
            ctrl.setGround(ground);
          },
          postpatch: (old, vnode) => {
            vnode.data!.board = old.data!.board;
          },
          destroy: vnode => {
            const board = vnode.data!.board as BoardView;
            board.destroy();
            if (ctrl.ground === board) ctrl.ground = undefined;
          },
        },
      }),
    ],
  );
}
