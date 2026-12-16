import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {patchTableRenderer,tableRenderer} from '../src/table-renderer.mjs';
import {tableLayout,tableSVG,fitTableFrame} from '../src/table-model.mjs';
import {resizeFrame,frameBox} from '../src/table-navigation.mjs';

test('both pinned builds expose a single view-only repaint, no other modules match',()=>{
  for(const path of ['dist/dev/chunk-3KPV5WBD.js','dist/prod/chunk-FX7ZIABN.js']){
    const code=readFileSync('node_modules/@excalidraw/excalidraw/'+path,'utf8');
    const patched=patchTableRenderer(code);
    assert.equal(patched.split('.__nmRedrawTables=').length,2);
    assert.equal(patchTableRenderer(patched),null);
  }
  assert.equal(patchTableRenderer('other code'),null);
  assert.throws(()=>tableRenderer().generateBundle(),/Expected one/);
});

test('editing suppresses only the active table, even if another image shares its file',()=>{
  const patched=patchTableRenderer('var _renderStaticScene=({canvas,rc,elementsMap,allElementsMap,visibleElements,scale,appState,renderConfig})=>{return visibleElements;};');
  const render=Function(patched+'return _renderStaticScene;')();
  const canvas={classList:{contains:name=>name==='static'},dataset:{}};
  const table={id:'a',fileId:'same',customData:{richTable:{}}};
  const twin={...table,id:'b'},under={id:'c',type:'rectangle'};
  const scene=Object.freeze([under,table,twin]);
  const config={canvas,visibleElements:scene,renderConfig:{isExporting:false}};
  assert.equal(render(config),scene);
  canvas.dataset.nmEditingTable='a';
  assert.deepEqual(canvas.__nmRedrawTables(),[under,twin]);
  assert.equal(render({...config,renderConfig:{isExporting:true}}),scene);
  assert.equal(config.visibleElements,scene);
  assert.deepEqual(canvas.__nmRedrawTables(),[under,twin]);
  delete canvas.dataset.nmEditingTable;
  assert.equal(canvas.__nmRedrawTables(),scene);
  canvas.dataset.nmEditingTable='c';
  assert.deepEqual(render(config),scene);
});

test('horizontal and vertical resizing alter the grid while retaining equal text scales',()=>{
  const start=tableLayout({cells:[['Happy','周计划'],['A','B']],columnWidths:[100,140]});
  const frame={x:52,y:35,sx:1,sy:1,normalScale:1,angle:0};
  for(const [direction,dx,dy] of [['e',190,0],['w',-40,0],['s',0,75],['n',0,-25],['nw',20,16],['se',-90,-20]]){
    const desired=resizeFrame(frame,start,direction,dx,dy);
    const fit=fitTableFrame(start,desired);
    const saved=tableSVG(fit.table);
    const reopened=tableLayout(fit.table);
    assert.equal(fit.frame.sx,fit.frame.sy);
    const original=frameBox(desired,start),next=frameBox(fit.frame,saved);
    for(const field of ['x','y','width','height'])assert.ok(Math.abs(next[field]-original[field])<.005,direction+' '+field);
    assert.equal(saved.width,reopened.width);
    assert.equal(saved.height,reopened.height);
  }
});

test('old stretched frames keep their location, and shrinking then enlarging recovers the original scale',()=>{
  const layout=tableLayout({cells:[['a','b'],['c','d']]});
  const first=fitTableFrame(layout,{x:50,y:70,sx:1.75,sy:1,normalScale:1,angle:.35});
  assert.equal(first.frame.sx,first.frame.sy);
  assert.deepEqual(first.table.columnWidths,[245,245]);
  const small=fitTableFrame(layout,{x:50,y:70,sx:.6,sy:.6,normalScale:1,angle:0});
  assert.equal(small.frame.sx,.6);
  const full=fitTableFrame(tableLayout(small.table),{...small.frame,sx:1,sy:1});
  assert.equal(full.frame.sx,1);
  assert.equal(full.frame.sy,1);
});

test('layout and SVG use per-cell weight, preserve whitespace and identical line breaks',()=>{
  const weights=[];
  const measure=(text,size,bold)=>{weights.push(bold);return text.length*(bold?12:9);};
  const table={cells:[['123456'],['123456'],['A  B']],header:true,columnWidths:[76]};
  const layout=tableLayout(table,measure);
  assert.equal(layout.cells[0].lines.length,2);
  assert.equal(layout.cells[1].lines.length,1);
  assert.ok(weights.includes(true)&&weights.includes(false));
  const saved=tableSVG(table,measure);
  assert.equal(saved.height,layout.height);
  assert.match(saved.svg,/xml:space="preserve"/);
  assert.match(saved.svg,/A  B/);
});
