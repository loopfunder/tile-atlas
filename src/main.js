import { slotCard, showPigments } from './field-guide.js';
import { describeSwatches, paintRepeats, selectFragment } from './tile-view.js';
import { startWorld } from './world-controls.js';
import { slotStatus } from './world.js';
import { drawIsland } from './landscape.js';
import { countLine, readBoard } from './count.js';

const byId = id => document.getElementById(id);
function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

const themeButton = byId('theme');
const preference = matchMedia('(prefers-color-scheme: dark)');
function themeLabel() {
  const dark = (document.documentElement.dataset.theme ?? (preference.matches ? 'dark' : 'light')) === 'dark';
  themeButton.title = `Switch to ${dark ? 'light' : 'dark'} theme`;
  themeButton.setAttribute('aria-label', themeButton.title);
  return dark;
}
try {
  const saved = localStorage.getItem('tile-atlas-theme');
  if (['light', 'dark'].includes(saved)) document.documentElement.dataset.theme = saved;
} catch {}
themeLabel();
themeButton.hidden = false;
preference.addEventListener('change', themeLabel);
themeButton.onclick = () => {
  const theme = themeLabel() ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('tile-atlas-theme', theme); } catch {}
  themeLabel();
};

function tileEntry(tile) {
  const item = node('li', '');
  const link = node('a', 'tile-link');
  link.href = `#${tile.id}`;
  const image = node('img', 'swatch');
  image.src = 'thumbs/' + tile.id + '.svg';
  image.alt = '';
  image.width = image.height = 64;
  const label = node('div', 'entry-copy');
  label.append(node('span', 'eyebrow', `${tile.id} / ${tile.kind}`), node('strong', '', tile.title), node('small', '', `By ${tile.author} · ${tile.stats.size}×${tile.stats.size} px · ${tile.stats.colours} colours`));
  const arrow = node('span', 'entry-arrow', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(image, label, arrow);
  item.append(link);
  return item;
}

async function openAtlas() {
  const response = await fetch('./tiles/index.json', {signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error('Catalogue unavailable');
  const index = await response.json();
  let {palette} = index;
  let tiles = [], openItems = [], activity, selected, board = null, latest;
  const filter = byId('slot-tier');
  const mapGuide = byId('map-guide');
  const mapHint = 'Select terrain · + shows a slot';
  function describeMarker(event) {
    const focused = event.type === 'focusout' ? event.relatedTarget : document.activeElement;
    const hovered = event.type === 'pointerover' ? event.target : null;
    const marker = focused?.closest?.('[data-slot-marker]') ?? hovered?.closest('[data-slot-marker]');
    mapGuide.textContent = marker?.getAttribute('aria-label') || mapHint;
  }
  for (const type of ['pointerover','pointerleave','focusin','focusout'])
    byId('island').addEventListener(type,describeMarker);
  let cards = new Map();
  function drawSlots() {
    const visible = openItems.filter(item => filter.value === 'all' || item.detail.tier === filter.value);
    const next = new Map();
    for (const item of visible) {
      const id = item.item_id, status = slotStatus(activity,id);
      const key = JSON.stringify([item.detail,item.title,status]);
      const previous = cards.get(id);
      if (previous?.key === key) { next.set(id,previous); continue; }
      const card = slotCard(item,status);
      if (previous?.card.querySelector('details')?.open) card.querySelector('details').open = true;
      previous?.card.replaceWith(card);
      next.set(id,{key,card});
    }
    if ([...next.keys()].join() !== [...cards.keys()].join())
      byId('open-slots').replaceChildren(...[...next.values()].map(entry=>entry.card));
    cards = next;
    const open = visible.filter(item => !slotStatus(activity,item.item_id)).length;
    byId('slot-count').textContent = open + (open === 1 ? ' open slot' : ' open slots');
  }
  filter.addEventListener('change', drawSlots);
  function publish(index, state) {
    const focus = document.activeElement;
    const activeId = focus?.closest?.('[data-slot-marker],[data-tile],.slot-card,.tile-link');
    const selector = activeId?.dataset.slotMarker ? '[data-slot-marker="' + activeId.dataset.slotMarker + '"]'
      : activeId?.id ? '#' + activeId.id : activeId?.dataset.tile ? '[data-tile="' + activeId.dataset.tile + '"]'
      : activeId?.classList.contains('tile-link') ? '.tile-link[href="' + activeId.hash + '"]' : null;
    const inventory = tiles;
    activity = state;
    palette = index.palette;
    tiles = index.tiles.toSorted((a,b) => Number(b.tier === 'showcase') - Number(a.tier === 'showcase'));
    latest = [index, state];
    // A slot the board already marks merged is no longer open, even before the next deploy.
    openItems = (index.openItems || []).filter(item => !board?.done.has(item.item_id));
    drawSlots();
    drawIsland(byId('island'), tiles, palette, openItems.map(item => ({item,status:slotStatus(state,item.item_id)})));
    if (JSON.stringify(inventory) !== JSON.stringify(tiles) || !selected) {
      byId('catalog-grid').replaceChildren(...tiles.map(tileEntry));
      const next = tiles.find(tile => tile.id === selected?.id) ?? tiles[0];
      if (next) select(next,false);
      else selected = null;
    }
    byId('count-line').textContent = countLine(tiles, board);
    byId('kind-count').textContent = String(new Set(tiles.map(tile => tile.kind)).size).padStart(2,'0');
    for (const id of ['hero-facts','atlas-layout','palette','index-link']) byId(id).hidden = !tiles.length;
    byId('load-state').hidden = Boolean(tiles.length);
    if (!tiles.length) byId('load-state').textContent = 'Uncharted terrain. The first checked tile will start the island.';
    mapGuide.textContent = mapHint;
    byId('commissions').hidden = false;
    if (selector && focus !== document.activeElement) {
      const replacement = focus.isConnected ? focus : document.querySelector(selector);
      const child = focus.matches('.slot-link') ? '.slot-link' : focus.matches('summary') ? 'summary' : null;
      const target = child && replacement !== focus ? replacement?.querySelector(child) ?? replacement : replacement;
      target?.focus({preventScroll:true});
    }
  }
  for (const [index, { name, hex }] of Object.entries(palette)) {
    const chip = node('li', '');
    const colour = node('span', 'colour');
    colour.style.background = hex;
    chip.append(colour, node('code', '', index), node('span', '', name));
    byId('palette-list').append(chip);
  }
  byId('colour-count').textContent = Object.keys(palette).length;
  let repeat = 3;
  function paint() {
    const canvas = byId('preview');
    paintRepeats(canvas, selected.rows, palette, repeat);
    const shades = new Intl.ListFormat('en').format(describeSwatches(selected.rows, palette));
    canvas.setAttribute('aria-label', `${selected.title}, ${repeat} by ${repeat} repeat in ${shades}.`);
    for (const button of document.querySelectorAll('[data-repeat]')) button.setAttribute('aria-pressed', String(Number(button.dataset.repeat) === repeat));
  }
  for (const button of document.querySelectorAll('[data-repeat]')) button.onclick = () => {
    repeat = Number(button.dataset.repeat);
    paint();
    byId('tile-announcement').textContent = `Preview: ${repeat} by ${repeat}.`;
  };
  function select(tile, announce) {
    selected = tile;
    document.title = `${tile.title} · Tile Atlas`;
    const { size, colours, leftRight, topBottom } = tile.stats;
    for (const [id, value] of Object.entries({ 'tile-id': `No. ${tile.id.slice(1)}`, 'tile-kind': tile.kind, 'tile-title': tile.title, 'tile-author': `By ${tile.author}`, 'tile-size': `${size}×${size} px`, 'tile-colours': colours, 'tile-seams': `${leftRight} LR · ${topBottom} TB` })) byId(id).textContent = value;
    byId('tile-seams').title = `${leftRight} left/right, ${topBottom} top/bottom`;
    byId('tile-seams').setAttribute('aria-label', byId('tile-seams').title);
    showPigments(byId('pigments'), tile, palette);
    const quality = tile.quality;
    byId('surface-note').textContent = quality
      ? quality.patterns + ' distinct 2×2 patterns · ' + quality.corners + ' three-to-one pixel corners'
      : '';
    byId('tile-file').href = `./tiles/${tile.id}.json`;
    byId('manual-link').hidden = true;
    byId('copy').textContent = 'Copy link';
    for (const link of document.querySelectorAll('.tile-link')) {
      if (link.hash === `#${tile.id}`) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    paint();
    if (announce) byId('tile-announcement').textContent = `Showing ${tile.title} by ${tile.author}.`;
  }
  function reveal() {
    const panel = byId('tile-detail');
    const bounds = panel.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > innerHeight) panel.scrollIntoView({ block: 'start' });
    byId('tile-title').focus({ preventScroll: true });
  }
  byId('copy').onclick = async () => {
    const tile = selected;
    const url = new URL(location.href);
    url.hash = tile.id;
    try {
      await navigator.clipboard.writeText(url.href);
      if (tile !== selected) return;
      byId('copy').textContent = 'Copied';
      byId('tile-announcement').textContent = `Link copied for ${tile.title}.`;
    } catch {
      if (tile !== selected) return;
      const input = byId('manual-link');
      input.value = url.href;
      input.hidden = false;
      input.focus();
      input.select();
      byId('tile-announcement').textContent = 'Select and copy the tile address.';
    }
  };
  document.addEventListener('click', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const href = event.target.closest('a')?.getAttribute('href');
    if (href === location.hash && href === `#${selected?.id}`) reveal();
  });
  function follow(initial) {
    const slot = openItems.find(item => ['#slot-' + item.item_id,'#' + item.item_id].includes(location.hash));
    if (slot) {
      const card = 'slot-' + slot.item_id;
      if (!byId(card)) { filter.value = 'all'; drawSlots(); }
      byId(card)?.focus();
    } else if (tiles.length) selectFragment(tiles, location.hash, initial, select, reveal);
  }
  byId('island').addEventListener('click', event => {
    const marker = event.target.closest('[data-slot-marker]');
    if (marker && location.hash === '#slot-' + marker.dataset.slotMarker) follow(false);
  });
  publish(index, null);
  follow(true);
  fetch('https://loopfunder.com/api/desk?action=board&project=tile-atlas',
    {credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(8000)})
    .then(response => response.ok ? response.json() : null)
    .then(reply => { board = readBoard(reply); if (board) publish(...latest); })
    .catch(() => {});
  window.addEventListener('hashchange', () => follow(false));
  startWorld(index, publish);
}

openAtlas().catch(() => {
  byId('load-state').textContent = 'The terrain sheet could not load. Refresh the page to try again.';
  byId('load-state').hidden = false;
});
