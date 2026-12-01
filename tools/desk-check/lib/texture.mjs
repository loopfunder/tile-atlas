// Sample square patches on the torus. Edge/diagonal equality counts ignore
// palette names, orientation and origin but preserve local shape frequencies.
const SCALES = [1, 2, 4];
export function profile(rows) {
  const n = rows.length;
  const area = n * n;
  const colours = new Map();
  const patterns = new Set();
  const histogram = new Array(45).fill(0);
  let corners = 0;
  let joined = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const a = rows[y][x];
      colours.set(a, (colours.get(a) ?? 0) + 1);
      if ([rows[y][(x + 1) % n], rows[y][(x + n - 1) % n], rows[(y + 1) % n][x], rows[(y + n - 1) % n][x]].includes(a)) joined++;
      for (const [i, step] of SCALES.entries()) {
        const next = rows[(y + step) % n];
        const b = rows[y][(x + step) % n], c = next[x], d = next[(x + step) % n];
        const edges = Number(a === b) + Number(a === c) + Number(b === d) + Number(c === d);
        const diagonals = Number(a === d) + Number(b === c);
        histogram[15 * i + edges * 3 + diagonals]++;
        if (i === 0) {
          patterns.add(a + b + c + d);
          if (edges === 2 && diagonals === 1) corners++;
        }
      }
    }
  }
  const tones = [...colours.values()].filter(count => count * 100 >= area).length;
  return { measures: { tones, patterns: patterns.size, corners, joined: Math.floor(100 * joined / area) },
    histogram: histogram.map(count => count / area) };
}

export function distance(a, b) {
  let delta = 0;
  for (let i = 0; i < a.length; i++) delta += Math.abs(a[i] - b[i]);
  return delta * 100 / (2 * SCALES.length);
}

export function doubled(rows) {
  return rows.flatMap(row => {
    const wide = [...row].map(c => c + c).join('');
    return [wide, wide];
  });
}
