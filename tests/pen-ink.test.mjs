import test from 'node:test';
import assert from 'node:assert/strict';
import {paintPendingInk} from '../src/pen-ink.mjs';
import {appendPointerEvent} from '../src/device-input.mjs';
import {penSettings,activePreset,penPresets} from '../src/pen-pressure.mjs';
import {eraserCandidate,hitsCandidate} from '../src/handwriting-eraser.mjs';

const makeStroke=(enabled=true)=>({
  view:{offsetLeft:0,offsetTop:0,zoom:1,scrollX:0,scrollY:0},x:0,y:0,points:[],pressures:[],drawn:0,
  settings:penSettings({enabled,width:4})
});
const point=(x,y,timeStamp,pressure=.5,type='pointermove')=>({clientX:x,clientY:y,timeStamp,pressure,type});

test('raw and move streams can overlap at identical Android timestamps without replaying turns',()=>{
  const stroke=makeStroke(),a=point(0,0,1),b=point(10,0,1),c=point(10,10,1);
  appendPointerEvent(stroke,a);
  appendPointerEvent(stroke,{...c,type:'pointerrawupdate',getCoalescedEvents:()=>[b,c]});
  appendPointerEvent(stroke,{...c,getCoalescedEvents:()=>[a,b,c]});
  appendPointerEvent(stroke,{...point(5,5,2),getCoalescedEvents:()=>[b,c]});
  appendPointerEvent(stroke,point(3,4,3,0,'pointerup'),true);
  assert.deepEqual(stroke.points,[[0,0],[10,0],[10,10],[5,5],[3,4]]);
  assert.deepEqual(stroke.pressures,[.5,.5,.5,.5,.5]);
  assert.deepEqual([stroke.minX,stroke.maxX,stroke.minY,stroke.maxY],[0,10,0,10]);
});

test('pressure and fixed ink paint each accepted point once with one fill per coalesced batch',()=>{
  for(const enabled of [true,false]){
    const stroke=makeStroke(enabled);
    const radii=[];
    let fills=0,lines=0;
    const ctx={beginPath(){},closePath(){},moveTo(){},arc(x,y,r){radii.push(r);},lineTo(){lines++;},fill(){fills++;}};
    for(let i=0;i<500;i++){
      appendPointerEvent(stroke,{...point(2*i+1,0,2*i+1,.9),getCoalescedEvents:()=>[point(2*i,1,2*i,.1)]});
      paintPendingInk(ctx,stroke);
      paintPendingInk(ctx,stroke);
    }
    assert.equal(fills,500);
    assert.equal(radii.length,1000);
    assert.equal(lines,3*999);
    assert.equal(stroke.drawn,1000);
    assert.equal(radii[0]<radii[1],enabled);
  }
});

test('presets recognize existing defaults and distinguish custom pressure curves',()=>{
  assert.equal(activePreset(penSettings()).label,'钢笔');
  for(const preset of penPresets)assert.equal(activePreset({...preset.settings,finger:true}),preset);
  assert.equal(activePreset(penSettings({sensitivity:2})),undefined);
});

test('eraser broad phase skips distant paths, includes long sweeps and invalidates moved ink',()=>{
  const element={type:'freedraw',points:[[0,0],[40,40]],x:100,y:100,angle:0,version:3,strokeWidth:4};
  const candidate=eraserCandidate(element);
  assert.equal(eraserCandidate(element),candidate);
  const far={...candidate,get points(){throw new Error('must skip exact geometry for distant sweeps');}};
  assert.equal(hitsCandidate(far,[[[700,0],[700,600]]],10),false);
  assert.equal(hitsCandidate(candidate,[[[0,120],[500,120]]],10),true);
  assert.equal(hitsCandidate(candidate,[[[101,138],[102,138]]],5),false);
  element.x+=300;
  element.version++;
  assert.notEqual(eraserCandidate(element),candidate);
  assert.equal(hitsCandidate(eraserCandidate(element),[[[98,98],[102,102]]],10),false);
});

test('new local ink rounds before comparing, preserves old samples and shortens fractional traces',()=>{
  const stroke=makeStroke();
  const previous=[-4.987654321,3.2123456789];
  stroke.points.push(previous);
  stroke.pressures.push(.654321);
  appendPointerEvent(stroke,point(1.00001,-.0001,1,.123456));
  appendPointerEvent(stroke,point(1.00002,-.0002,2,.234567));
  appendPointerEvent(stroke,point(1.00077,-.00088,3,.876543));
  assert.deepEqual(stroke.points,[[-4.987654321,3.2123456789],[1,0],[1.001,-.001]]);
  assert.deepEqual(stroke.pressures,[.654321,.1235,.8765]);
  assert.equal(stroke.points[0],previous);
  const rounded=makeStroke(),original={points:[],pressures:[]};
  for(let i=0;i<1000;i++){
    const x=i/3,y=Math.sin(i*.017)*20,p=.4+Math.cos(i*.019)*.3;
    original.points.push([x,y]);original.pressures.push(p);
    appendPointerEvent(rounded,point(x,y,i,p));
    assert.ok(Math.abs(rounded.points[i][0]-x)<=.000501&&Math.abs(rounded.points[i][1]-y)<=.000501);
    assert.ok(Math.abs(rounded.pressures[i]-p)<=.0000501);
  }
  const bytes=({points,pressures})=>JSON.stringify({points,pressures}).length;
  assert.ok(bytes(rounded)<bytes(original)*.55);
});
