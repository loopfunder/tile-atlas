import { describeSwatches, paintRepeats, selectFragment } from './tile-view.js';

const byId = (id) => document.getElementById(id);

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function tileLink(tile, palette, map) {
  const link = node('a', map ? 'map-tile' : 'catalog-tile');
  link.href = '#' + tile.id;
  const canvas = node('canvas', 'tile-art');
  canvas.setAttribute('aria-hidden', 'true');
  paintRepeats(canvas, tile.rows, palette, map ? 3 : 1);

  const copy = node('div', 'tile-copy');
  copy.append(node('span', 'terrain-kind', tile.kind), node('strong', '', tile.title));
  if (!map) {
    const { size, colours } = tile.stats;
    copy.append(node('span', 'tile-caption', `By ${tile.author}`),
      node('span', 'tile-caption', `${size} × ${size} px · ${colours} colours`));
  }
  link.append(canvas, copy);
  return link;
}

function revealPreview() {
  const panel = byId('tile-detail');
  const bounds = panel.getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
    panel.scrollIntoView({ block: 'start' });
    byId('tile-title').focus({ preventScroll: true });
  }
}

function showSelection(tile, palette, announce) {
  const { size, colours, leftRight, topBottom } = tile.stats;
  byId('tile-kind').textContent = tile.kind;
  byId('tile-title').textContent = tile.title;
  byId('tile-author').textContent = `By ${tile.author}`;
  byId('tile-size').textContent = `${size}×${size} px`;
  byId('tile-colours').textContent = colours;
  byId('tile-seams').textContent = `${leftRight} / ${topBottom}`;
  byId('tile-seams').setAttribute('aria-label', `${leftRight} left to right mismatches, ${topBottom} top to bottom mismatches`);
  byId('tile-file').href = `./tiles/${tile.id}.json`;

  const preview = byId('preview');
  const colourDescription = new Intl.ListFormat('en').format(describeSwatches(tile.rows, palette));
  preview.setAttribute('aria-label', `${tile.title}, a ${tile.kind} terrain tile in ${colourDescription}, repeated three across and three down.`);
  paintRepeats(preview, tile.rows, palette, 3);
  if (announce) byId('tile-announcement').textContent = `Showing ${tile.title} by ${tile.author}.`;
}

async function openAtlas() {
  const response = await fetch('./tiles/index.json');
  if (!response.ok) throw new Error('index unavailable');
  const { tiles, palette } = await response.json();
  if (!tiles.length) {
    byId('load-state').textContent = 'The atlas is waiting for its first tile.';
    return;
  }

  const links = new Map();
  function onTileClick(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const hash = event.currentTarget.hash;
    if (hash === window.location.hash) revealPreview();
  }
  for (const tile of tiles) {
    const map = tileLink(tile, palette, true);
    const catalog = tileLink(tile, palette, false);
    const item = node('li');
    item.append(catalog);
    byId('map-grid').append(map);
    byId('catalog-grid').append(item);
    links.set(tile.id, [map, catalog]);
    for (const link of [map, catalog]) link.addEventListener('click', onTileClick);
  }

  for (const [index, { name, hex }] of Object.entries(palette)) {
    const swatch = node('li', 'palette-swatch');
    const block = node('span');
    block.style.backgroundColor = hex;
    block.setAttribute('aria-hidden', 'true');
    swatch.append(block, node('code', '', index), node('span', '', name));
    byId('palette-list').append(swatch);
  }

  const select = (tile, announce) => {
    for (const [id, tileLinks] of links) {
      for (const link of tileLinks) {
        if (tile.id === id) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    }
    showSelection(tile, palette, announce);
  };

  byId('tile-count').textContent = `${tiles.length} terrain ${tiles.length === 1 ? 'tile' : 'tiles'}`;
  byId('tile-count').hidden = false;
  byId('atlas-layout').hidden = false;
  byId('catalog').hidden = false;
  byId('load-state').hidden = true;
  const followHash = initial => selectFragment(tiles, window.location.hash, initial, select, revealPreview);
  followHash(true);
  window.addEventListener('hashchange', () => followHash(false));
}

openAtlas().catch(() => {
  byId('atlas-layout').hidden = true;
  byId('catalog').hidden = true;
  byId('tile-count').hidden = true;
  byId('load-state').hidden = false;
  byId('load-state').textContent = 'The atlas could not load. Refresh to try again.';
});
