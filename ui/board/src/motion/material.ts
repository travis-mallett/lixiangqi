function smoothHexColors(samples: readonly (readonly [number, number, number])[]): string[] {
  const last = samples.length - 1;
  return samples.map(
    (color, i) =>
      `#${color
        .map((channel, c) => {
          const value =
            i === 0 || i === last
              ? channel
              : [1, 4, 6, 4, 1].reduce(
                  (sum, weight, j) => sum + samples[Math.max(0, Math.min(last, i + j - 2))][c] * weight,
                  0,
                ) / 16;
          return Math.round(value).toString(16).padStart(2, '0');
        })
        .join('')}`,
  );
}

function averageHexColor(colors: readonly string[]): string {
  return `#${[1, 3, 5]
    .map(offset =>
      Math.round(
        colors.reduce((sum, c) => sum + parseInt(c.slice(offset, offset + 2), 16), 0) / colors.length,
      )
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** Material at the front circumference, in left-to-right screen order. */
export function sidewallColors(pixels: Uint8ClampedArray, size: number): string[] {
  const samples = Array.from({ length: 33 }, (_, step): [number, number, number] => {
    const x = (step / 32) * 2 - 1;
    const y = Math.sqrt(1 - x * x);
    // Take the last fully opaque texel, not the antialiased boundary or the
    // inset face/ring. This continues wood's baked bevel and grain into its side.
    // Textured contours (Wudang) can indent by roughly 2% of the canvas.
    for (let radius = 0.452; radius >= 0.42; radius -= 0.001) {
      const col = Math.round((0.5 + x * radius) * size - 0.5);
      const row = Math.round((0.5 + y * radius) * size - 0.5);
      const index = (row * size + col) * 4;
      if (pixels[index + 3] > 250) return [pixels[index], pixels[index + 1], pixels[index + 2]];
    }
    throw new Error('Piece material must have an opaque 90%-diameter body');
  });
  // A small spatial filter removes contour-rasterization noise, which would
  // otherwise stretch into stripes. Preserve the side endpoints and the broad
  // bevel lighting; this work happens once when a material enters the cache.
  return smoothHexColors(samples);
}

export function sidewallMaterial(colors: readonly string[]): { color: string; image: string } {
  const color = averageHexColor(colors);
  // Padding around the circle keeps its antialiased underside away from the
  // image boundary. One cached image supplies a solid, continuous
  // contour, with a small bottom bevel instead of an outline or blurred shadow.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs><linearGradient id="material" gradientUnits="userSpaceOnUse" x1="5" x2="95">${colors
      .map((c, i) => `<stop offset="${i / Math.max(1, colors.length - 1)}" stop-color="${c}"/>`)
      .join('')}</linearGradient>
    <linearGradient id="bevel" x2="0" y2="1"><stop offset=".88" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".14"/></linearGradient></defs>
    <circle cx="50" cy="50" r="45" fill="url(#material)"/>
    <circle cx="50" cy="50" r="45" fill="url(#bevel)"/>
  </svg>`;
  return { color, image: `url("data:image/svg+xml,${encodeURIComponent(svg)}")` };
}

/** Sidewall matched to the actual opaque silhouette (e.g. multi-size octagonal Janggi pieces). */
export function silhouetteSidewall(
  pixels: Uint8ClampedArray,
  size: number,
): { color: string; image: string } {
  const top = new Int32Array(size).fill(-1);
  const bottom = new Int32Array(size).fill(-1);
  let minX = size,
    maxX = -1,
    minY = size,
    maxY = -1;
  for (let col = 0; col < size; col++) {
    for (let row = 0; row < size; row++) {
      if (pixels[(row * size + col) * 4 + 3] > 250) {
        if (top[col] < 0) top[col] = row;
        bottom[col] = row;
      }
    }
    if (top[col] >= 0) {
      if (col < minX) minX = col;
      if (col > maxX) maxX = col;
      if (top[col] < minY) minY = top[col];
      if (bottom[col] > maxY) maxY = bottom[col];
    }
  }
  if (maxX - minX < 4 || maxY - minY < 4) throw new Error('Piece material has no opaque silhouette');
  const startX = minX + 1;
  const endX = maxX - 1;
  const steps = 33;
  const upper: Array<[number, number]> = [];
  const lower: Array<[number, number]> = [];
  const samples: Array<[number, number, number]> = [];
  for (let i = 0; i < steps; i++) {
    const col = Math.round(startX + ((endX - startX) * i) / (steps - 1));
    const t = top[col] >= 0 ? top[col] : minY;
    const b = bottom[col] >= 0 ? bottom[col] : maxY;
    const sampleRow = Math.max(t, b - 1);
    const index = (sampleRow * size + col) * 4;
    samples.push([pixels[index], pixels[index + 1], pixels[index + 2]]);
    const x = ((col + 0.5) / size) * 100;
    // Slightly inset vertically so zero sidewall fringe leaks around resting edges.
    upper.push([x, ((Math.min(b, t + 1) + 0.5) / size) * 100]);
    lower.push([x, ((b + 0.5) / size) * 100]);
  }
  const colors = smoothHexColors(samples);
  const color = averageHexColor(colors);
  const points = [...upper, ...lower.reverse()].map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  const x1 = ((startX + 0.5) / size) * 100;
  const x2 = ((endX + 0.5) / size) * 100;
  const y1 = ((minY + 0.5) / size) * 100;
  const y2 = ((maxY + 0.5) / size) * 100;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs><linearGradient id="material" gradientUnits="userSpaceOnUse" x1="${x1.toFixed(2)}" x2="${x2.toFixed(2)}">${colors
      .map((c, i) => `<stop offset="${i / Math.max(1, colors.length - 1)}" stop-color="${c}"/>`)
      .join('')}</linearGradient>
    <linearGradient id="bevel" gradientUnits="userSpaceOnUse" x1="0" y1="${y1.toFixed(2)}" x2="0" y2="${y2.toFixed(2)}"><stop offset=".85" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".14"/></linearGradient></defs>
    <polygon points="${points}" fill="url(#material)"/>
    <polygon points="${points}" fill="url(#bevel)"/>
  </svg>`;
  return { color, image: `url("data:image/svg+xml,${encodeURIComponent(svg)}")` };
}

/** Thickness contracts with pitch; material never fades during lift or landing. */
export function sidewallOffset(pitch: number, scale = 1): number {
  return ((7.65 * Math.sin((pitch * Math.PI) / 180)) / Math.sin((27 * Math.PI) / 180)) * scale;
}

export function sidewallTransform(pitch: number, scale = 1): string {
  return `translateY(${sidewallOffset(pitch, scale)}%)`;
}
