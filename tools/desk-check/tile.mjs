#!/usr/bin/env node
// The checker runs from trusted base code and reads the contribution as data.
// node tools/desk-check/tile.mjs tiles/p004.json [--id p004] [--existing tiles] [--specs desk/items]
// node base/tools/desk-check/tile.mjs --gate scratch/gate.json --existing base/tiles --specs base/desk/items --out scratch
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import palette from '../../src/palette.json' with { type: 'json' };
import { decodeUtf8, finish, readBaseJson, readBoundedFile } from './lib/common.mjs';
import { collectReferences, describeReference, sha256 } from './lib/references.mjs';
import { makeArt, makeFoundingArt } from './make-art.mjs';
import { buildAllItems } from './make-items.mjs';
import { profile, distance, doubled } from './lib/texture.mjs';
import { parseStrictJson } from './lib/strict-json.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const MAX_BYTES = 4096;
export const LAST_SLOT = 33;
export const ID_RE = /^p(?:00[1-9]|0[12][0-9]|03[0-3])$/;
export const KINDS = Object.freeze(['grass', 'water', 'stone', 'sand', 'snow']);
const COLOURS = '0123456789abcdefghijklmnopqrstuv';
const FIELD_NAMES = ['id', 'title', 'kind', 'rows'];
const TITLE_RE = /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N} '’-]*[\p{L}\p{M}\p{N}])?$/u;

if (Object.keys(palette).join('') !== COLOURS ||
    new Set(Object.values(palette).map(({ hex }) => hex)).size !== COLOURS.length ||
    !Object.values(palette).every(({ hex, name }) => /^#[0-9a-f]{6}$/.test(hex) && typeof name === 'string' && name.length)) {
  throw new Error('invalid base palette: expected 32 distinct named colours indexed 0–9 and a–v');
}

const fail = (reason) => { throw new Error(reason); };
const validId = (id) => typeof id === 'string' && ID_RE.test(id);
const validSize = (size) => size === 16 || size === 32;
const isObject = (obj) => obj !== null && typeof obj === 'object' && !Array.isArray(obj);
const exactFields = (obj, keys) => isObject(obj) && Object.keys(obj).length === keys.length &&
  keys.every((key) => Object.hasOwn(obj, key));

const qualityMax = { tones: 32, patterns: 1024, corners: 1024, joined: 100, distance: 100 };
const measureName = { tones: 'substantial colours', patterns: 'distinct 2×2 patterns', corners: 'corner patches', joined: 'percent joined pixels' };

function validateSpec(spec, requireFloor = false) {
  if (requireFloor || spec?.quality !== undefined) {
    if (!exactFields(spec?.quality, Object.keys(qualityMax)) || Object.entries(qualityMax).some(([key, max]) =>
      !Number.isInteger(spec.quality[key]) || spec.quality[key] < 1 || spec.quality[key] > max)) {
      fail('item spec needs complete positive integer quality limits');
    }
  }
  if (!exactFields(spec, spec?.quality ? ['size', 'seam_tolerance', 'quality'] : ['size', 'seam_tolerance']) || !validSize(spec.size) ||
    !Number.isInteger(spec.seam_tolerance) || spec.seam_tolerance < 0 || spec.seam_tolerance > 2) {
    fail('item spec must contain size (16 or 32) and seam_tolerance (an integer from 0 to 2)');
  }
}

export const readTileBytes = (path) => readBoundedFile(path, MAX_BYTES);

export function decodeTile(bytes) {
  const { text, reason } = decodeUtf8(bytes);
  if (reason) fail(reason);
  return text;
}

function parseData(text, maxDepth) {
  if (typeof text !== 'string') fail('the file must be text');
  if (text.length > MAX_BYTES || Buffer.byteLength(text) > MAX_BYTES) {
    fail('too large to verify: keep the file at or below 4,096 bytes');
  }
  if (text[0] === '\ufeff') fail('file starts with a byte order mark');
  if (text.includes('\0')) fail('file contains a NUL character');
  try {
    return parseStrictJson(text, { maxDepth, maxLength: MAX_BYTES });
  } catch (error) {
    fail(`invalid JSON: ${error.message}`);
  }
}

export function loadSpec(dir, id) {
  if (!validId(id)) fail('invalid item id: use p001 through p033');
  const label = `desk/items/${id}.json`;
  try {
    const item = parseData(decodeTile(readTileBytes(join(dir, `${id}.json`))), 4);
    if (!isObject(item) || item.item_id !== id || item.slot_path !== `tiles/${id}.json`) {
      fail('item_id and slot_path must match the item file name');
    }
    validateSpec(item.spec, true);
    return item.spec;
  } catch (error) {
    if (error.code === 'ENOENT') fail(`no item spec found at ${label}`);
    fail(`${label}: ${error.message}`);
  }
}

function parseTile(text, id, size) {
  const tile = parseData(text, 2);
  if (!isObject(tile)) fail('the file must contain one JSON object');
  if (!exactFields(tile, FIELD_NAMES)) fail('use exactly these fields: id, title, kind, rows');
  if (tile.id !== id) fail(`id must be ${id}, matching the slot file name`);
  if (typeof tile.title !== 'string' || [...tile.title].length > 60 || !TITLE_RE.test(tile.title) ||
      /\p{Default_Ignorable_Code_Point}/u.test(tile.title)) {
    fail('title must be 1 to 60 characters of plain text using letters, marks, numbers, spaces, apostrophes or hyphens');
  }
  if (!KINDS.includes(tile.kind)) fail(`choose one kind: ${KINDS.join(', ')}`);
  if (!Array.isArray(tile.rows) || tile.rows.length !== size) {
    fail(`use exactly ${size} rows for this item`);
  }

  const counts = new Uint16Array(COLOURS.length);
  let leftRight = 0;
  let topBottom = 0;
  for (let y = 0; y < size; y++) {
    const row = tile.rows[y];
    if (typeof row !== 'string' || row.length !== size) fail(`row ${y + 1} must be a string of exactly ${size} indexes`);
    for (let x = 0; x < size; x++) {
      const index = COLOURS.indexOf(row[x]);
      if (index === -1 || !Object.hasOwn(palette, row[x])) {
        fail(`row ${y + 1}, column ${x + 1}: use a palette index 0–9 or a–v`);
      }
      counts[index]++;
    }
    leftRight += Number(row[0] !== row[size - 1]);
  }
  for (let x = 0; x < size; x++) topBottom += Number(tile.rows[0][x] !== tile.rows[size - 1][x]);
  const colours = counts.filter(Boolean).length;
  const dominant = Math.max(...counts);
  if (colours < 4) fail(`use at least four colours (found ${colours})`);
  if (dominant * 10 > size * size * 7) {
    fail(`reduce the most-used colour to at most 70% of the tile (found ${dominant} of ${size * size} pixels)`);
  }
  return { tile, stats: { size, colours, dominant, leftRight, topBottom } };
}

// Find the least cyclic row rotation using two candidates and a shared
// prefix. A mismatch rules out that candidate and all starts in its prefix.
function leastRowStart(rows) {
  const n = rows.length;
  let a = 0;
  let b = 1;
  let matched = 0;
  for (let comparisons = 0; comparisons < 4 * n; comparisons++) {
    if (a >= n || b >= n || matched === n) return Math.min(a, b);
    const left = rows[(a + matched) % n];
    const right = rows[(b + matched) % n];
    if (left === right) {
      matched++;
      continue;
    }
    if (left > right) {
      a += matched + 1;
      if (a <= b) a = b + 1;
    } else {
      b += matched + 1;
      if (b <= a) b = a + 1;
    }
    matched = 0;
  }
  fail('too large to verify: cyclic row comparison budget exceeded');
}

// Exact lexicographic minimum over D4 and toroidal translations. For every
// orientation and horizontal shift, minimize over vertical shifts. No hash.
export function canonicalKey(rows) {
  const n = rows.length;
  if (!validSize(n)) fail('too large to verify: unsupported tile dimensions');
  let best;
  for (const transpose of [false, true]) {
    for (const reverseY of [false, true]) {
      for (const reverseX of [false, true]) {
        const oriented = Array.from({ length: n }, (_, y) => {
          const py = reverseY ? n - 1 - y : y;
          return Array.from({ length: n }, (_, x) => {
            const px = reverseX ? n - 1 - x : x;
            return transpose ? rows[px][py] : rows[py][px];
          }).join('');
        });
        for (let dx = 0; dx < n; dx++) {
          const shifted = oriented.map((row) => row.slice(dx) + row.slice(0, dx));
          const start = leastRowStart(shifted);
          const key = shifted.slice(start).concat(shifted.slice(0, start)).join('');
          if (best === undefined || key < best) best = key;
        }
      }
    }
  }
  return `${n}:${best}`;
}

function judgePixels(text, id, spec) {
  const result = parseTile(text, id, spec.size);
  const { leftRight, topBottom } = result.stats;
  for (const [edge, count] of [['left and right', leftRight], ['top and bottom', topBottom]]) {
    if (count > spec.seam_tolerance) {
      fail(`match more pixels on the ${edge} edges: ${count} mismatches, at most ${spec.seam_tolerance} allowed`);
    }
  }
  return result;
}

// Preserve the key-to-id API used by the exact-copy oracle. Inventory maps
// additionally retain the trusted distance required by each installed piece.
class ReferenceTiles extends Map {
  minimumDistances = new Map();
}
const referencePath = id => validId(id) ? `tiles/${id}.json` : id;

export function loadExistingKeys(dir, { skipId, specs = join(ROOT, 'desk', 'items') } = {}) {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) fail('could not open the base folder of merged tiles');
  const existing = new ReferenceTiles();
  for (let slot = 1; slot <= LAST_SLOT; slot++) {
    const id = `p${String(slot).padStart(3, '0')}`;
    if (id === skipId) continue;
    let bytes;
    try {
      bytes = readTileBytes(join(dir, `${id}.json`));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      fail(`invalid merged file tiles/${id}.json: ${error.message}`);
    }
    try {
      const spec = loadSpec(specs, id);
      const { tile } = judgePixels(decodeTile(bytes), id, spec);
      existing.minimumDistances.set(id, spec.quality.distance);
      const key = canonicalKey(tile.rows);
      if (existing.has(key)) fail(`copy of tiles/${existing.get(key)}.json`);
      existing.set(key, id);
    } catch (error) {
      fail(`invalid merged file tiles/${id}.json: ${error.message}`);
    }
  }
  return existing;
}

// Only the publication path requests this readback. A reopened slot always
// uses its full trusted item, even when the candidate reproduces archive bytes.
export function archivedSpec(specs, id, text, spec) {
  const archive = parseData(decodeTile(readTileBytes(join(dirname(specs), 'legacy.json'))), 2);
  const digest = createHash('sha256').update(text).digest('hex');
  if (Object.hasOwn(archive, id) && archive[id] === digest) {
    return { size: spec.size, seam_tolerance: spec.seam_tolerance };
  }
  return spec;
}

// Peer profiles depend only on the canonical key; reuse them across checks in one run.
const peerProfiles = new Map();
function peerProfile(key) {
  let cached = peerProfiles.get(key);
  if (!cached) {
    const [size, pixels] = key.split(':');
    const peer = pixels.match(size === '16' ? /.{16}/g : /.{32}/g);
    cached = { peer, histogram: profile(peer).histogram, doubled: null };
    if (peerProfiles.size < 4096) peerProfiles.set(key, cached);
  }
  return cached;
}

function judgeQuality(rows, quality, existing) {
  const { measures, histogram } = profile(rows);
  for (const [key, value] of Object.entries(measures)) {
    if (value < quality[key]) fail(`${value} ${measureName[key]}, this slot needs at least ${quality[key]} (add ${quality[key] - value})`);
  }
  const enlarged = rows.length === 16 ? profile(doubled(rows)).histogram : null;
  for (const [key, id] of existing) {
    const cached = peerProfile(key);
    const { peer, histogram: peerHistogram } = cached;
    let score = distance(histogram, peerHistogram);
    if (rows.length !== peer.length) {
      if (!enlarged) cached.doubled ??= profile(doubled(peer)).histogram;
      const aligned = enlarged ? distance(enlarged, peerHistogram) : distance(histogram, cached.doubled);
      score = Math.min(score, aligned);
    }
    const minimum = Math.max(quality.distance, existing.minimumDistances?.get(id) ?? 0);
    if (score < minimum) {
      fail(`texture distance from ${referencePath(id)} is ${score.toFixed(2)}%, needs ${minimum}% (short by ${(minimum - score).toFixed(2)} points); change the shapes and spacing`);
    }
  }
  return measures;
}

export function checkTile(text, { expectedId, spec, existing = new Map() }) {
  try {
    if (!validId(expectedId)) fail('invalid item id: use p001 through p033');
    validateSpec(spec);
    const { tile, stats } = judgePixels(text, expectedId, spec);
    const copy = existing.get(canonicalKey(tile.rows));
    if (copy) fail(`this is a copy of ${referencePath(copy)} after turns, mirrors or wraparound shifts; draw an original tile`);
    const quality = spec.quality ? judgeQuality(tile.rows, spec.quality, existing) : profile(tile.rows).measures;
    return { ok: true, tile, stats, quality };
  } catch (error) {
    return { ok: false, reason: error.message };
  }
}

// ---- Published references: removed pieces and published studies -----------
// Git history of the checker's own repository (the trusted base in CI) holds
// every removed slot file and every version of the studies named by the
// `references` globs in desk/kit.json. Each text yields zero or more square
// grids; the current published generators add their outputs. A new submission
// faces them with the same exact-copy key and texture distance as accepted
// peers, at the target slot's own minimum.
export const REFERENCE_PIECE_LIMIT = 512;
const SLOT_RE = /^tiles\/(p[0-9]{3})\.json$/;
const isSlotPath = (path) => SLOT_RE.test(path) && validId(SLOT_RE.exec(path)[1]);
const isGrid = (rows) => Array.isArray(rows) && validSize(rows.length) &&
  rows.every((row) => typeof row === 'string' && row.length === rows.length && [...row].every((c) => COLOURS.includes(c)));

// Every square grid inside a parsed study: a `rows` list, a bare list of row
// strings, or many of them in a table. Anything else yields nothing.
export function gridsIn(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== 'object') return [];
  if (isGrid(value)) return [value];
  return (Array.isArray(value) ? value : Object.values(value)).flatMap((child) => gridsIn(child, depth + 1));
}

async function generatorOutputs(root) {
  const outputs = [];
  for (const item of buildAllItems().slice(0, 3)) {
    for (const size of [16, 32]) {
      const sized = { ...item, spec: { ...item.spec, size } };
      outputs.push([makeFoundingArt(sized).rows, `tools/desk-check/make-art.mjs#founding-${item.item_id}-${size}`]);
      outputs.push([makeArt(sized).rows, `tools/desk-check/make-art.mjs#${item.item_id}-${size}`]);
    }
  }
  const fixtures = join(root, 'test', 'tile-fixtures.mjs');
  if (existsSync(fixtures)) {
    const { sample } = await import(pathToFileURL(fixtures).href);
    for (const size of [16, 32]) outputs.push([sample('p004', size).rows, `test/tile-fixtures.mjs#sample-${size}`]);
  }
  return outputs;
}

async function collectPublished(root, requireHistory) {
  const kit = join(root, 'desk', 'kit.json');
  if (!existsSync(kit) && requireHistory) fail('the trusted checkout has no desk/kit.json to name its published studies');
  const globs = existsSync(kit) ? readBaseJson(kit).references ?? [] : [];
  const { history, references, accepted } = collectReferences({
    root, catalog: 'tiles', isSlot: isSlotPath, globs, requireHistory,
  });
  const pieces = new Map(); // canonical key -> provenance label
  const drawings = new Map(); // canonical key -> rows as published
  const counts = { removed: 0, study: 0, generator: 0, texts: references.length, unparsed: 0, duplicates: 0 };
  const add = (rows, label, kind) => {
    const key = canonicalKey(rows);
    if (pieces.has(key)) {
      counts.duplicates++;
      return;
    }
    if (pieces.size >= REFERENCE_PIECE_LIMIT) fail('too many published references to verify');
    pieces.set(key, label);
    drawings.set(key, rows);
    counts[kind]++;
  };
  for (const reference of references) {
    let grids = [];
    try {
      grids = gridsIn(JSON.parse(reference.text));
    } catch {}
    if (!grids.length) counts.unparsed++;
    for (const [n, rows] of grids.entries()) {
      add(rows, describeReference(grids.length > 1 ? { ...reference, path: `${reference.path}#${n + 1}` } : reference), reference.kind);
    }
  }
  for (const [rows, path] of await generatorOutputs(root)) add(rows, `published study ${path} (current generator output)`, 'generator');
  return { history, accepted, pieces, drawings, counts };
}

const publishedCache = new Map();
export function loadPublishedReferences({ root = ROOT, requireHistory = false } = {}) {
  const key = `${requireHistory}:${root}`;
  if (!publishedCache.has(key)) {
    const pending = collectPublished(root, requireHistory);
    pending.catch(() => publishedCache.delete(key));
    publishedCache.set(key, pending);
  }
  return publishedCache.get(key);
}

export const HISTORY_SKIPPED_NOTE = 'NOTE: no full Git history here, so the removed-piece and published-study check was skipped; CI runs it.';

export function checkAgainstBase({ text, itemId, existing, specs, skipId, publication = false, published }) {
  let spec = loadSpec(specs, itemId);
  if (publication) spec = archivedSpec(specs, itemId, text, spec);
  const references = loadExistingKeys(existing, { skipId, specs });
  // Keep printed examples reserved even if their original atlas slot reopens.
  const exempt = new Set();
  for (const id of ['p001', 'p002', 'p003']) {
    const own = (publication || skipId === itemId) && id === itemId;
    const item = { item_id: id, spec: { size: id === 'p001' ? 16 : 32 } };
    const drawings = [[makeArt(item), `docs/seeds/${id}.json`]];
    if (id === 'p001') drawings.push([makeFoundingArt(item), 'docs/FORMAT.md']);
    for (const [drawing, path] of drawings) {
      const key = canonicalKey(drawing.rows);
      if (own) exempt.add(key);
      else if (!references.has(key)) references.set(key, path);
    }
  }
  // A readback of accepted bytes is never compared with the published corpus,
  // and publication (the registry) never consults it.
  if (published && !publication && !published.accepted.has(sha256(Buffer.from(text, 'utf8')))) {
    for (const [key, label] of published.pieces) {
      if (!exempt.has(key) && !references.has(key)) references.set(key, label);
    }
  }
  const result = checkTile(text, { expectedId: itemId, spec, existing: references });
  if (!result.ok) fail(result.reason);
  return result;
}

export function statsSummary(id, { size, colours, dominant, leftRight, topBottom }) {
  return `${id} (${size} x ${size}, ${colours} colours, dominant ${dominant}/${size * size}, seams L/R ${leftRight}, T/B ${topBottom})`;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries(['gate', 'out', 'id', 'existing', 'specs'].map((name) => [name, { type: 'string' }])),
  });
  const out = values.out ? resolve(values.out) : null;
  let itemId;
  try {
    let file;
    let metadata;
    let skipId;
    if (values.gate) {
      if (!out || positionals.length || values.id) fail('use --gate and --out without a positional file or --id');
      metadata = parseData(decodeTile(readTileBytes(values.gate)), 4);
      itemId = metadata?.item_id;
      if (!validId(itemId) || metadata.path !== `tiles/${itemId}.json`) fail('gate.json needs a valid matching item id and slot path');
      if (metadata.kind === 'remove') {
        // The gate verified desk identity and the deletion. No contribution is read.
        return finish(out, { stage: 'tile', kind: 'remove', accepted: true, item_id: itemId,
          summary: `removal of tiles/${itemId}.json by the desk` });
      }
      if (metadata.kind !== 'add') fail('gate.json has an unknown kind');
      if (metadata.file !== 'submission.json') fail('gate.json must name the fixed submission.json file');
      if (!values.existing || !values.specs) fail('CI needs --existing and --specs from the base checkout');
      file = join(dirname(values.gate), 'submission.json');
    } else {
      if (positionals.length !== 1) {
        console.log('usage: node tools/desk-check/tile.mjs <tile.json> [--id p004] [--existing tiles] [--specs desk/items]');
        return 2;
      }
      [file] = positionals;
      itemId = values.id ?? basename(file, '.json');
      if (!validId(itemId) || basename(file) !== itemId + '.json') fail('the file name must be the slot ID followed by .json');
    }

    const existing = resolve(values.existing ?? join(ROOT, 'tiles'));
    if (!metadata && validId(itemId) && resolve(file) === join(existing, `${itemId}.json`)) skipId = itemId;
    const bytes = readTileBytes(file);
    if (metadata && (metadata.bytes !== bytes.length || metadata.sha256 !== createHash('sha256').update(bytes).digest('hex'))) {
      fail('submission.json does not match the size and digest recorded by the gate');
    }
    // CI (--gate) runs from the trusted base checkout and fails closed without its full history.
    const published = await loadPublishedReferences({ requireHistory: Boolean(metadata) });
    if (!published.history) console.log(HISTORY_SKIPPED_NOTE);
    const { stats } = checkAgainstBase({ text: decodeTile(bytes), itemId, existing, skipId, published,
      specs: resolve(values.specs ?? join(ROOT, 'desk', 'items')) });
    return finish(out, { stage: 'tile', accepted: true, item_id: itemId, summary: statsSummary(itemId, stats) });
  } catch (error) {
    return finish(out, { stage: 'tile', accepted: false, reason: error.code === 'ENOENT' ? 'the gate or tile file was not found' : error.message });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
