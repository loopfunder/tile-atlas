import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { canonicalKey, checkTile } from '../tile.mjs';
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
      [1, 16, 2], [3, 32, 1], [6, 32, 0],
    ][tier]);
    assert.deepEqual(JSON.parse(read('desk/items/' + id + '.json')), item);
  }
});

test('each slot has an individual illustrated brief that fits the desk schema', async () => {
  const { buildAllItems } = await import('../make-items.mjs');
  const items = buildAllItems();
  const summaries = new Set();
  for (const { item_id, spec, brief, acceptance, detail } of items) {
    assert.ok(detail, item_id + ' needs the sizing and preview fields');
    assert.deepEqual(Object.keys(detail).sort(), ['effort', 'needs', 'preview', 'summary', 'tier']);
    const { summary, tier, effort, preview, needs } = detail;
    assert.ok(summary.length >= 20 && summary.length <= 600);
    assert.ok(['starter', 'standard', 'showcase'].includes(tier));
    assert.deepEqual(Object.keys(effort).sort(), ['minutes', 'model', 'why']);
    assert.ok(Number.isInteger(effort.minutes) && effort.minutes >= 1 && effort.minutes <= 600);
    assert.ok(['light', 'standard', 'heavy'].includes(effort.model));
    assert.ok(effort.why.length > 0 && effort.why.length <= 200 && !effort.why.includes('\n'));
    assert.ok(needs.length >= 1 && needs.length <= 8);
    for (const line of needs) assert.ok(line.length > 0 && line.length <= 120 && !line.includes('\n'));
    assert.equal(preview, 'thumbs/' + (Number(item_id.slice(1)) <= 3 ? '' : 'slot-') + item_id + '.svg');
    for (const value of Object.values(spec.quality)) {
      assert.ok(brief.includes(String(value)) && acceptance.includes(String(value)));
    }
    summaries.add(summary);
  }
  assert.equal(summaries.size, items.length);
});

test('founding drawings reproduce their archived pixels and teaching seeds pass current limits', async () => {
  const { buildAllItems } = await import('../make-items.mjs');
  const { makeArt, makeFoundingArt } = await import('../make-art.mjs');
  const items = buildAllItems().slice(0, 3);
  const founding = items.map(makeFoundingArt);
  const teaching = items.map(makeArt);
  for (const [i, item] of items.entries()) {
    const archivedBytes = JSON.stringify(founding[i], null, 2) + '\n';
    assert.equal(createHash('sha256').update(archivedBytes).digest('hex'), JSON.parse(read('desk/legacy.json'))[item.item_id]);
    assert.deepEqual(teaching[i], JSON.parse(read('docs/seeds/' + item.item_id + '.json')));
    const existing = new Map();
    for (const peer of [...founding, ...teaching]) {
      if (peer.id === item.item_id && peer.rows.join('') === teaching[i].rows.join('')) continue;
      existing.set(canonicalKey(peer.rows), peer.id);
    }
    const result = checkTile(JSON.stringify(teaching[i]), { expectedId: item.item_id, spec: item.spec, existing });
    assert.ok(result.ok, result.reason);
  }
});

test('historical private witnesses still satisfy their original format and exact-copy rules', {
  skip: !existsSync(new URL('witnesses/', root)) && 'private authoring fixtures are excluded from the public project',
}, async () => {
  const { buildAllItems } = await import('../make-items.mjs');
  const { makeFoundingArt } = await import('../make-art.mjs');
  const items = buildAllItems();
  const existing = new Map(items.slice(0, 3).map(item => [canonicalKey(makeFoundingArt(item).rows), item.item_id]));
  for (const item of items.slice(3)) {
    const id = item.item_id;
    const text = read('witnesses/' + id + '.json');
    const { size, seam_tolerance } = item.spec;
    const result = checkTile(text, { expectedId: id, spec: { size, seam_tolerance }, existing });
    assert.ok(result.ok, id + ': ' + result.reason);
    existing.set(canonicalKey(result.tile.rows), id);
  }
});
