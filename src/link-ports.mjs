import {linearWorldPoints} from './auto-align.mjs';

export const portSides=['n','e','s','w'];
const shapes=new Set(['rectangle','ellipse','diamond','frame','magicframe']);
export function linkBoxes(elements){
  const boxes=[];
  for(const e of elements){
    const d=e.customData;
    if(e.isDeleted||d?.nmLinkLabel||d?.nmPin||d?.richTable||e.opacity===0)continue;
    if(!shapes.has(e.type)&&!(e.type==='text'&&!e.containerId)&&!(e.type==='image'&&d?.richNote))continue;
    if(!(e.width>0&&e.height>0)||![e.x,e.y,e.width,e.height].every(Number.isFinite))continue;
    let width=e.width,height=e.height;
    if(e.angle){
      const c=Math.abs(Math.cos(e.angle)),s=Math.abs(Math.sin(e.angle));
      const extent=e.type==='ellipse'?Math.hypot:e.type==='diamond'?Math.max:(a,b)=>a+b;
      width=extent(c*e.width,s*e.height);
      height=extent(s*e.width,c*e.height);
    }
    boxes.push({id:e.id,x:e.x+(e.width-width)/2,y:e.y+(e.height-height)/2,width,height});
  }
  return boxes;
}

export function portPoint(box,side,gap=4){
  const x=side==='w'?box.x-gap:side==='e'?box.x+box.width+gap:box.x+box.width/2;
  const y=side==='n'?box.y-gap:side==='s'?box.y+box.height+gap:box.y+box.height/2;
  return {x,y,side,id:box.id};
}

// Radius is in screen pixels. At high zoom also accept the short segment
// joining the visible port to the edge itself. Prefer the topmost exact tie.
export function closestPort(boxes,point,zoom=1,radius=20){
  const reach=radius/Math.max(.1,zoom);
  let best=null,score=reach*reach;
  for(let i=boxes.length-1;i>=0;i--){
    const box=boxes[i],pad=reach+4;
    if(point.x<box.x-pad||point.y<box.y-pad||point.x>box.x+box.width+pad||point.y>box.y+box.height+pad)continue;
    for(const side of portSides){
      const port=portPoint(box,side);
      const dx=Math.max(0,Math.abs(point.x-port.x)-(side==='e'&&point.x<port.x||side==='w'&&point.x>port.x?4:0));
      const dy=Math.max(0,Math.abs(point.y-port.y)-(side==='s'&&point.y<port.y||side==='n'&&point.y>port.y?4:0));
      const d=dx*dx+dy*dy;
      if(d<score||!best&&d===score){best=port;score=d;}
    }
  }
  return best;
}

export function isConnector(e){
  return !!e&&!e.isDeleted&&!e.locked&&(e.type==='line'||e.type==='arrow')&&
    !e.customData?.neverMapPen&&e.points?.length>=2;
}

export function linkEnds(e){
  const points=linearWorldPoints(e);
  const p=([x,y])=>({x,y});
  return {start:p(points[0]),end:p(points[points.length-1])};
}

export function nearEnd(ends,point,zoom,radius){
  const d=p=>Math.hypot(p.x-point.x,p.y-point.y)*zoom;
  const a=d(ends.start),b=d(ends.end);
  return Math.min(a,b)<=radius?(a<b?'start':'end'):null;
}

// A move of the whole connector can start next to its tip. Never reinterpret
// the same displacement at both ends as an endpoint edit.
export function movedEnd(before,after,end,zoom,editing){
  const other=end==='start'?'end':'start';
  const delta=k=>({x:after[k].x-before[k].x,y:after[k].y-before[k].y});
  const d=delta(end),o=delta(other);
  if(Math.hypot(d.x,d.y)*zoom<1||Math.hypot(d.x-o.x,d.y-o.y)*zoom<1)return false;
  return editing||Math.hypot(o.x,o.y)*zoom<1;
}
