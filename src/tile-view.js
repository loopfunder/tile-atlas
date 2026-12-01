export function paintRepeats(canvas, rows, palette, repeat) {
  const size = rows.length;
  canvas.width = canvas.height = size * repeat;
  const ctx = canvas.getContext('2d');
  // Paint at native pixel resolution. CSS scales the result with sharp edges.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      ctx.fillStyle = palette[rows[y][x]].hex;
      for (let regionY = 0; regionY < repeat; regionY++) {
        for (let regionX = 0; regionX < repeat; regionX++) {
          ctx.fillRect(regionX * size + x, regionY * size + y, 1, 1);
        }
      }
    }
  }
}

export function describeSwatches(rows, palette) {
  const counts = new Map();
  for (const row of rows) {
    for (const index of row) counts.set(index, (counts.get(index) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
    .slice(0, 3)
    .map(([index]) => palette[index].name.toLowerCase());
}

export function selectFragment(tiles, hash, initial, select, reveal) {
  const tile = tiles.find(({ id }) => '#' + id === hash);
  if (tile) {
    select(tile, !initial);
    reveal();
  } else if (initial || !hash) {
    select(tiles[0], !initial);
  }
}
