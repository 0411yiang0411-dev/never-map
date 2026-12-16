import {test} from 'node:test';
import assert from 'node:assert/strict';
import {placeQuickBar,primaryActions} from '../src/quick-layout.mjs';

test('prefer above, clear the rotation handle and avoid the next label',()=>{
  const screen={left:8,top:68,right:382,bottom:773};
  const shape=[10,360,140,424];
  const row=placeQuickBar(shape,screen,308,48);
  assert.deepEqual(row,{x:8,y:279,side:'top'});
  const clear=placeQuickBar(shape,screen,308,48,[[265,310,329,341]]);
  assert.ok(clear.y+48<=310);
  assert.equal(placeQuickBar([278,71,380,100],screen,308,48).side,'bottom');
  assert.equal(placeQuickBar([-90,220,-10,290],screen,308,48),null);
});
test('keep a single reachable row on narrow and short screens',()=>{
  for(const [w,h] of [[320,650],[844,390],[735,1000],[1400,800]]){
    const room={left:8,right:w-8,top:68,bottom:h-78};
    for(const box of [[10,74,90,102],[w-58,h-123,w+8,h-71],[-40,0,w+50,h+300]]){
      const pt=placeQuickBar(box,room,409,52);
      assert(pt&&pt.y>=room.top&&pt.y+52<=room.bottom);
      assert(pt.x>=room.left&&pt.x+Math.min(409,w-16)<=room.right);
    }
  }
});
test('commands reflect selection type, grouping and lock state without duplicate actions',()=>{
  const photo={type:'image'},text={type:'text'},pen={type:'freedraw'};
  for(const selected of [[photo],[text],[pen],[photo,pen],[text,pen]]){
    const items=primaryActions(selected,false,false);
    assert.equal(new Set(items).size,items.length);
    assert.equal(items.includes('edit'),selected.length===1&&selected.includes(text));
    assert.equal(items.includes('align'),selected.length>1);
    assert.deepEqual(primaryActions(selected,true,false),['unlock']);
  }
  assert(primaryActions([text,pen],false,true).includes('ungroup'));
  assert(primaryActions([{...photo,customData:{richTable:{}}}],false,false).includes('edit'));
});
