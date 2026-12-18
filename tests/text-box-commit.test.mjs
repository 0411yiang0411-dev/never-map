import test from 'node:test';
import assert from 'node:assert/strict';
import {plainTextFrame} from '../src/text-box-model.mjs';

const source={originalText:'原始内容1234\n第二行',text:'原始\n内容\n1234\n第二行',fontSize:20,angle:0};
const measure=(text,width)=>{
  const perLine=Math.max(1,Math.floor(width/20));
  const lines=[];
  for(const line of text.split('\n')){
    for(let i=0;i<line.length;i+=perLine)lines.push(line.slice(i,i+perLine));
  }
  return {text:lines.join('\n'),height:lines.length*25};
};

test('a narrower frame wraps at the same font size; widening discards only soft wraps',()=>{
  const small=plainTextFrame(source,{x:2,y:4,width:40,height:60},'e',measure);
  assert.equal(small.text,'原始\n内容\n12\n34\n第二\n行');
  assert.equal(small.originalText,source.originalText);
  assert.equal(small.height,150);
  assert.equal(small.autoResize,false);
  assert.ok(!('fontSize' in small));
  const wide=plainTextFrame({...source,...small},{x:2,y:4,width:370,height:160},'e',measure);
  assert.equal(wide.text,source.originalText);
  assert.equal(wide.height,160);
  assert.equal(wide.width,370);
});

test('north and west handles anchor opposite edges when minimum sizes are reached',()=>{
  const box={x:45,y:10,width:10,height:15};
  const west=plainTextFrame(source,box,'w',measure);
  assert.equal(west.x+west.width,55);
  assert.equal(west.width,source.fontSize);
  const north=plainTextFrame(source,{...box,width:240},'n',measure);
  assert.equal(north.y+north.height,25);
  assert.equal(north.height,50);
  const south=plainTextFrame(source,{...box,width:240,height:170},'s',measure);
  assert.equal(south.y,10);
  assert.equal(south.height,170);
});

function opposite(box,edge,angle){
  const x=(edge.includes('w')?1:-1)*box.width/2,y=(edge.includes('n')?1:-1)*box.height/2;
  return [box.x+box.width/2+x*Math.cos(angle)-y*Math.sin(angle),
    box.y+box.height/2+x*Math.sin(angle)+y*Math.cos(angle)];
}
test('all corners keep the ratio and opposite anchor, including rotated text, without clipping',()=>{
  const box={x:500,y:620,width:80,height:40};
  for(const angle of [0,Math.PI/4,Math.PI])for(const edge of ['nw','ne','sw','se']){
    const frame=plainTextFrame({...source,angle},box,edge,measure);
    assert.equal(frame.width/frame.height,2);
    assert.ok(frame.height>=measure(source.originalText,frame.width).height);
    const before=opposite(box,edge,angle),after=opposite(frame,edge,angle);
    assert.ok(Math.hypot(after[0]-before[0],after[1]-before[1])<1e-6);
  }
});

test('native text can exceed the rich-note bitmap limit without changing its ratio',()=>{
  const area={x:0,y:0,width:5000,height:25};
  const frame=plainTextFrame(source,area,'se',measure);
  assert.equal(frame.height,50);
  assert.equal(frame.width,10000);
  assert.throws(()=>plainTextFrame(source,{...area,width:NaN},'e',measure));
});
