// One source for each asset. Only the adult app ships the scroll artwork.
// The two native builds use the same standalone course controller and player.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const adult = resolve(root, '../lixiangqi-mobile');
const kids = resolve(root, '../lixiangqi-mobile-kids');
async function sync(from, to) {
  const data = await readFile(from);
  if (process.argv.includes('--check')) {
    if (!data.equals(await readFile(to))) throw new Error('Stale course file ' + to);
  } else {
    await mkdir(dirname(to), { recursive: true });
    await writeFile(to, data);
  }
}
const art = resolve(root, 'public/puzzle-map');
for (const file of await readdir(art)) {
  await sync(resolve(art, file), resolve(adult, 'assets/puzzle-map', file));
}
for (const file of ['course_session.dart', 'course_player.dart']) {
  const path = 'lib/features/puzzles/' + file;
  await sync(resolve(adult, path), resolve(kids, path));
}
