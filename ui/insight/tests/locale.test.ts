import assert from 'node:assert/strict';
import test from 'node:test';

test('Insights follows the interface language for values and calendar labels', async t => {
  const pageLang = document.documentElement.lang;
  const interfaceLang = document.body.lang;
  t.after(() => {
    document.documentElement.lang = pageLang;
    document.body.lang = interfaceLang;
  });
  document.documentElement.lang = 'en-US';
  document.body.lang = 'de-DE';
  const { formatNumber, formatCategory } = await import('../src/table');
  assert.equal(formatNumber('number', 1254.38), '1.254,38');
  assert.equal(formatNumber('percent', 62.3).replace(/\s/g, ' '), '62,3 %');
  const date = new Date(2026, 11, 23, 12);
  assert.equal(formatCategory('date', date.getTime() / 1000), '23.12.2026');
  assert.equal(formatCategory('number', 17), 17);
});
