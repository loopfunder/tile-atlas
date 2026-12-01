// Render the verified inventory in the registry step, or redraw the current checkout directly.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import palette from '../src/palette.json' with { type: 'json' };

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Horizontal runs share their palette path. Even a 32-colour noise field fits below 20 kB.
function pixelPaths(rows, colours) {
  const paths = new Map();
  for (const [y,row] of rows.entries()) {
    for (let x = 0; x < row.length;) {
      const ink = row[x];
      let end = x + 1;
      while (row[end] === ink) end++;
      const run = 'M' + x + ' ' + y + 'h' + (end - x) + 'v1H' + x + 'z';
      paths.set(ink, (paths.get(ink) ?? '') + run);
      x = end;
    }
  }
  return [...paths].map(([ink,path]) => '<path fill="' + colours[ink].hex + '" d="' + path + '"/>').join('');
}

function portrait(tile, colours) {
  const size = tile.rows.length;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges"><title>' + escape(tile.title) + '</title>' + pixelPaths(tile.rows, colours) + '</svg>\n';
}

// Each brief gets a small composition study. Coordinates are in a 32 × 17 field.
// The line, oval and stamp primitives clip to the frame like a cropped textile.
const fern = ['    d','   bd',' b c ',' bac ','  cb ',' bbc ',' ba  ',' 9   '];
const clover = [' dc d','bccbc',' bcba','  cb ','  a  '];
const rosette = ['  ed  ',' eddeb','dcbbcd',' edbc ','  cc  '];
const pebble = ['  65 ',' 6544','4333 '];
const chip = ['   65',' 5554','44432','321  '];
const crozier = [' ddc',' c d','  cd','  b ','  b '];
const clod = [' 76 ','7655',' 55 '];
const bloom = [' vv ','vuvu',' ut ',' b  '];
const grounds = ['aba','hii','334','qrr','667','abb','ijj','334','rrs','jkk'];

function studyRows(number) {
  const subject = (number - 4) % 10;
  const ground = grounds[subject];
  const grid = Array.from({length: 17}, (_,y) => Array.from({length: 32}, (_,x) =>
    ground[(x + 3 * y + Math.floor(x / 6)) % 23 < 2 ? 0 : 1]));
  function dot(x,y,ink) {
    if (x >= 0 && x < 32 && y >= 0 && y < 17) grid[y][x] = ink;
  }
  function line(ink, ...points) {
    for (let i = 2; i < points.length; i += 2) {
      const [x,y,u,v] = points.slice(i - 2,i + 2);
      const steps = Math.max(Math.abs(u - x), Math.abs(v - y), 1);
      for (let step = 0; step <= steps; step++)
        dot(Math.round(x + (u - x) * step / steps), Math.round(y + (v - y) * step / steps), ink);
    }
  }
  function oval(ink,cx,cy,rx,ry) {
    for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++)
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) dot(x,y,ink);
  }
  function stamp(art,x,y,flip = false) {
    const width = Math.max(...art.map(row => row.length));
    art.forEach((row,dy) => [...row].forEach((ink,dx) => {
      if (ink !== ' ') dot(x + (flip ? width - dx - 1 : dx),y + dy,ink);
    }));
  }
  function ridge(shine, shadow, ...points) {
    line(shadow,...points.map((v,i) => i % 2 ? v + 1 : v));
    line(shine,...points);
  }
  function scar(...points) { ridge('6','1',...points); }
  function wave(...points) { ridge('l','j',...points); }
  function dune(...points) { ridge('s','p',...points); }
  switch (number) {
    case 4: // One bent fern over a gap, two low fronds.
      oval('9',15,12,7,2); stamp(fern,3,8); stamp(fern,23,7,true);
      line('b',11,15,13,6,17,3,20,4); stamp(crozier,16,2); break;
    case 5: // A deep pocket with two glints.
      oval('h',15,10,14,7); oval('g',17,10,9,4);
      wave(2,7,6,4,11,4); wave(20,5,25,6,29,8); break;
    case 6: // Offset flake edges and a single bright chip.
      oval('2',14,9,13,7); oval('4',13,7,12,4);
      scar(1,8,13,7,22,4); scar(8,14,17,10,27,9); stamp(chip,22,2); break;
    case 7: // Low windward crest fading into grains.
      oval('q',19,10,10,4); dune(-1,11,9,5,18,6,22,8);
      line('s',24,9,26,9); dot(28,10,'s'); dot(30,11,'q'); break;
    case 8: // Bank curling behind a level hollow.
      oval('5',16,9,12,5); oval('7',18,10,9,3);
      ridge('7','6',0,8,5,5,12,3,20,3,26,6,30,7); break;
    case 9: // Clover overlaps at the edge of worn soil.
      oval('9',15,10,8,4); oval('a',15,10,6,2);
      stamp(clover,3,5); stamp(clover,6,7,true); stamp(clover,20,9); stamp(clover,24,3); break;
    case 10: // Small arcs breaking across stones of two sizes.
      oval('4',10,11,4,2); stamp(pebble,21,5);
      wave(1,9,6,8,11,8,14,9); wave(15,4,20,3,24,4);
      line('k',9,11,13,12,17,12); break;
    case 11: // Lichen colonies on a slab with a bare central strip.
      oval('2',15,9,15,7); oval('4',15,8,14,6);
      scar(2,9,5,5,12,4); stamp(rosette,5,5); stamp(rosette,19,8);
      stamp([' ed','cdc'],23,5); break;
    case 12: // Sandbar with damp grit in a crescent.
      oval('q',18,9,14,6); oval('s',16,8,13,5);
      line('p',4,10,8,13,15,14,20,13); dot(9,11,'p'); dot(17,13,'4'); dot(24,11,'5'); break;
    case 13: // Blue bank on the outside of a hooked fracture.
      ridge('l','h',-1,4,8,7,16,6,22,11,20,14,16,14);
      line('j',8,9,16,8,21,12); break;
    case 14: // Two spreading fans over a flattened older frond.
      oval('9',16,11,9,3); ridge('b','a',3,13,14,11,23,12);
      for (const x of [4,7,10,19,22,25]) stamp(fern,x,x % 2 ? 5 : 2,x > 15);
      break;
    case 15: // A deep shelf tapering into two arms.
      oval('h',3,8,15,7); oval('g',1,8,11,5);
      line('h',12,9,19,7,28,1); line('h',12,9,22,11,32,15);
      wave(3,6,8,4,14,4); wave(13,12,19,10,24,10); break;
    case 16: // Long diagonal splinters over loose chips.
      for (const x of [1,8,21,26]) stamp(chip,x,10 - x % 4);
      scar(-1,13,8,10,19,4); scar(8,16,18,10,27,7); scar(15,7,24,4,32,0); break;
    case 17: // Two intersecting ridges shade a saddle of fine ripples.
      oval('q',16,10,11,5); dune(-1,3,9,5,16,9,25,13,32,12);
      dune(-1,15,10,12,18,8,25,3,32,2);
      for (const x of [12,15,18]) line('r',x,11,x+2,10); break;
    case 18: // Scalloped cornice folding onto a broad apron.
      oval('7',17,13,18,4); ridge('7','5',-1,5,5,7,9,5,14,8,19,5,25,7,32,5);
      stamp(clod,6,9); stamp(clod,21,12); stamp(['76','55'],26,9); break;
    case 19: // Cropped track runs between clover clusters.
      for (const x of [-3,3,9,17,21,27]) stamp(clover,x,x % 2 ? 0 : 11,x > 16);
      for (const dy of [-1,0,1]) line('a',-1,8+dy,8,9+dy,18,6+dy,32,8+dy);
      stamp(clover,6,11); stamp(clover,24,2); break;
    case 20: // Pebble shoal breaks the middle of the ripple.
      for (const [x,y] of [[0,13],[7,10],[12,8],[18,6],[25,3]]) stamp(pebble,x,y);
      wave(-1,6,6,4,13,4); wave(14,13,17,11,23,10); line('k',23,8,27,9,31,9); break;
    case 21: // Main rosette over the fissure, with small colonies downwind.
      scar(-1,14,10,9,15,10,22,5,32,4); oval('b',12,8,6,4);
      stamp(rosette,7,5); stamp(rosette,11,6,true);
      stamp(['ec','bc'],22,8); stamp([' c','db'],26,5); break;
    case 22: // Sand tongue divides around sheltered wet gravel.
      oval('q',16,9,12,5); oval('p',18,9,6,3); stamp(pebble,15,6);
      dune(0,8,9,8,16,4,24,4,31,6); dune(8,9,15,13,23,14,32,11);
      dot(25,9,'s'); dot(27,10,'s'); break;
    case 23: // A milky trapped bubble below two crossing cracks.
      oval('j',17,8,7,5); oval('6',17,7,4,3); line('7',14,6,17,5);
      ridge('k','h',0,3,9,7,20,8,32,14); ridge('6','g',6,17,12,10,20,6,25,1); break;
    case 24: // Shadow leaves and a mature fan among unfurling croziers.
      for (const x of [-2,5,13,24,30]) stamp(fern,x,10,x % 2 === 0);
      for (const [x,y] of [[5,4],[8,2],[11,0],[14,1],[17,3]]) stamp(fern,x,y,x > 10);
      stamp(crozier,1,5); stamp(crozier,21,6,true); stamp(crozier,27,1); break;
    case 25: // Underwater channel winding past a reef under a broken reflection.
      for (const shift of [-2,-1,0,1,2]) line('g',-1,6+shift,7,10+shift,16,11+shift,23,6+shift,32,6+shift);
      for (const [x,y] of [[5,2],[10,4],[15,1],[19,2]]) oval('k',x,y,4,2);
      wave(0,9,5,7,10,8); wave(14,8,17,6,22,6); line('l',25,6,29,4); break;
    case 26: // A connected ledge with smaller stepped shelves.
      oval('2',10,11,18,5); scar(-1,6,4,6,7,4,13,4,17,7,26,7,32,6);
      scar(-1,11,7,11,10,9,15,9); scar(13,14,20,14,23,11,32,11);
      ridge('4','1',12,0,10,5,14,9,12,16); stamp(chip,25,1); break;
    case 27: // Branching slipface with a second crest in its lee.
      oval('q',17,12,15,4); dune(-1,10,7,9,16,5,26,3,32,4);
      dune(7,9,17,10,23,14,32,15); dune(-1,16,8,13,14,13);
      line('s',19,7,23,6); dot(25,5,'s'); break;
    case 28: // Branching melt runnel between unequal banks.
      oval('7',9,5,9,5); oval('7',26,12,7,3);
      ridge('5','h',-1,9,7,8,13,11,21,9,32,9); ridge('6','j',8,-1,9,5,13,11);
      ridge('7','5',16,2,20,4,26,4); stamp(clod,20,12); break;
    case 29: // Open flower heads and buds line the trampled strip.
      for (const x of [0,5,13,19,26]) stamp(clover,x,4 + x % 3,x > 12);
      stamp(bloom,3,2); stamp(bloom,16,4); stamp([' v','ut',' b'],9,3); stamp(bloom,26,2);
      ridge('a','9',-1,12,7,13,18,11,25,10,32,12); break;
    case 30: // Ripple trains converge over the submerged shelf.
      oval('j',16,9,10,5); oval('4',15,9,6,3); line('k',10,8,15,7,21,8);
      for (const d of [0,3,6]) wave(-1,2+d,6,4+d,12,4+d,17,7+d);
      wave(1,16,9,13,15,12); wave(18,10,24,8,31,8); wave(22,13,28,11,33,11); break;
    case 31: // Lichen spreads across overlapping rocks with satellite colonies.
      oval('2',8,6,12,7); oval('4',7,4,11,5); oval('2',23,11,14,7); oval('3',23,9,12,5);
      scar(-1,12,7,9,12,8,18,4,24,3,32,2);
      for (const [x,y] of [[1,3],[5,3],[15,8],[19,7],[22,10]]) stamp(rosette,x,y,x > 10);
      stamp(['ec','cb'],28,7); dot(30,10,'e'); break;
    case 32: // Three nested tide marks fold around stranded stones.
      for (const d of [0,3,6]) ridge('s','q',-1,4+d,5,2+d,13,2+d,21,5+d,27,5+d,32,4+d);
      for (const [x,y] of [[8,7],[12,8],[16,8],[20,9]]) stamp(pebble,x,y);
      dot(26,10,'p'); dot(28,12,'5'); break;
    case 33: // Bubbles cross under overlapping ice plates and a corner fissure.
      oval('6',14,10,4,2); oval('l',21,6,3,2); oval('6',25,3,2,1);
      ridge('k','j',-1,8,8,9,13,6,23,5,32,7);
      ridge('6','g',0,0,6,4,12,5,17,10,24,10,30,14,32,17);
      line('h',17,10,14,14,15,17); break;
  }
  return grid.map(row => row.join(''));
}
function sketch(item, colours) {
  const number = Number(item.item_id.slice(1));
  const rows = studyRows(number <= 3 ? number + 5 : number);
  const caption = item.item_id.toUpperCase() + '  /  ' + item.detail.tier;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 110" shape-rendering="crispEdges"><title>' + escape(item.title) + ' · ' + escape(caption) + '</title>' +
    '<rect width="160" height="110" fill="#22372f"/><g transform="scale(5)" opacity=".8">' + pixelPaths(rows,colours) + '</g>' +
    '<path d="M0 84h160" stroke="#b8c3a2"/><text x="8" y="102" fill="#f5eedc" font-family="monospace" font-size="12">' + escape(caption) + '</text></svg>\n';
}

export function makeThumbs(index, items, dir) {
  mkdirSync(dir, { recursive: true });
  const expected = new Set();
  function save(name, svg) {
    if (Buffer.byteLength(svg) >= 20000) throw new Error('Thumbnail exceeds 20 kB: ' + name);
    expected.add(name);
    writeFileSync(join(dir,name), svg);
  }
  const tiles = new Map(index.tiles.map(tile => [tile.id,tile]));
  for (const item of items) {
    const id = item.item_id;
    const tile = tiles.get(id);
    const svg = tile ? portrait(tile,index.palette) : sketch(item,index.palette);
    if (tile || item.detail.preview === 'thumbs/' + id + '.svg') save(id + '.svg',svg);
    if (!tile || item.detail.preview === 'thumbs/slot-' + id + '.svg') save('slot-' + id + '.svg',svg);
  }
  for (const name of readdirSync(dir)) {
    if (/^(slot-)?p\d{3}\.svg$/.test(name) && !expected.has(name)) rmSync(join(dir,name));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const readFolder = name => readdirSync(join(root,name)).filter(file => /^p\d{3}\.json$/.test(file)).sort()
    .map(file => JSON.parse(readFileSync(join(root,name,file),'utf8')));
  makeThumbs({ tiles: readFolder('tiles'), palette },readFolder('desk/items'),join(root,'thumbs'));
}
