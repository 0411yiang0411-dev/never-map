import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boardPage,readBoardView,saveBoardView} from '../src/board-library-model.mjs';

test('a new library opens as a gallery and remembers the local selection',()=>{
  const values=new Map();
  const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
  assert.equal(readBoardView(storage),'gallery');
  assert.ok(saveBoardView('list',storage));
  assert.equal(readBoardView(storage),'list');
  assert.ok(saveBoardView('gallery',storage));
  assert.equal(readBoardView(storage),'gallery');
  const unavailable={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  assert.equal(readBoardView(unavailable),'gallery');
  assert.equal(saveBoardView('list',unavailable),false);
});

test('every item has a reachable page, with complete rows and no clipping',()=>{
  for(const view of ['gallery','list']){
    for(const width of [258,306,307,450,617,618,800,869,870,1008]){
      for(const height of [40,55,75,76,90,119,120,129,130,165,180,210,390,550,810]){
        const ids=[];
        for(let anchor=0;anchor<47;){
          const {start,end,pager,inline,pages,cols,gap,rowHeight}=boardPage(width,height,47,anchor,view);
          assert.ok(start===anchor&&end>anchor);
          assert.equal(pages>1,pager>0);
          assert.ok(rowHeight>=34);
          const rows=Math.ceil((end-start)/cols);
          assert.ok(rows*rowHeight+(rows-1)*gap+(inline?0:pager)<=height);
          if(view==='list')assert.equal(cols,1);
          for(;anchor<end;anchor++)ids.push(anchor);
        }
        assert.deepEqual(ids,Array.from({length:47},(_,i)=>i));
      }
    }
  }
});

test('single page omits controls, a short gallery retains a thumbnail, resized pages keep the anchor',()=>{
  const single=boardPage(1000,558,8,0,'gallery');
  assert.equal(single.cols,4);
  assert.equal(single.pager,0);
  const narrow=boardPage(500,110,40,17,'gallery');
  assert.equal(narrow.compact,true);
  assert.equal(narrow.start,17);
  const rotated=boardPage(900,590,40,narrow.start,'list');
  assert.ok(rotated.start<=17&&rotated.end>17);
  const deleted=boardPage(900,590,2,17,'list');
  assert.equal(deleted.start,0);
  assert.equal(deleted.end,2);
  assert.equal(boardPage(900,590,0,17,'list').pages,1);
});
