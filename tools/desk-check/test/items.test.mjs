import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canonicalKey, checkTile, loadExistingKeys } from '../tile.mjs';
import { loadProject } from '../lib/common.mjs';

const root = new URL('../../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

test('the generator accounts for every assigned slot with three distinct tiers', async () => {
  const { buildAllItems } = await import('../make-items.mjs');
  const items = buildAllItems();
  const project = loadProject(new URL('desk/project.json', root));
  assert.equal(items.length, 33);
  assert.deepEqual(readdirSync(new URL('desk/items/', root)).sort(), items.map(({ item_id }) => item_id + '.json'));
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const id = 'p' + String(i + 1).padStart(3, '0');
    assert.equal(item.item_id, id);
    assert.equal(item.slot_path, 'tiles/' + id + '.json');
    assert.match(item.slot_path, new RegExp(project.slots[0].pattern));
    assert.equal(project.slots[0].max_bytes, 4096);
    const tier = i < 3 ? i : Math.floor((i - 3) / 10);
    assert.deepEqual([item.points, item.spec.size, item.spec.seam_tolerance], [
      [10, 16, 2], [20, 32, 1], [30, 32, 0],
    ][tier]);
    assert.deepEqual(JSON.parse(read('desk/items/' + id + '.json')), item);
  }
});

test('the public generator reproduces each of the three passing seeds', async () => {
  const { buildAllItems } = await import('../make-items.mjs');
  const { makeArt } = await import('../make-art.mjs');
  const dir = fileURLToPath(new URL('tiles/', root));
  for (const item of buildAllItems().slice(0, 3)) {
    const tile = makeArt(item);
    assert.deepEqual(tile, JSON.parse(read(item.slot_path)));
    const existing = loadExistingKeys(dir, { skipId: tile.id });
    const result = checkTile(JSON.stringify(tile), { expectedId: tile.id, spec: item.spec, existing });
    assert.ok(result.ok, result.reason);
  }
});

test('private witnesses satisfy every assigned item and are mutually distinct', {
  skip: !existsSync(new URL('witnesses/', root)) && 'private authoring fixtures are excluded from the public project',
}, async () => {
  const { buildAllItems } = await import('../make-items.mjs');
  const existing = loadExistingKeys(fileURLToPath(new URL('tiles/', root)));
  for (const item of buildAllItems().slice(3)) {
    const id = item.item_id;
    const text = read('witnesses/' + id + '.json');
    const result = checkTile(text, { expectedId: id, spec: item.spec, existing });
    assert.ok(result.ok, id + ': ' + result.reason);
    existing.set(canonicalKey(result.tile.rows), id);
  }
});
