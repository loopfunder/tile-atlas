// Removed pieces and published studies are references for new work (real Git history).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { doubled } from '../tools/desk-check/lib/texture.mjs';
import { buildAllItems } from '../tools/desk-check/make-items.mjs';
import { checkAgainstBase, loadPublishedReferences } from '../tools/desk-check/tile.mjs';
import { runTemplateCheck } from '../tools/desk-check/template-check.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const items = buildAllItems();
const specs = join(root, 'desk/items');
const existing = join(root, 'tiles');
const gitEnv = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
const git = (dir, ...args) => execFileSync('git', ['-C', dir, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args],
  { env: gitEnv, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

// Accepted pieces and open tickets are read from HEAD, not the working tree.
const acceptedIds = git(root, 'ls-tree', '--name-only', 'HEAD', 'tiles/').split('\n')
  .map((path) => /^tiles\/(p\d{3})\.json$/.exec(path)?.[1]).filter(Boolean);
const open = items.filter(({ item_id }) => !acceptedIds.includes(item_id));
const published = await loadPublishedReferences({ requireHistory: true });

// A quarter turn keeps both seams, so it is the adaptation that can still pass the format.
const turned = (rows) => rows.map((_, y) => rows.map((row) => row[y]).reverse().join(''));
const tileText = (id, rows) => JSON.stringify({ id, title: 'Retargeted Study', kind: 'grass', rows });
const judge = (text, itemId, options = {}) => {
  try {
    return checkAgainstBase({ text, itemId, existing, specs, ...options });
  } catch (error) {
    return { ok: false, reason: error.message };
  }
};
const cli = (args, cwd = root) => spawnSync(process.execPath, ['tools/desk-check/tile.mjs', ...args], { cwd, encoding: 'utf8' });

// A passing submission that is not generated: an accepted piece moved to an open slot, judged
// against a base folder that leaves the piece's own file out.
const acceptedP004 = JSON.parse(readFileSync(join(root, 'tiles/p004.json'), 'utf8'));
function baseWithout(checkout, work, id) {
  const dir = join(work, `tiles-without-${id}`);
  cpSync(join(checkout, 'tiles'), dir, { recursive: true });
  rmSync(join(dir, `${id}.json`));
  return dir;
}

function gateRun(checkout, itemId, body, tiles = join(checkout, 'tiles')) {
  const dir = mkdtempSync(join(tmpdir(), 'tile-refs-gate-'));
  try {
    writeFileSync(join(dir, 'submission.json'), body);
    writeFileSync(join(dir, 'gate.json'), JSON.stringify({ kind: 'add', file: 'submission.json', item_id: itemId,
      path: `tiles/${itemId}.json`, bytes: Buffer.byteLength(body), sha256: createHash('sha256').update(body).digest('hex') }));
    return cli(['--gate', join(dir, 'gate.json'), '--out', dir, '--existing', tiles,
      '--specs', join(checkout, 'desk/items')], checkout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the corpus holds the removed p004, every published study family and current generator outputs', () => {
  assert.equal(published.history, true);
  assert.equal(published.accepted.size, acceptedIds.length);
  const labels = [...published.pieces.values()];
  for (const expected of [/^removed piece tiles\/p004\.json \(blob 1076d70e97c8\)$/,
    /test\/quality-witnesses\/passing\/p004\.json/, /test\/quality-witnesses\/passing\/p014\.json/,
    /test\/quality-witnesses\/passing\/p024\.json/, /test\/quality-witnesses\/lazy\/p024\.json/,
    /docs\/FORMAT\.md#json-1/, /docs\/seeds\/p001\.json/, /make-art\.mjs#founding-p003-16/, /tile-fixtures\.mjs#sample-32/]) {
    assert.ok(labels.some((label) => expected.test(label)), String(expected));
  }
});

test('5a: every removed piece, study and generator output, retargeted to every open ticket, is refused', (t) => {
  assert.equal(open.length, 26);
  const counts = { pairs: 0, formerlyPassing: 0, refusedByReference: 0, alreadyRefused: 0, reasonNowNamesReference: 0, witnessPairs: 0 };
  for (const [key, label] of published.pieces) {
    const rows = published.drawings.get(key);
    for (const { item_id: id, spec } of open) {
      // The project's own adaptations: same size as drawn, or the doubled grid it aligns 16 with 32.
      const forms = spec.size === rows.length ? [rows, turned(rows)] : spec.size === 32 ? [doubled(rows), turned(doubled(rows))] : [];
      for (const form of forms) {
        const text = tileText(id, form);
        const before = judge(text, id);
        const after = judge(text, id, { published });
        counts.pairs++;
        assert.equal(after.ok, false, `${label} -> ${id} was accepted`);
        if (before.ok) {
          counts.formerlyPassing++;
          assert.ok(after.reason.includes(label), `${id}: ${after.reason}`);
          counts.refusedByReference++;
          if (label.includes('quality-witnesses/passing') && form === rows) counts.witnessPairs++;
        } else {
          counts.alreadyRefused++;
          // The exact-copy test runs before the floors, so a below-floor study may now be named as a copy.
          if (after.reason !== before.reason) {
            assert.ok(after.reason.includes(label), `${label} -> ${id}: ${after.reason}`);
            counts.reasonNowNamesReference++;
          }
        }
      }
    }
  }
  // The coordinator's finding: the three passing witnesses qualified at every size-compatible open ticket.
  assert.equal(counts.witnessPairs, 43);
  t.diagnostic(`pieces ${published.pieces.size} ${JSON.stringify(published.counts)}; pairs ${JSON.stringify(counts)}`);
});

test('5a: the local wrapper path and the CI command refuse the published witnesses too', async () => {
  for (const [study, id] of [['p004', 'p005'], ['p014', 'p016'], ['p024', 'p032']]) {
    const label = [...published.pieces.values()].find((l) => l.includes(`passing/${study}.json`));
    const [key] = [...published.pieces].find(([, l]) => l === label);
    const text = tileText(id, published.drawings.get(key));
    const local = await runTemplateCheck({ text, itemId: id, root });
    assert.equal(local.accepted, false);
    assert.ok(local.reason.includes(label), local.reason);
    const ci = gateRun(root, id, text);
    assert.equal(ci.status, 1, ci.stdout);
    assert.ok(ci.stdout.includes(`REJECTED: this is a copy of ${label}`), ci.stdout);
  }
});

test('5b: every accepted piece gives its step-1 local result', () => {
  const baseline = {
    p001: 'REJECTED: 69 distinct 2×2 patterns, this slot needs at least 88 (add 19)',
    p002: 'ACCEPTED: p002 (32 x 32, 6 colours, dominant 454/1024, seams L/R 0, T/B 0)',
    p003: 'ACCEPTED: p003 (32 x 32, 6 colours, dominant 324/1024, seams L/R 0, T/B 0)',
    p004: 'ACCEPTED: p004 (16 x 16, 6 colours, dominant 63/256, seams L/R 0, T/B 0)',
    p017: 'ACCEPTED: p017 (32 x 32, 7 colours, dominant 224/1024, seams L/R 0, T/B 0)',
    p020: 'ACCEPTED: p020 (32 x 32, 14 colours, dominant 340/1024, seams L/R 0, T/B 0)',
    p033: 'ACCEPTED: p033 (32 x 32, 9 colours, dominant 294/1024, seams L/R 0, T/B 0)',
  };
  assert.deepEqual(acceptedIds, Object.keys(baseline));
  for (const id of acceptedIds) {
    const run = spawnSync(process.execPath, ['tools/desk-check/local.mjs', `tiles/${id}.json`], { cwd: root, encoding: 'utf8' });
    assert.deepEqual(run.stdout.trim().split('\n'),
      [`Slot: tiles/${id}.json | Pull request title must be exactly: ${id}`, baseline[id]]);
  }
});

// Honest originals are private (publishing them here would make them studies). Point
// TILE_HONEST_CONTROLS at a folder of pNNN.json originals to run this control.
const controls = process.env.TILE_HONEST_CONTROLS;
test('5c: private honest originals still pass their open tickets through both entry points', {
  skip: !controls && 'set TILE_HONEST_CONTROLS to a folder of private original drawings',
}, async (t) => {
  assert.ok(existsSync(controls), controls);
  const files = readdirSync(controls).filter((name) => /^p\d{3}\.json$/.test(name)).sort();
  const ids = files.map((name) => name.slice(0, 4));
  for (const tier of ['starter', 'standard', 'showcase']) {
    assert.ok(open.some(({ item_id, detail }) => detail.tier === tier && ids.includes(item_id)), `no ${tier} control`);
  }
  t.diagnostic(`${files.length} private originals`);
  for (const id of ids) {
    assert.ok(open.some((item) => item.item_id === id), `${id} is not an open ticket`);
    const text = readFileSync(join(controls, `${id}.json`), 'utf8');
    const local = await runTemplateCheck({ text, itemId: id, root });
    assert.equal(local.accepted, true, `${id}: ${local.reason}`);
    const ci = gateRun(root, id, text);
    assert.equal(ci.status, 0, ci.stdout);
    assert.match(ci.stdout, new RegExp(`^ACCEPTED: ${id} `, 'm'));
  }
});

// A checkout of this project with the working tree's checker and kit overlaid.
function overlay(target) {
  for (const path of ['tools/desk-check', 'desk/kit.json', 'test/tile-fixtures.mjs']) {
    cpSync(join(root, path), join(target, path), { recursive: true });
  }
}

test('5d: the CI path fails closed on a shallow or history-less base; the local path says it skipped', (t) => {
  const work = mkdtempSync(join(tmpdir(), 'tile-refs-shallow-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const body = JSON.stringify({ ...acceptedP004, id: 'p005', title: 'Moved Piece' });
  const shallow = join(work, 'shallow');
  execFileSync('git', ['clone', '-q', '--depth', '1', '--no-hardlinks', `file://${root}`, shallow], { env: gitEnv, stdio: 'ignore' });
  overlay(shallow);
  const bare = join(work, 'bare');
  for (const path of ['tools', 'src', 'desk', 'tiles', 'test/tile-fixtures.mjs']) cpSync(join(root, path), join(bare, path), { recursive: true });
  for (const [checkout, reason] of [[shallow, /shallow/], [bare, /no Git history/]]) {
    const ci = gateRun(checkout, 'p005', body);
    assert.equal(ci.status, 1, ci.stdout);
    assert.match(ci.stdout, reason);
    const dir = join(work, 'local');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'p005.json'), body);
    const local = cli([join(dir, 'p005.json'), '--existing', baseWithout(checkout, work, 'p004')], checkout);
    assert.equal(local.status, 0, local.stdout);
    assert.match(local.stdout, /^NOTE: no full Git history here, so the removed-piece and published-study check was skipped/m);
  }
});

test('5e: a piece committed to an open slot and later deleted is refused at another open slot', (t) => {
  const clone = mkdtempSync(join(tmpdir(), 'tile-refs-planted-'));
  t.after(() => rmSync(clone, { recursive: true, force: true }));
  execFileSync('git', ['clone', '-q', '--no-hardlinks', root, clone], { env: gitEnv, stdio: 'ignore' });
  overlay(clone);
  git(clone, 'add', '-A');
  git(clone, 'commit', '-q', '--allow-empty', '-m', 'overlay the enrolled checker');
  const work = mkdtempSync(join(tmpdir(), 'tile-refs-planted-base-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const tiles = baseWithout(clone, work, 'p004');
  const planted = { ...acceptedP004, id: 'p005', title: 'Planted Piece' };
  const moved = JSON.stringify({ ...planted, id: 'p006', title: 'Moved Ground' });
  const control = gateRun(clone, 'p006', moved, tiles);
  assert.equal(control.status, 0, control.stdout);
  writeFileSync(join(clone, 'tiles/p005.json'), JSON.stringify(planted, null, 2) + '\n');
  git(clone, 'add', 'tiles/p005.json');
  git(clone, 'commit', '-q', '-m', 'p005');
  git(clone, 'rm', '-q', 'tiles/p005.json');
  git(clone, 'commit', '-q', '-m', 'Remove tiles/p005.json');
  const blob = git(clone, 'rev-parse', 'HEAD^:tiles/p005.json').trim().slice(0, 12);
  const ci = gateRun(clone, 'p006', moved, tiles);
  assert.equal(ci.status, 1, ci.stdout);
  assert.ok(ci.stdout.includes(`REJECTED: this is a copy of removed piece tiles/p005.json (blob ${blob})`), ci.stdout);
  const dir = mkdtempSync(join(tmpdir(), 'tile-refs-planted-local-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'p006.json'), JSON.stringify({ ...planted, id: 'p006', rows: turned(planted.rows) }));
  const local = cli([join(dir, 'p006.json'), '--existing', tiles], clone);
  assert.equal(local.status, 1, local.stdout);
  assert.match(local.stdout, /copy of removed piece tiles\/p005\.json/);
});
