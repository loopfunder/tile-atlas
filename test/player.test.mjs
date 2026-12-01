import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { sample, setPixel, spec } from './tile-fixtures.mjs';

test('the generated index keeps authors, tile pixels and checked stats in slot order', async () => {
  const { buildTilesIndex } = await import('../tools/registry/build-tiles-index.mjs');
  const entry = (id, email, text = JSON.stringify(sample(id))) =>
    ({ file: id + '.json', text, email, spec });
  const { index, skipped } = buildTilesIndex([
    entry('p014', '22+bob@users.noreply.github.com', JSON.stringify({
      ...sample('p014'), rows: setPixel(sample().rows, 1, 1, 'v'),
    })),
    entry('p004', '11+alice@users.noreply.github.com'),
    entry('p023', '', '{"id":"p023"}'),
  ]);
  assert.deepEqual(skipped.map(({ file }) => file), ['p023.json']);
  assert.deepEqual(Object.keys(index.palette).join(''), '0123456789abcdefghijklmnopqrstuv');
  assert.deepEqual(index.tiles.map(({ id, author }) => [id, author]), [['p004', 'alice'], ['p014', 'bob']]);
  const { quality, tier, ...record } = index.tiles[0];
  assert.ok(quality.patterns > 0);
  assert.deepEqual(record, {
    ...sample(), author: 'alice', stats: { size: 16, colours: 4, dominant: 98, leftRight: 0, topBottom: 0 },
  });
});

test('the archived format example is complete and identifies the starter shortfall', async () => {
  const { checkTile } = await import('../tools/desk-check/tile.mjs');
  const { buildAllItems } = await import('../tools/desk-check/make-items.mjs');
  const format = readFileSync(new URL('../docs/FORMAT.md', import.meta.url), 'utf8');
  const text = format.match(/```json\n([\s\S]*?)\n```/)[1];
  const item = buildAllItems()[0];
  const result = checkTile(text, { expectedId: item.item_id, spec: item.spec });
  assert.match(result.reason, /69 distinct.*88/);
});

test('repeat preview paints each source pixel exactly nine times', async () => {
  const { paintRepeats } = await import('../src/tile-view.js');
  const paints = [];
  const ctx = {
    fillStyle: '',
    fillRect(x, y, width, height) { paints.push([x, y, width, height, this.fillStyle]); },
  };
  const canvas = { getContext: () => ctx };
  const colours = { '0': { hex: '#000000' }, '1': { hex: '#ffffff' } };
  paintRepeats(canvas, ['01', '10'], colours, 3);
  assert.deepEqual([canvas.width, canvas.height, paints.length], [6, 6, 36]);
  const seen = new Set();
  for (const [x, y, width, height, colour] of paints) {
    assert.ok(x >= 0 && x < 6 && y >= 0 && y < 6);
    assert.deepEqual([width, height, colour], [1, 1, (x + y) % 2 ? '#ffffff' : '#000000']);
    seen.add(y * 6 + x);
  }
  assert.equal(seen.size, 36);
});

test('tile links reveal their preview and page anchors preserve the active tile', async () => {
  const { selectFragment } = await import('../src/tile-view.js');
  const tiles = [{ id: 'p001' }, { id: 'p002' }];
  const calls = [];
  const select = tile => calls.push(tile.id);
  const reveal = () => calls.push('reveal');
  selectFragment(tiles, '#p002', true, select, reveal);
  selectFragment(tiles, '#atlas', false, select, reveal);
  assert.deepEqual(calls, ['p002', 'reveal']);
  selectFragment(tiles, '', false, select, reveal);
  selectFragment(tiles, '#unavailable', true, select, reveal);
  selectFragment(tiles, '#p001', false, select, reveal);
  assert.deepEqual(calls.slice(2), ['p001', 'p001', 'p001', 'reveal']);
});
