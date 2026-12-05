import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { createEngine, createUci } from './engine.js';
const command = createUci(await createEngine(await readFile(new URL('junglefish.wasm', import.meta.url))), console.log);
const input = createInterface({ input: process.stdin });
input.on('line', line => {
  try { command(line.trim()); if (line.trim() === 'quit') input.close(); }
  catch (error) { console.error(error); process.exit(1); }
});
