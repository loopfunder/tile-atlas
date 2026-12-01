import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalKey, checkTile } from '../tools/desk-check/tile.mjs';
import { makeArt } from '../tools/desk-check/make-art.mjs';

const spec = { size: 32, seam_tolerance: 1, quality: { tones: 5, patterns: 105, corners: 65, joined: 76, distance: 4 } };
const reference = makeArt({ item_id: 'p002', spec });
const judge = (rows, existing) => checkTile(JSON.stringify({ ...reference, id: 'p014', rows }),
  { expectedId: 'p014', spec, existing });

test('a layered wave clears standard and a relit one-pixel variant stays too close', () => {
  assert.equal(judge(reference.rows).ok, true);
  const rows = reference.rows.map(row => [...row].reverse().map(c => String('ghijkl'.indexOf(c))).join(''));
  rows[5] = rows[5].slice(0, 5) + 'v' + rows[5].slice(6);
  assert.match(judge(rows, new Map([[canonicalKey(reference.rows), 'p002']])).reason, /distance.*p002.*4%/);
});

test('publication alone can read back exact founder bytes under the historical limits', async t => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createHash } = await import('node:crypto');
  const { checkAgainstBase } = await import('../tools/desk-check/tile.mjs');
  const { makeFoundingArt } = await import('../tools/desk-check/make-art.mjs');
  const { buildAllItems } = await import('../tools/desk-check/make-items.mjs');
  const root = mkdtempSync(join(tmpdir(), 'founding-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const specs = join(root, 'items'), existing = join(root, 'tiles');
  mkdirSync(specs);
  mkdirSync(existing);
  const item = buildAllItems()[0];
  const text = JSON.stringify(makeFoundingArt(item));
  writeFileSync(join(specs, 'p001.json'), JSON.stringify(item));
  writeFileSync(join(root, 'legacy.json'), JSON.stringify({ p001: createHash('sha256').update(text).digest('hex') }));
  const args = { text, itemId: 'p001', specs, existing };
  assert.throws(() => checkAgainstBase(args), /copy.*FORMAT/);
  assert.equal(checkAgainstBase({ ...args, publication: true }).ok, true);
  assert.throws(() => checkAgainstBase({ ...args, text: text + ' ', publication: true }), /69 distinct.*88/);
});

test('the public starter teaching plate cannot be submitted under a contributor ID', async t => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { checkAgainstBase } = await import('../tools/desk-check/tile.mjs');
  const { fileURLToPath } = await import('node:url');
  const dir = mkdtempSync(join(tmpdir(), 'teaching-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const example = makeArt({ item_id: 'p001', spec: {size: 16} });
  const specs = fileURLToPath(new URL('../desk/items', import.meta.url));
  assert.throws(() => checkAgainstBase({text: JSON.stringify({...example, id: 'p004'}), itemId: 'p004',
    specs, existing: dir }), /copy.*seeds/);
});

test('each craft measure reports the exact one-unit deficit independently', () => {
  for (const [key, value, label] of [
    ['tones', 6, 'substantial colours'], ['patterns', 115, 'distinct 2×2 patterns'],
    ['corners', 267, 'corner patches'], ['joined', 81, 'percent joined pixels'],
  ]) {
    const limits = { ...spec, quality: { ...spec.quality, [key]: value + 1 } };
    const result = checkTile(JSON.stringify(reference), { expectedId: reference.id, spec: limits });
    assert.equal(result.reason, `${value} ${label}, this slot needs at least ${value + 1} (add 1)`);
  }
});

test('an installed neighbour can require a larger distance than an incoming slot', async t => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { loadExistingKeys } = await import('../tools/desk-check/tile.mjs');
  const root = mkdtempSync(join(tmpdir(), 'atlas-peer-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  for (const dir of ['pieces','specs']) mkdirSync(join(root, dir));
  const peer = makeArt({item_id: 'p003', spec});
  writeFileSync(join(root, 'pieces/p003.json'), JSON.stringify(peer));
  writeFileSync(join(root, 'specs/p003.json'), JSON.stringify({item_id: 'p003',slot_path: 'tiles/p003.json',
    spec: {...spec, quality: {...spec.quality, distance: 99}}}));
  const existing = loadExistingKeys(join(root, 'pieces'), {specs: join(root, 'specs')});
  assert.equal(judge(reference.rows, new Map(existing)).ok, true);
  assert.match(judge(reference.rows, existing).reason, /texture distance from tiles\/p003.json.*needs 99%/);
});
