import test from 'node:test';
import assert from 'node:assert/strict';
import {TOOLS,toolLayout,moveTool,toggleTool,defaultTools,readModeLayout,layoutKey,TOOL_STORAGE} from '../src/tool-layout-model.mjs';

test('full tool catalog keeps all items; selection, more, lock and hand stay outside customization',()=>{
  const defaults=toolLayout();
  assert.deepEqual(defaults.order.slice(0,5),['freedraw','eraser','text','lasso','table']);
  assert.deepEqual(defaults.hidden,[]);
  for(const id of ['selection','more','lock','hand','settings']){
    assert.equal(toggleTool(defaults,id),defaults);
    assert.equal(moveTool(defaults,id,1),defaults);
  }
});

test('toolbar storage migration keeps order while repairing missing, obsolete, malformed and duplicate tools',()=>{
  const recovered=toolLayout({order:['lasso','image','ghost','lasso',null],hidden:['ghost','selection','image','image']});
  assert.deepEqual(recovered.order.slice(0,2),['lasso','image']);
  assert.deepEqual(recovered.hidden,['image']);
  assert.equal(new Set(recovered.order).size,TOOLS.length);
  assert.deepEqual(toolLayout({order:5,hidden:'all'}),toolLayout());
  assert.deepEqual(toolLayout(JSON.parse(JSON.stringify(recovered))),recovered);
});

test('tool order changes across groups, handles boundaries, and survives hide / restore',()=>{
  const original=toolLayout();
  const moved=moveTool(original,'table',-4);
  assert.equal(moved.order[0],'table');
  assert.equal(original.order[0],'freedraw');
  assert.equal(moveTool(moved,'table',-1),moved);
  assert.equal(moveTool(moved,'image',1),moved);
  const hidden=toggleTool(moved,'table');
  assert.deepEqual(hidden.hidden,['table']);
  assert.deepEqual(toggleTool(hidden,'table'),moved);
  assert.deepEqual(toolLayout(),original);
});

const visible=layout=>layout.order.filter(id=>!layout.hidden.includes(id));
test('pen and computer use independent short layouts with access to all eleven tools',()=>{
  const pen=defaultTools('pen'),computer=defaultTools('computer');
  assert.deepEqual(visible(pen),['freedraw','eraser','lasso']);
  assert.deepEqual(visible(computer),['text','table','rectangle','arrow']);
  for(const layout of [pen,computer]){
    assert.equal(layout.order.length,11);
    assert.equal(new Set(layout.order).size,11);
  }
  assert.deepEqual(visible(moveTool(pen,'lasso',-1)),['freedraw','lasso','eraser']);
  assert.deepEqual(visible(toggleTool(computer,'text')),['table','rectangle','arrow']);
  assert.deepEqual(visible(defaultTools('pen')),['freedraw','eraser','lasso']);
});

test('existing browser choices migrate once per mode; resetting either keeps the other layout',()=>{
  const values=new Map(),storage={getItem:key=>values.get(key)??null};
  const legacy=toggleTool(moveTool(toolLayout(),'arrow',-7),'table');
  values.set(TOOL_STORAGE,JSON.stringify(legacy));
  assert.deepEqual(visible(readModeLayout(storage,'pen')),['freedraw','eraser','lasso']);
  assert.deepEqual(visible(readModeLayout(storage,'computer')),['arrow','text','rectangle']);
  values.set(layoutKey('pen'),JSON.stringify(defaultTools('pen')));
  assert.deepEqual(readModeLayout(storage,'pen'),defaultTools('pen'));
  assert.deepEqual(visible(readModeLayout(storage,'computer')),['arrow','text','rectangle']);
  const onlyText=toggleTool(toggleTool(toggleTool(defaultTools('computer'),'arrow'),'rectangle'),'table');
  values.set(layoutKey('computer'),JSON.stringify(onlyText));
  assert.deepEqual(visible(readModeLayout(storage,'computer')),['text']);
  assert.deepEqual(readModeLayout(storage,'pen'),defaultTools('pen'));
  assert.equal(values.get(TOOL_STORAGE),JSON.stringify(legacy));
});

test('an old reset, malformed preference or blocked storage uses the current mode defaults',()=>{
  const storage={getItem:key=>key===TOOL_STORAGE?JSON.stringify(toolLayout()):'broken'};
  for(const mode of ['pen','computer']){
    assert.deepEqual(readModeLayout(storage,mode),defaultTools(mode));
    assert.deepEqual(readModeLayout({getItem(){throw Error('unavailable');}},mode),defaultTools(mode));
  }
});
