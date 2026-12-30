import type { BoardInteraction, BoardMark, BoardView } from '@lixiangqi/board';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { Coords } from 'lib/prefs';

import { extractHashParameters, hashHref, hashNavigate } from '../src/course/routing';
import makeCourseStorage from '../src/course/storage';
import { buildJungleCourse } from '../src/courses/jungle';
import { buildXiangqiCourse } from '../src/courses/xiangqi';
import bookOpenings from '../src/jungle/bookOpenings.json';
import endgameBasics from '../src/jungle/endgameBasics.json';
import killingMethods from '../src/jungle/killingMethods.json';
import tactics from '../src/jungle/tactics.json';

const sounds: string[] = [];
document.documentElement.lang = 'en';
Object.assign(site, { sound: { load: () => {}, play: (name: string) => sounds.push(name) } });
const { CourseCtrl } = await import('../src/course/ctrl');
const { mountCourse } = await import('../src/course/mount');

describe('shared course module', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/learn/jungle');
    document.body.innerHTML = '<main id="learn-app"></main>';
  });

  it('renders the same top-level map structure for both Xiangqi and Jungle courses', () => {
    mountCourse(buildXiangqiCourse, {
      basePath: '/learn',
      pref: { coords: Coords.Inside, highlight: true, destination: true },
    });
    const xiangqiRoot = document.querySelector('#learn-app .learn.learn--map');
    assert.ok(xiangqiRoot, 'Xiangqi map container rendered');
    assert.equal(xiangqiRoot.getAttribute('data-course'), 'xiangqi');
    assert.ok(xiangqiRoot.querySelector('.learn__side-home'));
    assert.equal(xiangqiRoot.querySelector('.learn-hero'), null);
    assert.ok(xiangqiRoot.querySelectorAll('.learn-stages .categ').length >= 6);
    assert.ok(xiangqiRoot.querySelectorAll('.stage:not(.coming-soon)').length >= 20);
    assert.ok(xiangqiRoot.querySelectorAll('.stage.coming-soon').length >= 7);

    document.body.innerHTML = '<main id="learn-app"></main>';
    mountCourse(buildJungleCourse, {
      basePath: '/learn/jungle',
      pref: { coords: Coords.Inside, highlight: true, destination: true },
    });
    const jungleRoot = document.querySelector('#learn-app .learn.learn--map');
    assert.ok(jungleRoot, 'Jungle map container rendered');
    assert.equal(jungleRoot.getAttribute('data-course'), 'jungle');
    assert.equal(
      window.location.hash,
      '',
      'Jungle overview stays on map without auto-redirecting to a lesson',
    );
    assert.ok(jungleRoot.querySelector('.learn__side-home'));
    assert.equal(jungleRoot.querySelector('.learn-hero'), null);
    assert.equal(jungleRoot.querySelectorAll('.learn-stages .categ').length, 8);
    const released = 7 + endgameBasics.length + bookOpenings.length + (killingMethods.comingSoon ? 0 : 3);
    assert.equal(jungleRoot.querySelectorAll('.stage:not(.coming-soon)').length, released);
    assert.equal(
      jungleRoot.querySelectorAll('.stage.coming-soon').length,
      4 + (killingMethods.comingSoon ? 3 : 0),
    );
    assert.ok(jungleRoot.querySelector('.stage.ongoing .ribbon'));
  });

  it('resolves both numeric stage ids and legacy stage slugs in hash routing', () => {
    const jungle = buildJungleCourse('/learn/jungle');
    assert.equal(
      jungle.totalInteractiveLevels,
      34 +
        (killingMethods.comingSoon ? 0 : 12) +
        tactics.levels.length +
        [...endgameBasics, ...bookOpenings].reduce((count, stage) => count + stage.levels.length, 0),
    );
    assert.deepEqual(
      jungle.stageByKey['deflect-guard'].levels.map(l => l.key),
      ['sharedGuard', 'delayEntry', 'twoGuards', 'botFinish'],
    );
    assert.equal(hashHref('/learn/jungle', 2, 3), '/learn/jungle#/2/3');

    window.location.hash = '#/board/1';
    assert.deepEqual(extractHashParameters(jungle), { stageId: 1, levelId: 1 });

    window.location.hash = '#/movement/2';
    assert.deepEqual(extractHashParameters(jungle), { stageId: 2, levelId: 2 });

    window.location.hash = '#/3/5';
    assert.deepEqual(extractHashParameters(jungle), { stageId: 3, levelId: 5 });

    hashNavigate();
    assert.equal(window.location.hash, '');
    assert.deepEqual(extractHashParameters(jungle), { stageId: null, levelId: null });
  });

  it('namespaces course storage keys so Jungle and Xiangqi progress never collide', () => {
    const xiangqi = buildXiangqiCourse('/learn');
    const jungle = buildJungleCourse('/learn/jungle');
    assert.equal(xiangqi.availableStages[0].storageKey, 'board-layout');
    assert.equal(jungle.availableStages[0].storageKey, 'jungle:board');
    assert.deepEqual(
      jungle.availableStages.map(stage => stage.storageKey),
      [
        'jungle:board',
        'jungle:movement',
        'jungle:rivers',
        'jungle:traps',
        'jungle:results',
        'jungle:notation',
        ...(killingMethods.comingSoon
          ? []
          : ['jungle:open-entrance', 'jungle:remove-guard', 'jungle:deflect-guard']),
        'jungle:tactics',
        'jungle:endgame-races',
        'jungle:endgame-opposition',
        'jungle:endgame-defense',
        'jungle:book-edge-rat',
        'jungle:book-inside-lion',
      ],
    );
  });

  it('grades square, move, and choice steps through the shared RunCtrl', () => {
    const course = buildJungleCourse('/learn/jungle');
    window.location.hash = '#/notation/2';
    const ctrl = new CourseCtrl(
      {
        course,
        storage: makeCourseStorage(course.id),
        stageId: null,
        levelId: null,
        pref: { coords: Coords.Inside, highlight: true, destination: true },
      },
      () => {},
    );
    assert.equal(ctrl.runCtrl.level.key, 'humanReplay');
    assert.equal(ctrl.runCtrl.validation, 'ready');

    ctrl.runCtrl.onMove('b1b3');
    assert.equal(ctrl.runCtrl.failed, true);
    assert.equal(ctrl.runCtrl.step, 0);

    ctrl.runCtrl.restart();
    ctrl.runCtrl.onMove('b1b2');
    assert.equal(ctrl.runCtrl.failed, false);
    assert.equal(ctrl.runCtrl.step, 1);

    ctrl.runCtrl.onMove('g7f7');
    assert.equal(ctrl.runCtrl.step, 2);
    assert.equal(ctrl.runCtrl.currentStep?.kind, 'choice');

    ctrl.runCtrl.onChoice(1);
    assert.equal(ctrl.runCtrl.failed, true);
    assert.equal(ctrl.runCtrl.completed, false);

    ctrl.runCtrl.restart();
    ctrl.runCtrl.onMove('b1b2');
    ctrl.runCtrl.onMove('g7f7');
    ctrl.runCtrl.onChoice(0);
    assert.equal(ctrl.runCtrl.completed, true);
    assert.equal(ctrl.runCtrl.score(ctrl.runCtrl.level), 100);

    ctrl.runCtrl.restart();
    assert.equal(ctrl.runCtrl.completed, false);
    assert.equal(ctrl.runCtrl.step, 0);
    assert.equal(ctrl.runCtrl.playedMoves.length, 0);
  });

  it('offers a clue before the answer and resets help between practice decisions and replays', () => {
    const course = buildJungleCourse('/learn/jungle');
    window.location.hash = '#/tactics/3';
    const { runCtrl: run } = new CourseCtrl(
      {
        course,
        storage: makeCourseStorage(course.id),
        stageId: null,
        levelId: null,
        pref: { coords: Coords.Inside, highlight: false, destination: false },
      },
      () => {},
    );
    let marks: BoardMark[] = [];
    const interactions: BoardInteraction[] = [];
    run.setGround({
      element: document.createElement('div'),
      display: () => {},
      setInteraction: (play: BoardInteraction) => interactions.push(play),
      getPresentation: () => ({}),
      setPresentation: () => {},
      setMarks: (next: BoardMark[]) => {
        marks = next;
      },
      select: () => {},
    } as unknown as BoardView);
    assert.equal(run.level.key, 'riverPractice');
    assert.equal(run.isPractice, true);
    assert.deepEqual(marks, []);
    run.showAnswer();
    assert.equal(run.answerRevealed, false, 'read the clue before revealing the answer');
    run.showHint();
    assert.equal(run.hintRevealed, true);
    assert.deepEqual(marks, [], 'a clue does not mark the answer');
    run.toggleHighlightedSquares(['d1']);
    run.showAnswer();
    assert.deepEqual(marks, [{ from: 'f7', brush: 'yellow' }], 'answer replaces reference highlights');
    run.onSelectSquare('f7');
    const play = interactions.at(-1)!;
    assert.equal(play.mode, 'play');
    assert.equal(play.showDestinations, false);
    assert.ok(play.destinations.size);
    assert.equal(run.hintRevealed, false);
    assert.equal(run.answerRevealed, false);
    assert.deepEqual(marks, []);
    run.onMove('f6e6');
    assert.equal(run.failed, true);
    assert.equal(run.step, 1);
    assert.deepEqual(marks, [], 'a failed attempt does not reveal the solution');
    run.restart();
    run.onSelectSquare('f7');
    run.showHint();
    run.showAnswer();
    assert.ok(marks.some(mark => mark.from === 'f6' && mark.to === 'f7'));
    run.onMove('f6f7');
    assert.equal(run.hintRevealed, false);
    assert.deepEqual(marks, []);
    run.onSelectSquare('e7');
    run.onSelectSquare('g6');
    assert.equal(run.completed, true);
    assert.equal(run.score(run.level), 100, 'a successful retry earns full credit');
    run.restart();
    assert.equal(run.hintRevealed, false);
    assert.equal(run.answerRevealed, false);
    assert.deepEqual(marks, []);
  });
});
