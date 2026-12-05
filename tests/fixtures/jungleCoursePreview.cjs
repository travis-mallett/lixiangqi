const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');

const availability = {
  killingMethods: /(comingSoon:\s*)(?:true|!0)(?=,\s*stages:\s*\[\s*\{\s*id:\s*"open-entrance")/g,
};

// Only this test page gets the open version of the staged lessons. All imports,
// course translations and board assets come from the regular local site build.
module.exports = async function previewSection(page, section) {
  const data = JSON.parse(await readFile(resolve('ui/learn/src/jungle', section + '.json'), 'utf8'));
  if (!data.comingSoon) return;
  await page.route(/\/compiled\/learn\.jungle\.[\w-]+\.js$/, async route => {
    const response = await route.fetch();
    const source = await response.text();
    const flag = availability[section];
    assert.equal(
      [...source.matchAll(flag)].length,
      1,
      'Build the matching Jungle course assets before previewing.',
    );
    await route.fulfill({ response, body: source.replace(flag, '$1false') });
  });
};
