import { describeSwatches, paintRepeats, selectFragment } from './tile-view.js';
import { drawIsland } from './landscape.js';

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

function tileEntry(tile, palette) {
  const item = node('li', '');
  const link = node('a', 'tile-link');
  link.href = `#${tile.id}`;
  const canvas = node('canvas', 'swatch');
  canvas.setAttribute('aria-hidden', 'true');
  paintRepeats(canvas, tile.rows, palette, 1);
  const label = node('div', 'entry-copy');
  label.append(node('span', 'eyebrow', `${tile.id} / ${tile.kind}`), node('strong', '', tile.title), node('small', '', `By ${tile.author} · ${tile.stats.size}×${tile.stats.size} px · ${tile.stats.colours} colours`));
  const arrow = node('span', 'entry-arrow', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(canvas, label, arrow);
  item.append(link);
  return item;
}

async function openAtlas() {
  const response = await fetch('./tiles/index.json');
  if (!response.ok) throw new Error('Catalogue unavailable');
  const { tiles, palette } = await response.json();
  if (!tiles.length) {
    byId('load-state').textContent = 'Uncharted terrain. The first checked tile will start the island.';
    byId('map-guide').textContent = 'Survey awaiting its first tile';
    return;
  }
  drawIsland(byId('island'), tiles, palette);
  for (const tile of tiles) byId('catalog-grid').append(tileEntry(tile, palette));
  for (const [index, { name, hex }] of Object.entries(palette)) {
    const chip = node('li', '');
    const colour = node('span', 'colour');
    colour.style.background = hex;
    chip.append(colour, node('code', '', index), node('span', '', name));
    byId('palette-list').append(chip);
  }
  byId('tile-count').textContent = String(tiles.length).padStart(2, '0');
  byId('kind-count').textContent = String(new Set(tiles.map(tile => tile.kind)).size).padStart(2, '0');
  byId('colour-count').textContent = Object.keys(palette).length;
  byId('map-guide').textContent = 'Select a patch to inspect ↗';
  for (const id of ['hero-facts', 'atlas-layout', 'palette', 'index-link']) byId(id).hidden = false;
  byId('load-state').hidden = true;

  let selected;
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
    if (href === location.hash && href === `#${selected.id}`) reveal();
  });
  const follow = initial => selectFragment(tiles, location.hash, initial, select, reveal);
  follow(true);
  window.addEventListener('hashchange', () => follow(false));
}

openAtlas().catch(() => {
  byId('load-state').textContent = 'The terrain sheet could not load. Refresh the page to try again.';
  byId('load-state').hidden = false;
});
