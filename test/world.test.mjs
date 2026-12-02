import test from 'node:test';
import assert from 'node:assert/strict';

import * as world from '../src/world.js';
const ids = ['p001', 'p002', 'p003'];
const stamp = day => '2026-12-' + String(day).padStart(2, '0') + 'T12:00:00Z';
const event = (seq, kind, item_id) => ({ seq, kind, item_id, at: stamp(seq), handle: '~ada' });
const live = state => ({ state, item_id: 'p002', handle: '~ada', since: stamp(1) });
const page = (live, events, cursor='3') => ({cursor, live, events});

test('a desk snapshot replaces leases, released slots reopen, and only registry art can land', () => {
  assert.equal(typeof world.updateActivity, 'function');
  let state = world.updateActivity(null, page([live('claimed')], []), ids);
  assert.equal(world.slotStatus(state,'p002'), 'Claimed by ~ada');
  for (const status of ['submitted','checked','agreeing']) {
    state = world.updateActivity(state,page([live(status)],[]),ids);
    assert.match(world.slotStatus(state,'p002'), /Being checked.*~ada/);
  }
  for (const kind of ['released','rejected']) {
    state = world.updateActivity(state,page([], [event(1,kind,'p002')]),ids);
    assert.equal(world.slotStatus(state,'p002'), '');
  }
  state = world.updateActivity(state,page([], [event(2,'accepted','p002')]),ids);
  assert.match(world.slotStatus(state,'p002'), /Waiting for.*tile/i);
  state = world.updateActivity(state,page([], [event(3,'removed','p002')]),ids);
  assert.equal(world.slotStatus(state,'p002'), '');
  assert.ok(state.removed.has('p002'));
  state = world.updateActivity(state,page([], [event(2,'accepted','p002')]),ids);
  assert.ok(state.removed.has('p002'));
});

test('replay orders installations and removals, includes undated published tiles and ends at the current registry', () => {
  assert.equal(typeof world.buildReplay,'function');
  const history = [
    {item_id:'p002',accepted_at:stamp(3)},
    {item_id:'p001',accepted_at:stamp(1),removed_at:stamp(2)},
    {item_id:'../outside',accepted_at:stamp(1)}
  ];
  const steps = world.buildReplay(['p002','p003'], history, ids);
  assert.deepEqual(steps.map(s=>[s.id,s.removed]),[['p001',false],['p001',true],['p002',false],['p003',false]]);
  assert.deepEqual([...world.frame(steps,0).keys()],[]);
  assert.deepEqual([...world.frame(steps,2).keys()],[]);
  assert.deepEqual([...world.frame(steps,4).keys()],['p002','p003']);
  assert.equal(steps.at(-1).at,null);
});

test('polls visible pages at 15 seconds, backs off offline, stops after three failures and never overlaps', async () => {
  assert.equal(typeof world.watch,'function');
  const timers = new Map(), waits = [];
  let calls=0, fallbacks=0;
  const watcher = world.watch(async()=>{calls++; if (calls > 1) throw Error('offline');},
    async()=>{fallbacks++;}, (fn,ms)=>{timers.set(fn,ms); waits.push(ms); return fn;}, id=>timers.delete(id));
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  async function tick() { const fn=timers.keys().next().value; timers.delete(fn); fn(); await settle(); }
  watcher(true); watcher(true); await settle();
  assert.equal(calls,1);
  watcher(false);
  assert.equal(timers.size,0);
  watcher(true); await settle();
  await tick(); await tick();
  assert.deepEqual(waits,[15000,30000,60000]);
  assert.equal(fallbacks,3);
  assert.equal(timers.size,0);
  watcher(false); watcher(true); await settle();
  assert.equal(calls,4);
});

test('a replacement waits for a registry change before reusing a withdrawn tile slot', () => {
  assert.equal(typeof world.publishedTiles,'function');
  const old = {id:'p002',rows:['a'],author:'artist'}, fresh = {...old, rows:['b']};
  const withdrawn = new Map();
  let state = world.updateActivity(null,page([], [event(1,'removed',old.id)]),ids);
  assert.deepEqual(world.publishedTiles([old],state,withdrawn),[]);
  state = world.updateActivity(state,page([], [event(2,'accepted',old.id)]),ids);
  assert.deepEqual(world.publishedTiles([old],state,withdrawn),[]);
  assert.deepEqual(world.publishedTiles([fresh],state,withdrawn),[fresh]);
  assert.equal(withdrawn.size,0);
});

test('an older removal cannot erase a later installation of the same slot in a replay frame', () => {
  const steps = world.buildReplay(['p002'],[
    {item_id:'p002',accepted_at:stamp(1),removed_at:stamp(3)},
    {item_id:'p002',accepted_at:stamp(2),removed_at:null}
  ],ids);
  const active = world.frame(steps,3);
  assert.equal(typeof active.get,'function');
  assert.equal(active.get('p002').archived,false);
  assert.equal(active.get('p002').at,Date.parse(stamp(2)));
});
