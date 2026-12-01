export const spec = { size: 16, seam_tolerance: 2 };
export const tightSpec = { size: 32, seam_tolerance: 0 };

export function sample(id = 'p004', size = 16) {
  // Different interior features with constant opposite borders.
  const rows = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => {
    if (x === 0 || y === 0 || x === size - 1 || y === size - 1) return '0';
    if (x < size / 2) return y === 3 && x === 3 ? '3' : '1';
    return '2';
  }).join(''));
  return { id, title: 'Café Ridge', kind: 'grass', rows };
}

export const setPixel = (rows, x, y, pixel) =>
  rows.map((row, i) => i === y ? row.slice(0, x) + pixel + row.slice(x + 1) : row);
