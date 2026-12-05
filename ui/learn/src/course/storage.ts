import { storage } from 'lib/storage';
import * as xhr from 'lib/xhr';

import type { CourseStage, LearnProgress } from './types';

export interface CourseStorage {
  data: LearnProgress;
  saveScore(stage: CourseStage, level: { id: number }, score: number): void;
  reset(): void;
}

const xhrSaveScore = (stageStorageKey: string, levelId: number, score: number) =>
  xhr.jsonAnyResponse('/learn/score', {
    method: 'POST',
    body: xhr.form({
      stage: stageStorageKey,
      level: levelId,
      score,
    }),
  });

const xhrReset = (courseId: string) =>
  xhr.jsonAnyResponse('/learn/reset', {
    method: 'POST',
    body: xhr.form({ course: courseId }),
  });

export default function makeCourseStorage(courseId: string, initial?: LearnProgress): CourseStorage {
  const localKey = courseId === 'xiangqi' ? 'learn.progress' : `learn.${courseId}.progress`;
  const defaultValue: LearnProgress = { stages: {} };
  let parsedLocal: LearnProgress | null = null;
  try {
    const raw = storage.get(localKey);
    if (raw) parsedLocal = JSON.parse(raw) as LearnProgress;
  } catch {
    parsedLocal = null;
  }
  const data: LearnProgress = initial || parsedLocal || defaultValue;
  const ownsStageKey = (key: string) =>
    courseId === 'xiangqi' ? !key.includes(':') : key.startsWith(`${courseId}:`);

  return {
    data,
    saveScore: (stage: CourseStage, level: { id: number }, score: number) => {
      const storageKey = stage.storageKey;
      if (!data.stages[storageKey]) data.stages[storageKey] = { scores: [] };
      if ((data.stages[storageKey].scores[level.id - 1] ?? 0) >= score) return;
      data.stages[storageKey].scores[level.id - 1] = score;
      if (data._id) void xhrSaveScore(storageKey, level.id, score);
      else storage.set(localKey, JSON.stringify(data));
    },
    reset: () => {
      for (const key of Object.keys(data.stages)) {
        if (ownsStageKey(key)) delete data.stages[key];
      }
      if (data._id) void xhrReset(courseId).then(() => location.reload());
      else {
        storage.remove(localKey);
        location.reload();
      }
    },
  };
}
