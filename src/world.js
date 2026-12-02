// The desk describes work. Only the published atlas supplies tile pixels and artist credits.
const states = new Set(['claimed', 'submitted', 'checked', 'agreeing']);
const safeHandle = value => typeof value === 'string' && /^[~@]?[a-z\d][a-z\d-]{0,38}$/i.test(value) ? value : '';

export function updateActivity(previous, page, ids) {
  if (!Array.isArray(page?.live) || !Array.isArray(page.events) || typeof page.cursor !== 'string')
    throw new Error('Activity unavailable');
  const known = new Set(ids);
  const live = new Map();
  const accepted = new Map(previous?.accepted);
  const removed = new Set(previous?.removed);
  let seq = previous?.seq ?? -1;
  for (const row of page.live.slice(0,100)) {
    if (known.has(row?.item_id) && states.has(row.state))
      live.set(row.item_id, {state:row.state, handle:safeHandle(row.handle), at:row.since});
  }
  for (const row of page.events.slice(0,200)) {
    if (!known.has(row?.item_id) || !Number.isSafeInteger(row.seq) || row.seq <= seq) continue;
    seq = row.seq;
    if (row.kind === 'accepted') {
      removed.delete(row.item_id);
      accepted.set(row.item_id, {handle:safeHandle(row.handle), at:row.at});
    } else if (row.kind === 'removed') {
      removed.add(row.item_id);
      accepted.delete(row.item_id);
    }
  }
  return {live, accepted, removed, seq, cursor:page.cursor};
}

export function slotStatus(state,id) {
  const row = state?.live.get(id);
  if (row?.state === 'claimed') return row.handle ? 'Claimed by ' + row.handle : 'Claimed';
  if (row) return 'Being checked' + (row.handle ? ' · ' + row.handle : '');
  return state?.accepted.has(id) ? 'Waiting for the published tile' : '';
}

export function publishedTiles(tiles, state, withdrawn) {
  const ids = new Set(tiles.map(tile=>tile.id));
  for (const id of withdrawn.keys()) if (!ids.has(id)) withdrawn.delete(id);
  return tiles.filter(tile=>{
    if (state?.removed.has(tile.id)) {
      if (!withdrawn.has(tile.id)) withdrawn.set(tile.id,JSON.stringify(tile));
      return false;
    }
    if (!withdrawn.has(tile.id)) return true;
    if (withdrawn.get(tile.id) === JSON.stringify(tile)) return false;
    withdrawn.delete(tile.id);
    return true;
  });
}

export function buildReplay(built, history, ids) {
  const known = new Set(ids), published = new Set(built), covered = new Set();
  const steps = [];
  for (const [installation,row] of history.slice(0,5000).entries()) {
    const id = row?.item_id, start = Date.parse(row?.accepted_at), end = Date.parse(row?.removed_at);
    if (!known.has(id) || !Number.isFinite(start)) continue;
    const archived = Number.isFinite(end) && end >= start;
    if (!archived && !published.has(id)) continue;
    steps.push({id, at:start, removed:false, archived, installation});
    if (archived) steps.push({id, at:end, removed:true, installation});
    else covered.add(id);
  }
  steps.sort((a,b)=>a.at-b.at || a.installation-b.installation || Number(a.removed)-Number(b.removed));
  for (const id of [...published].sort()) {
    if (!covered.has(id)) steps.push({id, at:null, removed:false, archived:false, installation:-1});
  }
  return steps;
}

export function frame(steps, count) {
  const active = new Map();
  for (const step of steps.slice(0,count)) {
    if (!step.removed) active.set(step.id, step);
    else if (active.get(step.id)?.installation === step.installation) active.delete(step.id);
  }
  return active;
}

export function watch(read, fallback, schedule=setTimeout, cancel=clearTimeout) {
  let timer, request, visible=false, failures=0;
  async function poll() {
    const current = new AbortController();
    request = current;
    try {
      await read(current.signal);
      if (!current.signal.aborted) failures = 0;
    } catch {
      if (current.signal.aborted) return;
      failures++;
      try { await fallback(current.signal); } catch { /* keep the last published sheet */ }
    } finally {
      if (request === current && visible && failures < 3)
        timer = schedule(poll, 15000 * 2 ** failures);
    }
  }
  return next => {
    if (next === visible) return;
    visible = next;
    cancel(timer);
    request?.abort();
    request = null;
    if (visible && failures < 3) void poll();
  };
}
