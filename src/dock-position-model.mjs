export const isSide=side=>side==='left'||side==='right';
const unit=n=>Math.max(0,Math.min(1,n));

export function readPosition(raw){
  try{
    const pos=JSON.parse(raw);
    if((isSide(pos?.side)||pos?.side==='floating'||pos?.side==='bottom')&&
       Number.isFinite(pos.x)&&Number.isFinite(pos.y)){
      return {side:pos.side,x:unit(pos.x),y:unit(pos.y)};
    }
  }catch{/* A broken local setting must not keep the tools off screen. */}
  return {side:'left',x:0,y:.5};
}

// The vertical rail must leave the native zoom and undo controls reachable.
// A horizontal bar can go all the way down; the controls then move above it.
export function dockBounds(view,insets,side){
  const margin=view.width<=500?5:10;
  return {
    left:view.x+Math.max(margin,insets.left),
    right:view.x+view.width-Math.max(margin,insets.right),
    top:view.y+Math.max(8,insets.top),
    bottom:view.y+view.height-insets.bottom-(isSide(side)?54:8)
  };
}

// Use the pointer rather than the outer ends of a long horizontal toolbar.
// The gap between the enter/release thresholds prevents flipping on jitter.
// A full-width phone bar starts with its grip inside the left snap zone;
// a vertical drag should move that bar until the user pulls towards the edge.
/** @param {{side:string,x:number}|null} [origin] */
export function dockSide(point,area,previous,origin=null){
  const edge=Math.min(40,(area.right-area.left)*.115);
  const foot=Math.min(38,(area.bottom-area.top)*.14);
  const x=point.x-area.left;
  const keepHorizontal=origin&&!isSide(origin.side)&&!isSide(previous)&&
    origin.x-area.left<=edge+8&&x>6&&point.x>=origin.x-8;
  if(!keepHorizontal&&x<=edge+(previous==='left'?30:0))return 'left';
  if(area.right-point.x<=edge+(previous==='right'?30:0))return 'right';
  if(area.bottom-point.y<=foot+(previous==='bottom'?22:0))return 'bottom';
  return 'floating';
}

// Persist a fraction of available travel so the whole bar stays in reach
// through rotation, split-screen changes and tool count changes.
/** @param {{x:number,y:number}|null} [anchor] */
export function dockLocation(position,bounds,size,anchor=null){
  const side=position.side;
  const dx=Math.max(0,bounds.right-bounds.left-size.width);
  const dy=Math.max(0,bounds.bottom-bounds.top-size.height);
  const x=side==='left'?0:side==='right'?1:
    anchor?unit((anchor.x-bounds.left)/(dx||Math.max(1,bounds.right-bounds.left))):unit(position.x);
  const y=side==='bottom'?1:
    anchor?unit((anchor.y-bounds.top)/(dy||Math.max(1,bounds.bottom-bounds.top))):unit(position.y);
  return {
    left:Math.round(bounds.left+dx*x),
    top:Math.round(bounds.top+dy*y),
    value:{side,x,y}
  };
}
