import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { makeFoundingArt } from '../tools/desk-check/make-art.mjs';
import { canonicalKey, checkTile, loadExistingKeys, loadSpec } from '../tools/desk-check/tile.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const alphabet = '0123456789abcdefghijklmnopqrstuv';
const kinds = ['grass', 'water', 'stone', 'sand', 'snow'];
const seed = id => makeFoundingArt({ item_id: id, spec: { size: id === 'p001' ? 16 : 32 } });
const foundingInventory = () => new Map(['p001', 'p002', 'p003'].map(id =>
  [canonicalKey(seed(id).rows), id]));
// An accepted piece moved to another slot, with its own file left out of the test's base
// folder: a passing submission that is neither a published study nor generated.
const moved = (from, id) => ({ ...JSON.parse(readFileSync(join(root, 'tiles', from + '.json'))), id, title: 'Moved Piece' });
const study = id => JSON.parse(readFileSync(join(root, 'test/quality-witnesses/passing', id + '.json')));
const square = (n, pixel) => Array.from({ length: n }, (_, y) =>
  Array.from({ length: n }, (_, x) => pixel(x, y)).join(''));
const change = (row, x, value) => row.slice(0, x) + value + row.slice(x + 1);

// Walk the source from each possible origin in each of eight compass frames.
// Compare directly against the destination, without constructing canonical keys.
const frames = [[1,0,0,1], [0,1,-1,0], [-1,0,0,-1], [0,-1,1,0],
  [-1,0,0,1], [0,1,1,0], [1,0,0,-1], [0,-1,-1,0]];
function sameArt(source, target) {
  const n = target.length;
  if (source.length !== n) return false;
  for (let y0 = 0; y0 < n; y0++) {
    for (let x0 = 0; x0 < n; x0++) {
      if (source[y0][x0] !== target[0][0]) continue;
      for (const [ax, ay, bx, by] of frames) {
        const matches = target.every((row, y) => {
          for (let x = 0; x < n; x++) {
            const sx = (x0 + ax * x + bx * y + n) % n;
            const sy = (y0 + ay * x + by * y + n) % n;
            if (source[sy][sx] !== row[x]) return false;
          }
          return true;
        });
        if (matches) return true;
      }
    }
  }
  return false;
}

// The differential input consists of JSON-serializable tiles. Raw byte and
// parser boundaries are tested separately through the file entry point below.
function judge(tile, id, { size, seam_tolerance }, inventory) {
  if (Object.keys(tile).sort().join(',') !== 'id,kind,rows,title' || tile.id !== id || !kinds.includes(tile.kind)) return null;
  const chars = typeof tile.title === 'string' ? Array.from(tile.title) : [];
  if (!chars.length || chars.length > 60 || !/[\p{L}\p{N}]/u.test(chars[0]) || !/[\p{L}\p{M}\p{N}]/u.test(chars.at(-1))) return null;
  if (chars.some(c => !/[\p{L}\p{M}\p{N} '’-]/u.test(c) || /\p{Default_Ignorable_Code_Point}/u.test(c))) return null;
  const rows = tile.rows;
  if (!Array.isArray(rows) || rows.length !== size || !rows.every(r => typeof r === 'string' && [...r].length === size)) return null;
  const counts = new Map();
  for (const c of rows.join('')) {
    if (!alphabet.includes(c)) return null;
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const dominant = Math.max(...counts.values());
  if (counts.size < 4 || dominant > Math.floor(7 * size ** 2 / 10)) return null;
  const distance = (a, b) => [...a].filter((c, i) => c !== b[i]).length;
  const leftRight = distance(rows.map(r => r[0]), rows.map(r => r.at(-1)));
  const topBottom = distance(rows[0], rows.at(-1));
  if (Math.max(leftRight, topBottom) > seam_tolerance || inventory.some(r => sameArt(r, rows))) return null;
  return { size, colours: counts.size, dominant, leftRight, topBottom };
}

function transform(rows, turns, mirror, dx, dy) {
  const n = rows.length;
  if (mirror) rows = rows.map(r => [...r].reverse().join(''));
  for (let i = 0; i < turns; i++) {
    const before = rows;
    rows = square(n, (x, y) => before[n - 1 - x][y]);
  }
  return square(n, (x, y) => rows[(y + dy) % n][(x + dx) % n]);
}

function generator(seedValue) {
  let state = seedValue;
  return (limit) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * limit);
  };
}

const tiers = ['p004', 'p014', 'p024'].map(id => [id, loadSpec(join(root, 'desk/items'), id)]);

// The independent oracle measures the original file format, separately from the craft floor.
const formatTiers = tiers.map(([id, { size, seam_tolerance }]) => [id, { size, seam_tolerance }]);

test('864 independent decisions on both grid sizes and all three seam targets', () => {
  const random = generator(82);
  const totals = [0, 0];
  for (const [id, spec] of formatTiers) {
    const n = spec.size;
    for (let i = 0; i < 288; i++) {
      const level = 4 + random(29);
      const cells = square(n / 2, () => alphabet[random(level)]);
      const source = square(n, (x, y) => cells[((y + 1) % n) >> 1][((x + 1) % n) >> 1]);
      const rows = transform(source, random(4), random(2), 2 * random(n / 2), 2 * random(n / 2));
      const tile = { id, kind: kinds[random(5)], title: 'Río d’Or', rows };
      const references = [source];
      switch (i % 8) {
        case 0: break; // equal under a frame and a translation
        case 1: rows[2] = change(rows[2], 3, rows[2][3] === 'v' ? '0' : 'v'); break;
        case 2: tile.rows = square(n, (x, y) => alphabet[(x + y) % 3]); break;
        case 3: tile.rows = square(n, (x, y) => y === 0 ? alphabet[x % 5] : 'v'); break;
        case 4: references.length = 0; break;
        case 5: case 6: {
          references.length = 0;
          const mismatches = i % 8 === 5 ? spec.seam_tolerance : spec.seam_tolerance + 1;
          for (let j = 1; j <= mismatches; j++) {
            rows[j] = change(rows[j], 0, rows[j][0] === '0' ? '1' : '0');
            rows[0] = change(rows[0], j, rows[0][j] === '0' ? '1' : '0');
          }
          break;
        }
        case 7: tile.kind = 'prairie'; break;
      }
      const expected = judge(tile, id, spec, references);
      const existing = new Map(references.map(r => [canonicalKey(r), 'p001']));
      const result = checkTile(JSON.stringify(tile), { expectedId: id, spec, existing });
      assert.equal(result.ok, Boolean(expected), `${id} case ${i}: ${result.reason}`);
      if (expected) assert.deepEqual(result.stats, expected);
      totals[Number(result.ok)]++;
    }
  }
  assert.deepEqual(totals, [540, 324]);
});

function checked(tile, spec, id = tile.id) {
  return checkTile(JSON.stringify(tile), { spec, expectedId: id });
}

test('exact colour ceilings, palette endpoints, dimensions and each single-axis seam limit', () => {
  for (const [id, spec] of formatTiers) {
    const n = spec.size;
    const max = Math.floor(7 * n * n / 10);
    const border = n * n - (n - 2) ** 2;
    const tile = { id, title: 'A', kind: 'sand' };
    for (const count of [max - 1, max, max + 1]) {
      tile.rows = square(n, (x, y) => {
        const i = (y - 1) * (n - 2) + x - 1;
        return x === 0 || x === n - 1 || y === 0 || y === n - 1 || i < count - border ? '0' : '9av'[i % 3];
      });
      const result = checked(tile, spec);
      assert.equal(result.ok, count <= max);
      if (result.ok) assert.equal(result.stats.dominant, count);
    }
    const rows = square(n, (x, y) => alphabet[(x % (n - 1) + 7 * (y % (n - 1))) % 32]);
    for (let h = 0; h <= spec.seam_tolerance + 1; h++) {
      for (let v = 0; v <= spec.seam_tolerance + 1; v++) {
        const edges = [...rows];
        for (let j = 1; j <= h; j++) edges[j] = change(edges[j], 0, edges[j][0] === '0' ? '1' : '0');
        for (let j = 1; j <= v; j++) edges[0] = change(edges[0], j, edges[0][j] === '0' ? '1' : '0');
        const result = checked({ ...tile, rows: edges }, spec);
        assert.equal(result.ok, Math.max(h, v) <= spec.seam_tolerance);
        if (result.ok) assert.deepEqual([result.stats.leftRight, result.stats.topBottom, result.stats.colours], [h, v, 32]);
      }
    }
    for (const invalid of [rows.slice(1), rows.concat(rows[0]), rows.with(1, rows[1].slice(1)), rows.with(1, rows[1] + '0')]) {
      assert.equal(checked({ ...tile, rows: invalid }, spec).ok, false);
    }
  }
});

test('real seeds in all eight frames and wraparound, including independent near neighbours', () => {
  const existing = foundingInventory();
  for (const [i, id] of ['p001', 'p002', 'p003'].entries()) {
    const source = seed(id);
    const [candidateId, spec] = tiers[i];
    for (let k = 0; k < 8; k++) {
      for (const shift of [0, 1, spec.size - 1]) {
        const rows = transform(source.rows, k % 4, k >= 4, shift, spec.size - 1 - shift);
        assert.ok(sameArt(source.rows, rows));
        assert.equal(existing.get(canonicalKey(rows)), id);
      }
      const rows = transform(source.rows, k % 4, k >= 4, 0, 0);
      const tile = { id: candidateId, title: 'A', kind: 'snow', rows };
      const run = (limits = spec) => checkTile(JSON.stringify(tile), { expectedId: candidateId, spec: limits, existing });
      assert.match(run().reason, /copy/);
      rows[1] = change(rows[1], 1, rows[1][1] === '0' ? 'v' : '0');
      assert.ok(!sameArt(source.rows, rows));
      assert.equal(run(formatTiers[i][1]).ok, true);
      assert.equal(run().ok, false);
      assert.match(run().reason, /substantial colours|patterns|texture distance/);
    }
  }
});

test('one to sixty Unicode code points, legal delimiters, kind and slot endpoints', () => {
  const spec = tiers[0][1];
  const tile = study('p004');
  for (const title of ['𐐀', '1', '𐐀'.repeat(60), '9-a’b c\'d\u0301']) assert.ok(checked({ ...tile, title }, spec).ok, title);
  for (const title of ['', '𐐀'.repeat(61), ' A', 'A ', 'A-', "'A", '\u0301A', 'A\u034f', 'A\ufe0f', 'A\u00a0B', 'A\udfff']) {
    assert.equal(checked({ ...tile, title }, spec).ok, false, JSON.stringify(title));
  }
  for (const kind of kinds) assert.ok(checked({ ...tile, kind }, spec).ok);
  for (const id of ['p001', 'p033']) assert.ok(checked({ ...tile, id }, spec).ok);
  for (const id of ['p000', 'p034', 'p01', 'P001']) assert.equal(checked({ ...tile, id }, spec).ok, false);
});

function workspace(t) {
  const dir = mkdtempSync(join(root, 'scratch-adversary-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function cli(args) {
  const run = spawnSync(process.execPath, ['tools/desk-check/tile.mjs', ...args], { cwd: root, encoding: 'utf8', timeout: 20_000 });
  assert.ifError(run.error);
  assert.equal(run.signal, null);
  assert.equal(run.stderr, '');
  return run;
}

test('strict file and byte boundaries at the CLI, including a sparse oversized file', t => {
  const dir = workspace(t);
  const path = join(dir, 'p004.json');
  // The published starter study is a reference now; the accepted p004 is absent from this base folder.
  const tile = { ...moved('p004', 'p004'), title: '𐐀'.repeat(60), kind: 'grass' }; // the cases below edit "grass"
  const text = JSON.stringify(tile);
  const padded = text + ' '.repeat(4096 - Buffer.byteLength(text));
  for (const [bytes, ok, reason] of [
    [padded, true], [padded.slice(0, -1), true], [padded + ' ', false, /too large/],
    ['', false, /empty|invalid JSON/], [Buffer.from([0xe2, 0x82]), false, /UTF-8/],
    [Buffer.from([0xef, 0xbb, 0xbf]), false, /byte order/], [text + '\0', false, /NUL/],
    ['['.repeat(2000) + ']'.repeat(2000), false, /nesting/], [text + ' []', false, /trailing/],
    [text.replace('"id":', '"i\\u0064":"p004","id":'), false, /duplicate/],
    ...['constructor', 'prototype', '__proto__'].map(key => [text.replace('{', `{"${key}":null,`), false, /forbidden/]),
    [text.replace('"grass"', '1e309'), false, /out of range/], [text.slice(0, -1), false, /JSON/],
    [text.slice(0, -1) + ',}', false, /JSON/], [text.replace('"grass"', 'NaN'), false, /JSON/],
    [text.replace('"grass"', '01'), false, /JSON/], [text.replace('grass', '\\u000g'), false, /JSON/],
    [text.replace('grass', 'raw\nline'), false, /JSON/], [text + '\u00a0', false, /JSON/],
  ]) {
    writeFileSync(path, bytes);
    const result = cli([path, '--existing', dir, '--specs', 'desk/items']);
    assert.equal(result.status, ok ? 0 : 1, result.stdout);
    assert.match(result.stdout, ok ? /^ACCEPTED:/ : reason);
  }
  truncateSync(path, 64 * 1024 * 1024);
  assert.match(cli([path, '--existing', dir]).stdout, /REJECTED: too large/);
});

test('a damaged base inventory stops judgement of subsequent tiles', t => {
  const dir = workspace(t);
  const write = tile => writeFileSync(join(dir, tile.id + '.json'), JSON.stringify(tile));
  write({ ...seed('p001'), id: 'p002' });
  assert.throws(() => loadExistingKeys(dir), /32 rows/);
  const tile = seed('p002');
  for (let i = 1; i <= 2; i++) tile.rows[i] = change(tile.rows[i], 0, '0');
  write(tile);
  assert.throws(() => loadExistingKeys(dir), /edges/);
  write(seed('p002'));
  write({ ...seed('p002'), id: 'p003' });
  assert.throws(() => loadExistingKeys(dir), /copy/);
});

test('the standalone file checker binds the filename to the slot', t => {
  const dir = workspace(t);
  for (const name of ['p001', 'p002.json']) {
    const path = join(dir, name);
    writeFileSync(path, JSON.stringify(seed('p001')));
    const run = cli([path, '--id', 'p001', '--existing', dir]);
    assert.equal(run.status, 1);
    assert.match(run.stdout, /file name/);
  }
});

test('the Pages index reports conflicting tiles from the final merged inventory', async () => {
  const { buildTilesIndex } = await import('../tools/registry/build-tiles-index.mjs');
  const entries = ['p004', 'p005'].map((id, i) => ({
    file: id + '.json', spec: tiers[0][1],
    text: JSON.stringify({ ...study('p004'), id, rows: transform(study('p004').rows, i, true, 0, 0) }),
  }));
  const { skipped } = buildTilesIndex(entries);
  assert.deepEqual(skipped.map(s => s.file), ['p005.json']);
  assert.match(skipped[0].reason, /p004/);
});

test('the published example is merged art, and the public art generator only supplies seeds', async () => {
  const format = readFileSync(join(root, 'docs/FORMAT.md'), 'utf8');
  const example = JSON.parse(format.match(/```json\n([\s\S]*?)\n```/)[1]);
  assert.deepEqual(example, seed(example.id));
  const [id, spec] = tiers[0];
  const relabelled = checkTile(JSON.stringify({ ...example, id }), {
    expectedId: id, spec, existing: foundingInventory(),
  });
  assert.match(relabelled.reason, /copy/);
  const { makeArt } = await import('../tools/desk-check/make-art.mjs');
  for (const [id, spec] of tiers) {
    assert.throws(() => makeArt({ item_id: id, spec }), /seed/);
  }
});

test('full inventory and maximum byte count finish within the per-check budget', t => {
  const dir = workspace(t);
  const existing = join(dir, 'tiles');
  mkdirSync(existing);
  const samples = [];
  for (let probe = 0; probe < 3; probe++) {
    for (let slot = 1; slot <= 33; slot++) {
      const id = 'p' + String(slot).padStart(3, '0');
      const spec = loadSpec(join(root, 'desk/items'), id);
      const n = spec.size;
      const random = generator(slot);
      const base = square(n - 1, (x, y) => {
        if (probe === 0) return alphabet[random(32)];
        if (probe === 1) return '0123'[Math.floor(x / (n / 4))];
        return '0123'[(x + y) % 4];
      });
      const rows = square(n, (x, y) => base[y % (n - 1)][x % (n - 1)]);
      // Distinct short markers in an otherwise periodic field exercise equal prefixes.
      rows[2] = rows[2].slice(0, 2) + 'v' + slot.toString(16).padStart(2, '0') + rows[2].slice(5);
      const text = JSON.stringify({ id, kind: 'water', title: '海', rows: slot === 33 ? moved('p033', id).rows : rows });
      const body = text + ' '.repeat(4096 - Buffer.byteLength(text));
      writeFileSync(join(slot === 33 ? dir : existing, id + '.json'), body);
    }
    const start = performance.now();
    const run = cli([join(dir, 'p033.json'), '--existing', existing]);
    samples.push(Math.round(performance.now() - start));
    assert.equal(run.status, 0, run.stdout);
  }
  t.diagnostic('Full CLI milliseconds (noise, repeated rows, diagonal motif): ' + samples.join(', '));
});

test('the gate rejects an over-budget change list before repository lookup', t => {
  const dir = workspace(t);
  const list = join(dir, 'changes');
  writeFileSync(list, '');
  truncateSync(list, 8 * 1024 * 1024);
  const run = spawnSync(process.execPath, ['tools/desk-check/gate.mjs', '--project', 'desk/project.json',
    '--name-status', list, '--repo', dir, '--out', dir], { timeout: 20_000, encoding: 'utf8' });
  assert.ifError(run.error);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /^REJECTED: .*too large to verify/);
  assert.equal(JSON.parse(readFileSync(join(dir, 'verdict.json'))).accepted, false);
});

test('recolours, scaled art and small edits clear the old format but fail the texture comparison', () => {
  const original = study('p004').rows;
  const existing = new Map([[canonicalKey(original), 'p004']]);
  const doubled = square(32, (x, y) => original[y >> 1][x >> 1]);
  const repeated = square(32, (x, y) => original[y % 16][x % 16]);
  const recoloured = original.map(row => [...row].map(c => alphabet[31 - alphabet.indexOf(c)]).join(''));
  const smallEdit = [...original];
  smallEdit[2] = change(original[2], 3, 'v');
  const stripes = square(16, x => '0123'[Math.floor((x % 15) / 4)]);
  for (const [rows, reason] of [[doubled, /texture distance/], [repeated, /texture distance/],
    [recoloured, /texture distance/], [smallEdit, /texture distance/], [stripes, /substantial colours/]]) {
    const i = rows.length === 32 ? 1 : 0;
    const [id, spec] = tiers[i];
    const text = JSON.stringify({ id, kind: 'snow', title: 'A', rows });
    const check = spec => checkTile(text, { expectedId: id, spec, existing });
    assert.equal(check(formatTiers[i][1]).ok, true);
    const result = check(spec);
    assert.equal(result.ok, false);
    assert.match(result.reason, reason);
  }
});
