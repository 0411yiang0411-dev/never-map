import test from 'node:test';
import assert from 'node:assert/strict';
import {repairMapCaptions} from '../src/map-captions.mjs';

const box={type:'rectangle',id:'b',customData:{mapNode:true},x:105,y:45,width:184,height:84,boundElements:[{id:'t',type:'text'}]};
const label={type:'text',id:'t',text:'原有主题',textAlign:'center',verticalAlign:'middle',width:56,height:22,x:99,y:99,containerId:'b'};

test('recenter preexisting shifted mind-map captions without changing source data',()=>{
  const input=[box,label],next=repairMapCaptions(input);
  assert.equal(next[0],box);
  assert.deepEqual(next[1],{...label,x:169,y:76});
  assert.equal(input[1].x,99);
  assert.equal(repairMapCaptions(next),next);
});
test('honor manually chosen alignment and exclude unrelated or removed elements',()=>{
  for(const data of [[box,{...label,textAlign:'left',verticalAlign:'top'}],[{...box,customData:null},label],[box,{...label,isDeleted:true}],[box,{...label,containerId:'other'}],[{...box,boundElements:[]},{...label,containerId:null}]]){
    assert.equal(repairMapCaptions(data),data);
  }
  assert.deepEqual(repairMapCaptions([box,{...label,textAlign:'right'}])[1],{...label,textAlign:'right',y:76});
});
