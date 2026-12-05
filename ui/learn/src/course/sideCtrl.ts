import { type Prop, propWithEffect } from 'lib';

import type { CourseCtrl } from './ctrl';
import type { CourseOpts, LearnProgress } from './types';

export class SideCtrl {
  data: LearnProgress;
  categId: Prop<number>;

  constructor(
    readonly ctrl: CourseCtrl,
    readonly opts: CourseOpts,
  ) {
    this.data = ctrl.data;
    this.categId = propWithEffect(this.getCategIdFromStageId() ?? 0, ctrl.redraw);
  }

  reset = () => this.opts.storage.reset();
  activeStageId = () => this.opts.stageId || this.opts.course.availableStages[0]?.id || 1;
  getCategIdFromStageId = () => this.opts.course.stageIdToCategId(this.activeStageId());
  updateCategId = () => this.categId(this.getCategIdFromStageId() ?? this.categId());

  progress = () => {
    const { availableStages, totalInteractiveLevels } = this.opts.course;
    const complete = availableStages.reduce((total, stage) => {
      const scores = this.data.stages[stage.storageKey]?.scores ?? [];
      return total + stage.levels.filter(level => (scores[level.id - 1] ?? 0) > 0).length;
    }, 0);
    return Math.round((complete / Math.max(1, totalInteractiveLevels)) * 100);
  };
}
