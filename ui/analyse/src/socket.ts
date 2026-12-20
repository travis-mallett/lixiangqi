import { revealSuffix } from 'lib/game/jieqi';
import { requestXiangqi } from 'lib/game/xiangqiApi';
import type { RulesState } from 'lib/game/xiangqiNotation';
import { completeNode } from 'lib/tree/node';
import { childById } from 'lib/tree/ops';
import type { Shape } from 'lib/tree/types';
import { alert } from 'lib/view';

import type AnalyseCtrl from './ctrl';
import type { EvalGetData, EvalPutData, ServerEvalData } from './interfaces';
import type { AnaMove, ChapterData, EditChapterData } from './study/interfaces';
import type { FormData as StudyFormData } from './study/studyForm';

interface MoveOpts {
  write?: false;
  sticky?: false;
}

export interface ReqPosition {
  ch: string;
  path: string;
}

export interface StudySocketSendParams {
  setPath: (d: ReqPosition) => void;
  deleteNode: (d: ReqPosition & { jumpTo: string }) => void;
  reorderSibling: (d: ReqPosition & { target: string }) => void;
  promote: (d: ReqPosition & { toMainline: boolean }) => void;
  forceVariation: (d: ReqPosition & { force: boolean }) => void;
  shapes: (d: ReqPosition & { shapes: Shape[] }) => void;
  setComment: (d: ReqPosition & ({ text: string } | { id: string; title: string })) => void;
  deleteComment: (d: ReqPosition & { id: string }) => void;
  setGamebook: (d: ReqPosition & { gamebook: { deviation?: string; hint?: string } }) => void;
  toggleGlyph: (d: ReqPosition & { id: number }) => void;
  explorerGame: (d: ReqPosition & { gameId: string; insert: boolean }) => void;
  setChapter: (chapterId: string) => void;
  setRole: (d: { userId: string; role: string }) => void;
  addChapter: (d: ChapterData & { sticky?: boolean; showRatings?: boolean }) => void;
  editChapter: (d: EditChapterData) => void;
  descStudy: (desc: string) => void;
  descChapter: (d: { id: string; desc: string }) => void;
  deleteChapter: (chapterId: string) => void;
  clearAnnotations: (chapterId: string) => void;
  clearVariations: (chapterId: string) => void;
  sortChapters: (chapterIds: string[]) => void;
  setTag: (d: { chapterId: string; name: string; value: string }) => void;
  anaMove: (d: AnaMove & MoveOpts) => void;
  like: (d: { liked: boolean }) => void;
  kick: (username: string) => void;
  editStudy: (d: StudyFormData) => void;
  setTopics: (topics: string[]) => void;
  invite: (username: string) => void;
  relaySync: (sync: boolean) => void;
  leave: () => void;
}

export interface EvalCacheSocketParams {
  evalPut: (d: EvalPutData) => void;
  evalGet: (d: EvalGetData) => void;
}

export type AnalyseSocketSendParams = StudySocketSendParams &
  EvalCacheSocketParams & { startWatching: (gameId: string) => void };

export type StudySocketSend = <K extends keyof StudySocketSendParams>(
  event: K,
  ...args: Parameters<StudySocketSendParams[K]>
) => void;
export type AnalyseSocketSend = <K extends keyof AnalyseSocketSendParams>(
  event: K,
  ...args: Parameters<AnalyseSocketSendParams[K]>
) => void;

export interface Socket {
  send: AnalyseSocketSend;
  receive(type: string, data: any): boolean;
  sendAnaMove(d: AnaMove): void;
}

export function make(send: AnalyseSocketSend, ctrl: AnalyseCtrl): Socket {
  const handlers = {
    analysisProgress(data: ServerEvalData) {
      ctrl.mergeAnalysisData(data);
    },
    evalHit: ctrl.evalCache.onCloudEval,
  };

  let moveSequence = 0;
  async function sendAnaMove(req: AnaMove) {
    const sequence = ++moveSequence,
      parent = ctrl.node,
      studyData = ctrl.study?.socketSendNodeData(),
      uci = req.orig + req.dest;
    // Replaying a recorded outcome is navigation. A private branch still needs
    // a study write when the contributor chooses to record it.
    const child = childById(parent, uci + revealSuffix(req.reveal, req.captureReveal));
    if (child && !(studyData && ctrl.study?.privateMoves.has(child))) return ctrl.finishMove(child.path);
    if (studyData) {
      send('anaMove', { ...req, ...studyData });
      return;
    }
    const tree = ctrl.tree,
      chapter = ctrl.study?.vm.chapterId;
    const current = () =>
      sequence === moveSequence &&
      tree === ctrl.tree &&
      parent === ctrl.node &&
      chapter === ctrl.study?.vm.chapterId;
    try {
      const state = await requestXiangqi<RulesState & { notation: string; chineseNotation: string }>(
        '/api/analysis/move',
        {
          ...tree.positionAt(req.path),
          reveal: req.reveal,
          captureReveal: req.captureReveal,
          move: uci,
        },
      );
      if (!current()) return;
      ctrl.addNode(
        completeNode({
          ply: state.ply,
          fen: state.fen,
          state,
          uci,
          notation: state.notation,
          chineseNotation: state.chineseNotation,
        }),
        req.path,
      );
    } catch (error) {
      if (current()) {
        ctrl.reset();
        await alert(error instanceof Error ? error.message : String(error));
      }
    }
  }

  return {
    receive(type, data) {
      const handler = (handlers as SocketHandlers)[type];
      if (handler) {
        handler(data);
        return true;
      }
      return !!ctrl.study?.socketHandler(type, data);
    },
    sendAnaMove,
    send,
  };
}
