import test from 'node:test';
import assert from 'node:assert/strict';
import {linkBoxes,portPoint,closestPort,isConnector,linkEnds,nearEnd,movedEnd} from '../src/link-ports.mjs';

const base={x:100,y:150,width:150,height:120};
const rect={...base,id:'box',type:'rectangle'};

test('ports only target standalone text, rich notes, shapes and frames',()=>{
  const raw=[
    {type:'line'},{type:'arrow'},{type:'image'},{type:'image',customData:{richTable:{}}},
    {type:'text',containerId:'rect'},{type:'text',customData:{nmLinkLabel:{}}},
    {type:'ellipse',customData:{nmPin:{}}},{type:'rectangle',isDeleted:true},
    {type:'rectangle',opacity:0},{type:'diamond',width:0},
    {type:'text'},{type:'image',customData:{richNote:{}}},{type:'rectangle'},
    {type:'ellipse'},{type:'diamond'},{type:'frame'},{type:'magicframe'}
  ];
  assert.deepEqual(linkBoxes(raw.map((e,id)=>({...base,...e,id}))).map(b=>b.id),[10,11,12,13,14,15,16]);
});

test('AABB respects rotated shapes and projects four distinct ports',()=>{
  const [box]=linkBoxes([{...rect,angle:Math.PI/2}]);
  assert.ok(Math.abs(box.width-120)<1e-5);
  assert.equal(box.height,150);
  assert.equal(box.x,115);
  assert.equal(box.y,135);
  for(const [side,x,y] of [['n',175,146],['s',175,274],['e',254,210],['w',96,210]]){
    assert.deepEqual(portPoint(rect,side),{x,y,side,id:'box'});
  }
  const [ellipse,diamond]=linkBoxes(['ellipse','diamond'].map(type=>({...rect,type,angle:Math.PI/4})));
  assert.ok(Math.abs(ellipse.width-Math.hypot(150,120)/Math.SQRT2)<1e-6);
  assert.ok(Math.abs(diamond.width-150/Math.SQRT2)<1e-6);
});

test('screen-space hit radius, touch extension, edge segment and stacking order are deterministic',()=>{
  for(const zoom of [.25,1,2,5,20]){
    assert.equal(closestPort([rect],{x:254+19/zoom,y:210},zoom)?.side,'e');
    assert.equal(closestPort([rect],{x:254+22/zoom,y:210},zoom),null);
    assert.equal(closestPort([rect],{x:254+22/zoom,y:210},zoom,26)?.side,'e');
    assert.equal(closestPort([rect],{x:250,y:210},zoom)?.side,'e');
  }
  assert.equal(closestPort([rect,{...rect,id:'top'}],{x:254,y:210}).id,'top');
  assert.equal(closestPort([rect],{x:175,y:210}),null);
});

test('only endpoints of real connectors count, not pen marks, middle points or whole-line drags',()=>{
  const line={type:'line',x:10,y:14,points:[[0,0],[30,10],[100,0]]};
  assert.ok(isConnector(line));
  assert.equal(isConnector({...line,customData:{neverMapPen:true}}),false);
  assert.equal(isConnector({...line,locked:true}),false);
  const before=linkEnds(line);
  assert.equal(nearEnd(before,{x:40,y:24},1,13),null);
  assert.equal(nearEnd(before,{x:110,y:12},1,13),'end');
  assert.equal(movedEnd(before,linkEnds({...line,x:50}),'end',1,true),false);
  assert.equal(movedEnd(before,linkEnds({...line,points:[[0,0],[0,0],[155,22]]}),'end',1,false),true);
  const rotated=linkEnds({...line,angle:Math.PI});
  assert.equal(nearEnd(rotated,{x:110,y:24},1,13),'start');
});