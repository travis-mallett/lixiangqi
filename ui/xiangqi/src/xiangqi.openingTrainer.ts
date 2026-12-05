import { coordinateMove, moveDestinations, type BoardView } from '@lixiangqi/board';
import { outcomeBar } from '@lixiangqi/explorer';

import {
  boardInput,
  createXiangqiBoard,
  websiteBoardPresentation,
  xiangqiPosition,
  type BoardPreferences,
} from 'lib/board';
import { licon } from 'lib/licon';
import menuHover from 'lib/menuHover';

import { badge, element, heading, meter, type TrainerAction as Action, type Counter } from './trainerPanel';

interface Config extends BoardPreferences {
  retry: string;
  save: string;
  destination: boolean;
  error: string;
  board: string;
}
interface Frame {
  from?: string;
  fen: string;
  move: string;
}
interface Board {
  fen: string;
  side: string;
  lastMove: string | null;
  arrow: string | null;
  trail: string;
  opening?: string;
  legal: string[];
  frames: Frame[];
}
interface Screen {
  advance?: string;
  revision: number;
  screen: string;
  title: string;
  body: string;
  actions: Action[];
  info: string[];
  context: string;
  counters?: Counter[];
  recall?: { notation: string; name?: string; detail?: string };
  board?: Board;
}

function guestKey(): string {
  const key = 'openingTrainer.guest';
  const stored = localStorage.getItem(key);
  if (stored && /^[a-f0-9]{64}$/.test(stored)) return stored;
  const token = Array.from(window.crypto.getRandomValues(new Uint8Array(32)), byte =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  localStorage.setItem(key, token);
  return token;
}

export function initModule(config: Config): void {
  const root = document.getElementById('opening-trainer')!;
  const stage = element('section', 'opening-trainer__stage');
  const frame = element('div', 'main-board xiangqi9x10');
  const surface = element('div', 'cg-wrap xiangqi9x10');
  surface.setAttribute('role', 'application');
  surface.setAttribute('aria-label', config.board);
  const trail = element('p', 'opening-trainer__trail');
  frame.append(surface);
  const caption = element('div', 'opening-trainer__caption');
  const opening = element('strong');
  caption.append(opening, trail);
  const context = element('div', 'opening-trainer__context');
  stage.append(context, frame, caption);
  const panel = element('section', 'box opening-trainer__panel');
  const title = element('h1');
  title.tabIndex = -1;
  const prompt = element('p', 'opening-trainer__prompt');
  prompt.setAttribute('aria-live', 'polite');
  const facts = element('div', 'opening-trainer__facts');
  const actions = element('div', 'opening-trainer__actions');
  const status = element('div', 'opening-trainer__status');
  status.setAttribute('role', 'status');
  const nav = element('div', 'opening-trainer__nav');
  const header = element('header', 'opening-trainer__header');
  const counters = element('div', 'opening-trainer__counters');
  const recall = element('div', 'opening-trainer__recall');
  header.append(title, counters);
  panel.append(nav, header, prompt, facts, recall, actions, status);
  root.className = 'opening-trainer';
  root.replaceChildren(stage, panel);
  stage.hidden = true;
  let screen: Screen | undefined;
  let repertoireName = '';
  let ground: BoardView | undefined;
  let pending = false;
  let advance: number | undefined;
  let hovered: Action | undefined;
  let previewed: Action | undefined;
  let rewind: number | undefined;
  const animationDuration = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : (config.animationDuration ?? 320);

  function updatePreview() {
    const b = screen?.board;
    if (!b || !ground || pending || rewind !== undefined || (previewed && previewed === hovered)) return;
    if (previewed) {
      previewed = undefined;
      ground.display(xiangqiPosition(b.fen, b.lastMove ?? undefined), { kind: 'backward' });
      const duration = animationDuration();
      if (duration > 0) {
        rewind = window.setTimeout(() => {
          rewind = undefined;
          updatePreview();
        }, duration);
        return;
      }
    }
    if (hovered?.previewFen) {
      previewed = hovered;
      ground.setInteraction({ mode: 'display' });
      ground.display(xiangqiPosition(hovered.previewFen, hovered.value), { kind: 'forward' });
    } else syncBoard(b);
  }

  function control(a: Action): HTMLElement {
    if (a.kind === 'fact') return element('p', 'opening-trainer__fact', a.label);
    if (a.kind === 'heading') return heading(a, a.accessory ? control(a.accessory) : undefined);
    if (a.kind === 'text') {
      const form = element('form', 'form-group opening-trainer__field');
      const label = element('label', '', a.label);
      const input = a.id === 'note' ? element('textarea') : element('input');
      input.maxLength = a.id === 'note' ? 1500 : 80;
      input.value = a.id === 'createBook' ? repertoireName : a.value;
      if (a.id === 'createBook')
        input.oninput = () => {
          repertoireName = input.value;
        };
      input.required = a.id === 'rename' || a.id === 'createFolder';
      const save = element('button', 'button', a.submit ?? config.save);
      label.append(input);
      form.append(label, save);
      form.onsubmit = e => {
        e.preventDefault();
        if (input.required) {
          input.value = input.value.trim();
          if (!input.reportValidity()) return;
        }
        void send(a.id, input.value);
      };
      if (a.submit || screen?.screen === 'rename') return form;
      const editor = element('details', 'opening-trainer__editor');
      editor.append(element('summary', '', a.label), form);
      return editor;
    }
    const btn = element('button', 'opening-trainer__row');
    btn.type = 'button';
    btn.dataset.action = a.id;
    btn.dataset.value = a.value;
    btn.dataset.kind = a.kind;
    if (a.notation) btn.append(element('b', 'opening-trainer__notation', a.notation));
    const copy = element('span', 'opening-trainer__copy');
    const name = a.notation ? a.name : a.label;
    if (name) copy.append(element('span', 'opening-trainer__label', name));
    if (a.detail && a.kind !== 'repertoire') copy.append(element('small', '', a.detail));
    btn.append(copy);
    if (a.kind === 'repertoire') {
      btn.dataset.side = a.side;
      const value = element('span', 'opening-trainer__completion', a.percent + '%');
      value.title = a.detail;
      btn.setAttribute('aria-label', a.label + ' ' + a.detail);
      value.append(meter(a.percent ?? 0, a.tone ?? 'coverage', true));
      btn.append(value);
    }
    if (a.badge) btn.append(badge(a.badge));
    if (a.branchMastery !== undefined) btn.append(meter(a.branchMastery, 'mastery'));
    if (a.kind === 'folder') {
      btn.dataset.side = a.side;
      btn.setAttribute('aria-expanded', String(a.selected));
    } else if (a.selected !== undefined) {
      btn.setAttribute('aria-pressed', String(a.selected));
      if (a.selected) btn.append(badge({ icon: 'correct', text: '' }));
    }
    if (
      a.id === 'stats' ||
      a.id === 'addFolder' ||
      a.id === 'addBook' ||
      a.id === 'autofill' ||
      a.kind === 'back'
    ) {
      const icon = element('span');
      icon.dataset.icon =
        a.kind === 'back'
          ? licon.Back
          : a.id === 'stats'
            ? licon.BarChart
            : a.id === 'addBook' || a.id === 'addFolder'
              ? licon.PlusButton
              : licon.Tools;
      icon.setAttribute('aria-hidden', 'true');
      if (a.kind === 'back') btn.prepend(icon);
      else btn.append(icon);
      if (a.id === 'stats') {
        btn.classList.add('opening-trainer__stats-toggle');
        btn.setAttribute('aria-pressed', a.value);
      }
    }
    if (a.results) {
      const { red, draws, black, total, sample, description } = a.results;
      const stats = element('span', 'opening-trainer__stats');
      const share = element('span', '', `${total ? Math.round(((red + draws + black) * 100) / total) : 0}%`);
      share.title = sample;
      share.setAttribute('aria-label', sample);
      const bar = outcomeBar(red, draws, black);
      bar.setAttribute('role', 'img');
      bar.setAttribute('aria-label', description);
      stats.append(share, bar);
      btn.append(stats);
    }
    if (a.previewFen) {
      btn.onpointerenter = event => {
        if (event.pointerType !== 'mouse') return;
        hovered = a;
        updatePreview();
      };
      btn.onpointerleave = () => {
        if (hovered !== a) return;
        hovered = undefined;
        updatePreview();
      };
    }
    btn.onclick = () => {
      if (a.id === 'signIn') location.assign('/login?referrer=%2Fopening-trainer');
      else if (a.id === 'spar')
        location.assign(
          '/?' +
            new URLSearchParams({
              fen: a.value,
              color: screen?.board?.side === 'black' ? 'black' : 'white',
            }) +
            '#ai',
        );
      else if (a.id === 'playedGame') location.assign('/' + encodeURIComponent(a.value));
      else if (a.id === 'analysis' || a.id === 'game')
        location.assign('/analysis?' + new URLSearchParams({ [a.id === 'game' ? 'game' : 'fen']: a.value }));
      else void send(a.id, a.value);
    };
    if (a.kind === 'folder' && a.accessory) {
      const row = element('div', 'opening-trainer__folder');
      const add = control(a.accessory);
      add.title = a.accessory.label;
      row.append(btn, add);
      return row;
    }
    return btn;
  }

  function homeSections(items: Action[]): HTMLElement[] {
    const sections: HTMLElement[] = [];
    let group: HTMLElement | undefined;
    let folder: HTMLElement | undefined;
    for (const a of items) {
      const row = control(a);
      if (a.kind === 'heading') {
        const side = a.side;
        const daily = a.badge?.icon === 'streak';
        group = element('section', side || !daily ? 'opening-trainer__card' : 'opening-trainer__daily');
        if (side) {
          const piece = element('span', 'opening-trainer__general');
          piece.dataset.side = side;
          piece.setAttribute('aria-hidden', 'true');
          row.querySelector('h2')!.prepend(piece);
        } else if (!daily) row.querySelector('h2')!.prepend(homeIcon('games'));
        sections.push(group);
        group.append(row);
        folder = undefined;
      } else if (a.kind === 'folder') {
        folder = element('div', 'opening-trainer__branch');
        group?.append(folder);
        folder.append(row);
      } else if (a.kind === 'repertoire') folder?.append(row);
      else if (a.id === 'model' || a.id === 'review' || a.id === 'practice') {
        row.prepend(homeIcon(a.id));
        row.classList.add('opening-trainer__task');
        group?.append(row);
      } else group?.append(row);
    }
    return sections;
  }

  function homeIcon(id: string) {
    const icon = element('span', 'opening-trainer__home-icon');
    if (id === 'games') icon.classList.add('opening-trainer__gamepad');
    else icon.dataset.icon = id === 'model' ? licon.BarChart : licon.Bullseye;
    icon.setAttribute('aria-hidden', 'true');
    return icon;
  }

  function syncBoard(b: Board, forward = false) {
    const pos = xiangqiPosition(b.fen, b.lastMove ?? undefined);
    const appearance = websiteBoardPresentation(config, 'interactive', b.side);
    if (!ground) ground = createXiangqiBoard(surface, pos, appearance);
    else ground.setPresentation(appearance);
    ground.display(pos, { kind: forward ? 'forward' : 'jump' });
    ground.setMarks(
      b.arrow ? [{ from: coordinateMove(b.arrow)[0], to: coordinateMove(b.arrow)[1] }] : [],
      'annotation',
    );
    ground.setInteraction(
      b.legal.length
        ? {
            mode: 'play',
            participant: pos.active,
            destinations: moveDestinations(b.legal),
            input: boardInput(config),
            showDestinations: config.destination,
            onMove: ({ from, to }) => void send('move', from + to),
          }
        : { mode: 'display' },
    );
    opening.textContent = b.opening ?? '';
    caption.hidden = !b.trail && !b.opening;
    const last = b.trail.lastIndexOf(' ') + 1;
    trail.replaceChildren(b.trail.slice(0, last), element('b', '', b.trail.slice(last)));
    trail.hidden = !b.trail;
  }

  async function paint(next: Screen, action: string, displayedFen?: string) {
    const before = screen;
    if (action === 'addBook') repertoireName = '';
    screen = next;
    root.classList.toggle('opening-trainer--board', !!next.board);
    stage.hidden = !next.board;
    if (next.board) {
      const b = next.board;
      const intermediate = b.frames[b.frames.length - 2];
      const oldFen = displayedFen ?? before?.board?.fen;
      const duration = animationDuration();
      const forward =
        !!oldFen &&
        (action === 'move' || action === 'modelNext') &&
        b.fen !== oldFen &&
        b.frames.some(f => f.from === oldFen) &&
        duration > 0;
      if (forward && ground && intermediate?.from === oldFen) {
        ground.display(xiangqiPosition(intermediate.fen, intermediate.move), { kind: 'forward' });
        await new Promise(resolve => setTimeout(resolve, duration));
      }
      syncBoard(b, forward);
    }
    context.textContent = next.context;
    context.setAttribute('aria-hidden', String(!next.context));
    root.dataset.screen = next.screen;
    title.textContent = next.title;
    counters.replaceChildren(...(next.counters ?? []).map(badge));
    prompt.textContent = next.body;
    prompt.hidden = !next.body;
    facts.replaceChildren(...next.info.map(s => element('p', '', s)));
    recall.replaceChildren();
    if (next.recall) {
      const { notation, name, detail } = next.recall;
      const copy = element('div', 'opening-trainer__copy');
      if (name) copy.append(element('strong', '', name));
      if (detail) copy.append(element('small', '', detail));
      recall.append(element('b', 'opening-trainer__notation', notation), copy);
    }
    nav.replaceChildren(
      ...next.actions.filter(a => a.kind === 'back').map(control),
      ...next.actions.filter(a => a.kind === 'utility').map(control),
    );
    actions.replaceChildren(
      ...(next.screen === 'home'
        ? homeSections(next.actions)
        : next.actions.filter(a => a.kind !== 'back' && a.kind !== 'utility').map(control)),
    );
    status.replaceChildren();
    if (
      before &&
      (before.screen !== next.screen || (next.screen === 'build' && before.board?.fen !== next.board?.fen))
    ) {
      panel.scrollTop = 0;
      title.focus({ preventScroll: true });
    }
    if (next.advance) advance = window.setTimeout(() => void send(next.advance!), 700);
  }

  async function send(action: string, value = '') {
    if (pending) return;
    const restoreStats =
      action === 'stats' && document.activeElement?.getAttribute('data-action') === 'stats';
    clearTimeout(advance);
    clearTimeout(rewind);
    const displayedFen = action === 'move' && previewed?.value === value ? previewed.previewFen : undefined;
    if ((previewed || rewind !== undefined) && !displayedFen && screen?.board) syncBoard(screen.board);
    previewed = hovered = undefined;
    rewind = undefined;
    pending = true;
    root.setAttribute('aria-busy', 'true');
    nav.inert = actions.inert = true;
    ground?.setInteraction({ mode: 'display' });
    try {
      const request = (cmd: string) =>
        fetch('/opening-trainer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({ guest: guestKey(), revision: screen?.revision ?? 0, action: cmd, value }),
        });
      let res = await request(action);
      if (res.status === 409) res = await request('view');
      if (!res.ok) throw new Error(String(res.status));
      await paint(await res.json(), action, displayedFen);
    } catch {
      const retry = element('button', 'button button-empty', config.retry);
      retry.onclick = () => void send('view');
      status.replaceChildren(element('p', '', config.error), retry);
      if (screen?.board) syncBoard(screen.board);
    } finally {
      pending = false;
      nav.inert = actions.inert = false;
      root.removeAttribute('aria-busy');
      if (restoreStats) actions.querySelector<HTMLButtonElement>('[data-action="stats"]')?.focus();
    }
  }
  menuHover();
  void send('view');
}
