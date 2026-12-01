#!/usr/bin/env node
import { credit, addedCredit } from './history.mjs';
import { loadProject } from '../desk-check/lib/common.mjs';
// Builds tiles/index.json from the tile files and the git history. The file
// is never committed: .github/workflows/main.yml builds it when the site is
// deployed, and you build it locally to preview.
//   node tools/registry/build-tiles-index.mjs           write tiles/index.json
//   --local writes a preview without reading history. --check verifies the current index.
//
// Author: the GitHub handle of whoever added the file, taken from the commit
// that added it (git log --diff-filter=A). A tile can be removed by the desk
// and added again later, so the credit comes from the most recent addition:
// the file as it exists now. With squash merges made through the GitHub API
// that commit's author is the pull request author; the handle is read from the
// noreply e-mail when present, otherwise the author name is used if it looks
// like a handle.
//
// A builder without a GitHub account: the desk's GitHub App opens the pull
// request and squash-merges it with the message "Builder: ~name". Only when
// the adding commit was authored by that App (its noreply e-mail) and its
// message has that exact line is the author "~name". The same line in anyone
// else's commit is ignored.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeThumbs } from '../make-thumbs.mjs';
import { archivedSpec, canonicalKey, checkTile, decodeTile, ID_RE, loadSpec, readTileBytes } from '../desk-check/tile.mjs';
import palette from '../../src/palette.json' with { type: 'json' };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export { handleFrom, parseLog } from './history.mjs';
export function authorFrom(record) {
  return credit(record, loadProject(join(ROOT, 'desk/project.json')).desk_bot_id);
}

// Check the final inventory too: independently checked pull requests may share an older base.
export function buildTilesIndex(entries, items = []) {
  const tiles = [];
  const skipped = [];
  const existing = new Map();
  for (const entry of [...entries].sort((a, b) => a.file.localeCompare(b.file))) {
    const id = entry.file.replace(/\.json$/, '');
    const result = entry.error ? { reason: entry.error } : checkTile(entry.text, { expectedId: id, spec: entry.spec, existing });
    if (!result.ok) {
      skipped.push({ file: entry.file, reason: result.reason });
      continue;
    }
    existing.set(canonicalKey(result.tile.rows), id);
    tiles.push({ ...result.tile, author: authorFrom(entry) ?? (Number(id.slice(1)) <= 3 ? 'Loopfunder' : 'unknown'), stats: result.stats, quality: result.quality, tier: items.find(item => item.item_id === id)?.detail.tier });
  }
  const filled = new Set(tiles.map(tile => tile.id));
  const openItems = items.filter(item => !filled.has(item.item_id));
  return { index: { openItems, version: 1, generated_by: 'tools/registry/build-tiles-index.mjs', palette, tiles }, skipped };
}

export function serialize(index) {
  return `${JSON.stringify(index, null, 2)}\n`;
}

export function addedBy(file, cwd = ROOT) {
  return addedCredit("tiles/" + file, cwd);
}

export function main() {
  const dir = join(ROOT, 'tiles');
  const local = process.argv.includes('--local');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') && ID_RE.test(f.slice(0, -5)));
  const specs = join(ROOT, 'desk', 'items');
  const items = readdirSync(specs).sort().map(file => JSON.parse(readFileSync(join(specs, file), 'utf8')));
  const entries = files.map((file) => {
    try {
      const text = decodeTile(readTileBytes(join(dir, file)));
      const id = file.slice(0, -5);
      return {
        file, text, spec: archivedSpec(specs, id, text, loadSpec(specs, id)),
        ...(local ? {} : addedBy(file)),
      };
    } catch (error) {
      return { file, error: error.message };
    }
  });
  const { index, skipped } = buildTilesIndex(entries, items);
  for (const s of skipped) console.log(`skipped ${s.file}: ${s.reason}`);
  if (skipped.length) {
    process.exitCode = 1;
    return;
  }
  const next = serialize(index);
  const target = join(dir, 'index.json');
  let prev = '';
  try {
    prev = readFileSync(target, 'utf8');
  } catch {}
  if (process.argv.includes('--check')) {
    if (prev !== next) {
      console.log('tiles/index.json is out of date');
      process.exit(1);
    }
    return;
  }
  makeThumbs(index, items, join(ROOT, 'thumbs'));
  if (prev !== next) writeFileSync(target, next);
  console.log(`tiles/index.json: ${index.tiles.length} tiles${prev === next ? ' (unchanged)' : ''}`);
}
