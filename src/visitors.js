const moduleUrl = 'https://loopfunder.com/js/world-presence.js';
const bound = (value,min,max) => Math.min(max,Math.max(min,value));

export function visitors(island, button, count, reduced, load = () => import(moduleUrl)) {
  let wanted = !reduced.matches, visible = true, generation = 0, channel, module;
  let peers = [], lastMove = -Infinity, pendingPoint, moveTimer;
  function draw() {
    const svg = island.querySelector('svg');
    svg?.querySelector('.visitor-layer')?.remove();
    if (!svg || !peers.length) return;
    const layer = document.createElementNS(svg.namespaceURI,'g');
    layer.setAttribute('class','visitor-layer');
    layer.setAttribute('aria-hidden','true');
    for (const peer of peers) {
      const dot = document.createElementNS(svg.namespaceURI,'circle');
      for (const [name,value] of Object.entries({cx:bound(peer.x,-222,222),cy:bound(peer.y,-20,212),r:4,class:'visitor-marker'}))
        dot.setAttribute(name,value);
      layer.append(dot);
    }
    svg.append(layer);
  }
  function disconnect() {
    generation++;
    channel?.leave();
    channel = null;
    peers = [];
    clearTimeout(moveTimer);
    moveTimer = pendingPoint = null;
    lastMove = -Infinity;
    count.textContent = '';
    draw();
  }
  async function sync() {
    disconnect();
    const turn = generation;
    button.textContent = wanted ? 'Hide visitors' : 'Show visitors';
    button.setAttribute('aria-pressed', String(wanted));
    if (!visible || !wanted) return;
    try {
      module ??= load();
      const api = await module;
      if (turn !== generation) return;
      channel = api.createPresence?.() ?? api;
      const failures = new Map();
      const result = await channel.join('tile-atlas',{
        async fetch(url, options) {
          // Read and heartbeat failures have independent limits. Stop even if one endpoint stays healthy.
          const action = new URL(url).searchParams.get('action');
          try {
            const res = await fetch(url,{...options,credentials:'omit',signal:AbortSignal.timeout(7000)});
            if (!res.ok) throw Error('Visitors unavailable');
            const data = await res.json();
            if (!data || typeof data.enabled !== 'boolean') throw Error('Invalid visitor list');
            failures.delete(action);
            return {status:200,json:async()=>data};
          } catch (error) {
            const n = (failures.get(action) || 0) + 1;
            failures.set(action,n);
            if (n >= 3 && turn === generation) { wanted = false; void sync(); }
            throw error;
          }
        },
        onChange(state) {
          if (turn !== generation) return;
          if (!state?.enabled) { wanted = false; void sync(); return; }
          peers = (Array.isArray(state.visitors) ? state.visitors.slice(0,100) : []).filter(p =>
            p && p.key !== state.selfKey && Number.isFinite(p.x) && Number.isFinite(p.y)).slice(0,50);
          count.textContent = Number.isSafeInteger(state.count) && state.count >= 0
            ? state.count + (state.count === 1 ? ' person here' : ' people here') : '';
          draw();
        }
      });
      if (result?.active === false && turn === generation) { wanted = false; void sync(); }
    } catch {
      if (turn === generation) { wanted = false; void sync(); }
    }
  }
  function sendPoint() {
    clearTimeout(moveTimer);
    moveTimer = null;
    lastMove = performance.now();
    channel.move(pendingPoint);
    pendingPoint = null;
  }
  function move(event) {
    if (!channel || !visible) return;
    const patch = event.target.closest('[data-x]');
    const svg = island.querySelector('svg');
    let point;
    if (event.type === 'focusin' && patch) {
      point = {x:Number(patch.dataset.x),y:Number(patch.dataset.y)};
    } else if (event.type === 'pointermove' && svg?.getScreenCTM()) {
      point = new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    }
    if (!point) return;
    pendingPoint = {x:bound(point.x,-222,222), y:bound(point.y,-20,212), slot:patch?.dataset.slotMarker ?? patch?.dataset.tile};
    const wait = 200 - (performance.now() - lastMove);
    if (wait <= 0) sendPoint();
    else moveTimer ??= setTimeout(sendPoint,Math.ceil(wait));
  }
  island.addEventListener('pointermove',move);
  island.addEventListener('focusin',move);
  button.onclick = () => { wanted = !wanted; void sync(); };
  reduced.addEventListener('change', () => { wanted = !reduced.matches; void sync(); });
  return {draw, setVisible(next) { visible = next; void sync(); }};
}
