import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tabletTouch,twoFingerTap} from '../src/device-input.mjs';

const touch=(pointerId,timeStamp,clientX=80*pointerId,clientY=200)=>({
  pointerId,isPrimary:pointerId===1,clientX,clientY,timeStamp,pointerType:'touch',button:0,type:'pointerdown'
});
const up=(...args)=>({...touch(...args),type:'pointerup'});
function start(){
  const pair=twoFingerTap();
  pair.down(touch(1,0));pair.down(touch(2,40));
  return pair;
}

test('tablet scope includes Android slates, iPads and tablet-sized touch displays',()=>{
  const phone={userAgent:'Mozilla/5.0 (Android 14) Chrome Mobile Safari',platform:'Linux',maxTouchPoints:5};
  const screen={width:854,height:390};
  assert.equal(tabletTouch(phone,screen),false);
  assert.equal(tabletTouch({...phone,userAgent:'Android 14 Redmi Pad Safari'},screen),true);
  assert.equal(tabletTouch({...phone,userAgent:'iPad'},screen),true);
  assert.equal(tabletTouch({...phone,platform:'MacIntel'},screen),true);
  assert.equal(tabletTouch(phone,{width:600,height:1024}),true);
});

test('only the second release commits a tap, in either order, with small jitter',()=>{
  for(const [a,b] of [[1,2],[2,1]]){
    const tap=start();
    tap.move(touch(1,55,82,201));
    tap.move(touch(2,80,162,201));
    assert.equal(tap.up(up(a,100)),false);
    assert.equal(tap.pending,true);
    assert.equal(tap.up(up(b,166)),true);
    assert.equal(tap.up(up(b,167)),false);
    assert.equal(tap.pending,false);
  }
});

test('reject delayed joins, long presses, separate taps and staggered releases',()=>{
  for(const [join,first,last] of [[140,155,160],[35,300,342],[60,95,242]]){
    const tap=twoFingerTap();
    tap.down(touch(1,0));tap.down(touch(2,join));
    assert.equal(tap.up(up(1,first)),false);
    assert.equal(tap.up(up(2,last)),false);
  }
  const tap=twoFingerTap();
  for(const time of [0,100,200]){
    tap.down(touch(1,time));
    assert.equal(tap.up(up(1,time+30)),false);
  }
});

test('pans, small pinches, fast swipes, release-only motion and tiny palm splits do not undo',()=>{
  for(const act of [
    t=>t.move(touch(1,55,80,205)),
    t=>{t.move(touch(1,55,78));t.move(touch(2,57,162));},
    t=>t.move({...touch(1,55),getCoalescedEvents:()=>[touch(1,49,99),touch(1,51)]}),
    t=>t.up(up(1,55,91)),
    t=>{t.cancel();t.down(touch(1,30));t.down(touch(2,42,90));}
  ]){
    const tap=start();
    act(tap);
    assert.equal(tap.pending,false);
    assert.equal(tap.up(up(1,80)),false);
    assert.equal(tap.up(up(2,84)),false);
  }
});

test('a third contact, pen, cancelled pointer or interrupted gesture cannot form a new pair',()=>{
  for(const act of [
    t=>t.down(touch(3,50)),
    t=>t.down({...touch(3,50),pointerType:'pen'}),
    t=>{t.up(up(1,50));t.down(touch(3,51));},
    t=>t.up({...up(1,50),type:'pointercancel'}),
    t=>t.up({...up(1,50),type:'lostpointercapture'}),
    t=>t.cancel()
  ]){
    const tap=start();
    act(tap);
    tap.down(touch(4,70));
    assert.equal(tap.pending,false);
    for(const id of [1,2,3,4])assert.equal(tap.up(up(id,110)),false);
  }
});