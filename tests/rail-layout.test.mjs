import test from 'node:test';
import assert from 'node:assert/strict';
import {railLayout} from '../src/rail-layout.mjs';
test('left rail preserves selection and the active shortcut on short displays',()=>{
  const ids=['selection','text','table','arrow','rectangle','line','image','freedraw'];
  for(const h of [320,360,412,540,562,640,800,1200]){
    const r=railLayout(h,ids,'freedraw',true,false);
    assert.equal(r.visible[0],'selection');
    assert.ok(r.visible.includes('freedraw'));
    assert.ok(Math.ceil((r.visible.length+11)/r.columns)*(r.hit+2)<=h-64);
  }
});