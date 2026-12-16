import test from 'node:test';
import assert from 'node:assert/strict';
import {dockBounds,dockLocation,dockSide,isSide,readPosition} from '../src/dock-position-model.mjs';

const none={left:0,top:0,right:0,bottom:0};
const bounds=(width,height,side='floating')=>dockBounds({width,height,x:0,y:0},none,side);

test('old user positions remain valid; missing or malformed preferences reset to the left',()=>{
  for(const raw of [null,'','{}','{','{"side":"top","x":0,"y":1}','{"side":"right","x":"0","y":1}']){
    assert.deepEqual(readPosition(raw),{side:'left',x:0,y:.5});
  }
  for(const side of ['left','right','floating','bottom']){
    assert.deepEqual(readPosition(JSON.stringify({side,x:9,y:-2})),{side,x:1,y:0});
  }
});

test('both sides and the bottom have distinct snap and release distances',()=>{
  for(const width of [320,390,768,1133]){
    const area=bounds(width,520);
    for(const side of ['left','right']){
      const p=delta=>({x:side==='left'?delta:width-delta,y:180});
      assert.equal(dockSide(p(32),area,'floating'),side);
      assert.equal(dockSide(p(55),area,side),side);
      assert.equal(dockSide(p(86),area,side),'floating');
      assert.equal(dockSide(p(55),area,'floating'),'floating');
    }
    const at=y=>({x:width/2,y});
    assert.equal(dockSide(at(485),area,'left'),'bottom');
    assert.equal(dockSide(at(459),area,'bottom'),'bottom');
    assert.equal(dockSide(at(459),area,'floating'),'floating');
    assert.equal(dockSide(at(418),area,'bottom'),'floating');
  }
});

test('lifting a phone-wide bar vertically does not snap its leftmost handle',()=>{
  const area=bounds(320,560);
  const origin={x:26,side:'bottom'};
  assert.equal(dockSide({x:26,y:245},area,'bottom',origin),'floating');
  assert.equal(dockSide({x:23,y:145},area,'floating',origin),'floating');
  assert.equal(dockSide({x:12,y:145},area,'floating',origin),'left');
  assert.equal(dockSide({x:26,y:550},area,'floating',origin),'bottom');
});

test('the long axis stays inside the visible safe area after resizing or changing tools',()=>{
  const insets={left:19,top:16,right:18,bottom:13};
  for(const [width,height] of [[320,568],[568,320],[790,240],[1280,800]]){
    for(const side of ['left','right','floating','bottom']){
      const area=dockBounds({width,height,x:25,y:10},insets,side);
      const size=isSide(side)?{width:80,height:120}:{width:251,height:80};
      const position={side,x:.5,y:.5};
      for(const at of [{x:-1700,y:2200},{x:1100,y:-400},{x:104,y:72}]){
        const result=dockLocation(position,area,size,at);
        assert.deepEqual(dockLocation(result.value,area,size),result);
        assert.ok(result.left>=area.left&&result.top>=area.top);
        assert.ok(result.left+size.width<=area.right&&result.top+size.height<=area.bottom);
        if(isSide(side))assert.equal(area.bottom,height+10-insets.bottom-54);
        if(side==='left')assert.equal(result.left,area.left);
        if(side==='right')assert.equal(result.left+size.width,area.right);
        if(side==='bottom')assert.equal(result.top+size.height,height+10-insets.bottom-8);
      }
    }
  }
});

test('relative placement survives rotation and full-width layouts',()=>{
  const initial={side:'floating',x:0,y:0};
  const result=dockLocation(initial,bounds(1000,728),{width:480,height:72},{x:135,y:488});
  assert.deepEqual(result.value,{side:'floating',x:.25,y:.75});
  const restored=dockLocation(result.value,bounds(390,800),{width:380,height:84});
  assert.equal(restored.left,5);
  assert.equal(restored.top,533);
  assert.deepEqual(restored.value,result.value);
  assert.deepEqual(dockLocation(restored.value,bounds(1000,728),{width:480,height:72}),result);
});
