import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { defer } from 'lib/async';

import type { PuzzleData } from '../src/interfaces';
import { fixturePositions } from './positionFixtures';

mock.module('lib/permalog', { namedExports: { log: () => Promise.resolve() } });
const { initModule } = await import('../src/puzzle.map');
const { default: PuzzleEngine } = await import('../src/xiangqiPuzzleEngine');

function exercise() {
  const initialFen = '4k4/9/9/9/4p4/9/9/9/c8/R3K4 w - - 0 1';
  const line = ['a1a2'];
  const solutionStates = fixturePositions(initialFen, line);
  solutionStates[0].legalMoves = line;
  const ruleset = 'unrestricted-v1';
  const payload: PuzzleData = {
    variant: 'xiangqi',
    game: {
      ruleset,
      id: 'game0001',
      initialFen,
      moves: [],
      states: [solutionStates[0]],
      rated: false,
      players: [
        { name: 'Red', color: 'white' },
        { name: 'Black', color: 'black' },
      ],
    },
    puzzle: {
      ruleset,
      id: 'xg047',
      initialPly: 0,
      solutionStates,
      rating: 1200,
      plays: 1,
      themes: [],
      playback: { objective: 'tactic', startingCp: 150, solutions: [line] },
    },
    angle: { key: 'mix', name: 'Mix', desc: '', icon: 'mix.svg' },
  };
  const cue = { marks: [], stars: [], text: 'Move the rook' };
  return Response.json({
    payload,
    lesson: {
      no: 47,
      map: 2,
      stone: 1,
      slot: 2,
      id: payload.puzzle.id,
      revision: 'second',
      turns: { '': { ...cue, help: { ...cue, text: 'Try a1 to a2' } } },
      feedback: {},
    },
  });
}

test('a map launch refreshes across scrolls and retries a lesson load and hint save', async t => {
  Object.assign(globalThis, { location: window.location });
  const root = document.createElement('main');
  root.id = 'puzzle-map';
  document.body.dataset.boardAnimations = '0';
  document.body.append(root);
  t.after(() => {
    root.remove();
    delete document.body.dataset.boardAnimations;
    Reflect.deleteProperty(globalThis, 'location');
  });

  const user = 'learner';
  const status = (completed: number, rated: boolean) =>
    Response.json({ user, completed, missed: false, hinted: false, settings: { rated } });
  const refresh = defer<Response>();
  const requests: string[] = [];
  const send = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(init.method + ' ' + url);
    if (requests.length === 1) return status(44, true);
    if (requests.length === 2) return refresh.promise;
    if (requests.length === 3) return new Response(null, { status: 503 });
    if (requests.length === 4) return exercise();
    if (requests.length === 5) return new Response(null, { status: 503 });
    return Response.json({ completed: 46, missed: false, hinted: true });
  });
  // Warming the optional engine can fail without blocking the published lesson.
  const prepare = t.mock.method(PuzzleEngine.prototype, 'prepare', async () => {
    throw new Error('Worker unavailable');
  });
  const destroy = t.mock.method(PuzzleEngine.prototype, 'destroy');

  await initModule({
    user,
    pref: {
      animation: { duration: 0 },
      notationStyle: 'english',
      coords: 0,
      destination: true,
      highlight: true,
      rookCastle: false,
      moveEvent: 0,
      blindfold: false,
    },
  });
  const solve = root.querySelector<HTMLButtonElement>('#pm-solve')!;
  const player = root.querySelector<HTMLElement>('#pm-player')!;
  const dialog = root.querySelector<HTMLDialogElement>('#pm-error')!;
  // jsdom has no modal or method="dialog" implementation.
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.querySelector('form')!.onsubmit = event => {
    event.preventDefault();
    dialog.open = false;
    dialog.dispatchEvent(new window.Event('close'));
  };
  assert.equal(root.dataset.scroll, '1');
  const launch = solve.onclick!(new window.PointerEvent('click'));
  assert.equal(solve.disabled, true);
  solve.click();
  assert.deepEqual(requests, ['GET /api/puzzle/map', 'GET /api/puzzle/map']);

  // A second device finished 45 and the first exercise of the next group.
  refresh.resolve(status(46, false));
  await setImmediate();
  assert.equal(root.dataset.scroll, '2');
  assert.equal(player.hidden, true);
  assert(dialog.open);
  assert.equal(root.querySelector('#pm-failure')!.textContent, String(i18n.site.mapLoadError));
  assert.equal(prepare.mock.callCount(), 0);
  dialog.querySelector('button')!.click();
  await launch;
  assert.deepEqual(requests.slice(2), ['GET /api/puzzle/map/47', 'GET /api/puzzle/map/47']);
  assert.equal(prepare.mock.callCount(), 1);
  assert.equal(destroy.mock.callCount(), 1);
  assert.equal(player.hidden, false);
  assert.equal(root.querySelector<HTMLProgressElement>('#pm-progress')!.value, 1);
  assert.equal(root.querySelector('#pm-message')!.textContent, 'Move the rook');
  assert(root.querySelector('#pm-board cg-board'));

  const hint = root.querySelector<HTMLButtonElement>('#pm-hint')!;
  hint.click();
  hint.click();
  await setImmediate();
  assert.deepEqual(requests.slice(4), ['POST /api/puzzle/map/47']);
  assert(dialog.open);
  assert.equal(root.querySelector('#pm-failure')!.textContent, String(i18n.site.mapSaveError));
  assert.equal(hint.disabled, true);
  assert.equal(root.querySelector('#pm-message')!.textContent, 'Move the rook');
  dialog.querySelector('button')!.click();
  await setImmediate();
  assert.deepEqual(requests.slice(5), ['POST /api/puzzle/map/47']);
  // A retry must preserve the same puzzle revision, elapsed time and rating setting.
  assert.equal(send.mock.calls[5].arguments[1]!.body, send.mock.calls[4].arguments[1]!.body);
  const body = JSON.parse(String(send.mock.calls[4].arguments[1]!.body));
  const { elapsedMillis, ...submission } = body;
  assert(Number.isInteger(elapsedMillis) && elapsedMillis >= 0);
  assert.deepEqual(submission, {
    user,
    id: 'xg047',
    revision: 'second',
    line: [],
    hint: true,
    rated: false,
  });
  assert.equal(root.querySelector('#pm-message')!.textContent, 'Try a1 to a2');
  root.querySelector<HTMLButtonElement>('#pm-leave')!.click();
  assert.equal(player.hidden, true);
  assert.equal(root.querySelector('#pm-board')!.childElementCount, 0);
  assert.equal(solve.disabled, false);
});
