import test from 'node:test';
import assert from 'node:assert/strict';
import { visitors } from '../src/visitors.js';

test('reduced motion waits for a choice, sends a focused map point, and discards callbacks after leave', async () => {
  const handlers = {};
  const island = {querySelector:()=>null,addEventListener:(name,fn)=>{handlers[name]=fn;}};
  const button = {setAttribute(){}}, count = {};
  const reduced = {matches:true,addEventListener(){}};
  let joined=0, left=0, notify, point;
  const load = async()=>({
    join(project,opts) { assert.equal(project,'tile-atlas'); joined++; notify=opts.onChange; return {active:true}; },
    move(p) {point=p;}, leave() {left++;}
  });
  const presence = visitors(island,button,count,reduced,load);
  presence.setVisible(true);
  assert.equal(joined,0);
  button.onclick();
  await new Promise(done=>setImmediate(done));
  assert.equal(joined,1);
  notify({enabled:true,visitors:[],count:2});
  assert.equal(count.textContent,'2 people here');
  handlers.focusin({type:'focusin',target:{closest:()=>({dataset:{slotMarker:'p005',x:12,y:14}})}});
  assert.deepEqual(point,{x:12,y:14,slot:'p005'});
  handlers.focusin({type:'focusin',target:{closest:()=>({dataset:{slotMarker:'p006',x:20,y:25}})}});
  assert.equal(point.slot,'p005');
  await new Promise(done=>setTimeout(done,240));
  assert.equal(point.slot,'p006','a rapid final focus is shared after the throttle interval');
  button.onclick();
  assert.equal(left,1);
  notify({enabled:true,visitors:[],count:4});
  assert.equal(count.textContent,'');
});
