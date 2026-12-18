import test from 'node:test';
import assert from 'node:assert/strict';
import {fitRichFrame, layoutNote} from '../src/rich-layout.mjs';

const paragraphs = [{ type:'paragraph', runs:[{ text:'中文标题', bold:true }, { text:'第二行' }] }];
const draw = (width, minHeight) => layoutNote(paragraphs, {
  width, minHeight, fontSize:20, padding:0, inline:true, measure:() => 20,
});
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);

test('full line boxes for wrapped Chinese text, blank lines and explicit frame heights', () => {
  assert.equal(draw(80,0).height,62);
  assert.equal(draw(80,47).height,62);
  assert.equal(draw(80,210).height,210);
  assert.equal(draw(180,0).height,31);
  const blank = {type:'paragraph',runs:[{text:''}]};
  const text = layoutNote([...paragraphs,blank,blank], {fontSize:20, width:300, inline:true, padding:0});
  assert.equal(text.height,93);
});

test('list markers leave room for a Chinese character at maximum font size', () => {
  for (const type of ['bullet','number','todo']) {
    const layout=layoutNote([{type,runs:[{text:'文'}]}], {
      fontSize:64, width:32, inline:true,padding:0,measure:()=>64,
    });
    assert.ok(layout.width >= 2.6*64);
  }
});

test('opposite edges stay fixed when reflow requires a taller rectangle', () => {
  const requested={x:5,y:92,width:80,height:8};
  const north=fitRichFrame(requested,'n',0,draw);
  assert.equal(north.layout.height,62);
  assert.equal(north.y+north.layout.height,100);
  assert.equal(north.x,5);
  for(const edge of ['e','s','w']){
    const result=fitRichFrame(requested,edge,0,draw);
    assert.equal(result.x,5);
    assert.equal(result.y,92);
    assert.equal(result.layout.width,80);
    assert.equal(result.layout.height,62);
    assert.match(result.layout.svg,/font-size="20"/);
  }
});

test('four corners keep the same aspect, font and opposite screen point after rotation', () => {
  const box={x:30,y:100,width:40,height:20};
  const point=(x,y,w,h,edge,t)=>{
    const dx=(edge.includes('w')?1:-1)*w/2,dy=(edge.includes('n')?1:-1)*h/2;
    return [x+w/2+dx*Math.cos(t)-dy*Math.sin(t),y+h/2+dx*Math.sin(t)+dy*Math.cos(t)];
  };
  for(const edge of ['ne','nw','sw','se'])for(const angle of [0,.62,-.95]){
    const {x,y,layout}=fitRichFrame(box,edge,angle,draw);
    close(layout.width/layout.height,2);
    assert.ok(layout.width>=124 && layout.width<125);
    assert.match(layout.svg,/font-size="20"/);
    const before=point(box.x,box.y,box.width,box.height,edge,angle);
    const after=point(x,y,layout.width,layout.height,edge,angle);
    close(before[0],after[0]);
    close(before[1],after[1]);
  }
});

test('explicitly grown frames persist and native text can opt out of the SVG width cap', () => {
  const box={x:30,y:60,width:560,height:188};
  const {layout,x,y}=fitRichFrame(box,'se',0,draw);
  assert.deepEqual({x,y,width:layout.width,height:layout.height},box);
  const plain=fitRichFrame({...box,height:5}, 'se',0,(width,height)=>({width,height:Math.max(60,height)}),Infinity);
  assert.equal(plain.layout.width,6720);
});
