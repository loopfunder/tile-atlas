#!/usr/bin/env node
// Rebuild the three published seed drawings. Contributor slots have no public answer files.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAllItems } from './make-items.mjs';

const THEMES = [
  { kind: 'grass', title: 'Clover Fell', colours: '9abcde' },
  { kind: 'water', title: 'Glasswater Reach', colours: 'ghijkl' },
  { kind: 'stone', title: 'Basalt Steps', colours: '123456' },
];

const wave = [0, 1, 1, 2, 2, 2, 1, 1, 0, 0, -1, -1, -2, -2, -1, -1];
const tuft = [
  '..1..',
  '.123.',
  '12323',
  '.243.',
  '.32..',
  '..3..',
];

function meadow(x, y, period) {
  let tone = (x * 11 + y * 7 + x * y * 3) % 17 === 0 ? 2 : 1;
  const centres = [[3, 4], [11, 4], [6, 10], [12, 12], [1, 14]];
  for (const [i, [cx, cy]] of centres.entries()) {
    const u = (x - cx + period * 4 + 2) % period;
    const v = (y - cy + period * 4 + 3) % period;
    const pixel = tuft[v]?.[i % 2 ? 4 - u : u];
    if (pixel && pixel !== '.') tone = pixel === '1' ? 0 : Number(pixel);
    if (u === 2 && v === 3 && i % 3 === 0) tone = 5;
  }
  return tone;
}

function ripples(x, y, period) {
  const elevation = (y + period + wave[x % wave.length]) % period;
  const band = period < 20 ? 5 : 8;
  const phase = elevation % band;
  const accent = (x + elevation * 3) % 5;
  if (phase === 0) return accent < 2 ? 5 : 4;
  if (phase === 1) return 3;
  if (phase === band - 1) return accent < 3 ? 3 : 2;
  if (phase === band - 2) return 0;
  return accent === 0 ? 1 : 2;
}

function rock(x, y, period) {
  const centres = [[2, 3], [10, 1], [12, 9], [2, 12], [7, 6], [7, 13]];
  let closest = Infinity;
  let second = Infinity;
  let face = 0;
  let light = false;
  for (const [i, [cx, cy]] of centres.entries()) {
    const scale = period > 20 ? 2 : 1;
    const dx = (x - cx * scale + period * 4 + (period >> 1)) % period - (period >> 1);
    const dy = (y - cy * scale + period * 4 + (period >> 1)) % period - (period >> 1);
    const distance = dx * dx + dy * dy;
    if (distance < closest) {
      second = closest;
      closest = distance;
      face = 2 + i % 3;
      light = dx + dy < 0;
    } else if (distance < second) second = distance;
  }
  if (second - closest <= (period > 20 ? 11 : 4)) return light ? 1 : 0;
  return light && second - closest < period / 2 ? Math.min(face + 1, 5) : face;
}

export function makeFoundingArt({ item_id: id, spec: { size } }) {
  if (!['p001', 'p002', 'p003'].includes(id)) throw new Error('only the three published seed tiles can be regenerated');
  const theme = Number(id.slice(1)) - 1;
  const { kind, title, colours } = THEMES[theme];
  const period = size - 1;
  const pixel = [meadow, ripples, rock][theme];
  const rows = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) =>
    colours[pixel(x % period, y % period, period)]).join(''));
  return { id, title, kind, rows };
}

// Fifteen unique rows. A winding run of soil passes the clover leaves and
// pale flower heads, with the last pixel and row closing the repeat.
const cloverPath = [
  'aacddbabqqp9aaa',
  'abbdbbaabqqpaaa',
  'abcbbbbabqqpaaa',
  '99abbbc99bqqp99',
  '9a99cccbb9qqpaa',
  'abbaacdbb9pqqpa',
  'bcedacc99abpqqb',
  'bcddbbbaaa9pqqb',
  'abcbb99aabbpqqa',
  'aa99aaabccbpqqa',
  'aaabbbbcddbpqqa',
  'aabcccbbcbbqqpa',
  'aabdecb99bpqqaa',
  'abbddbb99pqqbba',
  'aabdbbabqqp9baa',
];

export function makeArt(item) {
  const founding = makeFoundingArt(item);
  if (item.item_id !== 'p001') return founding;
  const rows = cloverPath.map(row => row + row[0]);
  return { ...founding, title: 'Clover Bridleway', rows: [...rows, rows[0]] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const item of buildAllItems().slice(0, 3)) {
    const tile = makeArt(item);
    const dir = new URL('../../docs/seeds/', import.meta.url);
    mkdirSync(dir, { recursive: true });
    writeFileSync(new URL(`${tile.id}.json`, dir), JSON.stringify(tile, null, 2) + '\n');
  }
  console.log('Wrote three teaching seeds to docs/seeds/.');
}
