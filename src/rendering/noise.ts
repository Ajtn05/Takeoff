// Periodic value noise. Each weight doubles the lattice resolution, from
// large patches down to individual grains. Wrap the lattice before filtering
// so the mipmaps remain seamless when the texture repeats.
export function noiseTile(size: number, weights: number[], seed: number): Float32Array {
  const values = new Float32Array(size * size);
  let cells = 4;
  for (const weight of weights) {
    const lattice = new Float32Array(cells * cells);
    for (let i = 0; i < lattice.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      lattice[i] = (seed / 0x80000000 - 1) * weight;
    }
    const blend = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const t = ((i * cells) / size) % 1;
      blend[i] = t * t * (3 - 2 * t);
    }
    for (let y = 0; y < size; y++) {
      const row = Math.floor((y * cells) / size);
      const a = row * cells;
      const b = ((row + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const i = Math.floor((x * cells) / size);
        const j = (i + 1) % cells;
        const left = lattice[a + i] + (lattice[b + i] - lattice[a + i]) * blend[y];
        const right = lattice[a + j] + (lattice[b + j] - lattice[a + j]) * blend[y];
        values[y * size + x] += left + (right - left) * blend[x];
      }
    }
    cells *= 2;
  }
  return values;
}
