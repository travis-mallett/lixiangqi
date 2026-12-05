export const MAX_ANALYSIS_TABS = 12;
export const MAX_ANALYSIS_TAB_TITLE_LENGTH = 120;

export interface AnalysisTab {
  id: string;
  title: string;
  kind: 'analysis' | 'game';
}

export function normalizeAnalysisTabTitle(value: string): string | undefined {
  const title = value.trim();
  return title && title.length <= MAX_ANALYSIS_TAB_TITLE_LENGTH ? title : undefined;
}
