const deskUrl = 'https://loopfunder.com/help-build/tile-atlas';

function element(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function slotCard(item, status = '') {
  const { detail } = item;
  const card = element('li', 'slot-card');
  card.id = 'slot-' + item.item_id;
  card.tabIndex = -1;
  const img = element('img','study');
  img.src = detail.preview;
  img.alt = '';
  img.loading = 'lazy';
  const copy = element('div','slot-copy');
  const title = item.title.split(' - ').at(-1);
  copy.append(element('p','eyebrow',item.item_id + ' / ' + detail.tier),
    element('h3','',title), element('p','effort',detail.effort.minutes + ' min · ' + detail.effort.model + ' effort'));
  const notes = element('details','slot-needs');
  notes.append(element('summary','','Drawing requirements'));
  const needs = element('ul','');
  for (const need of detail.needs) needs.append(element('li','',need));
  notes.append(needs,element('p','quiet',detail.effort.why));
  card.append(img,copy,element('p','slot-summary',detail.summary),notes);
  if (status) {
    card.append(element('p','slot-status',status));
  } else {
    const link = element('a','slot-link','Claim this spot');
    link.href = deskUrl + '?claim=' + encodeURIComponent(item.item_id);
    link.setAttribute('aria-label','Claim this spot · ' + title);
    card.append(element('p','slot-how','Reserve this tile, then give its drawing brief to your agent.'),link);
  }
  return card;
}

export function showPigments(container, tile, palette) {
  const counts = new Map();
  for (const row of tile.rows) {
    for (const index of row) counts.set(index, (counts.get(index) ?? 0) + 1);
  }
  const sorted = [...counts].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const total = tile.rows.length ** 2;
  const strip = element('div','pigment-strip');
  strip.setAttribute('aria-hidden','true');
  const list = element('ul','pigment-list');
  for (const [index,count] of sorted) {
    const { name, hex } = palette[index];
    const segment = element('span','');
    segment.style.flexGrow = count;
    segment.style.background = hex;
    strip.append(segment);
    const li = element('li','');
    const chip = element('span','colour');
    chip.style.background = hex;
    li.append(chip,element('span','',name),element('span','amount', count + ' px'));
    list.append(li);
  }
  const [common, n] = sorted[0];
  const [accent, m] = sorted.at(-1);
  const observation = Math.round(n / total * 100) + '% of the tile is ' + palette[common].name.toLowerCase() +
    '. Look for the ' + m + ' ' + palette[accent].name.toLowerCase() + (m === 1 ? ' pixel' : ' pixels') + ' in the repeat.';
  const note = element('p','field-note',observation);
  const legend = element('details','paint-key');
  legend.append(element('summary','','Pigments by coverage'),list);
  container.replaceChildren(note,strip,legend);
}
