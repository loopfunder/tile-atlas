import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import palette from '../src/palette.json' with {type:'json'};

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.events = {};
    this.textContent = '';
  }
  append(...kids) { this.children.push(...kids); }
  replaceChildren(...kids) { this.children = kids; }
  setAttribute(key,value) { this.attributes[key] = value; }
  removeAttribute(key) { delete this.attributes[key]; }
  addEventListener(type,fn) { this.events[type] = fn; }
  get hash() { return this.href; }
  getBoundingClientRect() { return {top: 4, bottom: 150}; }
  getContext() { return { fillRect() {} }; }
  toDataURL() { return 'data:image/png;base64,AA=='; }
  querySelector() { return null; }
  focus() {}
  *walk() { yield this; for (const child of this.children) yield* child.walk(); }
}

function fixture() {
  const tiers = ['starter','standard','showcase'];
  return {
    palette,
    tiles: tiers.map((tier,i) => ({id: 'p00' + (i + 1),tier,kind: 'grass',title: 'Meadow ' + i,author: 'artist' + i,
      rows: ['ab','bc'], stats: {size: 2, colours: 3, leftRight: 2,topBottom: 2},quality: { tones: 3,patterns: 4,corners: 2 }})),
    openItems: tiers.map((tier,i) => ({item_id: 'p00' + (i + 4),title: 'A study - Fern',
      detail: {tier,summary: 'Layer the tips of two fronds.',effort: {minutes: 4,model:'standard',why:'Align leaf tips.'},
        needs: ['A curled tip'],preview: 'thumbs/slot-p00' + (i + 4) + '.svg'}})),
  };
}

test('catalogue opens every credited repeat and renders all illustrated briefs, filters and desk links', async t => {
  const html = readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const ids = new Map([...html.matchAll(/id="([a-z-]+)"/g)].map(([,id]) => [id,new Element('section')]));
  const get = id => ids.get(id);
  get('slot-tier').value = 'all';
  const win = new Element('window');
  const doc = {
    hidden:true, documentElement: new Element('html'), getElementById: get, createElement: tag => new Element(tag),
    createElementNS: (_,tag) => new Element(tag), addEventListener() {},
    querySelectorAll: query => query === '.tile-link' ? [...get('catalog-grid').walk()].filter(el => el.tag === 'a') : [],
  };
  const index = process.env.TILE_ATLAS_DOM_INDEX
    ? JSON.parse(readFileSync(process.env.TILE_ATLAS_DOM_INDEX,'utf8')) : fixture();
  for (const [key,value] of Object.entries({document:doc,window:win,location: {hash:''},innerHeight:800,
    matchMedia: () => ({matches:false,addEventListener(){}}),fetch: async () => ({ok:true,json: async () => index})})) {
    const previous = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(() => previous ? Object.defineProperty(globalThis,key,previous) : delete globalThis[key]);
  }
  await import('../src/main.js');
  await new Promise(done => setImmediate(done));
  assert.equal(get('catalog-grid').children.length,index.tiles.length);
  const featured = index.tiles.find(tile => tile.tier === 'showcase') ?? index.tiles[0];
  if (featured) assert.equal(get('tile-title').textContent,featured.title);
  for (const [i,tile] of index.tiles.toSorted((a,b)=>Number(b.tier === 'showcase')-Number(a.tier === 'showcase')).entries()) {
    assert.equal(get('catalog-grid').children[i].children[0].children[0].src,'thumbs/' + tile.id + '.svg');
    location.hash = '#' + tile.id;
    win.events.hashchange();
    assert.equal(get('tile-title').textContent,tile.title);
    assert.equal(get('tile-author').textContent,'By ' + tile.author);
    assert.equal(get('tile-file').href,'./tiles/' + tile.id + '.json');
    assert.equal(get('preview').width,tile.rows.length * 3);
    assert.match(get('pigments').children[0].textContent,/% of the tile/);
    assert.equal(get('pigments').children[2].children[1].children.length,tile.stats.colours);
  }
  for (const tier of ['all','starter','standard','showcase']) {
    get('slot-tier').value = tier;
    get('slot-tier').events.change();
    const shown = index.openItems.filter(item => tier === 'all' || item.detail.tier === tier);
    const cards = get('open-slots').children;
    assert.equal(cards.length,shown.length);
    for (const [i,item] of shown.entries()) {
      const descendants = [...cards[i].walk()];
      assert.ok(descendants.some(el => el.tag === 'img' && el.src === item.detail.preview));
      assert.ok(descendants.some(el => el.textContent === item.detail.summary));
      assert.ok(descendants.some(el => el.textContent === item.detail.effort.minutes + ' min · ' + item.detail.effort.model + ' effort'));
      assert.ok(item.detail.needs.every(need => descendants.some(el => el.textContent === need)));
      assert.ok(descendants.some(el => el.textContent === 'Claim this spot' && el.href === 'https://loopfunder.com/help-build/tile-atlas?claim=' + item.item_id));
    }
  }
});
