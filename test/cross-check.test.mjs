import assert from 'node:assert/strict';
import test from 'node:test';
import { sample, setPixel, spec } from './tile-fixtures.mjs';

// Directly try every placement of the candidate in a repeated original.
// The reference never makes canonical keys or uses cyclic string algorithms.
function bruteCopy(candidate, original) {
  const n = original.length;
  const coordinates = [
    (x, y) => [x, y], (x, y) => [-x, y], (x, y) => [x, -y], (x, y) => [-x, -y],
    (x, y) => [y, x], (x, y) => [-y, x], (x, y) => [y, -x], (x, y) => [-y, -x],
  ];
  for (const transform of coordinates) {
    for (let dy = 0; dy < n; dy++) {
      for (let dx = 0; dx < n; dx++) {
        const matches = candidate.every((row, y) => [...row].every((pixel, x) => {
          const [u, v] = transform(x, y);
          return pixel === original[(v + dy + n) % n][(u + dx + n) % n];
        }));
        if (matches) return true;
      }
    }
  }
  return false;
}

function oracle(rows, original, tolerance) {
  const n = rows.length;
  const pixels = rows.join('');
  const colours = new Set(pixels);
  const dominant = Math.max(...Array.from(colours, (c) => pixels.split(c).length - 1));
  const leftRight = rows.filter((row) => row.at(0) !== row.at(-1)).length;
  const topBottom = [...rows[0]].filter((pixel, x) => pixel !== rows.at(-1)[x]).length;
  const copy = bruteCopy(rows, original);
  return { copy, stats: { size: n, colours: colours.size, dominant, leftRight, topBottom },
    accepted: colours.size >= 4 && dominant / pixels.length <= 0.7 &&
      Math.max(leftRight, topBottom) <= tolerance && !copy };
}

test('512 generated tiles agree with independent pixel counts, seam checks and brute-force matching', async () => {
  const { checkTile, canonicalKey } = await import('../tools/desk-check/tile.mjs');
  let state = 13579;
  const pick = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 16) % n;
  };
  let accepted = 0;
  let matches = 0;
  for (let i = 0; i < 512; i++) {
    const n = i % 32 === 0 ? 32 : 16;
    const swatches = i % 8 === 3 ? '012' : '012345';
    const source = Array.from({ length: n }, (_, y) => {
      const row = Array.from({ length: n - 1 }, () => swatches[pick(swatches.length)]).join('');
      return i % 8 === 4 ? '0'.repeat(n) : (y === 0 || y === n - 1) ? '0'.repeat(n) : row + row[0];
    });
    const horizontal = pick(n);
    const vertical = pick(n);
    const shifted = source.map((_, y) => {
      const row = source[(y + vertical) % n];
      return row.slice(horizontal) + row.slice(0, horizontal);
    });
    const turned = shifted.map((_, y) => shifted.map((row) => row[(i & 1) ? y : n - 1 - y]).join(''));
    const rows = [source, shifted, turned, source,
      setPixel(source, 3, 5, '1'), setPixel(source, 0, 2, 'v'),
      setPixel(turned, 5, 11, 'v'), setPixel(source, 4, 5, 'v')][i % 8];
    const tolerance = i % 3;
    const expected = oracle(rows, source, tolerance);
    assert.equal(canonicalKey(rows) === canonicalKey(source), expected.copy, 'symmetry case ' + i);
    const result = checkTile(JSON.stringify({ ...sample(), rows }), {
      expectedId: 'p004', spec: { size: n, seam_tolerance: tolerance },
      existing: new Map([[canonicalKey(source), 'p001']]),
    });
    assert.equal(result.ok, expected.accepted, 'judgement case ' + i);
    if (result.ok) assert.deepEqual(result.stats, expected.stats);
    accepted += Number(expected.accepted);
    matches += Number(expected.copy);
  }
  assert.ok(accepted >= 100 && matches >= 200, { accepted, matches });
});

test('all eight orientations composed with all 256 shifts are the same exact tile', async () => {
  const { canonicalKey } = await import('../tools/desk-check/tile.mjs');
  const { rows } = sample();
  const reference = canonicalKey(rows);
  let variants = [rows, [...rows].reverse()];
  variants = variants.flatMap((r) => [r, r.map((s) => [...s].reverse().join(''))])
    .flatMap((r) => [r, r.map((_, x) => r.map((s) => s[x]).join(''))]);
  for (const grid of variants) {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const shifted = [...grid.slice(y), ...grid.slice(0, y)].map((row) => row.slice(x) + row.slice(0, x));
        assert.equal(canonicalKey(shifted), reference);
      }
    }
  }
  assert.notEqual(canonicalKey(setPixel(rows, 3, 3, 'v')), reference);
  assert.notEqual(canonicalKey(rows.flatMap((row) => [row + row, row + row])), reference);
});
