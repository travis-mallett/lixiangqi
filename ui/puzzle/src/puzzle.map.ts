import type { BoardMark, BoardTransition, BoardView } from '@lixiangqi/board';
import { requestXiangqi, type RulesState } from 'xiangqi';

import { createXiangqiBoard, websiteBoardPresentation, xiangqiPlay, xiangqiPosition } from 'lib/board';
import { domDialog } from 'lib/view';
import { bookmarkButton } from 'lib/view/bookmark';

import type { PuzzleData, PuzzlePrefs } from './interfaces';
import { defenderDelay, PuzzleSolutions } from './solutions';
import XiangqiPuzzleEngine from './xiangqiPuzzleEngine';

interface Status {
  completed: number;
  hinted: boolean;
  missed: boolean;
}
interface Cue {
  mark?: 'piece' | 'arrowStar' | 'none';
  text: string | null;
  marks: BoardMark[];
  stars: string[];
}
interface Exercise {
  payload: PuzzleData;
  lesson: {
    no: number;
    map: number;
    stone: number;
    slot: number;
    id: string;
    revision: string;
    turns: Record<string, Cue & { help: Cue }>;
    feedback: Record<string, string | null>;
  };
}
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// A normal yellow circle disappears into the rim of a wooden piece.
// Keep the outlined corners inside one cell, even along the board edge.
const corners = 'M30 7H7V30 M70 7H93V30 M7 70V93H30 M93 70V93H70';
const pieceMark = `<g class="pm-piece-mark" fill="none" stroke-linejoin="round" stroke-linecap="round">
  <path d="${corners}" stroke="#292016" stroke-width="14"/>
  <path d="${corners}" stroke="#ffdc46" stroke-width="8"/>
</g>`;

function lessonMarks(cue: Cue): BoardMark[] {
  if (cue.mark === 'piece') return cue.marks.map(({ from }) => ({ from, svg: pieceMark }));
  return [...cue.marks, ...cue.stars.map(from => ({ from, svg: star }))];
}

const glyphs = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  hint: 'M9 17c0-4-4-4-4-9a7 7 0 0114 0c0 5-4 5-4 9zM10 21h4M12 17v-6m-2-2 2 2 2-2',
  settings: 'M4 7h6m4 0h6M4 17h11m4 0h1M10 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
};
function icon(name: keyof typeof glyphs) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    glyphs[name] +
    '"/></svg>'
  );
}
const art = [
  '雙峰煙水',
  '雪庭待月',
  '隔水相望',
  '蜀道凌雲',
  '大漠駝鈴',
  '江南春行',
  '上元燈市',
  '金龍出海',
  '長城飛雪',
  '星漢流光',
  '石象秋聲',
  '青花窯火',
  '宮城初曉',
  '雲外清音',
  '岷江分水',
];
const star =
  '<path d="M50 16 59 39 84 40 64 56 71 81 50 67 29 81 36 56 16 40 41 39Z" fill="#ffd358" stroke="#895118" stroke-width="3"/>';
const perMap = 45;
const limit = art.length * perMap;
const current = (done: number) => Math.min(art.length, 1 + Math.floor(done / perMap));
const key = 'puzzle-map.v2';
async function request<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch('/api/puzzle/map' + path, {
    method: data ? 'POST' : 'GET',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json',
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}
export async function initModule(opts: { pref: PuzzlePrefs; user?: string; picture?: string }) {
  const root = document.querySelector<HTMLElement>('#puzzle-map')!;
  const t = i18n.site;
  const get = <T extends HTMLElement = HTMLButtonElement>(id: string) => root.querySelector<T>('#pm-' + id)!;
  const control = (id: string, name: keyof typeof glyphs, label: string) =>
    '<button class="fbt" id="pm-' +
    id +
    '" aria-label="' +
    label +
    '" title="' +
    label +
    '">' +
    icon(name) +
    '</button>';
  root.innerHTML = `
  <section id="pm-walk">
    <header>
      <div class="pm-scroll">${control('prev', 'back', t.previous)}<div><small id="pm-number"></small><b id="pm-title" lang="zh-Hant"></b></div>${control('forward', 'next', t.next)}</div>
    </header>
    <div id="pm-notice" role="status"></div>
    <div class="pm-launch">
      <button class="button ${opts.user ? 'button-red' : 'button-metal'}" id="pm-solve"></button>
      ${opts.user ? '' : '<a class="button" id="pm-signin"></a>'}
    </div>
  </section>
  <section id="pm-player" hidden>
   <div class="pm-coach">
     <div class="pm-head">${control('leave', 'back', t.puzzleMap)}<b id="pm-index"></b></div>
     <progress id="pm-progress" max="3"></progress>
     <div id="pm-message" role="status"></div>
   </div>
   <div class="main-board xiangqi9x10"><div class="cg-wrap xiangqi9x10" id="pm-board"></div></div>
   <div class="pm-actions">${control('settings', 'settings', t.settings)}${control('hint', 'hint', i18n.puzzle.hint)}${control('left', 'back', t.previous)}${control('right', 'next', t.next)}</div>
  </section>
  <div id="pm-options" hidden>
    <h2 id="pm-settings-title">${t.settings}</h2>
    ${[
      ['rated', t.rated],
      ['continuous', t.mapContinuous],
      ['background', t.backgroundImage],
    ]
      .map(
        ([id, label]) =>
          `<div class="pm-option"><label for="pm-${id}">${label}</label><span class="cmn-toggle"><input type="checkbox" id="pm-${id}"><label for="pm-${id}" aria-hidden="true"></label></span></div>`,
      )
      .join('')}
  </div>
  <dialog id="pm-error"><form method="dialog"><p id="pm-failure"></p><button class="button">${t.retry}</button><a href="/">${t.close}</a></form></dialog>`;
  const walk = get<HTMLElement>('walk'),
    player = get<HTMLElement>('player'),
    solve = get('solve');
  if (!opts.user) {
    const signIn = get<HTMLAnchorElement>('signin');
    signIn.href = '/login?referrer=' + encodeURIComponent(location.pathname);
    signIn.textContent = t.mapSignIn;
  }
  const rated = get<HTMLInputElement>('rated'),
    message = get<HTMLElement>('message');
  const options = get<HTMLElement>('options'),
    error = get<HTMLDialogElement>('error');
  const owner = opts.user ? 'user.' + opts.user : 'guest';
  const continuous = get<HTMLInputElement>('continuous');
  const background = get<HTMLInputElement>('background');
  const switches = { rated, continuous, background };
  type Settings = Partial<Record<keyof typeof switches, boolean>>;
  const applySettings = (settings: Settings) => {
    for (const name of Object.keys(switches) as (keyof typeof switches)[]) {
      const input = switches[name];
      const storageKey = key + '.' + name + '.' + owner;
      const stored = localStorage.getItem(storageKey);
      input.checked = settings[name] ?? (stored === null ? name !== 'continuous' : stored === 'on');
      input.onchange = async () => {
        const value = input.checked;
        root.classList.toggle('pm-plain', !background.checked);
        if (opts.user) {
          for (const el of Object.values(switches)) el.disabled = true;
          try {
            applySettings(await request<Settings>('', { user: opts.user, name, value }));
          } catch {
            input.checked = !value;
            root.classList.toggle('pm-plain', !background.checked);
            get('failure').textContent = t.mapSaveError;
            error.onclose = () => input.click();
            error.showModal();
          } finally {
            for (const el of Object.values(switches)) el.disabled = false;
          }
        } else localStorage.setItem(storageKey, value ? 'on' : 'off');
      };
    }
    root.classList.toggle('pm-plain', !background.checked);
  };
  applySettings({});
  get('settings').onclick = async () => {
    if (opts.user) await retry(refresh, t.mapLoadError);
    if (!options.hidden) return;
    options.hidden = false;
    await domDialog({
      show: true,
      modal: true,
      easyClose: 'clickOutside',
      attrs: { dialog: { 'aria-labelledby': 'pm-settings-title' } },
      append: [{ node: options }],
      onClose: () => {
        options.hidden = true;
        root.append(options);
      },
    });
  };
  let status: Status = { completed: 0, hinted: false, missed: false };
  let frame: HTMLIFrameElement | undefined,
    map = 0,
    picture: string | undefined,
    moving = false,
    pending = false;
  let board: BoardView | undefined,
    generation = 0;
  const scene = (advance = false) => {
    const completed = Math.min(15, Math.max(0, Math.floor(status.completed / 3) - (map - 1) * 15));
    frame?.contentWindow?.postMessage(
      {
        course: {
          completed,
          paused: walk.hidden,
          picture,
          advance,
          labels: Array.from(
            { length: 15 },
            (_, i) => t.mapStep + ' ' + (i + 1) + (i === completed ? ' · ' + t.mapSolve : ''),
          ),
        },
      },
      location.origin,
    );
  };
  const refresh = async () => {
    if (opts.user) {
      const response = await request<Status & { user?: string; settings: Settings }>('');
      if (response.user !== opts.user) {
        location.reload();
        throw Error('Session changed');
      }
      status = response;
      applySettings(response.settings);
    } else {
      const raw = localStorage.getItem(key + '.guest');
      if (raw) status = JSON.parse(raw);
    }
  };
  function displayMap(n: number, advance = false) {
    walk.hidden = false;
    player.hidden = true;
    const available = current(status.completed);
    const last = map;
    map = n;
    root.dataset.scroll = String(map);
    root.style.setProperty(
      '--landscape',
      'url("' + site.asset.url('puzzle-map/' + map + '-1.webp', { documentOrigin: true }) + '")',
    );
    get('number').textContent = t.mapScroll + ' ' + map + ' / ' + art.length;
    get('title').textContent = art[n - 1];
    get('prev').disabled = n === 1 || moving;
    get('forward').disabled = n === available || moving;
    get('notice').textContent = '';
    solve.textContent = status.completed >= limit ? t.mapFinished : t.mapSolve;
    solve.disabled = status.completed >= limit;
    if (last !== map) {
      frame?.remove();
      frame = document.createElement('iframe');
      frame.title = t.puzzleMap + ' ' + map;
      frame.src = site.asset.url('puzzle-map/' + map + '.html', { documentOrigin: true });
      frame.onload = () => scene(advance);
      walk.prepend(frame);
    } else scene(advance);
  }
  get('prev').onclick = () => displayMap(map - 1);
  get('forward').onclick = () => displayMap(map + 1);
  window.addEventListener('message', ev => {
    if (ev.source !== frame?.contentWindow || ev.origin !== location.origin || !ev.data?.step) return;
    const number = (map - 1) * 15 + Number(ev.data.step);
    if (number === Math.floor(status.completed / 3) + 1) solve.click();
    else get('notice').textContent = number * 3 <= status.completed ? t.mapCorrect : t.mapLocked;
  });
  async function retry<T>(fn: () => Promise<T>, text: string): Promise<T> {
    for (;;) {
      try {
        return await fn();
      } catch {
        get('failure').textContent = text;
        await new Promise<void>(resolve => {
          error.onclose = () => resolve();
          error.showModal();
        });
      }
    }
  }
  let engine: XiangqiPuzzleEngine | undefined;
  function releaseEngine() {
    engine?.destroy();
    engine = undefined;
  }
  window.addEventListener('pagehide', releaseEngine);
  function leave() {
    releaseEngine();
    generation++;
    board?.destroy();
    board = undefined;
    get('board').replaceChildren();
    displayMap(current(status.completed));
  }
  get('leave').onclick = leave;
  async function play() {
    const id = ++generation;
    const no = status.completed + 1;
    if (no > limit) {
      leave();
      return;
    }
    const { payload, lesson } = await retry(() => request<Exercise>('/' + no), t.mapLoadError);
    if (generation !== id) return;
    // Warm the worker while the learner studies the board. Only a miss starts a search.
    if (!engine) {
      const worker = (engine = new XiangqiPuzzleEngine());
      void worker.prepare().catch(() => {
        if (engine === worker) releaseEngine();
      });
    }
    const puzzle = payload.puzzle,
      states = puzzle.solutionStates;
    const tree = new PuzzleSolutions(puzzle.playback.solutions);
    const line: string[] = [];
    let cursor = 0,
      busy = false,
      hint = false,
      winning = false;
    const start = performance.now();
    const duration = opts.pref.animation.duration;
    const prefs = {
      animationDuration: duration,
      moveEvent: opts.pref.moveEvent,
      highlight: opts.pref.highlight,
    };
    const side = states[0].turn;
    const presentation = websiteBoardPresentation(prefs, 'interactive', side);
    const slot = lesson.slot;
    get('index').textContent = i18n.puzzle.puzzleId(slot + '/3');
    if (opts.user)
      get('index').append(
        bookmarkButton({ kind: 'puzzle', ref: payload.puzzle.id }, i18n.site.bookmarkPuzzle),
      );
    const meter = get<HTMLProgressElement>('progress');
    meter.value = slot - 1;
    walk.hidden = true;
    player.hidden = false;
    scene();
    const position = () =>
      xiangqiPosition(
        states[cursor].fen,
        cursor ? line[cursor - 1] : payload.game.moves?.slice(-1)[0],
        states[cursor].check,
      );
    if (!board) {
      board = createXiangqiBoard(get('board'), position(), presentation);
      // The renderer measures its inset viewport on the first resize observation.
      // Wait for that layout before projecting teaching arrows onto a new board.
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (generation !== id) return;
    } else board.setPresentation(presentation);
    const view = board;
    const cue = () => lesson.turns[line.slice(0, cursor).join(' ')];
    function draw(transition: BoardTransition = { kind: 'jump' }, notice?: string) {
      if (generation !== id) return;
      const pos = position(),
        turn = cue(),
        text = hint ? turn?.help : turn;
      const interactive = !busy && cursor === line.length;
      view.display(pos, transition);
      view.setInteraction(xiangqiPlay(view, pos.active, states[cursor].legalMoves, move, prefs, interactive));
      view.setMarks(!busy && text ? lessonMarks(text) : [], 'annotation');
      get('left').disabled = busy || !cursor;
      get('right').disabled = busy || cursor >= line.length;
      get('hint').disabled = !interactive || hint;
      get('leave').disabled = busy;
      get('settings').disabled = busy;
      message.textContent = notice || text?.text || t.mapTurn;
      message.dataset.result = winning ? 'win' : notice ? 'retry' : '';
    }
    async function save(answer: string[], usingHint = false) {
      const solved = !!tree.at(answer)?.complete;
      if (opts.user) {
        const body = {
          user: opts.user,
          id: lesson.id,
          revision: lesson.revision,
          line: answer,
          hint: usingHint,
          rated: rated.checked,
          elapsedMillis: Math.round(performance.now() - start),
        };
        status = await retry(() => request<Status>('/' + no, body), t.mapSaveError);
      } else {
        status = {
          completed: solved ? no : no - 1,
          hinted: !solved && (usingHint || status.hinted),
          missed: !solved && (!usingHint || status.missed),
        };
        localStorage.setItem(key + '.guest', JSON.stringify(status));
      }
    }
    function move(uci: string) {
      if (!busy && cursor === line.length) void submit(uci);
    }
    async function showDefense(answer: string[]) {
      const started = performance.now();
      const game = payload.game;
      const initialFen = game.initialFen ?? states[0].fen;
      const moves = [...(game.initialFen ? (game.moves ?? []) : []), ...answer];
      const history = { initialFen, moves, ruleset: game.ruleset };
      const step = (move: string, previous: string[]) =>
        requestXiangqi<RulesState>('/api/analysis/move', { ...history, moves: previous, move });
      const uci = answer[answer.length - 1];
      const rewind = () => pause(Math.max(160, duration + 30));
      let advanced = false;
      try {
        const wrong = await step(uci, moves.slice(0, -1));
        if (generation !== id) return;
        const attempted = xiangqiPosition(wrong.fen, uci, wrong.check);
        view.display(attempted, { kind: 'forward', effects: [] });
        advanced = true;
        if (wrong.gameResult !== '*' || !wrong.legalMoves.length) {
          await pause(2000);
          return;
        }
        const analysis = await (engine ??= new XiangqiPuzzleEngine()).evaluate(wrong.fen, history);
        const reply = analysis.bestMove;
        if (!reply || !wrong.legalMoves.includes(reply)) throw new Error('Missing legal defense');
        const defense = await step(reply, moves);
        const remaining = defenderDelay(duration, performance.now() - started);
        if (remaining) await pause(remaining);
        if (generation !== id) return;
        view.display(xiangqiPosition(defense.fen, reply, defense.check), {
          kind: 'forward',
          effects: defense.check ? ['check'] : [],
        });
        await pause(duration + 2000);
        if (generation !== id) return;
        view.display(attempted, { kind: 'backward', effects: [] });
        await rewind();
      } catch (error) {
        console.warn('Puzzle map defense unavailable', error);
        releaseEngine();
        await pause(1350);
      } finally {
        if (advanced && generation === id) {
          view.display(position(), { kind: 'backward', effects: [] });
          await rewind();
        }
      }
    }
    async function submit(uci: string) {
      busy = true;
      hint = false;
      const answer = [...line, uci],
        node = tree.at(answer);
      if (!node) {
        get('left').disabled = get('right').disabled = get('hint').disabled = true;
        get('leave').disabled = get('settings').disabled = true;
        view.setMarks([], 'annotation');
        view.setInteraction(xiangqiPlay(view, side, [], move, prefs, false));
        message.textContent = i18n.puzzle.tryAgain;
        message.dataset.result = 'retry';
        site.sound.play('error');
        await Promise.all([save(answer), showDefense(answer)]);
        if (generation !== id) return;
        if (status.completed >= no) {
          leave();
          return;
        }
        busy = false;
        draw();
        return;
      }
      line.push(uci);
      cursor++;
      winning = node.complete;
      const feedback = lesson.feedback[line.join(' ')];
      draw(
        { kind: 'forward', effects: winning ? ['checkmate'] : states[cursor].check ? ['check'] : [] },
        winning ? feedback || t.mapCorrect : feedback || undefined,
      );
      if (!winning) {
        await pause(defenderDelay(duration));
        if (generation !== id) return;
        line.push(tree.next(line)!);
        cursor++;
        busy = false;
        draw({ kind: 'forward', effects: states[cursor].check ? ['check'] : [] });
        return;
      }
      meter.value = slot;
      await Promise.all([save(answer), pause(Math.max(1800, duration + 1500, feedback ? 2450 : 0))]);
      if (generation !== id) return;
      if (status.completed === no && (slot < 3 || (continuous.checked && no % perMap !== 0))) {
        await play();
        return;
      }
      releaseEngine();
      board?.destroy();
      board = undefined;
      get('board').replaceChildren();
      moving = true;
      displayMap(lesson.map, true);
      solve.disabled = true;
      await pause(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 120 : 1650);
      moving = false;
      displayMap(current(status.completed));
    }
    get('hint').onclick = async () => {
      if (busy) return;
      busy = true;
      draw();
      await save([...line], true);
      if (generation !== id) return;
      if (status.completed >= no) {
        leave();
        return;
      }
      busy = false;
      hint = true;
      draw();
    };
    get('left').onclick = () => {
      if (cursor && !busy) {
        cursor--;
        hint = false;
        draw({ kind: 'backward', effects: [] });
      }
    };
    get('right').onclick = () => {
      if (cursor < line.length && !busy) {
        cursor++;
        draw({ kind: 'forward', effects: [] });
      }
    };
    draw();
  }
  solve.onclick = async () => {
    if (pending || moving) return;
    pending = true;
    solve.disabled = true;
    await retry(refresh, t.mapLoadError);
    if (status.completed < limit) {
      if (current(status.completed) !== map) displayMap(current(status.completed));
      await play();
    } else displayMap(art.length);
    pending = false;
  };
  if (opts.picture) {
    void fetch(opts.picture)
      .then(r => r.blob())
      .then(blob => {
        const reader = new FileReader();
        reader.onload = () => {
          picture = String(reader.result);
          scene();
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {});
  }
  await retry(refresh, t.mapLoadError);
  displayMap(current(status.completed));
  window.addEventListener('pageshow', e => {
    if (e.persisted) location.reload();
  });
}
