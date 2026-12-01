#!/usr/bin/env node
// Recreate the three seed items and thirty contributor work items.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ITEM_DIR = new URL('../../desk/items/', import.meta.url);
const TIERS = [
  { title: 'A warm-up', points: 10, spec: { size: 16, seam_tolerance: 2 } },
  { title: 'A detailed tile', points: 20, spec: { size: 32, seam_tolerance: 1 } },
  { title: 'An exact repeat', points: 30, spec: { size: 32, seam_tolerance: 0 } },
];
const PROMPTS = ['Fern meadow', 'A quiet lagoon', 'Weathered slate', 'Windblown dunes', 'A snowfield',
  'Clover pasture', 'Rippled shallows', 'Lichen-covered stone', 'Pale river sand', 'Blue ice'];

function itemFor(n, tier, prompt) {
  const { title, points, spec } = TIERS[tier];
  const id = 'p' + String(n).padStart(3, '0');
  const slotPath = `tiles/${id}.json`;
  const seam = spec.seam_tolerance === 0
    ? 'Both pairs of opposite edges must match exactly.'
    : `Each pair of opposite edges may have at most ${spec.seam_tolerance} mismatched pixels.`;
  const cmd = `node tools/desk-check/local.mjs ${slotPath}`;
  return {
    item_id: id,
    title: `${title} - ${prompt}`,
    brief: [
      `Draw one original ${spec.size}×${spec.size} pixel-art terrain tile for ${id}. Try ${prompt.toLowerCase()} or choose another terrain from docs/FORMAT.md.`,
      'Use the fixed palette, with at least four colours and at most 70% of any one colour. ' + seam,
      'Match the opposite border pixels first. Lay in broad colour clusters and a few small accents, then inspect it repeated three by three.',
      `Run ${cmd}. Open a pull request titled ${id} that only adds ${slotPath}.`,
    ].join('\n\n'),
    acceptance: `One new UTF-8 JSON file at ${slotPath}, up to 4,096 bytes. Match docs/FORMAT.md and the ${spec.size}×${spec.size} item spec. ${seam} Use at least four colours, cap each at 70%, and supply original pixel art. The local check must print ACCEPTED.`,
    slot_path: slotPath,
    check_kind: 'auto',
    points,
    depends_on: [],
    spec: { ...spec },
  };
}

export function buildAllItems() {
  return Array.from({ length: 33 }, (_, i) => {
    const tier = i < 3 ? i : Math.floor((i - 3) / 10);
    const prompt = i < 3 ? PROMPTS[i] : PROMPTS[(i - 3) % 10];
    return itemFor(i + 1, tier, prompt);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(ITEM_DIR, { recursive: true });
  const items = buildAllItems();
  for (const item of items) writeFileSync(new URL(`${item.item_id}.json`, ITEM_DIR), JSON.stringify(item, null, 2) + '\n');
  console.log(`Wrote ${items.length} item files in desk/items/.`);
}
