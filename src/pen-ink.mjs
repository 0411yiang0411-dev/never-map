import {inkWidth} from './pen-pressure.mjs';

// Match pressureGeometry's winding (counterclockwise discs and joins) so a batch
// is filled once without pinholes. The previous vertices are never smoothed.
export function paintPendingInk(ctx,stroke){
  const {points,pressures,settings}=stroke;
  if(!ctx||stroke.drawn>=points.length)return;
  ctx.beginPath();
  for(let i=stroke.drawn;i<points.length;i++){
    const [x,y]=points[i],r=inkWidth(pressures[i],settings)/2;
    ctx.moveTo(x+r,y);
    ctx.arc(x,y,r,0,-Math.PI*2,true);
    if(i){
      const [px,py]=points[i-1],len=Math.hypot(x-px,y-py),pr=stroke.lastRadius;
      if(len){
        const nx=-(y-py)/len,ny=(x-px)/len;
        ctx.moveTo(px+nx*pr,py+ny*pr);
        ctx.lineTo(x+nx*r,y+ny*r);
        ctx.lineTo(x-nx*r,y-ny*r);
        ctx.lineTo(px-nx*pr,py-ny*pr);
        ctx.closePath();
      }
    }
    stroke.lastRadius=r;
  }
  ctx.fill();
  stroke.drawn=points.length;
}

// The same backing store serves consecutive strokes. Leave the preview in the
// DOM only while drawing / handing off to Excalidraw, as sync checks this class.
export function createInkPreview(){
  let canvas,ctx,frame=0,previous;
  function clear(){
    if(frame){cancelAnimationFrame(frame);frame=0;}
    if(!previous)return;
    const {minX,maxX,minY,maxY,settings}=previous;
    const margin=settings.width/2+2/previous.scale;
    ctx?.clearRect(minX-margin,minY-margin,maxX-minX+margin*2,maxY-minY+margin*2);
    previous=null;
    canvas.remove();
  }
  function begin(stroke,canvasFilter){
    clear();
    if(!canvas){
      canvas=document.createElement('canvas');
      canvas.className='nm-pen-preview';
      canvas.setAttribute('aria-hidden','true');
    }
    // Cap GPU allocation on high-DPI tablets. Native points retain full precision.
    const dpr=Math.min(window.devicePixelRatio||1,2,Math.sqrt(6_000_000/(innerWidth*innerHeight)));
    const width=Math.ceil(innerWidth*dpr),height=Math.ceil(innerHeight*dpr);
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    canvas.style.width=innerWidth+'px';
    canvas.style.height=innerHeight+'px';
    canvas.style.opacity=String(stroke.opacity/100);
    canvas.style.filter=canvasFilter;
    document.body.appendChild(canvas);
    ctx=ctx||canvas.getContext('2d',{desynchronized:true})||canvas.getContext('2d');
    const v=stroke.view,scale=stroke.scale=dpr*v.zoom;
    ctx?.setTransform(scale,0,0,scale,dpr*(v.offsetLeft+(stroke.x+v.scrollX)*v.zoom),dpr*(v.offsetTop+(stroke.y+v.scrollY)*v.zoom));
    if(ctx)ctx.fillStyle=stroke.color;
    previous=stroke;
  }
  return {
    begin,
    paint(stroke){paintPendingInk(ctx,stroke);},
    finish(){frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(clear);});},
    clear
  };
}
