import test from 'node:test';
import assert from 'node:assert/strict';
import {linkChanges,isSmartCandidate} from '../src/link-engine.mjs';
import {linkEnds} from '../src/link-ports.mjs';

const node=(id,x=0,y=0,extra={})=>({
  id,type:'rectangle',x,y,width:100,height:60,angle:0,boundElements:null,...extra,
});
const binding=elementId=>elementId?{elementId,gap:9,focus:.2,fixedPoint:null}:null;
const arrow=(id='link',a='a',b='b',extra={})=>({
  id,type:'arrow',x:110,y:30,width:280,height:0,angle:0,points:[[0,0],[280,0]],
  startBinding:binding(a),endBinding:binding(b),roughness:1,roundness:null,
  customData:{keep:'metadata'},version:7,...extra,
});
const scene=()=>[node('a'),node('b',400),arrow()];
const pick=(elements,id='link')=>elements.find(e=>e.id===id);
const withPatch=(elements,id,patch)=>elements.map(e=>e.id===id?{...e,...patch}:e);
const apply=(elements,changes)=>elements.map(e=>changes.has(e.id)?{...e,...changes.get(e.id)}:e);
const drop=(ports,id='link')=>({drops:new Map([[id,ports]])});
const refs=(elements,id)=>pick(elements,id).boundElements?.map(r=>r.id).sort()||[];

function update(elements,options={}){
  const before=structuredClone(elements);
  const changes=linkChanges(elements,options);
  assert.deepEqual(elements,before,'must not mutate input geometry or references');
  return apply(elements,changes);
}
function stable(elements){
  assert.deepEqual([...linkChanges(elements)],[],'repeat pass should not write a new scene version');
}

test('legacy native arrow upgrades once without touching label metadata or version',()=>{
  const old=scene();
  old[0].boundElements=[{type:'text',id:'caption'}];
  old[2].boundElements=[{type:'text',id:'line-caption'}];
  const elements=update(old,{mode:'square'});
  const e=pick(elements);
  assert.deepEqual(linkEnds(e),{start:{x:104,y:30},end:{x:396,y:30}});
  assert.deepEqual(e.points,[[0,0],[292,0]]);
  assert.deepEqual(e.customData.nmLink,{start:{id:'a'},end:{id:'b'},mode:'square'});
  assert.equal(e.customData.keep,'metadata');
  assert.equal(e.version,7);
  assert.equal(e.roughness,0);
  assert.equal(e.roundness,null);
  assert.deepEqual(e.startBinding,{elementId:'a',gap:4,focus:0,fixedPoint:null});
  assert.deepEqual(e.endBinding,{elementId:'b',gap:4,focus:0,fixedPoint:null});
  assert.deepEqual(refs(elements,'a'),['caption','link']);
  assert.deepEqual(refs(elements,'b'),['link']);
  assert.deepEqual(refs(elements,'link'),['line-caption']);
  stable(elements);
});

test('moving and resizing auto-attached nodes changes sides, origins and signed relative points',()=>{
  let elements=update(scene(),{mode:'square'});
  for(const [patch,start,end] of [
    [{x:0,y:310},{x:50,y:64},{x:50,y:306}],
    [{x:-400,y:0,width:150},{x:-4,y:30},{x:-246,y:30}],
    [{x:-25,y:-400,height:120},{x:50,y:-4},{x:50,y:-276}],
  ]){
    const moved=withPatch(elements,'b',patch);
    elements=update(moved,{moved:new Map([['b',pick(moved,'b')]])});
    const e=pick(elements);
    assert.deepEqual(linkEnds(e),{start,end});
    assert.equal(e.width,Math.abs(end.x-start.x));assert.equal(e.height,Math.abs(end.y-start.y));
    assert.deepEqual(e.points.at(-1),[end.x-start.x,end.y-start.y]);
    stable(elements);
  }
});

test('a third object entering a horizontal line causes a detour; distant motion is ignored',()=>{
  const base=update([...scene(),node('wall',200,800)],{mode:'square'});
  assert.equal(linkChanges(base,{moved:new Map([['wall',pick(base,'wall')]])}).size,0);
  const moved=withPatch(base,'wall',{y:0});
  const patches=linkChanges(moved,{moved:new Map([['wall',pick(moved,'wall')]])});
  assert.deepEqual([...patches.keys()],['link']);
  const elements=apply(moved,patches),e=pick(elements);
  assert.ok(e.points.length>=6);
  assert.deepEqual(linkEnds(e),linkEnds(pick(base)));
  const p=e.points.map(([x,y])=>[x+e.x,y+e.y]);
  for(let i=1;i<p.length;i++){
    const [x1,y1]=p[i-1],[x2,y2]=p[i];
    assert.ok(Math.max(x1,x2)<=200||Math.min(x1,x2)>=300||Math.max(y1,y2)<=0||Math.min(y1,y2)>=60);
  }
  stable(elements);
  const cleared=update(withPatch(elements,'wall',{y:800}));
  assert.deepEqual(pick(cleared).points,pick(base).points);
});

test('manual four-side drops override automatic ports and stick after the nodes trade places',()=>{
  const loose=[node('a'),node('b',400),arrow('link',null,null)];
  for(const [side,expected] of Object.entries({
    n:{x:50,y:-4},e:{x:104,y:30},s:{x:50,y:64},w:{x:-4,y:30},
  })){
    const start={id:'a',side},end={id:'b',side:'s'};
    const elements=update(loose,{...drop({start,end}),mode:'square'});
    assert.deepEqual(linkEnds(pick(elements)),{start:expected,end:{x:450,y:64}});
    assert.deepEqual(pick(elements).customData.nmLink,{start,end,mode:'square'});
    stable(elements);
    const swapped=update(withPatch(elements,'b',{x:-400}));
    assert.deepEqual(linkEnds(pick(swapped)),{start:expected,end:{x:-350,y:64}});
    stable(swapped);
  }
});

test('releasing one end preserves its world point; releasing both keeps a two-handle route',()=>{
  const base=update(scene(),{mode:'square'});
  const userPosition=withPatch(base,'link',{x:160,y:144,angle:0,points:[[0,0],[236,-114]]});
  const half=update(userPosition,drop({start:null}));
  assert.deepEqual(linkEnds(pick(half)).start,{x:160,y:144});
  assert.equal(pick(half).startBinding,null);
  assert.equal(pick(half).endBinding.elementId,'b');
  assert.deepEqual(refs(half,'a'),[]);assert.deepEqual(refs(half,'b'),['link']);
  stable(half);
  const free=update(half,drop({end:null}));
  assert.equal(pick(free).endBinding,null);
  assert.deepEqual(pick(free).customData,{keep:'metadata',nmLink:{start:null,end:null,mode:'square'}});
  assert.deepEqual(linkEnds(pick(free)),linkEnds(pick(half)));
  assert.deepEqual(refs(free,'b'),[]);
  assert.equal(isSmartCandidate(pick(free)),true);
  stable(free);
});

test('two branches merge reverse references without duplicates and retarget independently',()=>{
  const initial=[...scene(),node('c',400,200),arrow('branch','a','c')];
  const up=update(initial);
  assert.deepEqual(refs(up,'a'),['branch','link']);
  const toC=update(up,drop({end:{id:'c',side:'n'}}));
  assert.deepEqual(refs(toC,'b'),[]);
  assert.deepEqual(refs(toC,'c'),['branch','link']);
  assert.equal(pick(toC).endBinding.elementId,'c');
  const sameTarget=update(toC,drop({end:{id:'c',side:'w'}}));
  assert.deepEqual(refs(sameTarget,'c'),['branch','link']);
  stable(sameTarget);
});

test('pasted arrow follows remapped native IDs while retaining chosen sides and the original links',()=>{
  const original=update(scene(),drop({start:{id:'a',side:'s'},end:{id:'b',side:'w'}}));
  const clone={...pick(original),id:'copy',startBinding:binding('a2'),endBinding:binding('b2')};
  const pasted=update([...original,node('a2',0,300),node('b2',400,300),clone]);
  assert.deepEqual(linkEnds(pick(pasted,'copy')),{start:{x:50,y:364},end:{x:396,y:330}});
  for(const id of ['a','b'])assert.deepEqual(refs(pasted,id),['link']);
  for(const id of ['a2','b2'])assert.deepEqual(refs(pasted,id),['copy']);
  stable(pasted);
});

test('defaults affect new links only; explicit changes are scoped to the chosen connector',()=>{
  const elements=update([...scene(),node('c',400,200),arrow('branch','a','c')],{mode:'square'});
  assert.equal(linkChanges(elements,{mode:'smooth'}).size,0);
  const styled=update(elements,{mode:'smooth',force:true,only:new Set(['branch'])});
  assert.equal(pick(styled),pick(elements));
  const branch=pick(styled,'branch');
  assert.equal(branch.customData.nmLink.mode,'smooth');
  assert.ok(branch.roundness&&branch.points.length>2);
  assert.equal(linkChanges(styled,{mode:'square'}).size,0);
  stable(styled);
  const reverted=update(styled,{mode:'square',force:true});
  assert.deepEqual(pick(reverted,'branch'),pick(elements,'branch'));
});

test('plain lines carry lightweight anchors without creating native arrow references',()=>{
  const old=[node('a'),node('b',400),arrow('link',null,null,{type:'line'})];
  const line=update(old,drop({start:{id:'a',side:'e'},end:{id:'b',side:'w'}}));
  assert.deepEqual(refs(line,'a'),[]);assert.deepEqual(refs(line,'b'),[]);
  assert.equal(pick(line).startBinding,null);assert.equal(pick(line).endBinding,null);
  stable(line);
  const moved=update(withPatch(line,'b',{x:520}));
  assert.deepEqual(linkEnds(pick(moved)).end,{x:516,y:30});
  stable(moved);
});

test('existing free strokes, locked, deleted, native elbow and unbound legacy lines stay intact',()=>{
  const untouched=[
    arrow('free',null,null),arrow('line',null,null,{type:'line'}),
    arrow('locked','a','b',{locked:true}),arrow('deleted','a','b',{isDeleted:true}),
    arrow('elbow','a','b',{elbowed:true}),arrow('stroke','a','b',{customData:{neverMapPen:true}}),
    arrow('photo','image',null),arrow('invalid','a','b',{points:[[0,0]]}),
  ];
  const old=[node('a'),node('b',400),node('image',300,300,{type:'image'}),...untouched];
  assert.equal(linkChanges(old,{mode:'square',force:true}).size,0);
});

test('releasing a legacy single-ended arrow before upgrade clears the original reverse reference',()=>{
  const old=[node('a',0,0,{boundElements:[{id:'link',type:'arrow'}]}),arrow('link','a',null)];
  const detached=update(old,drop({start:null}));
  assert.equal(pick(detached).startBinding,null);
  assert.deepEqual(refs(detached,'a'),[]);
  assert.deepEqual(linkEnds(pick(detached)),linkEnds(pick(old)));
  assert.equal(pick(detached).customData?.nmLink,undefined);
  stable(detached);
});

test('a dropped port is stored by ID and side, never as absolute screen coordinates',()=>{
  const old=[node('a'),node('b',400,140),arrow('link',null,null)];
  const result=update(old,drop({start:{x:104,y:30,id:'a',side:'e'},end:{x:396,y:170,id:'b',side:'w'}}));
  assert.deepEqual(pick(result).customData.nmLink.start,{id:'a',side:'e'});
  assert.deepEqual(pick(result).customData.nmLink.end,{id:'b',side:'w'});
  stable(result);
});

test('binding a rotated legacy arrow preserves the opposite free endpoint in world coordinates',()=>{
  const old=[node('a'),arrow('link','a',null,{x:200,y:180,angle:Math.PI/2})];
  const before=linkEnds(pick(old));
  const result=update(old,{mode:'square'});
  const e=pick(result);
  assert.equal(e.angle,0);
  assert.deepEqual(e.points[0],[0,0]);
  const after=linkEnds(e);
  assert.ok(Math.abs(after.end.x-before.end.x)<.005&&Math.abs(after.end.y-before.end.y)<.005);
  stable(result);
});

test('a prior obstacle footprint can clear a detour in one frame after a long move',()=>{
  const old=update([...scene(),node('wall',200,0)],{mode:'square'});
  const moved=withPatch(old,'wall',{x:1400,y:700});
  const swept=new Map([['wall',pick(moved,'wall')],['wall:previous',pick(old,'wall')]]);
  const next=update(moved,{moved:swept});
  assert.equal(pick(next).points.length,2);
  stable(next);
});
