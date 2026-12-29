import { element, meter, svgIcon, type StudioTrailStep } from './trainerPanel';

interface Route {
  moves: string;
  label: string;
}

export interface Guide {
  here: Route;
  gap?: string;
  orders: Route[];
  rows: Record<
    string,
    {
      rejoins: boolean;
      progress?: {
        percent?: number;
        unknown?: string;
        caption: string;
        gaps: (Route & { frequency: string })[];
      };
    }
  >;
  coverage: string;
  transposition: string;
  shared: string;
  rejoin: string;
  back: string;
  help: string;
}

export interface Replay {
  root: string;
  auto: boolean;
  label: string;
  skip: string;
  newLine: string;
}

export function continuesLine(
  previous: StudioTrailStep[],
  answer: string | undefined,
  next: StudioTrailStep[],
): boolean {
  // The feedback screen already includes the player's move in its trail.
  const path = answer ? previous : previous.slice(0, -1);
  const played = answer ?? previous[previous.length - 1]?.move;
  if (!played || !path.every((step, index) => step.move === next[index]?.move)) return false;
  // Asking for another reply here or continuing after the opponent's move needs no replay.
  return (
    next.length === path.length || (next.length === path.length + 2 && next[path.length].move === played)
  );
}

function link(label: string, click: () => void) {
  const button = element('button', 'ot-route', label);
  button.type = 'button';
  button.onclick = click;
  return button;
}

export function showOrders(guide: Guide, go: (moves: string) => void): HTMLElement {
  const box = element('div', 'ot-orders');
  const head = element('strong');
  head.append(svgIcon('branch', 'ot-icon'), guide.transposition);
  box.append(head, element('span', '', guide.shared));
  const more = element('details');
  more.append(element('summary', '', '+' + (guide.orders.length - 1)));
  guide.orders.forEach(({ label, moves }, i) => (i ? more : box).append(link(label, () => go(moves))));
  if (guide.orders.length > 1) box.append(more);
  return box;
}

export function showBranch(
  guide: Guide,
  move: string,
  go: (moves: string) => void,
  expanded: boolean,
): HTMLElement {
  const row = guide.rows[move];
  const box = element('div', 'ot-branch');
  box.onclick = e => e.stopPropagation();
  if (row.rejoins) {
    const tag = element('strong', 'ot-rejoins');
    tag.append(svgIcon('branch', 'ot-icon'), guide.rejoin);
    box.append(tag);
  }
  const progress = row.progress;
  if (progress) {
    const { percent, unknown, caption, gaps } = progress;
    const summary = element('div', 'ot-branch-summary');
    if (percent != null)
      summary.append(element('span', '', guide.coverage + ' ' + percent + '%'), meter(percent, 'coverage'));
    if (unknown) summary.append(element('span', '', unknown));
    if (gaps.length) {
      const list = element('div', 'ot-gap-list');
      const button = link(caption, () => {
        list.hidden = !list.hidden;
        button.setAttribute('aria-expanded', String(!list.hidden));
      });
      button.append(svgIcon('chevronDown', 'ot-icon'));
      button.setAttribute('aria-expanded', String(expanded));
      button.dataset.gaps = move;
      summary.append(button);
      list.hidden = !expanded;
      list.append(element('span', '', guide.help));
      for (const gap of gaps) {
        const button = link(gap.label, () => go(gap.moves));
        button.append(element('small', '', gap.frequency));
        list.append(button);
      }
      box.append(summary, list);
    } else box.append(summary);
  }
  return box;
}
