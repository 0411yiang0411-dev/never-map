import test from 'node:test';
import assert from 'node:assert/strict';
import {pinRows,allowedParents,reparentChildren} from '../src/pin-model.mjs';
import {patchTableRenderer} from '../src/table-renderer.mjs';
const pin=(id,name,parentId=null)=>({type:'text',id,customData:{nmPin:{name,parentId,color:'#6553cd',icon:'star'}}});
const examples=[pin('1','会议'),pin('2','手帐'),pin('3','工作项目','1'),pin('4','合同 Review','3'),pin('5','周报','1')];
const ids=rows=>rows.map(e=>e.id);

test('pin hierarchy retains sibling order and ancestors of search hits',()=>{
  assert.deepEqual(ids(pinRows(examples)),['1','3','4','5','2']);
  assert.deepEqual(ids(pinRows(examples,'',['3'])),['1','3','5','2']);
  const found=pinRows(examples,'review 合同',['1']);
  assert.deepEqual(found.map(e=>e.matched),[false,false,true]);
  assert.deepEqual(found.at(-1).path,['会议','工作项目','合同 Review']);
  assert.deepEqual(ids(allowedParents(examples,'3')),['1','5','2']);
  assert.deepEqual(ids(allowedParents(examples,'1')),['2']);
  assert.deepEqual(reparentChildren(examples,'3'),[{element:examples[3],parentId:'1'}]);
});
test('old copies, deleted parents, cyclic input and deep scenes stay navigable',()=>{
  const broken=[{...examples[0],isDeleted:true},...examples.slice(1),pin('a','A','b'),pin('b','B','a'),pin('c','C','c')];
  const rows=pinRows(broken);
  assert.equal(rows.length,7);
  assert.equal(rows.find(e=>e.id==='3').depth,0);
  assert.equal(rows.find(e=>e.id==='c').depth,0);
  const deep=Array.from({length:5000},(_,i)=>pin('k'+i,'new','k'+(i-1)));
  assert.equal(pinRows(deep).at(-1).depth,4999);
  assert.equal(allowedParents(deep,'k1').length,1);
});
test('static canvas uses the screen-size pin overlay, export retains text and notes',()=>{
  const code=patchTableRenderer('var _renderStaticScene=({canvas,rc,elementsMap,allElementsMap,visibleElements,scale,appState,renderConfig})=>{return visibleElements;};');
  const render=Function(code+'return _renderStaticScene;')();
  const scene=[...examples,{type:'image',id:'n',customData:{richNote:{}}},{id:'a',type:'text'}];
  const canvas={classList:{contains:()=>true},dataset:{nmEditingNote:'n'}};
  assert.deepEqual(ids(render({visibleElements:scene,canvas,renderConfig:{}})),['a']);
  assert.equal(render({visibleElements:scene,canvas,renderConfig:{isExporting:true}}),scene);
});