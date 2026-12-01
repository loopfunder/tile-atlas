import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { makeFoundingArt } from '../tools/desk-check/make-art.mjs';
import { buildAllItems } from '../tools/desk-check/make-items.mjs';
import { canonicalKey, checkTile } from '../tools/desk-check/tile.mjs';

const items = buildAllItems();
const founding = new Map(items.slice(0, 3).map(item =>
  [canonicalKey(makeFoundingArt(item).rows), item.item_id]));
const studies = [
  ['starter', 'p004', 10, 88],
  ['standard', 'p014', 36, 105],
  ['showcase', 'p024', 38, 125],
];

for (const [tier, id, lazyPatterns, requiredPatterns] of studies) {
  const { spec } = items.find(item => item.item_id === id);
  const judge = edition => {
    const text = readFileSync(new URL(`./quality-witnesses/${edition}/${id}.json`, import.meta.url), 'utf8');
    return checkTile(text, { expectedId: id, spec, existing: founding });
  };
  test(`${tier} terrain study passes against the three founding drawings`, () => {
    const result = judge('passing');
    assert.equal(result.ok, true, result.reason);
  });
  test(`${tier} simplified study lacks enough distinct patterns`, () => {
    const result = judge('lazy');
    assert.equal(result.ok, false);
    assert.match(result.reason, new RegExp(`${lazyPatterns} distinct 2×2 patterns.*at least ${requiredPatterns}`));
  });
}
