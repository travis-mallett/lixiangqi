import assert from 'node:assert/strict';
import { test } from 'node:test';

import { completeNode } from 'lib/tree/node';

import { compute } from '../src/autoShape';
import type AnalyseCtrl from '../src/ctrl';
import { start } from '../src/retrospect/retroCtrl';
import { treePosition } from './fixtures';

test('switching review sides draws the new mistake during the first jump', async () => {
  const root = completeNode({
    ...treePosition('root', 0),
    eval: { cp: 0 },
    children: [
      {
        ...treePosition('after-red', 1),
        uci: 'a4a5',
        eval: { cp: -600 },
        children: [
          { ...treePosition('after-black', 2), uci: 'c7c6', eval: { cp: 600 } },
          { ...treePosition('black-solution', 2), uci: 'b10c8', comp: true },
        ],
      },
      { ...treePosition('red-solution', 1), uci: 'h1g3', comp: true },
    ],
  });
  const mainline = [root, root.children[0], root.children[0].children[0]];
  let color: 'red' | 'black' = 'red';
  const arrows: ReturnType<typeof compute>[] = [];
  const nodeAtPath = (path: string) => mainline.find(node => node.path === path)!;
  const ctrl = {
    data: { game: { division: { middle: 10 } } },
    mainline,
    mainlinePlyToPath: (ply: number) => mainline[ply].path,
    tree: { nodeAtPath },
    bottomColor: () => color,
    turnColor: () => ctrl.node.state.turn,
    explorer: {
      hovering: () => null,
      fetchMasterOpening: async () => ({ moves: [{ move: 'h1g3', red: 1, black: 1, draws: 0 }] }),
    },
    ceval: { hovering: () => null },
    fork: { hover: () => {} },
    redraw: () => {},
    userJump(path: string) {
      ctrl.path = path;
      ctrl.node = nodeAtPath(path);
      arrows.push(compute(ctrl));
    },
    flip() {
      color = color === 'red' ? 'black' : 'red';
      start(ctrl);
    },
  } as unknown as AnalyseCtrl;

  start(ctrl);
  const first = ctrl.retro!;
  first.flip();
  ctrl.retro!.flip();
  // Only the current controller may receive the opening response, even on the same side.
  await Promise.resolve();
  assert.deepEqual(first.current()!.openingUcis, []);
  assert.deepEqual(ctrl.retro!.current()!.openingUcis, ['h1g3']);
  const red = [{ from: 'a4', to: 'a5', brush: 'paleRed', lineWidth: 8 }];
  const black = [{ from: 'c7', to: 'c6', brush: 'paleRed', lineWidth: 8 }];
  assert.deepEqual(arrows, [red, black, red]);
  mainline[2].eval = undefined;
  ctrl.retro!.flip();
  assert.equal(ctrl.retro!.showBadNode(), undefined);
  assert.equal(arrows.length, 3);
});
