export function availableRoom(width,height,side,rect){
  const room={left:8,top:8,right:width-8,bottom:height-8};
  if(!rect?.width||!rect?.height)return room;
  if(side==='left')room.left=rect.right+8;
  else if(side==='right')room.right=rect.left-8;
  else if(side==='bottom'||height-rect.bottom<=rect.top)room.bottom=rect.top-8;
  else room.top=rect.bottom+8;
  return room;
}

export function fitSurface(room,width,height){
  const scale=Math.min(1,(room.right-room.left)/Math.max(1,width),(room.bottom-room.top)/Math.max(1,height));
  return {width:Math.ceil(width*scale),height:Math.ceil(height*scale),scale};
}

const clamp=(v,min,max)=>Math.round(Math.max(min,Math.min(v,max)));
export function placeFlyout(room,trigger,width,height,side,screenHeight){
  const {left,top,right,bottom}=room;
  const x=side==='left'?left:side==='right'?right-width:trigger.left+(trigger.width-width)/2;
  const y=side==='left'||side==='right'?trigger.top+(trigger.height-height)/2:
    (top>8?top:bottom-height);
  return {x:clamp(x,left,right-width),y:clamp(y,Math.min(top,Math.max(6,screenHeight-height-6)),bottom-height)};
}

// Prefer a free side of the selection, then the least obstructive corner.
// Preserve access to the trigger even when the selection fills the viewport.
export function avoidSelection(room,pos,w,h,bounds,bars){
  const [left,top,right,bottom]=bounds;
  const obstacles=[...bars,{left,top,right,bottom}];
  const xs=[pos.x,room.left,room.right-w,left-w-9,right+9];
  const ys=[pos.y,room.top,room.bottom-h,top-h-9,bottom+9];
  for(const r of bars){xs.push(r.left-w-6,r.right+6);ys.push(r.top-h-6,r.bottom+6)}
  let best=pos,score=Infinity;
  for(const xx of xs)for(const yy of ys){
    const x=clamp(xx,room.left,room.right-w),y=clamp(yy,room.top,room.bottom-h);
    const cost=obstacles.reduce((total,r,i)=>{
      const dx=Math.max(0,Math.min(x+w,r.right+4)-Math.max(x,r.left-4));
      const dy=Math.max(0,Math.min(y+h,r.bottom+4)-Math.max(y,r.top-4));
      return total+dx*dy*(i===bars.length?1:100);
    },Math.hypot(pos.x-x,pos.y-y)*.01);
    if(cost<score){score=cost;best={x,y}}
  }
  return best;
}
