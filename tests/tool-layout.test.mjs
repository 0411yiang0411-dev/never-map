import test from 'node:test';
import assert from 'node:assert/strict';
import {TOOLS,toolLayout,moveTool,toggleTool} from '../src/tool-layout-model.mjs';

test('default toolbar prioritizes writing and notes; selection, more, lock and hand stay outside customization',()=>{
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
