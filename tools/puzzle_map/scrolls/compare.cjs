// Render the real paintings, including independent hulls and still cloth details.
// Use the same scene as a player with reduced motion. Never call an account API.
const { chromium } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const sharp = require('sharp');

const source = path.resolve('public/puzzle-map');
const [directory, ...requested] = process.argv.slice(2);
if (!directory) throw Error('Pass an output directory, optionally followed by the map numbers to compare.');
const available = fs
  .readdirSync(source)
  .filter(f => /^\d+\.html$/.test(f))
  .map(f => parseInt(f, 10))
  .sort((a, b) => a - b);
const maps = requested.length ? requested.map(Number) : available;
if (!maps.length || maps.some(n => !available.includes(n))) throw Error('Select installed map numbers.');
fs.mkdirSync(directory, { recursive: true });

async function panel(page, n) {
  await page.goto(pathToFileURL(path.join(source, n + '.html')).href);
  await page.waitForFunction(() => window.setCourse && ready);
  await page.evaluate(() => window.setCourse({ completed: 0, paused: true }));
  await page.locator('body.loaded').waitFor();
  await page.addStyleTag({
    content:
      '#course,#feet,#stops,#wind,#who,#summit,#inscription,#words,#slip,#poem{display:none!important}',
  });
  return page.locator('main').screenshot();
}

async function sheet(page, group) {
  const width = 192,
    height = Math.round(width * 4.2),
    gap = 6;
  const inputs = [];
  for (const [i, n] of group.entries()) {
    const shot = await panel(page, n);
    const input = await sharp(shot).resize(width, height, { fit: 'contain' }).png().toBuffer();
    inputs.push({ input, left: gap + i * (width + gap), top: gap });
  }
  const name = path.join(directory, 'scrolls-' + group.join('-'));
  const montage = await sharp({
    create: {
      width: gap + group.length * (width + gap),
      height: height + 2 * gap,
      channels: 3,
      background: '#292622',
    },
  })
    .composite(inputs)
    .png()
    .toBuffer();
  for (const grey of [false, true]) {
    const image = sharp(montage);
    if (grey) image.greyscale();
    await image
      .jpeg({ quality: 94, chromaSubsampling: '4:4:4' })
      .toFile(name + (grey ? '-grey' : '') + '.jpg');
  }
  console.log('Compared ' + group.join(', '));
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 724, height: 3290 }, reducedMotion: 'reduce' });
    const problems = [];
    page.on('pageerror', e => problems.push(e.message));
    page.on('requestfailed', r => problems.push(r.url()));
    for (let i = 0; i < maps.length; i += 9) await sheet(page, maps.slice(i, i + 9));
    if (problems.length) throw Error(problems.join('\n'));
  } finally {
    await browser.close();
  }
})();
