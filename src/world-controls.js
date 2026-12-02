import { buildReplay, frame, publishedTiles, slotStatus, updateActivity, watch } from './world.js';
import { visitors } from './visitors.js';

const el = id => document.getElementById(id);
const desk = 'https://loopfunder.com/api/desk?project=tile-atlas&action=';
async function json(url, signal) {
  const timeout = AbortSignal.timeout(8000);
  const res = await fetch(url,{credentials:'omit',cache:'no-cache',signal:signal ? AbortSignal.any([signal,timeout]) : timeout});
  if (!res.ok) throw Error('Sheet unavailable');
  return res.json();
}
function relative(at) {
  const age = Math.max(0,Date.now()-Date.parse(at));
  if (!Number.isFinite(age)) return '';
  if (age < 60000) return ' · just now';
  if (age >= 86400000 && age < 172800000) return ' · 1 day ago';
  const [unit,length] = age < 3600000 ? ['min',60000] : age < 86400000 ? ['hr',3600000] : ['days',86400000];
  return ' · ' + Math.floor(age/length) + ' ' + unit + ' ago';
}

export function startWorld(initial, publish) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const island = el('island'), strip = el('happening');
  const peers = visitors(island,el('visitors'),el('visitor-count'),reduced);
  let index = {...initial,openItems:initial.openItems ?? []}, state, online = false, replay = false, timeline, steps = [], timer, playing = false;
  let modeVersion = 0;
  let linesKey, worldKey, revision = JSON.stringify(initial);
  const known = () => [...index.tiles.map(t=>t.id), ...index.openItems.map(i=>i.item_id)];
  const withdrawn = new Map();
  const built = () => publishedTiles(index.tiles,state,withdrawn);
  function describe() {
    const lines = [];
    for (const item of index.openItems) {
      const id = item.item_id, status = slotStatus(state,id);
      if (status) lines.push(item.title.split(' - ').at(-1) + ' · ' + status + relative(state.live.get(id)?.at ?? state.accepted.get(id)?.at));
    }
    for (const tile of index.tiles) if (withdrawn.has(tile.id) && state?.accepted.has(tile.id))
      lines.push(tile.title + ' · Waiting for the published tile');
    const arrivals = built().filter(t=>state?.accepted.has(t.id))
      .sort((a,b)=>Date.parse(state.accepted.get(b.id).at)-Date.parse(state.accepted.get(a.id).at)).slice(0,3);
    for (const tile of arrivals) {
      const arrival = state.accepted.get(tile.id);
      lines.push(tile.title + ' · placed by ' + (arrival.handle || tile.author) + relative(arrival.at));
    }
    if (!lines.length) lines.push(online ? 'No tiles in progress.' : 'Showing the published atlas.');
    const key = JSON.stringify(lines);
    if (key === linesKey) return;
    linesKey = key;
    strip.replaceChildren(...lines.map(text=>{const li=document.createElement('li'); li.textContent=text; return li;}));
  }
  function render(changed=false) {
    const key = JSON.stringify([index.openItems.map(i=>slotStatus(state,i.item_id)),built().map(t=>t.id)]);
    if (changed || key !== worldKey) {
      publish({...index,tiles:built()},state);
      worldKey = key;
      peers.draw();
    }
    describe();
  }
  async function refresh(signal) {
    const next = await json('./tiles/index.json',signal);
    if (signal.aborted) return;
    if (!Array.isArray(next?.tiles) || !Array.isArray(next.openItems) || !next.palette) throw Error('Invalid sheet');
    const nextRevision = JSON.stringify(next);
    if (nextRevision === revision) { render(); return; }
    const previous = new Set(index.tiles.map(t=>t.id));
    index = next;
    revision = nextRevision;
    const currentIds = new Set(next.tiles.map(t=>t.id));
    for (const id of previous) if (!currentIds.has(id)) state.accepted.delete(id);
    for (const tile of built()) if (!previous.has(tile.id) && !state.accepted.has(tile.id))
      state.accepted.set(tile.id,{at:new Date().toISOString(),handle:tile.author});
    render(true);
    for (const patch of island.querySelectorAll('[data-tile]')) {
      if (!previous.has(patch.dataset.tile)) {
        patch.classList.add('arrived');
        setTimeout(()=>patch.classList.remove('arrived'),1600);
      }
    }
  }
  const poll = watch(async signal => {
    const since = state?.cursor ? '&since=' + encodeURIComponent(state.cursor) : '';
    const page = await json(desk+'activity'+since,signal);
    if (signal.aborted) return;
    state = updateActivity(state,page,known());
    online = true;
    render();
    await refresh(signal);
  }, async signal => {
    online = false;
    if (!state) state = updateActivity(null,{cursor:'',events:[],live:[]},known());
    state.live.clear();
    render();
    await refresh(signal);
  });
  function stop() {
    clearTimeout(timer);
    playing = false;
    el('play').textContent = 'Play';
  }
  function drawFrame() {
    const count = Number(el('scrub').value), end = count === steps.length;
    const installations = frame(steps,count);
    const active = end ? new Set(built().map(t=>t.id)) : new Set(installations.keys());
    const historical = new Set(end ? [] : [...installations.values()].filter(step=>step.archived).map(step=>step.id));
    for (const patch of island.querySelectorAll('[data-tile]')) {
      patch.style.display = active.has(patch.dataset.tile) ? '' : 'none';
      patch.classList.toggle('former-tile', historical.has(patch.dataset.tile));
    }
    // Archived pixels are absent from the registry. Show their position as an outline.
    for (const marker of island.querySelectorAll('[data-slot-marker]')) {
      marker.style.display = end || historical.has(marker.dataset.slotMarker) ? '' : 'none';
      marker.classList.toggle('archived', historical.has(marker.dataset.slotMarker));
    }
    const last = steps[count-1];
    const date = last?.at != null ? new Date(last.at).toLocaleDateString('en',{dateStyle:'medium',timeZone:'UTC'}) : '';
    const when = last && !date ? 'Published tile · date unavailable' : date;
    const name = last && (index.tiles.find(t=>t.id===last.id)?.title ??
      index.openItems.find(i=>i.item_id===last.id)?.title.split(' - ').at(-1) ?? last.id);
    const change = last && name + (last.removed ? ' removed' : ' placed');
    const archiveNote = last?.archived ? 'Earlier tile shown in outline' : '';
    el('replay-status').textContent = [when, active.size + (active.size===1?' tile':' tiles'),change,archiveNote].filter(Boolean).join(' · ');
    el('scrub').setAttribute('aria-valuetext',el('replay-status').textContent);
  }
  function advance() {
    const scrub = el('scrub');
    timer = setTimeout(()=>{
      scrub.value = Number(scrub.value)+1;
      drawFrame();
      if (Number(scrub.value) >= steps.length) stop(); else advance();
    },Math.min(250,40000/steps.length)/Number(el('speed').value));
  }
  function play() {
    if (!steps.length) return;
    if (Number(el('scrub').value) === steps.length) el('scrub').value = 0;
    drawFrame();
    playing = true;
    el('play').textContent = 'Pause';
    advance();
  }
  function visibility() {
    const live = !replay && !document.hidden;
    poll(live);
    peers.setVisible(live);
    if (document.hidden) stop();
  }
  async function mode(next,focus=false) {
    const version = ++modeVersion;
    replay = next;
    stop();
    el('replay-panel').hidden = !next;
    el('replay-link').hidden = next;
    el('visitors').hidden = next;
    strip.hidden = next;
    el('now-title').textContent = next ? 'Atlas replay' : 'Happening now';
    visibility();
    if (next) {
      island.inert = true;
      steps = [];
      el('replay-panel').dataset.ready = 'false';
      el('scrub').value = el('scrub').max = 0;
      for (const id of ['scrub','play','speed']) el(id).disabled = true;
      for (const patch of island.querySelectorAll('[data-tile],[data-slot-marker]')) patch.style.display = 'none';
      el('map-guide').textContent = 'Terrain through time';
      el('replay-status').textContent = 'Opening the atlas history…';
      timeline ??= json(desk+'timeline').then(data => data?.project === 'tile-atlas' && Array.isArray(data.items) ? data.items : []).catch(()=>[]);
      const history = await timeline;
      if (version !== modeVersion) return;
      steps = buildReplay(built().map(t=>t.id),history,known());
      el('replay-panel').dataset.ready = 'true';
      for (const id of ['scrub','play','speed']) el(id).disabled = !steps.length;
      el('scrub').max = steps.length;
      el('scrub').value = 0;
      drawFrame();
      if (focus) el(steps.length ? 'play' : 'back-live').focus({preventScroll:true});
      if (!reduced.matches && !document.hidden) play();
    } else {
      island.inert = false;
      // Restore the exact live SVG, including every repeated patch and slot marker.
      render(true);
      if (focus) el('replay-link').focus({preventScroll:true});
    }
  }
  function navigate(next) {
    const url = new URL(location.href);
    if (next) url.searchParams.set('replay','1'); else url.searchParams.delete('replay');
    history.pushState(null,'',url);
    void mode(next,true);
  }
  el('replay-link').onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); navigate(true);
  };
  el('back-live').onclick = ()=>navigate(false);
  el('scrub').oninput = ()=>{stop();drawFrame();};
  el('speed').onchange = ()=>{if (playing) {clearTimeout(timer);advance();}};
  el('play').onclick = ()=>playing ? stop() : play();
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pagehide',()=>{poll(false);peers.setVisible(false);stop();});
  window.addEventListener('pageshow',e=>{if (e.persisted) visibility();});
  const requested = ()=>new URLSearchParams(location.search).get('replay') === '1';
  window.addEventListener('popstate',()=>{if (requested() !== replay) void mode(requested());});
  el('world-strip').hidden = false;
  if (requested()) void mode(true);
  else { describe(); visibility(); }
}
