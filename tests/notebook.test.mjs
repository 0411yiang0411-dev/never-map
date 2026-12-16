import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchRows,matchRows,template,branch,freeCenter} from '../src/notebook-model.mjs';

test('search indexes visible text, table cells, and rich text once with their canvas targets',()=>{
 const rows=searchRows([{id:'t',text:'☐  weekly Review',type:'text',containerId:'card'},
 {id:'z',type:'text',text:'deleted',isDeleted:true},
 {id:'f',customData:{richTable:{cells:[['周一','会议'],['plan','Notes']]}}},
 {id:'r',customData:{richNote:{blocks:[{type:'rule'},{type:'todo',checked:true,runs:[{text:'跟进'},{text:'客户'}]}]}}}]);
 assert.equal(rows.length,3);
 assert.equal(matchRows(rows,'review WEEK',false)[0].target,'card');
 assert.equal(matchRows(rows,'周一 notes',false)[0].id,'f');
 assert.deepEqual(matchRows(rows,'',true).map(r=>r.done),[false,true]);
 assert.equal(matchRows(rows,'跟进客户',true)[0].block,1);
});
test('map branches point at the actual editable nodes and avoid occupied space',()=>{
 let id=0;
 const [root,a,b,c,...arrows]=template('map',0,0,()=>String(++id),'');
 assert.deepEqual(arrows.map(v=>v.end.id),[a.id,b.id,c.id]);
 assert(arrows.every(e=>e.start.id===root.id));
 const [next,link]=branch(root,[a,b,c],'extra');
 assert.equal(next.x,b.x);assert.equal(next.y-c.y,c.y-b.y);
 assert.equal(link.end.id,next.id);assert.equal(link.start.id,root.id);
 for(const old of [a,b,c])assert(Math.abs(next.y-old.y)>old.height);
});
test('new pages keep clear of existing content and deleted objects do not block placement',()=>{
 const existing=[{x:-200,y:-100,width:500,height:300}];
 const [x]=freeCenter(existing,0,0,560,540);
 assert(x-280>=300);assert.deepEqual(freeCenter([{...existing[0],isDeleted:true}],0,0,560,540),[0,0]);
});
test('journal and writing paper use real local dates and grouped native lines',()=>{
 for(const name of ['journal','paper']){
  const page=template(name,0,0,()=>'group','10月1日');
  assert(page[0].text.includes('10月1日'));assert(page.filter(e=>e.type==='line').every(e=>e.groupIds[0]==='group'));
 }
 assert.equal(template('plan',0,0,()=>'id','').filter(e=>e.customData?.task).length,3);
});
test('renaming the whole bound label keeps its task, target and completion state',()=>{
  const card={type:'rectangle',id:'card',customData:{task:true,taskDone:true}};
  const label={type:'text',containerId:'card',id:'label',text:'核对本周清单'};
  assert.deepEqual(searchRows([label,card]),[{id:'label',target:'card',type:'待办',label:label.text,block:-1,done:true}]);
  assert.equal(searchRows([label,{...card,isDeleted:true}])[0].type,'文字');
  assert.equal(searchRows([{...label,text:'☑  旧版任务'},{...card,customData:{task:true}}])[0].done,true);
  assert.equal(searchRows([{...label,text:'☐'}])[0].label,'未命名待办');
});
