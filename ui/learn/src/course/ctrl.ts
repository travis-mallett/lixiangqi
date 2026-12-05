import { gtz } from '../score';
import { extractHashParameters } from './routing';
import { RunCtrl } from './runCtrl';
import { SideCtrl } from './sideCtrl';
import type { CourseOpts, CourseStage, LearnProgress } from './types';

export class CourseCtrl {
  data: LearnProgress;
  sideCtrl: SideCtrl;
  runCtrl: RunCtrl;

  constructor(
    readonly opts: CourseOpts,
    readonly redraw: () => void,
  ) {
    this.data = opts.storage.data;
    this.setStageLevelFromHash();
    this.sideCtrl = new SideCtrl(this, opts);
    this.runCtrl = new RunCtrl(opts, redraw);

    window.addEventListener('hashchange', () => {
      this.setStageLevelFromHash();
      this.sideCtrl.updateCategId();
      this.runCtrl.initializeLevel();
      this.redraw();
    });
  }

  get course() {
    return this.opts.course;
  }

  setStageLevelFromHash = () => {
    const params = extractHashParameters(this.course);
    const stage = params.stageId ? this.course.stageById[params.stageId] : undefined;
    this.opts.stageId = stage && !stage.comingSoon ? stage.id : null;
    if (!stage || stage.comingSoon) {
      this.opts.levelId = null;
      return;
    }
    const saved = this.data.stages[stage.storageKey]?.scores ?? [];
    const resume = stage.levels.find(level => !saved[level.id - 1])?.id ?? 1;
    this.opts.levelId = Math.min(Math.max(params.levelId ?? resume, 1), stage.levels.length);
  };

  inStage = () => this.opts.stageId !== null;

  isStageIdComplete = (stageId: number) => {
    const stage = this.course.stageById[stageId];
    if (!stage || stage.comingSoon) return false;
    const scores = this.data.stages[stage.storageKey]?.scores ?? [];
    return stage.levels.every(level => gtz(scores[level.id - 1] ?? 0));
  };

  stageProgress = (stage: CourseStage): [number, number] => {
    const scores = this.data.stages[stage.storageKey]?.scores ?? [];
    return [stage.levels.filter(level => gtz(scores[level.id - 1] ?? 0)).length, stage.levels.length];
  };
}
