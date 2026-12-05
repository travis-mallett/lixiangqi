import { licon } from 'lib/licon';

interface Badge {
  icon: string;
  text: string;
}
export interface Counter extends Badge {
  value: number;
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
  results?: {
    red: number;
    draws: number;
    black: number;
    total: number;
    sample: string;
    description: string;
  } | null;
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.textContent = text;
  return node;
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

export function heading(a: TrainerAction, accessory?: HTMLElement): HTMLDivElement {
  const node = element('div', 'opening-trainer__section');
  const title = element('h2', '', a.label);
  if (a.percent !== undefined) title.append(element('strong', '', a.percent + '%'));
  node.append(title);
  if (accessory) node.append(accessory);
  if (a.badge) node.append(badge(a.badge));
  if (a.percent !== undefined) node.append(meter(a.percent, a.tone ?? 'coverage'));
  return node;
}
