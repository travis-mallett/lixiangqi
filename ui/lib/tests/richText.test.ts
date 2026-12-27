import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { each } from '../../.test/helpers.mts';
import { enhance, enrichText, EnhanceOpts, isMoreThanText, movePattern, userPattern } from '../src/richText';

describe('test regex patterns', () => {
  test('keep internal URL punctuation intact in plain text and chat', () => {
    for (const path of ['game$view', 'a*b', "O'Neill", "d'a", '局面$红*黑']) {
      const url = 'https://example.org/' + path;
      assert.ok(enrichText(url + '.').includes(`href="${url.replace("'", '&#39;')}"`));
    }
    assert.ok(enhance('lichess.org/group$one*main!').includes('href="//lichess.org/group$one*main"'));
    assert.ok(enrichText('https://example.org/game*.').endsWith('game</a>*.'));
    assert.ok(!enrichText('https://example.org/go$here <b>bold</b>').includes('<b>'));
  });

  test('username mentions', () => {
    assert.deepStrictEqual('@foo'.match(userPattern), ['@foo']);
    assert.deepStrictEqual('@foo-'.match(userPattern), ['@foo-']);
    assert.deepStrictEqual('@__foo'.match(userPattern), ['@__foo']);
    assert.deepStrictEqual('@Foo'.match(userPattern), ['@Foo']);
  });

  each<[string]>([
    ['1. C2=5'],
    ['5...h8+7'],
    ['23. +R-3'],
    ['23...-h+3'],
    ['16. 25=4'],
    ['1. 炮二平五'],
    ['1...马2进3'],
    ['1...馬２進３'],
    ['3. 前兵进一'],
  ])('numbered moves', move => {
    assert.ok(isMoreThanText(move));
    assert.deepStrictEqual(move.match(movePattern), [move]);
  });

  test('ordinary game chat keeps jump targets without enabling board links', () => {
    assert.strictEqual(
      enhance('board 5 23. H8+7 23...马2进3', { plies: true }),
      'board 5 <a class="jump" data-ply="45">23. H8+7</a> <a class="jump" data-ply="46">23...马2进3</a>',
    );
    assert.strictEqual(enhance('1. C2=5'), '1. C2=5');
    assert.strictEqual(
      enhance('game 3 1. C2=5!', { boards: true, plies: true }),
      '<a data-board="3">game 3</a> <a class="jump" data-ply="1">1. C2=5</a>!',
    );
  });

  test('leave invalid or unrelated references as text', () => {
    const plain = '0. C2=5 201. H8+7 1. C2=55 2. e4 3. h2+3D 4.5 5. C0+3 6. 馬２進３０';
    assert.strictEqual(enhance(plain, { plies: true }), plain);
  });

  test('board links', () => {
    const opts: EnhanceOpts = { boards: true };
    assert.strictEqual(enhance('board 1', opts), '<a data-board="1">board 1</a>');
    assert.strictEqual(enhance('board 100', opts), '<a data-board="100">board 100</a>');
    assert.strictEqual(enhance('game 50', opts), '<a data-board="50">game 50</a>');
    assert.strictEqual(enhance('game 64', opts), '<a data-board="64">game 64</a>');
    assert.strictEqual(enhance('game 65', opts), '<a data-board="65">game 65</a>');
    assert.strictEqual(enhance('game 100', opts), '<a data-board="100">game 100</a>');
  });

  test('boards out of range should not be linked', () => {
    const opts: EnhanceOpts = { boards: true };
    assert.strictEqual(enhance('board 0', opts), 'board 0');
    assert.strictEqual(enhance('board 101', opts), 'board 101');
    assert.strictEqual(enhance('board 1000', opts), 'board 1000');
    assert.strictEqual(enhance('board 9999', opts), 'board 9999');
  });
});
