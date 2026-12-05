import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function engineFiles(id) {
  if (id === 'fish') {
    const dir = process.env.BANQIFISH_CANDIDATE
      ? pathToFileURL(resolve(process.env.BANQIFISH_CANDIDATE) + '/')
      : new URL('../../../public/banqi-engine/', import.meta.url);
    return [dir, 'banqifish-worker-v1.js', 'banqifish-v1.wasm'];
  }
  if (!['previous', 'baseline'].includes(id)) throw Error('Unknown engine ' + id);
  const location = id === 'previous' ? process.env.BANQIFISH_PREVIOUS : process.env.BANQI_BASELINE;
  if (!location) throw Error('Missing archived engine directory for ' + id);
  const dir = pathToFileURL(resolve(location) + '/');
  return id === 'previous'
    ? [dir, 'banqifish-worker-v1.js', 'banqifish-v1.wasm']
    : [dir, 'worker-v1.js', 'misty-banqi-v1.wasm'];
}

// Use the native group interface to score every legal root at a common
// horizon, bypassing the bot's book, budget and progressive shortlist.
export function fixedHorizonEngine(instance, depth, captures = 2, budget = 1000000) {
  if (!instance.searchGroup) throw Error('The archived engine has no fixed-depth root interface');
  return {
    ...instance,
    analyse(frames) {
      const count = instance.prepareRoot(frames);
      if (count <= 0) return count;
      const indices = new Int32Array(instance.memory.buffer, instance.rootInput(), count);
      for (let i = 0; i < count; ++i) indices[i] = i;
      if (instance.searchGroup(count, depth, budget, captures) !== count)
        throw Error('Incomplete fixed-depth benchmark');
      return count;
    },
  };
}

export async function loadEngine(id, fixedDepth = 0) {
  const [dir, worker, wasm] = engineFiles(id);
  const { search } = await import(new URL(worker, dir));
  const bytes = await readFile(new URL(wasm, dir));
  const instance = (await WebAssembly.instantiate(bytes)).instance.exports;
  const cap = id === 'fish' && Number(process.env.BANQIFISH_BENCH_NODES);
  if (cap && (!Number.isInteger(cap) || cap < 600 || cap > 1000000))
    throw Error('Invalid benchmark node cap');
  let engine = instance;
  if (fixedDepth) engine = fixedHorizonEngine(instance, fixedDepth);
  else if (cap)
    engine = { ...instance, analyse: (frames, _nodes, ...rest) => instance.analyse(frames, cap, ...rest) };
  return { search: (...args) => search(engine, ...args), bytes: bytes.length, memory: instance.memory };
}

// SplitMix32, with a separate stream for engine choices and the private deal.
export function random(seed) {
  return () => {
    seed = (seed + 0x9e3779b9) >>> 0;
    let n = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
    n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
    return (n ^ (n >>> 15)) >>> 0;
  };
}
