import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeThumbs } from '../tools/make-thumbs.mjs';
import palette from '../src/palette.json' with {type:'json'};

test('slot sketch becomes an exact tile portrait and returns when the slot reopens', t => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-sheets-'));
  t.after(() => rmSync(dir,{ recursive: true, force: true }));
  const item = { item_id: 'p004', title: 'Fern meadow', detail: { tier: 'starter', preview: 'thumbs/slot-p004.svg' } };
  const tile = { id: 'p004', title: 'Painted fronds', rows: ['aab','bca','cbb'] };
  const read = file => readFileSync(join(dir,file), 'utf8');
  makeThumbs({tiles: [],palette},[item],dir);
  const ghost = read('slot-p004.svg');
  assert.match(ghost,/starter/i);
  assert.match(ghost,/Fern meadow/);
  makeThumbs({tiles: [tile],palette},[item],dir);
  const portrait = read('p004.svg');
  assert.match(portrait, /viewBox="0 0 3 3"/);
  assert.match(portrait, /M0 0h2v1H0z/);
  assert.match(portrait, new RegExp(palette.b.hex));
  assert.equal(read('slot-p004.svg'),portrait);
  makeThumbs({tiles: [],palette},[item],dir);
  assert.equal(read('slot-p004.svg'),ghost);
  assert.equal(existsSync(join(dir,'p004.svg')),false);
});
