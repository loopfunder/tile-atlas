import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sample, setPixel, spec, tightSpec } from '../../../test/tile-fixtures.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const load = () => import('../tile.mjs');
const id = 'p004';
const currentSpec = JSON.parse(readFileSync(join(root, 'desk/items/p004.json'))).spec;
const currentDrawing = { ...JSON.parse(readFileSync(join(root, 'test/quality-witnesses/passing/p004.json'))), id };
const check = async (input, options = {}) => {
  const { checkTile } = await load();
  const text = typeof input === 'string' ? input : JSON.stringify(input);
  return checkTile(text, { expectedId: id, spec, ...options });
};

test('reports colour counts and both seam measurements on an accepted tile', async () => {
  const result = await check(sample());
  assert.equal(result.ok, true);
  assert.deepEqual(result.stats, { size: 16, colours: 4, dominant: 98, leftRight: 0, topBottom: 0 });
});

test('rejects malformed JSON and ambiguous keys before inspecting the tile', async () => {
  const text = JSON.stringify(sample());
  for (const [input, expected] of [
    ['{', /JSON/], [text + 'true', /trailing/], ['[]', /object/], ['null', /object/],
    [text.replace('"id"', '"id":"p004","i\\u0064"'), /duplicate/],
    [text.replace('"id"', '"__proto__":{},"id"'), /forbidden/],
    [text.replace('"id"', '"constructor":{},"id"'), /forbidden/],
    [text.replace('"id"', '"prototype":{},"id"'), /forbidden/],
    [text.replace('"id"', '"extra":[[[[0]]]],"id"'), /nesting/],
    [text.replace('"id"', '"extra":1e999,"id"'), /out of range/],
    [text.replace('"id"', '"extra":0,"id"'), /fields/],
    [text.replace('"id"', '"author":"other","id"'), /fields/],
    [text.replace('"kind":"grass",', ''), /fields/],
    [text.replace('"kind":"grass",', '"spec":{"size":32},'), /fields/],
    ['\uFEFF' + text, /byte order/], [text + '\u0000', /NUL/],
    [text + ' '.repeat(4096 - Buffer.byteLength(text) + 1), /too large to verify/],
  ]) {
    const result = await check(input);
    assert.equal(result.ok, false, input.slice(0, 100));
    assert.match(result.reason, expected);
    assert.doesNotMatch(result.reason, /[\n\r\u2028\u2029]/);
  }
  assert.equal((await check(text + ' '.repeat(4096 - Buffer.byteLength(text)))).ok, true);
  const unicode = JSON.stringify({ ...sample(), title: 'é'.repeat(60) });
  assert.match((await check(unicode.padEnd(4096))).reason, /too large to verify/);
});

test('enforces the ID, plain title, fixed kind, dimensions and exact palette alphabet', async () => {
  for (const [change, reason] of [
    [{ id: 'p005' }, /id must be p004/], [{ id: ['p004'] }, /id must be p004/],
    [{ title: '' }, /title/], [{ title: 'X'.repeat(61) }, /title/], [{ title: 42 }, /title/],
    [{ title: 'Leading ' }, /title/], [{ title: 'A\n' }, /title/],
    [{ title: 'Blue\u202e Sky' }, /title/], [{ title: 'Blue\u200b Sky' }, /title/],
    [{ title: 'http://example.com' }, /title/], [{ title: '<script>' }, /title/],
    [{ title: 'A\ud800' }, /title/], [{ title: '\u0301' }, /title/],
    [{ kind: 'Grass' }, /kind/], [{ kind: '__proto__' }, /kind/], [{ kind: ['grass'] }, /kind/],
    [{ rows: sample().rows.slice(1) }, /16 rows/], [{ rows: {} }, /16 rows/],
    [{ rows: sample().rows.with(1, ['0']) }, /nesting/],
    [{ rows: sample().rows.with(1, 0) }, /row 2/],
    [{ rows: sample().rows.with(1, '0'.repeat(17)) }, /row 2/],
    [{ rows: sample().rows.with(1, '0'.repeat(15) + '\n') }, /palette/],
    ...['w', 'V', '０', ' ', '.', '-'].map((symbol) => [{ rows: setPixel(sample().rows, 3, 4, symbol) }, /palette/]),
  ]) {
    const result = await check({ ...sample(), ...change });
    assert.equal(result.ok, false, JSON.stringify(change).slice(0, 80));
    assert.match(result.reason, reason);
  }
  assert.equal((await check({ ...sample(), title: 'Écume d’Argent-2' })).ok, true);
  assert.equal((await check({ ...sample(), rows: setPixel(sample().rows, 1, 1, 'v') })).ok, true);
});

function distribution(dominant) {
  const interior = '0'.repeat(dominant - 60) + '123'.repeat(66);
  return Array.from({ length: 16 }, (_, y) => y === 0 || y === 15
    ? '0'.repeat(16)
    : '0' + interior.slice((y - 1) * 14, y * 14) + '0');
}

test('checks the exact four-colour and 70 percent boundaries', async () => {
  const rows = distribution(179);
  assert.equal((await check({ ...sample(), rows })).ok, true);
  assert.match((await check({ ...sample(), rows: distribution(180) })).reason, /70%/);
  assert.match((await check({ ...sample(), rows: sample().rows.map((r) => r.replaceAll('3', '1')) })).reason, /four/);
});

test('counts seam errors separately, including each corner on both axes', async () => {
  const left = setPixel(setPixel(sample().rows, 0, 0, 'v'), 0, 3, 'v');
  const both = setPixel(left, 4, 0, 'v');
  const result = await check({ ...sample(), rows: both });
  assert.equal(result.ok, true);
  assert.equal(result.stats.leftRight, 2);
  assert.equal(result.stats.topBottom, 2);
  assert.match((await check({ ...sample(), rows: setPixel(both, 0, 5, 'v') })).reason, /left.*right/);
  assert.match((await check({ ...sample(), rows: setPixel(both, 5, 0, 'v') })).reason, /top.*bottom/);
  const large = sample(id, 32);
  const one = { ...large, rows: setPixel(large.rows, 0, 4, 'v') };
  assert.equal((await check(one, { spec: { size: 32, seam_tolerance: 1 } })).ok, true);
  assert.match((await check(one, { spec: tightSpec })).reason, /left.*right/);
  assert.equal((await check(large, { spec: tightSpec })).ok, true);
});

test('copy matching uses every pixel and ignores the title and kind', async () => {
  const { canonicalKey } = await load();
  const tile = sample();
  const existing = new Map([[canonicalKey(tile.rows), 'p001']]);
  const flipped = tile.rows.map((row) => [...row].reverse().join(''));
  const copy = await check({ ...tile, rows: flipped, title: 'Different Name', kind: 'stone' }, { existing });
  assert.match(copy.reason, /copy.*tiles\/p001.json/);
  assert.equal((await check({ ...tile, rows: setPixel(tile.rows, 3, 3, 'v') }, { existing })).ok, true);
});

function scratch(t) {
  const dir = mkdtempSync(join(root, 'scratch-tile-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const existing = join(dir, 'existing');
  const specs = join(dir, 'specs');
  mkdirSync(existing);
  mkdirSync(specs);
  writeFileSync(join(specs, 'p004.json'), JSON.stringify({ item_id: id, slot_path: 'tiles/p004.json', spec: currentSpec }));
  return { dir, existing, specs };
}

const cli = (args) => spawnSync(process.execPath, ['tools/desk-check/tile.mjs', ...args], { cwd: root, encoding: 'utf8' });

test('base data failures are closed and cannot silently exclude a merged tile', async (t) => {
  const { loadSpec, loadExistingKeys } = await load();
  const { existing, specs } = scratch(t);
  assert.deepEqual(loadSpec(specs, id), currentSpec);
  assert.throws(() => loadSpec(specs, '../x'), /invalid item id/);
  assert.throws(() => loadSpec(specs, 'p005'), /no item spec/);
  const item = join(specs, 'p004.json');
  for (const settings of [null, {}, spec, { ...currentSpec, size: 17 }, { ...currentSpec, seam_tolerance: -1 },
    { ...currentSpec, seam_tolerance: 3 }, { ...currentSpec, seam_tolerance: '1' }, { ...currentSpec, extra: 0 }]) {
    writeFileSync(item, JSON.stringify({ item_id: id, slot_path: 'tiles/p004.json', spec: settings }));
    assert.throws(() => loadSpec(specs, id), /spec/);
  }
  for (const input of ['{', '{"item_id":"p005","slot_path":"tiles/p005.json","spec":{}}',
    '{"item_id":"p004","slot_path":"elsewhere/p004.json","spec":{}}']) {
    writeFileSync(item, input);
    assert.throws(() => loadSpec(specs, id), /desk\/items\/p004\.json/);
  }
  writeFileSync(join(existing, 'index.json'), '{ignored');
  assert.equal(loadExistingKeys(existing).size, 0);
  writeFileSync(join(existing, 'p001.json'), '{malformed');
  assert.throws(() => loadExistingKeys(existing), /tiles\/p001\.json/);
  writeFileSync(join(existing, 'p001.json'), JSON.stringify(sample(id)));
  assert.throws(() => loadExistingKeys(existing), /id must be p001/);
  rmSync(join(existing, 'p001.json'));
  symlinkSync('index.json', join(existing, 'p001.json'));
  assert.throws(() => loadExistingKeys(existing), /regular file/);
  assert.throws(() => loadExistingKeys(join(existing, 'missing')), /merged tiles/);
});

test('CI reads only the fixed extracted file and base spec, with a fail-closed final verdict', (t) => {
  const { dir, existing, specs } = scratch(t);
  const gate = join(dir, 'gate.json');
  const submission = join(dir, 'submission.json');
  const args = ['--gate', gate, '--out', dir, '--existing', existing, '--specs', specs];
  // CI compares with published studies, so the gated submission is the accepted p004 drawing,
  // retitled, with its own file absent from this scratch base folder.
  const moved = { ...JSON.parse(readFileSync(join(root, 'tiles/p004.json'))), title: 'Moved Piece' };
  const body = JSON.stringify(moved);
  const metadata = { kind: 'add', file: 'submission.json', item_id: id, path: 'tiles/p004.json',
    bytes: Buffer.byteLength(body), sha256: createHash('sha256').update(body).digest('hex') };
  const verdict = () => JSON.parse(readFileSync(join(dir, 'verdict.json'), 'utf8'));
  const final = () => spawnSync(process.execPath, ['tools/desk-check/final.mjs', '--out', dir, '--stage', 'tile'], { cwd: root, encoding: 'utf8' });
  writeFileSync(submission, body);
  writeFileSync(gate, JSON.stringify(metadata));
  const accepted = cli(args);
  assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
  assert.match(accepted.stdout, /ACCEPTED: p004 \(16 x 16, \d+ colours,/);
  assert.equal(final().status, 0);
  for (const change of [{ file: '../p004.json' }, { item_id: 'p005' }, { path: 'tiles/p005.json' },
    { kind: 'bogus' }, { bytes: 0 }, { sha256: '0'.repeat(64) }]) {
    writeFileSync(gate, JSON.stringify({ ...metadata, ...change }));
    assert.equal(cli(args).status, 1);
    assert.equal(verdict().accepted, false);
    assert.equal(final().status, 1);
  }
  writeFileSync(gate, JSON.stringify(metadata));
  writeFileSync(join(specs, 'p004.json'), JSON.stringify({ item_id: id, slot_path: 'tiles/p004.json', spec: { ...tightSpec, quality: currentSpec.quality } }));
  assert.match(cli(args).stdout, /exactly 32 rows/);
  writeFileSync(gate, JSON.stringify({ kind: 'remove', item_id: id, path: 'tiles/p004.json' }));
  rmSync(submission);
  assert.match(cli(args).stdout, /ACCEPTED: removal of tiles\/p004.json by the desk/);
  assert.equal(final().status, 0);
  writeFileSync(gate, '{}');
  assert.equal(cli(args).status, 1);
  assert.equal(final().status, 1);
});

test('the direct CLI rejects oversized, invalid UTF-8, symlink and malformed files', (t) => {
  const { dir, existing, specs } = scratch(t);
  const file = join(dir, 'p004.json');
  const args = [file, '--existing', existing, '--specs', specs];
  for (const [bytes, message] of [
    [Buffer.alloc(4097, 32), /too large to verify/], [Buffer.from([255]), /UTF-8/],
    [Buffer.alloc(0), /empty|invalid JSON/], [Buffer.from('{'), /JSON/],
  ]) {
    writeFileSync(file, bytes);
    const result = cli(args);
    assert.equal(result.status, 1);
    assert.match(result.stdout, message);
  }
  rmSync(file);
  symlinkSync('specs/p004.json', file);
  assert.match(cli(args).stdout, /regular file/);
});

test('the contributor wrapper accepts its own slot in a fixed local checkout', (t) => {
  const { dir } = scratch(t);
  for (const path of ['tools/desk-check', 'src/palette.json', 'desk/project.json', 'desk/items/p004.json']) {
    cpSync(join(root, path), join(dir, path), { recursive: true });
  }
  mkdirSync(join(dir, 'tiles'));
  writeFileSync(join(dir, 'tiles/p004.json'), JSON.stringify(currentDrawing));
  const result = spawnSync(process.execPath, ['tools/desk-check/local.mjs', 'tiles/p004.json'], {
    cwd: dir, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^ACCEPTED: p004 \(16 x 16, 6 colours,/m);
});
