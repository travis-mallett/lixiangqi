import { boardDefinitionForFen } from '@lixiangqi/board';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { analysisStartFen } from '../src/game';
import { JIEQI_START_FEN } from '../src/game/jieqi';
import { MINI_XIANGQI_START_FEN } from '../src/game/minixiangqi';
import { XIANGQI_START_FEN } from '../src/game/xiangqi';
import { VariantPicker } from '../src/view/variantPicker';

test('variant picker follows active analysis variants and disables while position is pending', () => {
  const picker = new VariantPicker('xiangqi', () => {});
  picker.update('manchu');
  assert.equal(picker.button.querySelector('[data-icon]')!.getAttribute('data-icon'), '旗');
  assert.equal(picker.button.disabled, false);
  picker.update('manchu', true);
  assert.equal(picker.button.disabled, true);
  picker.update('jieqi');
  assert.equal(picker.button.querySelector('[data-icon]')!.getAttribute('data-icon'), '揭');
  assert.equal(picker.button.disabled, false);
  picker.update('janggi');
  assert.equal(picker.button.querySelector('[data-icon]')!.getAttribute('data-icon'), '장');
  assert.equal(picker.button.disabled, false);
});

test('analysisStartFen returns the canonical starting FEN and board geometry for each variant', () => {
  assert.equal(analysisStartFen(undefined), XIANGQI_START_FEN);
  assert.equal(analysisStartFen('xiangqi'), XIANGQI_START_FEN);
  assert.equal(analysisStartFen('minixiangqi'), MINI_XIANGQI_START_FEN);
  assert.equal(analysisStartFen('jieqi'), JIEQI_START_FEN);
  assert.equal(boardDefinitionForFen(analysisStartFen('minixiangqi')).id, 'minixiangqi');
});
