import {test} from 'node:test';
import assert from 'node:assert/strict';
import {layoutNote, modelHTML, noteFont} from '../src/rich-layout.mjs';

const content=[{type:'paragraph',runs:[{text:'123',bold:true,highlight:true,underline:true}]}];

test('legacy rich notes keep their original font and default left alignment',()=>{
  const {svg}=layoutNote(content);
  assert.ok(svg.includes('font-family="Arial,Microsoft YaHei,sans-serif"'));
  assert.ok(!svg.includes('translate('));
});

test('center and right align move the glyphs and highlights together on each wrapped line',()=>{
  const options={width:200,padding:0,measure:()=>80};
  const center=layoutNote(content,{...options,textAlign:'center'});
  const right=layoutNote(content,{...options,textAlign:'right'});
  for(const [svg,offsets] of [[center.svg,[20,60]],[right.svg,[40,120]]]){
    for(const x of offsets)assert.equal(svg.split('translate('+x+' 0)').length-1,2);
  }
});

test('rich note font families are whitelisted and a malformed shared value cannot inject SVG',()=>{
  assert.match(noteFont(8),/monospace/);
  assert.match(layoutNote(content,{fontFamily:6}).svg,/font-family="Nunito,/);
  const {svg}=layoutNote(content,{fontFamily:'x" onload="bad',textAlign:'right" onload="bad'});
  assert.ok(!svg.includes('onload'));
  assert.ok(!svg.includes('translate('));
});

test('consecutive numbered paragraphs display the same numbering as the saved drawing',()=>{
  const number={type:'number',runs:[{text:'item'}]};
  const blocks=[number,number,...content,number];
  assert.deepEqual([...modelHTML(blocks).matchAll(/<ol start="(\d+)"/g)].map(m=>m[1]),['1','2','1']);
});
