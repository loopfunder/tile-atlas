#!/usr/bin/env node
// Recreate the three seed items and thirty contributor work items.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ITEM_DIR = new URL('../../desk/items/', import.meta.url);
const TIERS = [
  { name: 'starter', label: 'A warm-up', points: 1, size: 16, seam: 2,
    quality: { tones: 5, patterns: 88, corners: 36, distance: 3, joined: 75 },
    effort: { minutes: 8, model: 'light', why: 'Place a few small pixel clusters, shade their edges and check the 16-pixel repeat.' } },
  { name: 'standard', label: 'A detailed tile', points: 3, size: 32, seam: 1,
    quality: { tones: 5, patterns: 105, corners: 65, distance: 4, joined: 76 },
    effort: { minutes: 18, model: 'standard', why: 'Compose several scales of detail across 32 rows and adjust the joins in a repeated view.' } },
  { name: 'showcase', label: 'An exact repeat', points: 6, size: 32, seam: 0,
    quality: { tones: 5, patterns: 125, corners: 90, distance: 5, joined: 82 },
    effort: { minutes: 32, model: 'heavy', why: 'Plan interlocking silhouettes across both seams, model the light and iterate on texture and repeat.' } },
];
const PROMPTS = ['Fern meadow', 'A quiet lagoon', 'Weathered slate', 'Windblown dunes', 'A snowfield',
  'Clover pasture', 'Rippled shallows', 'Lichen-covered stone', 'Pale river sand', 'Blue ice'];

// Each study describes a composition, leaving the choice of palette and terrain to the contributor.
const STUDIES = [
  'Set little clover heads at staggered heights in a field of short grass. Their dark roots and small bright leaves give the first meadow a readable scale.',
  'Build a reach of glassy water from long wave crests and short, broken glints. Quieter water between the bands lets a visitor trace the current across the repeat.',
  'Fit broad basalt faces together and cut a stepped shadow into each joint. Narrow slivers of light pick out the height of each slab in the stone district.',
  'Bend a young fern across a gap between two shorter fronds. Leave enough ground visible to read the curled tips when this meadow covers a hillside.',
  'Draw a pool with one dark pocket and two curved glints along its lip. The still centre gives the coast a pause between busier wave tiles.',
  'Split a slate flake into offset plates and put a thin pale chip along one edge. Their different widths give the path a broken tread.',
  'Sweep low dune crests past a patch of wind-shadow and break one crest into grains. Across a sand flat the interrupted line shows the direction of the wind.',
  'Curve a low snowbank around a shallow hollow and shade its lee side. A few level stretches of white help the small hollow read from across the map.',
  'Group clover leaves around a low worn patch, with one leaf overlapping its neighbour. The exposed ground breaks up the grazing meadow in repeat.',
  'Lay short ripple arcs over pebbles of two sizes. Let the water cut across their outlines so the shore reads as shallow.',
  'Set islands of lichen onto a single chipped slab, leaving a band of bare rock between colonies. The broken margins distinguish this outcrop from plain flagstone.',
  'Draw a pale sand bar with a crescent of damp grit and a few scattered grains. Repeating the bar should leave a visible path for the receding river.',
  'Cut a hooked fracture into blue ice and tint one bank of the crack. The repeat should carry the eye across a frozen surface without turning it into paving.',
  'Layer two fern fans over an older, flattened frond and leave a notch of soil between them. The dark notch keeps the meadow legible at island scale.',
  'Draw a deep lagoon shelf that narrows into two shallow arms. Let strips of reflected light cross the shelf so the atlas shows depth as well as shore.',
  'Stack long slate splinters across a bed of smaller chips. Align light along their raised lips to give the mountain path a travelling diagonal.',
  'Let two dune ridges meet at an angle with a darker saddle between their peaks. Shorter ripples on the saddle show how the wind splits around it.',
  'Build a drift with a scalloped overhang, a flattened apron and a few compressed snow clods. The apron should continue into the next tile like a walkable shelf.',
  'Tuck round clover clusters into a winding track of cropped grass. Open the track through opposite margins so the repeat can carry a herd across the field.',
  'Trace a shoal of pebbles through a shallow channel and interrupt one ripple where it meets a stone. The displaced wave reveals the streambed from above.',
  'Grow a broad lichen rosette over a fissure, with smaller colonies breaking off to one side. Preserve a strip of shadow so the boulder still reads beneath it.',
  'Split a sand tongue around wet gravel and let the fine grains gather on its sheltered side. When tiled, the split marks a fork in the pale riverbed.',
  'Layer a milky trapped bubble beneath two crossing blue fractures. Change the width and brightness of the cracks to show which sheet of ice lies on top.',
  'Interweave a mature fern fan, newly unfurling croziers and low shadow leaves across the meadow seam. Use gaps under the tallest leaves to reveal the ground through the canopy.',
  'Bring a dark underwater channel past a pale reef, then sweep a broken reflection across both. The winding channel should hold together across all nine tiles of the lagoon preview.',
  'Run a fractured slate ledge through smaller shelves with exposed seams and stepped highlights. In repeat, the linked shelves should form a pass through the mountain.',
  'Carry a branching slipface through the border and crest it with thinning ribbons of pale sand. Let a second, lower ridge emerge from its lee to give the desert depth.',
  'Carve a branching melt runnel through crusted snow, banked by drifts of unequal height. Thread the darkest trough across a join so the winter map has a continuous drainage line.',
  'Draw a flowering clover bank with open heads, tight buds and a trampled strip at its base. Reconnect the strip across both edges to wind a trail through the pasture.',
  'Build braided shallows around a submerged shelf, with separate ripple trains for each current. Bring the trains together over the shelf so the coast shows where the channels meet.',
  'Spread crustose lichen over two overlapping stones and fray its edge into small satellite patches. Let a shaded joint cut through the repeat to keep both rock faces readable.',
  'Cut nested tide lines into pale sand around a stranded drift of pebbles. Lead the innermost line out through a seam so the river bench unfolds across the atlas.',
  'Stack translucent ice plates around a deep fissure, with pale bubbles passing underneath its rim. Continue the fissure through a corner to tie the frozen district together.',
];

function itemFor(index) {
  const seed = index < 3;
  const tier = TIERS[seed ? index : Math.floor((index - 3) / 10)];
  const { name, size, seam, points, quality, effort } = tier;
  const id = 'p' + String(index + 1).padStart(3, '0');
  const slotPath = `tiles/${id}.json`;
  const summary = STUDIES[index];
  const minimumPixels = Math.ceil(size * size / 100);
  const needs = [
    `Draw ${size}×${size} pixels. Allow at most ${seam} mismatches on each pair of opposite edges.`,
    `Use ${quality.tones} or more palette colours on at least ${minimumPixels} pixels each. Keep each colour at or below 70%.`,
    `Make at least ${quality.patterns} different 2×2 pixel patterns, counting across the wrap.`,
    `Shape at least ${quality.corners} corners where a 2×2 block has three pixels alike and one different.`,
    `Give at least ${quality.joined}% of pixels a same-colour neighbour above, below, left or right.`,
    `Keep at least ${quality.distance}% texture distance from every accepted tile.`,
  ];
  const rules = needs.join(' ');
  return {
    item_id: id,
    title: tier.label + ' - ' + PROMPTS[seed ? index : (index - 3) % 10],
    brief: `${summary} This ${name} study suggests a motif. You may choose another terrain from docs/FORMAT.md.\n\n${rules}\n\nRead docs/QUALITY.md. Run node tools/desk-check/local.mjs ${slotPath}. Open a pull request titled ${id} adding only ${slotPath}.`,
    acceptance: `One new UTF-8 JSON file at ${slotPath}, up to 4,096 bytes. Follow docs/FORMAT.md. The ${name} check must print ACCEPTED. ${rules}`,
    slot_path: slotPath,
    check_kind: 'auto',
    points,
    depends_on: [],
    spec: { size, seam_tolerance: seam, quality: { ...quality } },
    detail: { summary, tier: name, effort: { ...effort }, preview: `thumbs/${seed ? '' : 'slot-'}${id}.svg`, needs },
  };
}

export function buildAllItems() {
  return STUDIES.map((_, index) => itemFor(index));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(ITEM_DIR, { recursive: true });
  const items = buildAllItems();
  for (const item of items) writeFileSync(new URL(`${item.item_id}.json`, ITEM_DIR), JSON.stringify(item, null, 2) + '\n');
  console.log(`Wrote ${items.length} item files in desk/items/.`);
}
