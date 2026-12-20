import assert from 'node:assert/strict';
import { test } from 'node:test';

import { XIANGQI_START_FEN } from '../src/game/xiangqi';
import { externalFen, readNotationFile } from '../src/game/xiangqiImport';

test('external Standard FEN aliases are normalized without altering variants', () => {
  const board = 'rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RHEAKAEHR';
  for (const suffix of ['', ' r', ' W - -', ' w - - 0 0', '_r_-_-_0_1'])
    assert.equal(externalFen(board + suffix), XIANGQI_START_FEN);
  assert.equal(externalFen(board + ' b - - 13 27'), XIANGQI_START_FEN.replace('w - - 0 1', 'b - - 13 27'));
  for (const suffix of [' w j - 0 1', ' w janggi - 0 1', ' w - - 3', ' w - - 0 1 extra'])
    assert.equal(externalFen(board + suffix), board + suffix);
});

test('PGN file loading preserves Chinese moves, metadata and line endings', async () => {
  const text = '[Red "甲"]\r\n1. 炮二平五 馬８進７';
  assert.equal(await readNotationFile(new Blob([text])), text);
  assert.equal(await readNotationFile(new Blob(['\ufeff', text])), text);
  const gbk = Uint8Array.of(0xc5, 0xda, 0xb6, 0xfe, 0xc6, 0xbd, 0xce, 0xe5);
  assert.equal(await readNotationFile(new Blob([gbk])), '炮二平五');
  for (const bytes of [
    [0xff, 0xfe, 0xae, 0x70],
    [0xfe, 0xff, 0x70, 0xae],
  ])
    assert.equal(await readNotationFile(new Blob([Uint8Array.from(bytes)])), '炮');
  await assert.rejects(readNotationFile(new Blob([Uint8Array.of(0xff)])));
});
