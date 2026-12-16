import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneBaseline, sceneSignature, mergeIndependent, prepareUpload } from '../src/sync-merge.mjs';
import { createSceneGate } from '../src/scene-gate.mjs';
import { resumeDecision } from '../src/sync-policy.mjs';

const item=(id,versionNonce=1,extra={})=>({id,version:2,versionNonce,index:'a'+id,...extra});
const scene=(elements,appState={},files={})=>({elements,appState,files});
const merge=(orig,left,right)=>mergeIndependent(structuredClone(sceneBaseline(orig)),left,right);
const ids=drawing=>drawing.elements.map(e=>e.id);

test('serialized snapshot freezes text, ink and metadata before attachment awaits',()=>{
  const ink=item('0',22,{type:'freedraw',points:[[1,2],[3,4]]});
  const table=item('1',27,{type:'image',fileId:'abc'});
  const note=item('2',28,{text:'工作计划 "A"\n{"files":{}}'});
  const original=scene([ink,table,note],{theme:'dark',zoom:{value:9}},{abc:{dataURL:'data:svg',id:'abc'}});
  const before=structuredClone(original);
  const upload=prepareUpload(original,12);
  ink.versionNonce++;ink.points[0][0]=42;note.text='later';
  original.files.abc.dataURL='data:different';
  const files={abc:{key:'hash',mime:'image/svg+xml'}};
  assert.deepEqual(JSON.parse(upload.body(files)),{revision:12,scene:{elements:before.elements,
    appState:{theme:'dark',viewBackgroundColor:'#ffffff'},files}});
  assert.equal(upload.signature,sceneSignature(before));
  assert.equal(upload.images[0][1].dataURL,'data:svg');
  assert.deepEqual(upload.base,sceneBaseline(before));
  assert.throws(()=>prepareUpload(scene([table]),12),{status:400});
  assert.deepEqual(prepareUpload(scene([{...table,isDeleted:true}]),12).images,[]);
});

test('offline hand-written additions survive a concurrent diagram move in both directions',()=>{
  const initial=scene([item('0'),item('1')]);
  const phone=scene([item('0'),item('1'),item('2',51,{type:'freedraw',points:[[0,0],[1,3]]})]);
  const web=scene([item('0',42,{x:123}),item('1')]);
  const merged=merge(initial,phone,web);
  assert.deepEqual(ids(merged),['0','1','2']);
  assert.equal(merged.elements[0].x,123);
  assert.deepEqual(merged.elements[2].points,[[0,0],[1,3]]);
  assert.deepEqual(merged,merge(initial,web,phone));
  assert.deepEqual(ids(initial),['0','1']);
});

test('same numeric version on different devices is not a lost acknowledgement',()=>{
  const base=scene([item('0')]),a=scene([item('0',17,{text:'web'})]),b=scene([item('0',19,{text:'pad'})]);
  assert.equal(resumeDecision({pending:true,revision:2,localSignature:sceneSignature(a)},3,sceneSignature(b)),'conflict');
  assert.equal(merge(base,a,b),null);
  assert.equal(mergeIndependent(null,a,b),null);
  const gate=createSceneGate();
  gate.reset(a.elements,'background');
  a.elements[0].versionNonce=19;
  assert.equal(gate.changed(a.elements,'background'),true);
});

test('a removed ID and an isDeleted tombstone agree, but deletion conflicts with editing that ID',()=>{
  const base=scene([item('0'),item('1')]);
  const deleted=scene([item('0',23,{isDeleted:true}),item('1')]);
  const removed=scene([item('1')]);
  const other=scene([item('0'),item('1',99)]);
  assert.equal(sceneSignature(removed),sceneSignature(deleted));
  assert.deepEqual(ids(merge(base,deleted,other)),['1']);
  assert.deepEqual(ids(merge(base,other,removed)),['1']);
  assert.deepEqual(ids(merge(base,removed,deleted)),['1']);
  assert.equal(merge(base,removed,scene([item('0',77),item('1')])),null);
});

test('bound text and group changes do not silently merge across related elements',()=>{
  for(const [first,second] of [
    [{boundElements:[{id:'1'}]},{containerId:'0'}],
    [{groupIds:['planning']},{groupIds:['planning']}],
    [{},{startBinding:{elementId:'0'}}],
    [{},{frameId:'0'}],
  ]){
    const a=item('0',1,first),b=item('1',1,second);
    assert.equal(merge(scene([a,b]),scene([a,{...b,versionNonce:5}]),scene([{...a,versionNonce:6},b])),null);
  }
});

test('table and image attachments resolve from the correct device, with stale files dropped',()=>{
  const image=(id,fileId)=>item(id,12,{type:'image',fileId});
  const a=scene([image('0','table')],{},{table:{dataURL:'data:table'},obsolete:{dataURL:'old'}});
  const b=scene([image('1','photo')],{},{photo:{dataURL:'data:photo'}});
  const merged=merge(scene([]),a,b);
  assert.deepEqual(Object.keys(merged.files),['table','photo']);
  assert.equal(merged.files.photo.dataURL,'data:photo');
  assert.equal(merge(scene([]),a,scene([image('2','missing')])),null);
  assert.equal(merge(scene([]),a,scene([image('0','table')],{},{table:{dataURL:'changed'}})),null);
});

test('theme and background merge independently without leaking device viewport',()=>{
  const a=scene([],{theme:'dark',scrollX:121,zoom:{value:2}}),b=scene([],{viewBackgroundColor:'#abcdef',scrollY:542});
  assert.deepEqual(merge(scene([]),a,b).appState,{theme:'dark',viewBackgroundColor:'#abcdef'});
  assert.equal(merge(scene([]),b,scene([],{viewBackgroundColor:'#111111'})),null);
});

test('ambiguous legacy and duplicate IDs require review, not a blind overwrite',()=>{
  assert.equal(mergeIndependent(null,scene([item('1')]),scene([])),null);
  assert.equal(merge(scene([]),scene([item('1'),item('1')]),scene([])),null);
  assert.equal(sceneBaseline(scene([item('1'),item('1')])),null);
});

test('a persisted baseline stays immutable and cheap while points are edited in place',()=>{
  const path=item('0',5,{type:'freedraw',points:Array.from({length:25000},(_,i)=>[i,i])});
  const start=scene([path]),base=sceneBaseline(start);
  assert.ok(JSON.stringify([...base.rows]).length<250);
  const before=sceneSignature(start);
  path.points[0][0]=10;path.versionNonce++;
  assert.notEqual(sceneSignature(start),before);
  assert.equal(mergeIndependent(base,start,scene([item('0',42)])),null);
});
