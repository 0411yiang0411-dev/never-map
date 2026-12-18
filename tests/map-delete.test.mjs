import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mapDeleteIds,mapDeleteRenderer,patchMapDelete} from '../src/map-delete.mjs';

const node=(id,extra={})=>({id,type:'rectangle',customData:{mapNode:true},...extra});
const arrow=(id,a,b,extra={})=>({id,type:'arrow',startBinding:{elementId:a},endBinding:{elementId:b},...extra});
const smart=(id,a,b,extra={})=>({id,type:'arrow',customData:{nmLink:{start:{id:a},end:{id:b},mode:'square'}},...extra});
const caption=(id,owner)=>({id,type:'text',containerId:owner,customData:{nmLinkLabel:{linkId:owner}}});
const ids=(...names)=>Object.fromEntries(names.map(id=>[id,true]));
function tree(){
  return [
    node('root'),node('a'),node('b'),node('leaf'),
    arrow('edge1','root','a'),caption('text1','edge1'),
    smart('edge2','root','b'),caption('text2','edge2'),
    arrow('edge3','a','leaf'),caption('text3','edge3'),
  ];
}

test('deleting the root includes only its incident edges and their labels, with no recursive deletion',()=>{
  const elements=tree(),before=structuredClone(elements),selection=Object.freeze(ids('root'));
  assert.deepEqual(mapDeleteIds(elements,selection),ids('root','edge1','text1','edge2','text2'));
  assert.deepEqual(elements,before);
  assert.deepEqual(selection,ids('root'));
});

test('interior and leaf deletion work in either direction and preserve unrelated branches',()=>{
  const elements=tree().reverse();
  assert.deepEqual(mapDeleteIds(elements,ids('a')),ids('a','edge1','text1','edge3','text3'));
  assert.deepEqual(mapDeleteIds(elements,ids('leaf')),ids('leaf','edge3','text3'));
  assert.deepEqual(mapDeleteIds(elements,ids('a','leaf')),ids('a','leaf','edge1','text1','edge3','text3'));
  const combined=mapDeleteIds(elements,ids('root','a'));
  assert.deepEqual(combined,ids('root','a','edge1','edge2','edge3','text1','text2','text3'));
  assert.deepEqual(mapDeleteIds(elements,combined),combined);
});

test('supports older trees grown from a normal rectangle and tagged links on ordinary nodes',()=>{
  const elements=[
    node('plain',{customData:{}}),node('other',{customData:{}}),node('child'),
    arrow('old','plain','child'),
    arrow('tagged','plain','other',{type:'line',customData:{nmMapLink:true}}),
    {id:'oldLabel',type:'text',customData:{nmLinkLabel:{linkId:'tagged'}}},
    smart('plainNote','plain','other'),arrow('unrelated','plain','other'),
  ];
  assert.deepEqual(mapDeleteIds(elements,ids('plain')),ids('plain','old','tagged','oldLabel'));
});

test('handwriting, unrelated arrows, bare strokes, old tombstones and detached labels are safe',()=>{
  const elements=[
    node('root'),node('child'),node('other',{customData:{}}),
    arrow('plain','other','other'),
    arrow('sketch','root','child',{type:'line'}),
    arrow('pen','root','child',{type:'line',customData:{neverMapPen:true,nmMapLink:true}}),
    arrow('removed','root','child',{isDeleted:true}),caption('notNewlyRemoved','removed'),
    {id:'freedraw',type:'freedraw'}, {id:'loose',type:'arrow',points:[[0,0],[100,0]]},
    {id:'text',type:'text',text:'free text'},
  ];
  const selection=Object.freeze({root:true,child:false});
  assert.equal(mapDeleteIds(elements,selection),selection);
  assert.equal(mapDeleteIds(tree(),{}).root,undefined);
});

test('native remapped bindings and label owners take priority over stale copied customData',()=>{
  const elements=[
    ...tree(),node('copyRoot'),node('copyA'),
    arrow('copyEdge','copyRoot','copyA',{customData:smart('old','root','a').customData}),
    {...caption('copyText','edge1'),containerId:'copyEdge'},
  ];
  assert.deepEqual(mapDeleteIds(elements,ids('root')),ids('root','edge1','text1','edge2','text2'));
  assert.deepEqual(mapDeleteIds(elements,ids('copyA')),ids('copyA','copyEdge','copyText'));
});

test('deleting an enclosing frame preserves the native release of its selected child nodes',()=>{
  const frame={id:'page',type:'frame'};
  const elements=[frame,...tree().map(e=>e.id==='root'?{...e,frameId:'page'}:e)];
  const selected=ids('page','root');
  assert.equal(mapDeleteIds(elements,selected),selected);
  assert.deepEqual(mapDeleteIds(elements,ids('root')),ids('root','edge1','text1','edge2','text2'));
});

test('the injected helper modifies only the temporary delete state, preserving point editing and cut selection',()=>{
  const fixture='return {name:"deleteSelectedElements",label:"labels.delete",perform:(elements,state,data,app)=>{'+
    'if(state.editingLinearElement)return "points";'+
    'let {elements:out,appState:next}=remove(elements,state,app);return {out,next,original:state};}}';
  const patched=patchMapDelete(fixture);
  assert.ok(patched);
  // This tiny, local fixture reproduces the editor call boundary; no vendor
  // bundle or application data is executed here.
  const action=new Function('remove',patched)((elements,appState)=>({elements,appState}));
  const state=Object.freeze({selectedElementIds:Object.freeze(ids('a')),zoom:{value:1.3}});
  const result=action.perform(tree(),state,null,{});
  assert.deepEqual(result.next.selectedElementIds,ids('a','edge1','edge3','text1','text3'));
  assert.equal(result.next.zoom,state.zoom);
  assert.equal(result.original,state);
  assert.deepEqual(state.selectedElementIds,ids('a'));
  assert.equal(action.perform(tree(),{...state,editingLinearElement:{}},null,{}),'points');
  const empty={selectedElementIds:{}};
  assert.equal(action.perform(tree(),empty,null,{}).next,empty);
});

for(const build of ['dev','prod']){
  test('pinned '+build+' delete action is patched once, including the optimizer path',()=>{
    const path='@excalidraw/excalidraw/dist/'+build+'/index.js';
    const code=readFileSync(new URL('../node_modules/'+path,import.meta.url),'utf8');
    const renderer=mapDeleteRenderer();
    const dev=renderer.config().optimizeDeps.rolldownOptions.plugins[0];
    const id='E:/Excalidraw/node_modules/'+path;
    const optimized=dev.transform(code,id.replaceAll('/','\\'));
    renderer.buildStart();
    assert.equal(renderer.transform(code,'/other/index.js'),null);
    assert.throws(()=>renderer.generateBundle(),/exactly one/);
    const changed=renderer.transform(code,id);
    assert.ok(changed?.code);
    assert.equal(changed.code,optimized.code);
    assert.equal(patchMapDelete(changed.code),null);
    assert.equal(changed.code.split('function mapDeleteIds(').length,2);
    assert.doesNotThrow(()=>renderer.generateBundle());
    renderer.transform(code,id);
    assert.throws(()=>renderer.generateBundle(),/exactly one/);
  });
}
