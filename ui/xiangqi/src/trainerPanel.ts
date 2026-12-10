import type { BoardMark } from '@lixiangqi/board';

import { licon } from 'lib/licon';

export interface Badge {
  icon: string;
  text: string;
}

export interface Counter extends Badge {
  value: number;
}

export interface MoveOutcomeResults {
  red: number;
  draws: number;
  black: number;
  total: number;
  sample: string;
  description: string;
}

export interface TrainerAction {
  id: string;
  label: string;
  value: string;
  detail: string;
  kind: string;
  previewFen?: string;
  notation?: string;
  name?: string;
  side?: string;
  percent?: number;
  branchMastery?: number;
  tone?: string;
  badge?: Badge;
  selected?: boolean;
  accessory?: TrainerAction;
  submit?: string;
  results?: MoveOutcomeResults | null;
}

export interface StudioFolder {
  name: string;
  id: string;
  expanded: boolean;
}

export interface StudioBook {
  id: string;
  side: 'red' | 'black';
  name: string;
  rawName: string;
  folder: string;
  coverage: number;
  mastery: number;
  percent: number;
  tone: 'coverage' | 'mastery';
  prepared: boolean;
  due: number;
  dueText: string;
  savedMoves: number;
  detail: string;
}

export interface StudioSide {
  side: 'red' | 'black';
  shortName: string;
  tabLabel: string;
  count: number;
  folders: StudioFolder[];
  books: StudioBook[];
}

export interface StudioSavedMove {
  move: string;
  notation: string;
  name?: string;
  idea?: string;
  previewFen: string;
  paused: boolean;
  excluded: boolean;
  mastery: number;
  due: number;
  nextText: string;
  share: number;
  covered: boolean;
  results?: MoveOutcomeResults | null;
}

export interface StudioCandidate {
  move: string;
  notation: string;
  name?: string;
  idea?: string;
  previewFen: string;
  saved: boolean;
  paused: boolean;
  excluded: boolean;
  covered: boolean;
  gap: boolean;
  share: number;
  encounterText: string;
  results?: MoveOutcomeResults | null;
}

export interface StudioTrailStep {
  ply: number;
  move: string;
  notation: string;
  chip: string;
  fen: string;
}

export interface StudioOption<T = string | number> {
  value: T;
  label: string;
}

export interface StudioGameItem {
  id: string;
  opponent: string;
  departed: boolean;
  move?: string;
  ply?: number;
  detail: string;
}

export interface StudioFill {
  active: boolean;
  running?: boolean;
  processed?: number;
  drafts?: number;
  pending?: number;
  percent?: number;
  done?: boolean;
  progressText?: string;
}

export interface StudioI18n {
  title: string;
  dailyPractice: string;
  repertoires: string;
  newShort: string;
  newFolder: string;
  addBook: string;
  addFolder: string;
  noFolderRoot: string;
  renameAction: string;
  renameFolder: string;
  moveToFolder: string;
  deleteRepertoire: string;
  deleteRepertoireConfirm: string;
  deleteFolder: string;
  deleteFolderKeep: string;
  deleteFolderAll: string;
  practice: string;
  practiceFolder: string;
  practiceHere: string;
  starterTemplates: string;
  libraryText: string;
  copy: string;
  sync: string;
  coverageShort: string;
  masteryShort: string;
  fixNextGap: string;
  allGapsCovered: string;
  startChip: string;
  analysisShort: string;
  sparBotShort: string;
  masterGamesShort: string;
  buildExploreTab: string;
  practiceBranchTab: string;
  autoSaved: string;
  inYourRepertoire: string;
  masterCandidates: string;
  wdlStats: string;
  addMoveShort: string;
  coveredBadge: string;
  gapBadge: string;
  autofillBranch: string;
  autofill: string;
  fillHelp: string;
  fillStep: string;
  pause: string;
  resume: string;
  discard: string;
  deleteMoveBranch: string;
  note: string;
  exitPractice: string;
  editInStudio: string;
  editInStudioConfirm: string;
  backToStudio: string;
  settings: string;
  repertoireSettings: string;
  globalPracticeSettings: string;
  name: string;
  folder: string;
  targetCoverage: string;
  dailyTarget: string;
  practicePath: string;
  feedbackMode: string;
  removeFill: string;
  removeFillHelp: string;
  flipBoard: string;
  toggleSidebar: string;
  cancel: string;
  emptyStudioHint: string;
  daily: string;
  due: string;
  weak: string;
  early: string;
  all: string;
  exclude: string;
  restore: string;
  disable: string;
  enable: string;
  pausedMove: string;
  excluded: string;
  compareGames: string;
  noFinishedGames: string;
  noModel: string;
  source: string;
}

export interface StudioData {
  mode: 'studio' | 'practice' | 'model';
  activeBookId: string;
  activeSide: 'red' | 'black';
  activeSideLabel: string;
  activeFolder: string;
  activeBookName: string;
  activeRawName: string;
  coverage: number;
  mastery: number;
  savedMovesCount: number;
  dueInBook: number;
  dueInBranch: number;
  branchCardsCount: number;
  gapCount: number;
  unknownBranches: number;
  studioLegal: string[];
  daily: {
    reviewedToday: number;
    dailyGoal: number;
    goalProgressText: string;
    streak: number;
    streakShort: string;
    dueGlobal: number;
    recommendedGlobal: number;
    weakGlobal: number;
    earlyGlobal: number;
    totalGlobal: number;
    ctaText: string;
  };
  sides: {
    red: StudioSide;
    black: StudioSide;
  };
  trail: StudioTrailStep[];
  position: {
    fen: string;
    sideToMove: 'red' | 'black';
    ownTurn: boolean;
    moveNumber: number;
    turnHeader: string;
    opening?: string;
    encounterText: string;
    opponentHint: string;
    belowGoal: boolean;
    belowGoalText: string;
    transposed: boolean;
    transposedText: string;
    noMasterData: boolean;
    noMasterDataText: string;
    note: string;
  };
  savedAtPosition: StudioSavedMove[];
  candidates: StudioCandidate[];
  hiddenCandidatesCount: number;
  moreExpanded: boolean;
  moreLabel: string;
  settings: {
    goal: number;
    goalOptions: StudioOption<number>[];
    dailyGoal: number;
    dailyOptions: StudioOption<number>[];
    practicePath: string;
    practicePathOptions: StudioOption<string>[];
    feedbackMode: string;
    feedbackModeOptions: StudioOption<string>[];
    generatedCount: number;
  };
  starters: { id: string; name: string; idea: string }[];
  games: {
    signedIn: boolean;
    deviationCount: number;
    tabLabel: string;
    deviationsLabel: string;
    items: StudioGameItem[];
  };
  fill: StudioFill;
  modelList: { id: string; players: string }[];
  i18n: StudioI18n;
}

export type IconName =
  | 'gear'
  | 'sidebar'
  | 'flame'
  | 'play'
  | 'chevronDown'
  | 'chevronRight'
  | 'folder'
  | 'folderPlus'
  | 'filePlus'
  | 'doc'
  | 'dots'
  | 'pencil'
  | 'bolt'
  | 'sparkles'
  | 'branch'
  | 'checkCircle'
  | 'first'
  | 'prev'
  | 'next'
  | 'last'
  | 'flip'
  | 'hint'
  | 'eye'
  | 'ban'
  | 'trash'
  | 'plus'
  | 'info'
  | 'close';

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS: Record<IconName, { paths: string[]; filled?: boolean }> = {
  gear: {
    paths: [
      'M12 8.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5Z',
      'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
    ],
  },
  sidebar: {
    paths: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'M9 4v16'],
  },
  flame: {
    filled: true,
    paths: [
      'M12.8 2.3c.5 2.7-1.1 4.6-2.5 6.1-1.6 1.7-2.8 3.2-2.8 5.4A4.6 4.6 0 0 0 12 18.5a4.5 4.5 0 0 0 4.5-4.6c0-1.7-.7-3.3-1.8-4.6-.2 1.2-.9 2.1-1.9 2.5.4-2.8-.6-6.2 0-9.5ZM12 21a7 7 0 0 1-7-7c0-3.4 2.1-5.8 4.1-7.8 1.4-1.4 2.7-2.8 2.5-4.7 3.8 2.1 6.4 6.3 6.4 10.6A7 7 0 0 1 12 21Z',
    ],
  },
  play: {
    filled: true,
    paths: ['M7 5.5v13l11-6.5-11-6.5Z'],
  },
  chevronDown: {
    paths: ['m6 9 6 6 6-6'],
  },
  chevronRight: {
    paths: ['m9 6 6 6-6 6'],
  },
  folder: {
    paths: [
      'M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2h8.7A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11Z',
    ],
  },
  folderPlus: {
    paths: [
      'M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2h8.7A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11Z',
      'M12 10.5v5',
      'M9.5 13h5',
    ],
  },
  filePlus: {
    paths: [
      'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z',
      'M12 8.5v7',
      'M8.5 12h7',
    ],
  },
  doc: {
    paths: [
      'M6 3.5h8.5L19 8v12.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5Z',
      'M14 3.5V8h4.5',
      'M8.5 12.5h7',
      'M8.5 16h5',
    ],
  },
  dots: {
    filled: true,
    paths: [
      'M5.5 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6.5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6.5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z',
    ],
  },
  pencil: {
    paths: ['M16.5 3.8a2.1 2.1 0 0 1 3 3L7.5 18.8 3 20l1.2-4.5L16.5 3.8Z'],
  },
  bolt: {
    paths: ['M13 2 4.5 13.5H12L11 22l8.5-11.5H12L13 2Z'],
  },
  sparkles: {
    paths: [
      'm12 3 1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z',
      'm19 15 .9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1Z',
    ],
  },
  branch: {
    paths: [
      'M6 4v12',
      'M18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
      'M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
      'M18 8c0 4.5-4 6-12 6',
    ],
  },
  checkCircle: {
    paths: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'm8.5 12.2 2.4 2.4 4.8-5'],
  },
  first: {
    paths: ['M6 6v12', 'm17 6-8 6 8 6V6Z'],
  },
  prev: {
    filled: true,
    paths: ['m15.5 6-8 6 8 6V6Z'],
  },
  next: {
    filled: true,
    paths: ['m8.5 6 8 6-8 6V6Z'],
  },
  last: {
    paths: ['M18 6v12', 'm7 6 8 6-8 6V6Z'],
  },
  flip: {
    paths: ['m4 8 4-4 4 4', 'M8 4v16', 'm20 16-4 4-4-4', 'M16 20V4'],
  },
  hint: {
    paths: [
      'M9 18h6',
      'M10 21h4',
      'M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.3 1.5 1.5 2.4h4.6c.2-.9.8-1.8 1.5-2.4A6 6 0 0 0 12 3Z',
    ],
  },
  eye: {
    paths: [
      'M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z',
      'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
    ],
  },
  ban: {
    paths: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'm5.7 5.7 12.6 12.6'],
  },
  trash: {
    paths: ['M4 7h16', 'M9 7V4.5h6V7', 'M6.5 7l.8 12.5h9.4L17.5 7', 'M10 11v5', 'M14 11v5'],
  },
  plus: {
    paths: ['M12 5v14', 'M5 12h14'],
  },
  info: {
    paths: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 16v-4', 'M12 8h.01'],
  },
  close: {
    paths: ['M6 6l12 12', 'M18 6 6 18'],
  },
};

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

export function svgIcon(name: IconName, cls = 'ot-icon'): SVGSVGElement {
  const spec = ICON_PATHS[name];
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', cls);
  if (spec.filled) {
    svg.setAttribute('fill', 'currentColor');
  } else {
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.85');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
  }
  for (const d of spec.paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

const icons: Record<string, string> = {
  due: licon.Clock,
  scheduled: licon.Clock,
  streak: licon.Fire,
  correct: licon.Checkmark,
  missed: licon.X,
  saved: licon.Book,
};

export function badge(data: Badge | Counter): HTMLSpanElement {
  const compact = 'value' in data;
  const node = element('span', 'opening-trainer__badge', compact ? String(data.value) : data.text);
  node.dataset.tone = data.icon;
  if (compact) {
    node.title = data.text;
    node.setAttribute('aria-label', data.text);
    node.setAttribute('role', 'img');
  }
  if (icons[data.icon]) {
    const icon = element('i');
    icon.dataset.icon = icons[data.icon];
    icon.setAttribute('aria-hidden', 'true');
    node.append(icon);
  }
  return node;
}

export function meter(value: number, tone: string, ring = false): HTMLSpanElement {
  const bar = element('span', ring ? 'opening-trainer__ring' : 'opening-trainer__meter');
  bar.style.setProperty('--progress', value + '%');
  bar.dataset.tone = tone;
  bar.setAttribute('aria-hidden', 'true');
  return bar;
}

export function statusRing(percent: number, tone: 'coverage' | 'mastery', completed: boolean): HTMLElement {
  const wrap = element('span', 'ot-ring-badge');
  wrap.dataset.tone = tone;
  if (completed && percent >= 100) {
    wrap.classList.add('is-complete');
    wrap.append(element('span', 'ot-ring-pct', '100%'), svgIcon('checkCircle', 'ot-icon ot-ring-check'));
    return wrap;
  }
  const circle = element('span', 'ot-ring-circle');
  circle.style.setProperty('--progress', `${Math.max(0, Math.min(100, percent))}%`);
  circle.append(element('span', 'ot-ring-inner', `${percent}%`));
  wrap.append(circle);
  return wrap;
}

export function toggleSwitch(
  checked: boolean,
  ariaLabel: string,
  onToggle: (next: boolean) => void,
): HTMLButtonElement {
  const btn = element('button', 'ot-switch' + (checked ? ' is-on' : ''));
  btn.type = 'button';
  btn.setAttribute('role', 'switch');
  btn.setAttribute('aria-checked', String(checked));
  btn.setAttribute('aria-label', ariaLabel);
  btn.append(element('span', 'ot-switch__thumb'));
  btn.onclick = e => {
    e.stopPropagation();
    onToggle(!checked);
  };
  return btn;
}

const makeLearnSound = (name: string, volume?: number): (() => void) => {
  let loaded = false;
  return () => {
    if (typeof site === 'undefined' || !site.sound) return;
    if (!loaded) {
      loaded = true;
      site.sound.load(name, site.asset.url(`sound/standard/${name[0].toUpperCase() + name.slice(1)}.mp3`));
    }
    void site.sound.play(name, volume);
  };
};

export const practiceSounds: {
  start: () => void;
  correct: () => void;
  complete: () => void;
  failure: () => void;
} = {
  start: makeLearnSound('learnLevelStart'),
  correct: makeLearnSound('learnCapture', 0.4),
  complete: makeLearnSound('learnLevelComplete'),
  failure: makeLearnSound('learnFailure'),
};

const starSvg = (key: string) =>
  `<g class="apple" transform="translate(50 50)"><g>` +
  `<animate attributeName="opacity" values="0.5;1" dur="0.6s" fill="freeze"></animate>` +
  `<animateTransform attributeName="transform" type="scale" values="0;1" dur="0.6s" calcMode="spline" keySplines="0.42 0 0.58 1" fill="freeze"></animateTransform>` +
  `<animateTransform attributeName="transform" type="rotate" values="-360;0" dur="0.6s" calcMode="spline" keySplines="0.42 0 0.58 1" additive="sum" fill="freeze"></animateTransform>` +
  `<g><animateTransform attributeName="transform" type="scale" values="1;1.08;1" keyTimes="0;0.5;1" dur="1.7s" begin="0.7s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1;0.42 0 0.58 1"></animateTransform>` +
  `<g transform="scale(4.15 4.15) translate(-12 -12)">` +
  `<path d="M12.52 3.06L15.15 8.39C15.18 8.47 15.26 8.52 15.34 8.53L21.22 9.39C21.69 9.46 21.88 10.04 21.54 10.38L17.41 14.4C17.27 14.53 17.21 14.73 17.24 14.91L18.22 20.6C18.3 21.07 17.8 21.43 17.38 21.21L12.11 18.45C12.04 18.41 11.95 18.41 11.88 18.45L6.62 21.21C6.19 21.43 5.7 21.07 5.78 20.6L6.79 14.74C6.8 14.66 6.78 14.58 6.71 14.52L2.46 10.37C2.12 10.03 2.31 9.45 2.78 9.38L8.66 8.53C8.74 8.51 8.82 8.46 8.85 8.39L11.48 3.06C11.69 2.63 12.31 2.63 12.52 3.06Z" fill="url(#ot_star_fill_${key})" stroke="#c86909" stroke-width="0.65"></path>` +
  `<path d="M12 4.4L14.2 8.9L19.1 9.6L15.5 13.1L16.3 18L12 15.7L7.7 18L8.5 13.1L4.9 9.6L9.8 8.9Z" fill="url(#ot_star_shine_${key})" opacity="0.55"></path>` +
  `<defs>` +
  `<radialGradient id="ot_star_fill_${key}" cx="45%" cy="35%" r="65%"><stop offset="0%" stop-color="#FFF07A"/><stop offset="60%" stop-color="#FFE13B"/><stop offset="100%" stop-color="#F6B400"/></radialGradient>` +
  `<radialGradient id="ot_star_shine_${key}" cx="40%" cy="25%" r="60%"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>` +
  `</defs></g></g></g></g>`;

export const makeStarMark = (location: string): BoardMark => ({
  from: location,
  svg: starSvg(location),
});
