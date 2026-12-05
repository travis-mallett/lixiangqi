// Exact random access to a distance needs three small integer lookups. Equal
// blocks share storage across all materials and board reflections.
export function packEndgames(solver) {
  solver.init();
  const classes = Array(81).fill(255);
  const distances = [];
  for (let solo = 0; solo < 7; ++solo)
    for (let first = 0; first < 7; ++first)
      for (let second = 0; second < 7; ++second) {
        if (first === 0 && second === 0) continue;
        const a = solver.relation(first, solo),
          b = solver.relation(second, solo);
        if (a > b || classes[9 * a + b] !== 255) continue;
        classes[9 * a + b] = distances.length / 16384;
        const start = solver.solve(first, second, solo);
        distances.push(...new Int8Array(solver.memory.buffer, start, 16384));
      }
  function intern(values, width) {
    const blocks = new Map(),
      dictionary = [],
      indices = [];
    for (let i = 0; i < values.length; i += width) {
      const row = values.slice(i, i + width),
        key = row.join(',');
      if (!blocks.has(key)) {
        blocks.set(key, dictionary.length / width);
        dictionary.push(...row);
      }
      indices.push(blocks.get(key));
    }
    return { indices, dictionary };
  }
  const array = (name, type, values) =>
    'constexpr ' + type + ' ' + name + '[] = {' + values.join(',') + '};\n';
  const indexType = n => (n <= 256 ? 'uint8_t' : 'uint16_t');
  let best;
  for (const w of [4, 8, 16]) {
    const low = intern(distances, w),
      lowCount = low.dictionary.length / w;
    for (const h of [4, 8, 16]) {
      const high = intern(low.indices, h),
        highCount = high.dictionary.length / h;
      const bytes =
        low.dictionary.length +
        high.dictionary.length * (lowCount <= 256 ? 1 : 2) +
        high.indices.length * (highCount <= 256 ? 1 : 2);
      if (!best || bytes < best.bytes) best = { bytes, w, h, low, high, lowCount, highCount };
    }
  }
  const { w, h, low, high, lowCount, highCount } = best;
  return (
    'constexpr int LeafWidth = ' +
    w +
    ', BlockWidth = ' +
    h +
    ';\n' +
    array('materialClass', 'uint8_t', classes) +
    array('distanceBlock', 'int8_t', low.dictionary) +
    array('middleBlock', indexType(lowCount), high.dictionary) +
    array('topBlock', indexType(highCount), high.indices)
  );
}
