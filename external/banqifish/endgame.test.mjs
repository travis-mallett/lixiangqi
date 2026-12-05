import test from 'node:test';

import { verifyEndings } from './bench/endgame-oracle.mjs';

test('three-piece move and score agree with the independent retrograde oracle in all twenty material classes', async () => {
  await verifyEndings();
});
