import test from 'node:test';
import assert from 'node:assert/strict';
import { quickActionShortcut, quickSelection, runQuickAction } from '../src/quick-actions.mjs';

test('quick actions target the native editing and history-aware keyboard handlers',()=>{
  const key=action=>quickActionShortcut(action,false);
  assert.deepEqual(key('edit'),{key:'Enter',code:'Enter'});
  assert.deepEqual(key('delete'),{key:'Delete',code:'Delete'});
  assert.deepEqual(key('duplicate'),{key:'d',code:'KeyD',ctrlKey:true});
  assert.deepEqual(key('group'),{key:'g',code:'KeyG',ctrlKey:true});
  assert.deepEqual(key('ungroup'),{key:'G',code:'KeyG',ctrlKey:true,shiftKey:true});
  assert.deepEqual(key('lock'),{key:'L',code:'KeyL',ctrlKey:true,shiftKey:true});
  assert.deepEqual(key('unlock'),key('lock'));
  for(const action of ['clear','deleteAll','unlockAll','__proto__'])assert.equal(key(action),null);
});

test('layer commands use the library platform-specific shortcuts',()=>{
  for (const [action,code] of [['front','BracketRight'],['back','BracketLeft']]) {
    const other=quickActionShortcut(action,false),darwin=quickActionShortcut(action,true);
    assert.equal(other.code,code);assert.equal(darwin.code,code);
    assert.ok(other.shiftKey&&other.ctrlKey&&!other.metaKey&&!other.altKey);
    assert.ok(darwin.altKey&&darwin.metaKey&&!darwin.ctrlKey&&!darwin.shiftKey);
  }
});

test('lasso selection of a shape and label counts once without changing either',()=>{
  const owner={id:'node',type:'rectangle'};
  const text={id:'label',type:'text',containerId:'node'};
  const gone={id:'gone',type:'ellipse',isDeleted:true};
  const elements=[owner,text,gone],before=structuredClone(elements);
  assert.deepEqual(quickSelection(elements,{selectedElementIds:{node:true,label:true,gone:true}}),{roots:[owner],locked:false});
  assert.deepEqual(quickSelection(elements,{selectedElementIds:{label:true}}).roots,[text]);
  assert.deepEqual(elements,before);
});

test('lock detection covers selected frame contents and bound labels only',()=>{
  const elements=[{id:'box'},{id:'frame'}, {id:'label',type:'text',containerId:'box',locked:true},
    {id:'child',frameId:'frame',locked:true},{id:'other'}];
  const pick=id=>quickSelection(elements,{selectedElementIds:{[id]:true}}).locked;
  assert.equal(pick('frame'),true);
  assert.equal(pick('box'),true);
  assert.equal(pick('other'),false);
});

test('empty, stale, locked and editing selections cannot dispatch destructive shortcuts',()=>{
  const original=globalThis.document;
  const root={focus(){throw Error('unexpected focus')},dispatchEvent(){throw Error('unexpected shortcut')}};
  globalThis.document={documentElement:{dataset:{}},querySelector:selector=>selector==='.canvas .excalidraw'?root:null};
  try {
    const elements=[{id:'a',locked:true},{id:'b'}];
    const app={selectedElementIds:{}};
    const api={getSceneElements:()=>elements,getAppState:()=>app,setToast(){}};
    runQuickAction(api,'unlock');
    app.selectedElementIds={stale:true};
    runQuickAction(api,'unlock');
    app.selectedElementIds={a:true};
    runQuickAction(api,'delete');
    runQuickAction(api,'lock');
    app.selectedElementIds={b:true};
    runQuickAction(api,'unlock');
    app.editingTextElement=elements[1];
    runQuickAction(api,'delete');
  }finally{
    if(original===undefined)delete globalThis.document;
    else globalThis.document=original;
  }
});
