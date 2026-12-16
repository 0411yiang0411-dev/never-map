import test from 'node:test';
import assert from 'node:assert/strict';
import {tableLayout} from '../src/table-model.mjs';
import {tableSpot,tableDividers,tableFrame,frameBox,resizeFrame,tableDelta,wheelPixels,edgeVelocity,tableCellAt} from '../src/table-navigation.mjs';
test('wheel normalizes line/page scrolling and shift horizontal panning',()=>{
  assert.deepEqual(wheelPixels({deltaX:0,deltaY:3,deltaMode:1,shiftKey:false},600),{x:0,y:48});
  assert.deepEqual(wheelPixels({deltaX:0,deltaY:1,deltaMode:2,shiftKey:true},600),{x:600,y:0});
});
test('edge scrolling is idle inside viewport and bounded outside in both directions',()=>{
  const view={left:200,right:1000,top:60,bottom:700};
  assert.deepEqual(edgeVelocity({x:500,y:350},view),{x:0,y:0});
  assert.deepEqual(edgeVelocity({x:1100,y:800},view),{x:720,y:720});
  assert.deepEqual(edgeVelocity({x:100,y:0},view),{x:-720,y:-720});
  assert.equal(edgeVelocity({x:500,y:676},view).y,360);
});
test('selection hit testing follows scroll position, zoom and merged geometry',()=>{
  const layout={width:200,height:200,cells:[{r:0,c:0,x:0,y:0,width:200,height:100},{r:1,c:0,x:0,y:100,width:100,height:100},{r:1,c:1,x:100,y:100,width:100,height:100}]};
  const position={left:20,top:-60,sx:2,sy:2,angle:0};
  assert.equal(tableCellAt({x:230,y:190},position,layout).c,1);
  assert.equal(tableCellAt({x:230,y:0},position,layout).r,0);
  assert.equal(tableCellAt({x:500,y:500},position,layout).r,1);
  assert.equal(tableCellAt({x:-100,y:-100},position,layout).r,0);
  assert.equal(tableCellAt({x:-230,y:170},{...position,angle:Math.PI/2},layout).c,1);
});

test('divider targets end at merged cells and continue only on visible grid segments',()=>{
  const layout=tableLayout({cells:Array.from({length:3},()=>['','','']),merges:[{r:0,c:0,rows:2,columns:2}]});
  const lines=tableDividers(layout);
  assert.equal(lines.length,4);
  assert.deepEqual(lines.find(l=>l.axis==='column'&&l.index===0),{axis:'column',index:0,offset:140,start:88,length:44});
  assert.deepEqual(lines.find(l=>l.axis==='row'&&l.index===0),{axis:'row',index:0,offset:44,start:280,length:140});
});
test('table conversion and 8-way resizing preserve the opposite anchor under rotation',()=>{
  const layout={width:420,height:176};
  const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' vs '+expected);
  for(const angle of [0,.37,Math.PI/2,-.7]){
    const source={x:-87,y:91,width:610,height:245,angle,customData:{richTable:{}}};
    const frame=tableFrame(source,layout),box=frameBox(frame,layout);
    for (const key of ['x','y','width','height'])near(box[key],source[key]);
    for(const edge of ['w','e','n','s','nw','ne','sw','se']){
      const change=tableDelta(edge.includes('w')?-20:20,edge.includes('n')?-16:16,-angle);
      const result=resizeFrame(frame,layout,edge,change.x,change.y);
      const size=frameBox(result,layout),origin=tableDelta(result.x-frame.x,result.y-frame.y,angle);
      near(size.width,610+(/[ew]/.test(edge)?20:0));
      near(size.height,245+(/[ns]/.test(edge)?16:0));
      near(origin.x,edge.includes('w')?-20:0);
      near(origin.y,edge.includes('n')?-16:0);
    }
    const min=resizeFrame(frame,layout,'nw',1e6,1e6);
    assert.ok(min.sx>0&&min.sy>0);
  }
});

test('new tables prefer their centre, move to a nearby opening, and ignore removed items',()=>{
  const target={x:0,y:0,width:420,height:176};
  const node={x:128,y:36,width:164,height:104};
  assert.deepEqual(tableSpot(target,[{...node,isDeleted:true}]),{x:0,y:0});
  const spot=tableSpot(target,[node],30);
  assert.equal(spot.x,0);
  assert.equal(Math.abs(spot.y),170);
  const blocked=tableSpot(target,[node,{x:0,y:150,width:420,height:160}],30);
  assert.equal(blocked.y,-170);
});
test('nearby space considers rotated nodes and a dense working area',()=>{
  const rect={x:0,y:0,width:420,height:176};
  const node={x:40,y:108,width:300,height:40,angle:Math.PI/2};
  const moved=tableSpot(rect,[node],20);
  assert.ok(moved.y+176<=-42||moved.y>=298||moved.x+420<=150||moved.x>=230);
  const stack=Array.from({length:240},(_,i)=>({x:(i%20-10)*90,y:(Math.floor(i/20)-6)*90,width:89,height:89}));
  const empty=tableSpot(rect,stack,30);
  for(const a of stack)assert.ok(empty.x+450<=a.x||empty.x>=a.x+119||empty.y+206<=a.y||empty.y>=a.y+119);
});
