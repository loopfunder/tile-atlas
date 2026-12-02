import test from 'node:test';
import assert from 'node:assert/strict';
import { countLine, countParts, readBoard } from '../src/count.js';

const tiles = ['p001','p002','p003','p004','p017','p020','p033'].map(id => ({id}));
const items = [['p004','merged'],['p017','merged'],['p020','merged'],['p033','merged']]
  .concat(Array.from({length:26},(_,i)=>['p'+String(i+5).padStart(3,'0'),'open']))
  .map(([item_id,state]) => ({item_id,state}));
const reply = {project:{slug:'tile-atlas'},counters:{open:26,merged:4},items};

test('founding tiles are atlas tiles that are not desk slots; open and slot totals come from the board', () => {
  const board = readBoard(reply);
  assert.deepEqual(countParts(tiles,board),{built:7,founding:3,contributed:4,open:26,total:30});
  assert.equal(countLine(tiles,board),'7 tiles built: 3 founding, 4 by contributors · 26 open of 30 slots');
});

test('a merged slot counts as built even before its tile is deployed, and a reopened slot does not', () => {
  const board = readBoard({...reply,items:items.map(i => i.item_id === 'p020' ? {...i,state:'open'} : i.item_id === 'p005' ? {...i,state:'merged'} : i)});
  assert.equal(countLine(tiles,board),'7 tiles built: 3 founding, 4 by contributors · 25 open of 30 slots');
  assert.equal(board.done.has('p005'),true);
  assert.equal(board.done.has('p020'),false);
});

test('without a board read the line states built tiles only, never a local open total', () => {
  for (const bad of [null, {}, {items:[]}, {project:'other',items}]) {
    assert.equal(readBoard(bad),null);
    assert.equal(countLine(tiles,readBoard(bad)),'7 tiles built');
  }
  assert.equal(countLine([{id:'p001'}],null),'1 tile built');
});
