import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {patchEndpointEditor} from '../src/endpoint-renderer.mjs';
import {isPress,stableReference,patchNodeDrag} from '../src/auto-align-bindings.mjs';
import {captionOrigin,repairMapCaptions} from '../src/map-captions.mjs';

test('the initial drag threshold is measured on screen, not in scene units',()=>{
  for(const zoom of [.1,.5,1,2,5]){
    const origin={x:-4,y:2};
    assert.equal(isPress(origin,origin,zoom),true);
    assert.equal(isPress(origin,{x:-4+2/zoom,y:2+2/zoom},zoom),true);
    assert.equal(isPress(origin,{x:-4,y:2-4/zoom},zoom),false);
  }
});
test('routes, their labels, pinned markers and bound captions are never snap targets',()=>{
  for(const el of [{type:'line',customData:{nmLink:{}}},{type:'arrow',startBinding:{elementId:'node'}},
    {type:'arrow',endBinding:{}},{type:'text',containerId:'box'},{customData:{nmPin:{}}},
    {type:'text',customData:{nmLinkLabel:{}}},{type:'arrow',customData:{nmMapLink:true}}]){
    assert.equal(stableReference(el),false);
  }
  for(const type of ['text','line','arrow','rectangle','diamond','ellipse','image'])assert.equal(stableReference({type}),true);
});
const box={id:'b',type:'rectangle',x:20,y:30,width:200,height:60,customData:{mapNode:true},boundElements:[{id:'l',type:'text'},{type:'arrow',id:'a'}]};
const text={id:'l',type:'text',x:-30,y:370,width:70,height:20,textAlign:'center',verticalAlign:'middle',containerId:'b'};
test('drags start with a centered caption even after a previously corrupt offset',()=>{
  const parents=new Map([['b',box]]);
  const a=captionOrigin(text,parents);
  assert.deepEqual([a.x,a.y],[85,50]);
  assert.equal(captionOrigin(a,parents),a);
  assert.equal(text.x,-30);
});
test('left, right, top and bottom alignment survive drag, reload and undo',()=>{
  for(const textAlign of ['left','center','right'])for(const verticalAlign of ['top','middle','bottom']){
    const e={...text,textAlign,verticalAlign};
    const a=captionOrigin(e,new Map([['b',box]]));
    assert.equal(a.x,textAlign==='center'?85:text.x);
    assert.equal(a.y,verticalAlign==='middle'?50:text.y);
  }
});
test('older maps repair either missing reference, preserving existing arrows',()=>{
  for(const input of [[text,{...box,boundElements:box.boundElements.slice(1)}],[{...text,containerId:null},box]]){
    const next=repairMapCaptions(input);
    assert.equal(next[0].containerId,'b');
    assert.deepEqual([next[0].x,next[0].y],[85,50]);
    assert.equal(next[1].boundElements.length,2);
    assert.equal(next[1].boundElements.filter(r=>r.type==='arrow').length,1);
    assert.equal(repairMapCaptions(next),next);
  }
});
test('never attach unrelated, ambiguous, deleted or conflicting captions',()=>{
  const bare={...box,boundElements:[]};
  for(const elements of [[bare,{...text,containerId:null}],[bare,text,{...text,id:'second'}],
    [box,{...text,containerId:'other'}],[box,{...text,isDeleted:true}],[box,text,{...box,id:'second'}]]){
    assert.equal(repairMapCaptions(elements),elements);
  }
});
for(const mode of ['dev','prod'])test('drag hooks match pinned '+mode+' editor in build order',()=>{
  const dir=new URL('../node_modules/@excalidraw/excalidraw/dist/'+mode+'/',import.meta.url);
  const parts=readdirSync(dir).filter(n=>n.endsWith('.js')).map(n=>patchEndpointEditor(readFileSync(new URL(n,dir),'utf8'))).filter(Boolean);
  assert.equal(parts.length,2);
  const source=parts.map(patchNodeDrag).join('');
  for(const hook of [captionOrigin,stableReference,isPress])assert.equal(source.split(hook.toString()).length,2);
});
