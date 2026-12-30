import { coordinateMove, moveDestinations, type BoardMark, type BoardView } from '@lixiangqi/board';

import { xiangqiPosition } from 'lib/board';
import { trackTraffic, trafficActivity, trafficAttemptId } from 'lib/traffic';

import { makeAppleMark } from '../apple';
import congrats from '../run/congrats';
import * as sound from '../sound';
import { hashNavigate } from './routing';
import { levelScore } from './score';
import type { CourseFrame, CourseLevel, CourseOpts, CourseStage, CourseStep } from './types';

export class RunCtrl {
  private trafficAttempt = trafficAttemptId();
  private trafficPractice = false;
  ground?: BoardView;
  fen = '';
  step = 0;
  playedMoves: string[] = [];
  selectedSquare?: string;
  highlightedSquares: string[] = [];
  moveAttemptCount = 0;
  completed = false;
  starting = false;
  stageFinished = false;
  mistakes = 0;
  earnedScore = 0;
  completionText = '';
  failed = false;
  hintRevealed = false;
  answerRevealed = false;
  failureMessage = '';
  validation: 'loading' | 'ready' | 'invalid' = 'loading';
  validationError = '';
  private frames: CourseFrame[] = [];
  private validationGeneration = 0;
  private completionTimer?: number;
  private advanceTimer?: number;

  constructor(
    readonly opts: CourseOpts,
    readonly redraw: () => void,
  ) {
    this.initializeLevel();
  }

  get course() {
    return this.opts.course;
  }

  get stage(): CourseStage {
    return this.course.stageById[this.opts.stageId ?? this.course.availableStages[0].id];
  }

  get level(): CourseLevel {
    return this.stage.levels[(this.opts.levelId ?? 1) - 1];
  }

  get currentStep(): CourseStep | undefined {
    return this.completed ? undefined : this.level.steps[this.step];
  }

  get currentFrame(): CourseFrame | undefined {
    return this.frames[this.playedMoves.length];
  }

  get currentGoal(): string {
    return this.currentStep?.prompt ?? this.level.goal;
  }

  get isPractice(): boolean {
    return !!(this.currentStep?.hint && this.course.labels.hints);
  }

  showHint = () => {
    if (!this.isPractice) return;
    this.hintRevealed = true;
    this.redraw();
  };

  showAnswer = () => {
    if (!this.isPractice || !this.hintRevealed) return;
    this.answerRevealed = true;
    this.highlightedSquares = [];
    this.syncGround();
    this.redraw();
  };

  private resetHints() {
    this.hintRevealed = false;
    this.answerRevealed = false;
  }

  get isReadingLevel(): boolean {
    return this.level.steps.length === 1 && this.level.steps[0]?.kind === 'reading';
  }

  initializeLevel = () => {
    this.trafficAttempt = trafficAttemptId();
    this.trafficPractice = false;
    if (this.opts.stageId !== null) {
      trafficActivity(this.isReadingLevel ? 'lesson.read' : 'lesson.practice', this.trafficAttempt, {
        theme: this.stage.storageKey,
      });
      trackTraffic('lesson.started', {}, {}, this.trafficAttempt);
    } else {
      trafficActivity('lesson.browse');
    }
    window.clearTimeout(this.completionTimer);
    window.clearTimeout(this.advanceTimer);
    const generation = ++this.validationGeneration;
    this.step = 0;
    this.resetHints();
    this.playedMoves = [];
    this.selectedSquare = undefined;
    this.highlightedSquares = [];
    this.completed = false;
    this.stageFinished = false;
    this.mistakes = 0;
    this.earnedScore = 0;
    this.starting = this.level.id === 1 && !this.stage.levels.some(level => this.score(level));
    this.failed = false;
    this.failureMessage = '';
    this.validationError = '';
    this.frames = [];
    this.fen = '';
    this.ground?.setInteraction({ mode: 'display' });
    if (this.opts.stageId === null) return;
    if (this.starting) sound.stageStart();
    else sound.levelStart();

    const loaded = this.course.loadFrames(this.level);
    if (Array.isArray(loaded)) {
      this.applyLoadedFrames(loaded);
    } else {
      this.validation = 'loading';
      void this.awaitFrames(loaded, generation);
    }
  };

  setGround = (ground: BoardView) => {
    this.ground = ground;
    this.syncGround();
  };

  setSelectedSquare = (square?: string) => {
    if (this.selectedSquare === square) return;
    this.selectedSquare = square;
    this.redraw();
  };

  toggleHighlightedSquares = (squares: string[]) => {
    const same =
      this.highlightedSquares.length === squares.length &&
      this.highlightedSquares.every((sq, idx) => sq === squares[idx]);
    this.highlightedSquares = same ? [] : squares;
    this.syncGround();
    this.redraw();
  };

  clearHighlightedSquares = () => {
    if (!this.highlightedSquares.length) return;
    this.highlightedSquares = [];
    this.syncGround();
    this.redraw();
  };

  private recordPractice() {
    if (!this.trafficPractice) {
      this.trafficPractice = true;
      trackTraffic('lesson.practice', {}, {}, this.trafficAttempt);
    }
  }

  private failCurrentStep(step?: CourseStep) {
    this.mistakes += 1;
    sound.failure();
    this.failed = true;
    this.failureMessage = step?.mistake ?? this.level.mistake ?? this.course.labels.defaultMistake;
    this.ground?.setInteraction({ mode: 'display' });
  }

  onMove = (move: string) => {
    if (this.starting || this.failed || this.completed || this.validation !== 'ready') return;
    this.moveAttemptCount += 1;
    this.recordPractice();
    const step = this.currentStep;
    if (step?.kind !== 'move') return;
    this.selectedSquare = undefined;
    if (move !== step.answer) {
      this.failCurrentStep(step);
      this.ground?.select(undefined);
      this.syncGround(undefined, true);
      this.redraw();
      return;
    }
    const frame = this.currentFrame;
    if (frame && !frame.legalMoves.includes(move)) {
      throw new Error(`Invalid course move: ${move}`);
    }
    this.playedMoves.push(move);
    sound.take();
    this.step += 1;
    this.resetHints();
    this.fen = this.currentFrame?.fen ?? this.fen;
    this.failed = false;
    this.failureMessage = '';
    this.syncGround(move);
    if (this.step >= this.level.steps.length) {
      this.completionTimer = window.setTimeout(this.complete, 250);
    }
    this.redraw();
  };

  onSelectSquare = (square: string) => {
    if (this.starting || this.failed || this.completed || this.validation !== 'ready') return;
    this.moveAttemptCount += 1;
    this.recordPractice();
    const step = this.currentStep;
    if (step?.kind !== 'square') return;
    this.selectedSquare = undefined;
    if (square !== step.answer) {
      this.failCurrentStep(step);
      this.syncGround();
      this.redraw();
      return;
    }
    this.step += 1;
    sound.take();
    this.resetHints();
    this.failed = false;
    this.failureMessage = '';
    if (this.step >= this.level.steps.length) this.complete();
    else {
      this.syncGround();
      this.redraw();
    }
  };

  onChoice = (choiceIndex: number) => {
    if (this.starting || this.failed || this.completed || this.validation !== 'ready') return;
    this.recordPractice();
    const step = this.currentStep;
    if (step?.kind !== 'choice') return;
    if (choiceIndex !== step.answer) {
      this.failCurrentStep(step);
      this.redraw();
      return;
    }
    this.step += 1;
    sound.take();
    this.resetHints();
    this.failed = false;
    this.failureMessage = '';
    if (this.step >= this.level.steps.length) this.complete();
    else {
      this.syncGround();
      this.redraw();
    }
  };

  completeReading = () => {
    if (this.starting || this.failed || this.completed || this.validation !== 'ready') return;
    this.step = this.level.steps.length;
    this.complete();
  };

  complete = () => {
    if (this.completed) return;
    trackTraffic('lesson.completed', {}, {}, this.trafficAttempt);
    trafficActivity('lesson.review', this.trafficAttempt, { theme: this.stage.storageKey });
    this.completed = true;
    this.completionText = congrats();
    sound.levelEnd();
    this.earnedScore = levelScore(this.mistakes, this.level.steps.length);
    this.selectedSquare = undefined;
    this.opts.storage.saveScore(this.stage, this.level, this.earnedScore);
    this.ground?.setInteraction({ mode: 'display' });
    this.syncGround();
    this.redraw();
    if (!this.level.success && !this.isReadingLevel) this.advanceTimer = window.setTimeout(this.next, 1200);
  };

  hideStartingPane = () => {
    if (!this.starting) return;
    this.starting = false;
    sound.levelStart();
    this.syncGround();
    this.redraw();
  };

  restart = () => {
    window.clearTimeout(this.completionTimer);
    window.clearTimeout(this.advanceTimer);
    this.step = 0;
    this.resetHints();
    this.playedMoves = [];
    this.selectedSquare = undefined;
    this.completed = false;
    this.starting = false;
    this.stageFinished = false;
    this.mistakes = 0;
    this.earnedScore = 0;
    this.failed = false;
    this.failureMessage = '';
    this.fen = this.frames[0]?.fen ?? '';
    sound.levelStart();
    this.syncGround();
    this.redraw();
  };

  retryValidation = () => {
    this.initializeLevel();
    this.redraw();
  };

  score = (level: CourseLevel) =>
    this.opts.storage.data.stages[this.stage.storageKey]?.scores[level.id - 1] ?? 0;

  stageCompleted = () => this.stage.levels.every(level => this.score(level) > 0);

  next = () => {
    window.clearTimeout(this.advanceTimer);
    if (this.level.id < this.stage.levels.length) {
      hashNavigate(this.stage.id, this.level.id + 1);
    } else {
      if (this.stageFinished) return;
      this.stageFinished = true;
      sound.stageEnd();
      this.redraw();
    }
  };

  back = () => {
    if (this.level.id > 1) hashNavigate(this.stage.id, this.level.id - 1);
    else hashNavigate();
  };

  private syncGround(advancedMove?: string, forceDisplay = false) {
    if (!this.ground || !this.level || this.validation !== 'ready') return;
    const historyMove = this.level.history?.[this.level.history.length - 1];
    const lastMove = advancedMove ?? this.playedMoves[this.playedMoves.length - 1] ?? historyMove;
    const pos = xiangqiPosition(this.fen, lastMove);
    const currentFenOnBoard = this.ground.element.dataset.fen;
    if (currentFenOnBoard !== this.fen || advancedMove || forceDisplay) {
      this.ground.display(pos, { kind: advancedMove ? 'forward' : 'jump' });
      this.ground.element.dataset.fen = this.fen;
    }
    this.ground.setPresentation({ ...this.ground.getPresentation(), perspective: this.level.color });

    const step = this.currentStep;
    const waitingForCompletion = this.step >= this.level.steps.length;
    if (this.starting || this.failed || this.completed || waitingForCompletion || step?.kind !== 'move') {
      this.ground.setInteraction({ mode: 'display' });
    } else {
      const legal = this.currentFrame?.legalMoves ?? [step.answer];
      this.ground.setInteraction({
        mode: 'play',
        participant: pos.active,
        destinations: moveDestinations(legal),
        input: 'both',
        showDestinations: this.opts.pref.destination,
        onMove: ({ from, to }) => {
          this.onMove(`${from}${to}`);
        },
      });
    }

    const marks: BoardMark[] = [];
    if (this.highlightedSquares.length) {
      for (const from of this.highlightedSquares) marks.push({ from, brush: 'yellow' });
    } else if (
      !this.completed &&
      !waitingForCompletion &&
      step &&
      (!this.isPractice || this.answerRevealed)
    ) {
      if (step.kind === 'move') {
        const coordinates = coordinateMove(step.answer);
        if (coordinates) {
          marks.push({ from: coordinates[0], to: coordinates[1], brush: 'green' });
          marks.push(makeAppleMark(coordinates[1]));
        }
      } else if (step.kind === 'square') {
        const squares = this.answerRevealed ? [step.answer] : (this.level.marks ?? []);
        for (const from of squares) marks.push({ from, brush: 'yellow' });
      }
    }
    this.ground.setMarks(marks, 'annotation');
  }

  private applyLoadedFrames(frames: CourseFrame[]) {
    const moveCount = this.level.steps.filter(step => step.kind === 'move').length;
    if (frames.length !== moveCount + 1) {
      this.validation = 'invalid';
      this.validationError = 'The native rules boundary returned an incomplete lesson line';
      return;
    }
    this.frames = frames;
    this.fen = frames[0].fen;
    this.validation = 'ready';
    this.syncGround();
  }

  private async awaitFrames(promise: Promise<CourseFrame[]>, generation: number) {
    try {
      const frames = await promise;
      if (generation !== this.validationGeneration) return;
      this.applyLoadedFrames(frames);
      this.redraw();
    } catch (error) {
      if (generation !== this.validationGeneration) return;
      this.validation = 'invalid';
      this.validationError =
        error instanceof Error ? error.message : this.course.labels.validationUnavailable;
      this.redraw();
    }
  }
}
