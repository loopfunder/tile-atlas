import { paintRepeats } from './tile-view.js';

const survey = ['..sssg.', '.ssgggg', 'ssggwgg', 'gggwwwg', 'ggwwggg', '.wwggg.', '..wgg..'];
const terrain = { s: 'stone', g: 'grass', w: 'water' };

export function buildIsland(tiles) {
  if (!tiles.length) return [];
  const cells = [];
  const used = new Set();
  for (const [row, strip] of survey.entries()) {
    for (const [column, symbol] of [...strip].entries()) {
      if (symbol === '.') continue;
      const options = tiles.filter(tile => tile.kind === terrain[symbol]);
      const pool = options.length ? options : tiles;
      const tile = pool.find(item => !used.has(item)) ?? pool[cells.length % pool.length];
      cells.push({ row, column, tile });
      used.add(tile);
    }
  }
  const missing = tiles.filter(tile => !used.has(tile));
  used.clear();
  for (const cell of cells) {
    if (used.has(cell.tile) && missing.length) cell.tile = missing.shift();
    used.add(cell.tile);
  }
  return cells.sort((first, second) => first.row + first.column - second.row - second.column);
}

const svgNS = 'http://www.w3.org/2000/svg';
function shape(tag, attributes) {
  const element = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

export function drawIsland(container, tiles, palette, slots = []) {
  const svg = shape('svg', { viewBox: '-222 -20 444 232', 'aria-label': 'Isometric landscape made of the tiles in the field index', role: 'group' });
  const defs = shape('defs', {});
  svg.append(defs);
  for (const tile of tiles) {
    const canvas = document.createElement('canvas');
    paintRepeats(canvas, tile.rows, palette, 1);
    defs.append(shape('image', { id: `art-${tile.id}`, width: 32, height: 32, href: canvas.toDataURL() }));
  }
  const seen = new Set();
  const markers = [];
  // Repeated terrain remains underneath the field markers. Keep one inspector link per tile.
  const cells = buildIsland(tiles.length ? tiles : [{id:'',kind:'grass'}]);
  for (const { row, column, tile } of cells) {
    const height = tile.kind === 'stone' ? 20 : tile.kind === 'water' ? 4 : 12;
    const x = (column-row)*32, y = (row+column)*15-height;
    if ((!tile.id || seen.has(tile.id)) && markers.length < slots.length) {
      const {item, status} = slots[markers.length];
      const label = item.title.split(' - ').at(-1) + ' · ' + (status || 'Open slot');
      const marker = shape('a', {href:'#slot-' + item.item_id, tabindex:0, 'data-slot-marker':item.item_id,
        'aria-label':label, 'data-x':x, 'data-y':y+15, transform:`translate(${x} ${y+15})`,
        class:'map-marker ' + (status.startsWith('Claimed') ? 'claimed' : status ? 'checking' : 'open')});
      const caption = shape('title', {});
      caption.textContent = label;
      const glyph = shape('path', {d:status.startsWith('Claimed') ? 'M-3 5V-5l7 2-7 3' : status ? 'M-4 0l3 3 5-6' : 'M-4 0h8M0-4v8'});
      marker.append(caption,shape('path',{d:'M-30 0l30-14 30 14-30 14z',class:'slot-outline'}),shape('circle',{r:12,class:'marker-hit'}),shape('circle',{r:6}),glyph);
      markers.push(marker);
    }
    if (!tile.id) continue;
    const patch = shape('a', { href: `#${tile.id}`, tabindex: seen.has(tile.id) ? -1 : 0,
      'aria-label':tile.title, 'data-tile':tile.id, 'data-x':x, 'data-y':y+15, transform: `translate(${x} ${y})` });
    seen.add(tile.id);
    const title = shape('title', {});
    title.textContent = tile.title;
    const depth = height + 9;
    patch.append(title, shape('path', { d: `M-32 15l32 15v${depth}l-32 -15z`, fill: tile.kind === 'water' ? '#306560' : '#877457' }), shape('path', { d: `M0 30l32 -15v${depth}l-32 15z`, fill: tile.kind === 'water' ? '#214e51' : '#625b4d' }), shape('use', { href: `#art-${tile.id}`, transform: 'matrix(1 .46875 -1 .46875 0 0)' }), shape('path', { class: 'rim', d: 'M0 0l32 15-32 15-32-15z', fill: 'none' }));
    svg.append(patch);
  }
  svg.append(...markers);
  container.replaceChildren(svg);
}
