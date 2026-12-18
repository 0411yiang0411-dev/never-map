import test from 'node:test';
import assert from 'node:assert/strict';
import {alignedSelection,translateAligned} from '../src/auto-align-bindings.mjs';

const update=(el,delta)=>({...el,...delta,version:el.version+1});
const box={type:'rectangle',id:'box',x:150,y:20,version:1};
const label={type:'text',id:'label',containerId:'box',version:1,x:174,y:42,textAlign:'center',verticalAlign:'middle'};

test('repeated two-axis snaps preserve both alignment and existing offsets',()=>{
  for(const textAlign of ['left','center','right'])for(const verticalAlign of ['top','middle','bottom']){
    const x={left:155,center:174,right:231}[textAlign],y={top:25,middle:42,bottom:58}[verticalAlign];
    let scene=[box,{...label,x,y,textAlign,verticalAlign}];
    for(let i=0;i<100;i++){
      const {ids,picked}=alignedSelection(scene,{box:true});
      assert.equal(picked.length,1);
      scene=translateAligned(scene,ids,i%2?4.5:-3.75,i%2?-2.75:2,update);
      assert.equal(scene[1].x-scene[0].x,x-box.x);
      assert.equal(scene[1].y-scene[0].y,y-box.y);
      assert.equal(scene[1].textAlign,textAlign);
      assert.equal(scene[1].verticalAlign,verticalAlign);
    }
  }
});

test('explicit and implicit labels move exactly once while deleted and unrelated elements are untouched',()=>{
  const extra={...label,id:'other',containerId:'outside'};
  const deleted={...label,id:'removed',isDeleted:true};
  const scene=[label,box,deleted,extra];
  const {ids}=alignedSelection(scene,{box:true,label:true,removed:true});
  const result=translateAligned(scene,ids,3,-6,update);
  assert.deepEqual(result[0],{...label,x:177,y:36,version:2});
  assert.equal(result[2],deleted);
  assert.equal(result[3],extra);
  assert.equal(label.x,174);
});

test('selected frames move their children and bound labels regardless of scene order',()=>{
  const frame={id:'frame',type:'frame',x:0,y:0,version:1};
  const scene=[label,{...box,frameId:'frame'},frame];
  const {ids}=alignedSelection(scene,{frame:true});
  assert.deepEqual([...ids].sort(),['box','frame','label']);
});

test('standalone smart link is left to its router; multi-select still translates the whole group',()=>{
  const link={id:'route',type:'arrow',customData:{nmLink:{}},x:50,y:60,version:1};
  const title={...label,id:'title',containerId:'route'};
  const scene=[box,label,link,title];
  assert.equal(alignedSelection(scene,{route:true}),null);
  assert.equal(alignedSelection(scene,{}),null);
  assert.equal(alignedSelection(scene,{route:true,box:true}).ids.size,4);
  assert.equal(alignedSelection([{...link,customData:{}}],{route:true}).ids.size,1);
});
