import test from 'node:test';
import assert from 'node:assert/strict';
import {dockLocation, dockSide, readPosition} from '../src/dock-position-model.mjs';

test('dock settings stay usable even when storage is missing or damaged', () => {
  for (const bad of [null, '', '{', '{}', '{"side":"top","x":1,"y":0}', '{"side":"right","x":"0","y":0}']) {
    assert.deepEqual(readPosition(bad), {side:'bottom',x:.5,y:1});
  }
  assert.deepEqual(readPosition('{"side":"right","x":5,"y":-1}'), {side:'right',x:1,y:0});
});

test('edges latch with hysteresis on phone and tablet', () => {
  for (const width of [320, 390, 768, 1133]) {
    for(const side of ['left','right']){
      const fromEdge = n => side==='left' ? n : width-n;
      assert.equal(dockSide(fromEdge(32),width,'floating'),side);
      assert.equal(dockSide(fromEdge(54),width,side),side);
      assert.equal(dockSide(fromEdge(84),width,side),'floating');
      assert.equal(dockSide(fromEdge(54),width,'floating'),'floating');
    }
  }
});

test('floating position scales with available travel on rotation and mode changes', () => {
  const area={left:7,right:993,top:8,bottom:704};
  const layout=dockLocation({side:'floating',x:0,y:0},area,{width:486,height:56},{x:132,y:488});
  assert.deepEqual(layout,{left:132,top:488,value:{side:'floating',x:.25,y:.75}});
  const portrait=dockLocation(layout.value,{...area,right:383,bottom:720},{width:376,height:52});
  assert.equal(portrait.left,7);
  assert.equal(portrait.top,503);
  assert.deepEqual(portrait.value,layout.value);
});

test('vertical toolbar snaps flush, clamps its travel, and stays clear of bottom controls', () => {
  const area={left:7,right:383,top:8,bottom:720};
  for(const side of ['left','right']){
    const pos={side,x:.5,y:1};
    const point=dockLocation(pos,area,{width:48,height:504},{x:110,y:774});
    assert.equal(point.left,side==='left'?7:335);
    assert.equal(point.top,216);
    const fullHeight=dockLocation(point.value,area,{width:48,height:712},{x:50,y:-300});
    assert.equal(fullHeight.top,8);
    assert.equal(fullHeight.value.y,0);
  }
});
