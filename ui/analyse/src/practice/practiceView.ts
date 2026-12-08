import type { Prop } from 'lib';
import type { Outcome } from 'lib/tree/types';
import { hl, type VNode, bind, onInsert, type MaybeVNodes } from 'lib/view';

import type AnalyseCtrl from '../ctrl';
import { renderNextChapter } from '../study/nextChapter';
import type { PracticeCtrl, Comment } from './practiceCtrl';

const commentBest = (c: Comment, ctrl: PracticeCtrl, chinese: boolean): MaybeVNodes =>
  c.best?.labels
    ? i18n.site[c.verdict === 'goodMove' ? 'anotherWasX' : 'bestWasX'].asArray(
        hl(
          'move',
          {
            hook: {
              ...onInsert(elem => {
                elem.addEventListener('click', ctrl.playCommentBest);
                elem.addEventListener('mouseover', () => ctrl.commentShape(true));
                elem.addEventListener('mouseout', () => ctrl.commentShape(false));
              }),
              destroy: () => ctrl.commentShape(false),
            },
          },
          hl('move-text', chinese ? c.best.labels.chineseNotation : c.best.labels.notation),
        ),
      )
    : [];

const renderOffTrack = (ctrl: PracticeCtrl): VNode =>
  hl('div.player.off', [
    hl('div.icon.off', '!'),
    hl('div.instruction', [
      hl('strong', i18n.site.youBrowsedAway),
      hl('div.choices', [
        hl('a', { hook: bind('click', ctrl.resume, ctrl.redraw) }, i18n.site.resumePractice),
      ]),
    ]),
  ]);

function generalPieceIcon(color: string): VNode {
  const side = color === 'red' || color === 'white' ? 'red' : 'black';
  return hl('div.no-square', hl(`piece.general.${side}`));
}

function renderEnd(root: AnalyseCtrl, end: Outcome): VNode {
  const color = end.winner || root.turnColor();
  return hl('div.player', [
    color ? generalPieceIcon(color) : hl('div.icon.off', '!'),
    hl('div.instruction', [
      hl(
        'strong',
        end.winner ? (root.node.state.checkmate ? i18n.site.checkmate : i18n.site.gameOver) : i18n.site.draw,
      ),
      end.winner
        ? hl('em', hl('color', i18n.site[end.winner === 'red' ? 'redWinsGame' : 'blackWinsGame']))
        : hl('em', i18n.site.theGameIsADraw),
    ]),
  ]);
}

function renderRunning(root: AnalyseCtrl, ctrl: PracticeCtrl): VNode {
  const hint = ctrl.hinting();
  return hl('div.player.running', [
    generalPieceIcon(root.turnColor()),
    hl('div.instruction', [
      ctrl.isMyTurn() ? hl('strong', i18n.site.yourTurn) : hl('strong', i18n.site.computerThinking),
      hl(
        'div.choices',
        ctrl.isMyTurn()
          ? hl(
              'a',
              { hook: bind('click', () => root.practice!.hint(), ctrl.redraw) },
              hint
                ? hint.mode === 'piece'
                  ? i18n.site.seeBestMove
                  : i18n.site.hideBestMove
                : i18n.site.getAHint,
            )
          : '',
      ),
    ]),
  ]);
}

export function renderCustomPearl({ ceval }: AnalyseCtrl, hardMode: boolean): VNode {
  if (hardMode) {
    const time = i18n.site.nbSeconds(
      !isFinite(ceval.storedMovetime()) ? 60 : Math.round(ceval.storedMovetime() / 1000),
    );
    return hl('div.practice-mode', [hl('p', 'Mastery'), hl('p.secondary', time)]);
  }
  return hl('div.practice-mode', [hl('p', 'Casual'), hl('p.secondary', '600 kNodes')]);
}

export const renderCustomStatus = ({ ceval }: AnalyseCtrl, hardMode: Prop<boolean>): VNode | undefined =>
  ceval.isComputing
    ? undefined
    : hl(
        'button.status.button-link',
        { hook: bind('click', () => hardMode(!hardMode())) },
        i18n.site.analysisToggleDifficulty,
      );

export default function (root: AnalyseCtrl): VNode | undefined {
  const ctrl = root.practice;
  if (!ctrl) return;
  const comment: Comment | null = ctrl.comment();
  const running: boolean = ctrl.running();
  const end = root.node.outcome();
  return hl('div.practice-box.training-box.sub-box.' + (comment ? comment.verdict : 'no-verdict'), [
    hl('div.title', i18n.site.practiceWithComputer),
    hl(
      'div.feedback',
      end ? renderEnd(root, end) : running ? renderRunning(root, ctrl) : renderOffTrack(ctrl),
    ),
    running
      ? hl(
          'div.comment',
          (end ? renderNextChapter(root) : null) ||
            (comment
              ? [
                  hl(
                    'span.verdict',
                    comment.verdict === 'goodMove' ? i18n.study.goodMove : i18n.site[comment.verdict],
                  ),
                  ' ',
                  ...commentBest(comment, ctrl, root.data.pref.notationStyle === 'chinese'),
                ]
              : [ctrl.isMyTurn() || end ? '' : hl('span.wait', i18n.site.evaluatingYourMove)]),
        )
      : null,
  ]);
}
