import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIsland } from '../src/landscape.js';

test('island includes every accepted tile, even when all slots share one terrain', () => {
  for (const length of [0, 1, 3, 33]) {
    const tiles = Array.from({ length }, (_, index) => ({ id: `p${index}`, kind: 'water' }));
    const cells = buildIsland(tiles);
    assert.deepEqual(new Set(cells.map(cell => cell.tile)), new Set(tiles));
    assert.equal(new Set(cells.map(cell => `${cell.column},${cell.row}`)).size, cells.length);
  }
});
