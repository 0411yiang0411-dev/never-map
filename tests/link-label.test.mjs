import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {labelMetrics,linkAnchor} from '../src/link-label-model.mjs';
import {patchLinkLabels} from '../src/link-label-renderer.mjs';

test('labels use half the travelled distance, even on unequal bends and repeated points',()=>{
  const layout=labelMetrics([[0,0],[10,0],[10,0],[10,170],[30,170]],16);
  assert.deepEqual([layout.x,layout.y,layout.length],[10,90,200]);
  assert.equal(layout.width,116);
  assert.equal(labelMetrics([[10,20],[10,20]],16).x,10);
});

test('vertical connectors wrap like horizontal ones and their screen hit area follows rotation',()=>{
  assert.equal(labelMetrics([[0,0],[0,400]],18).width,labelMetrics([[0,0],[400,0]],18).width);
  const m=linkAnchor({x:30,y:15,points:[[0,0],[400,0]],angle:Math.PI/2},18,[230,65]);
  assert.equal(m.x,230);assert.equal(m.y,15);assert.ok(m.distance<1e-5);
  assert.equal(labelMetrics([[0,0],[4,0]],16).width,64);
  assert.ok(labelMetrics([[0,0],[9000,0]],20).width<=320);
});

test('rounded paths use curve samples and hit testing shares the same point',()=>{
  const points=[[0,0],[60,60],[160,-10],[220,40]],m=labelMetrics(points,16,true);
  assert.ok(m.length>labelMetrics(points).length);
  assert.ok(labelMetrics(points,16,true,[m.x,m.y]).distance<1e-5);
});

for(const mode of ['dev','prod'])test('pinned Excalidraw '+mode+' receives both hooks exactly once',()=>{
  const dir=new URL('../node_modules/@excalidraw/excalidraw/dist/'+mode+'/',import.meta.url);
  const hits=readdirSync(dir).filter(n=>n.endsWith('.js')).map(n=>patchLinkLabels(readFileSync(new URL(n,dir),'utf8'))).filter(Boolean);
  assert.equal(hits.length,1);
  assert.equal(hits[0].split('customData?.nmLinkLabel').length,3);
});
