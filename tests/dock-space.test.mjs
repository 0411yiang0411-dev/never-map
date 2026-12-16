import test from 'node:test';
import assert from 'node:assert/strict';
import {availableRoom,avoidSelection,placeFlyout,fitSurface} from '../src/dock-space-model.mjs';

test('all menus leave the dock accessible in either orientation',()=>{
  for(const [w,h] of [[740,360],[390,844],[1171,909],[320,568]]){
    for(const side of ['bottom','floating','left','right']){
      const vertical=side==='left'||side==='right';
      const top=vertical?8:side==='bottom'?h-70:Math.floor(h*.38);
      const left=side==='right'?w-60:8;
      const dock={top,left,right:left+(vertical?52:w-16),bottom:top+60,width:52,height:60};
      const room=availableRoom(w,h,side,dock);
      for(const [ww,hh] of [[620,240],[230,360],[138,94]]){
        const {width,height,scale}=fitSurface(room,ww,hh);
        const {x,y}=placeFlyout(room,dock,width,height,side,h);
        assert(scale>0&&scale<=1);
        assert(x>=room.left&&y>=room.top&&x+width<=room.right&&y+height<=room.bottom);
      }
    }
  }
});

test('the smaller side of an undocked strip is not used for a popup',()=>{
  for(const y of [40,440]){
    const room=availableRoom(834,600,'floating',{width:680,height:60,top:y,bottom:y+60});
    assert(y===40?room.top>y+60:room.bottom<y);
  }
});

test('phone properties avoid the selected label and its editing buttons',()=>{
  const room={left:65,right:381,top:8,bottom:824};
  const pos=avoidSelection(room,{x:65,y:240},300,240,[84,320,335,466],
    [{left:68,right:360,top:208,bottom:306}]);
  assert(pos.y>=466&&pos.y+240<=room.bottom);
});
