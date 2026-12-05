import type { CourseDefinition } from './types';

export const hashNavigate = (stageId?: number, levelId?: number): void => {
  if (typeof stageId !== 'number') {
    if (window.location.hash) {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
      window.dispatchEvent(new window.HashChangeEvent('hashchange'));
    }
    return;
  }
  let hashPath = `/${stageId}`;
  if (typeof levelId === 'number') hashPath += `/${levelId}`;
  window.location.hash = hashPath;
};

export const hashHref = (basePath: string, stageId?: number, levelId?: number): string => {
  if (typeof stageId !== 'number') return basePath;
  let href = `${basePath}#/${stageId}`;
  if (typeof levelId === 'number') href += `/${levelId}`;
  return href;
};

export const extractHashParameters = (
  course: CourseDefinition,
): {
  stageId: number | null;
  levelId: number | null;
} => {
  const hash = window.location.hash;
  if (!hash || hash === '#' || hash === '#/') return { stageId: null, levelId: null };
  const parts = hash.replace(/^#\/?/, '').split('/');
  const stageToken = parts[0]?.trim();
  if (!stageToken) return { stageId: null, levelId: null };
  const parsedStageId = /^\d+$/.test(stageToken) ? parseInt(stageToken, 10) : NaN;
  const stage = Number.isNaN(parsedStageId) ? course.stageByKey[stageToken] : course.stageById[parsedStageId];
  const parsedLevelId = parts[1] && /^\d+$/.test(parts[1]) ? parseInt(parts[1], 10) : NaN;
  return {
    stageId: stage ? stage.id : null,
    levelId: Number.isNaN(parsedLevelId) ? null : parsedLevelId,
  };
};
