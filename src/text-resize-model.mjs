export const textEdges=['nw','n','ne','e','se','s','sw','w'];

export function resizableText(elements,app){
  if(app.viewModeEnabled||app.activeTool?.type!=='selection'||app.editingTextElement||
    app.editingLinearElement||app.croppingElementId||app.selectedElementsAreBeingDragged||
    app.resizingElement||app.rotatingElement||app.newElement||app.openDialog||app.contextMenu)return null;
  const ids=Object.keys(app.selectedElementIds||{}).filter(id=>app.selectedElementIds[id]);
  if(ids.length!==1||Object.values(app.selectedGroupIds||{}).some(Boolean))return null;
  const el=elements.find(item=>item.id===ids[0]);
  if(!el||el.isDeleted||el.locked||el.customData?.nmPin||el.containerId||
    !(el.type==='text'||el.type==='image'&&el.customData?.richNote))return null;
  if(![el.x,el.y,el.width,el.height,el.angle].every(Number.isFinite)||el.width<=0||el.height<=0)return null;
  return el;
}

// The native handles are centred 6 CSS pixels outside the text box. Push
// apart very close handles so even a zoomed-out single line has four edges.
export function textScreenBox(box,angle,app){
  const z=app.zoom.value,w=box.width*z,h=box.height*z;
  const cx=app.offsetLeft+(box.x+box.width/2+app.scrollX)*z;
  const cy=app.offsetTop+(box.y+box.height/2+app.scrollY)*z;
  return {cx,cy,w,h,angle,hx:Math.max(14,w/2+6),hy:Math.max(14,h/2+6)};
}

function toLocal(x,y,angle){
  const cos=Math.cos(angle),sin=Math.sin(angle);
  return {x:x*cos+y*sin,y:y*cos-x*sin};
}

export function textHandleAt(screen,x,y,pointerType){
  const p=toLocal(x-screen.cx,y-screen.cy,screen.angle);
  const ax=Math.abs(p.x),ay=Math.abs(p.y);
  const {w,h,hx,hy}=screen;
  // Leave the actual text available for caret placement and movement.
  if(ax<w/2-Math.min(w*.1,1.5)&&ay<h/2-Math.min(h*.1,1.5))return null;
  const margin=pointerType==='mouse'?8:14;
  if(ax>hx+margin||ay>hy+margin)return null;
  // Preserve the rotation handle just above very small text.
  if(ax<10&&p.y< -h/2-16)return null;
  const horizontal=p.x<0?'w':'e',vertical=p.y<0?'n':'s';
  const atX=ax>=Math.max(hx-margin,hx/2);
  const atY=ay>=Math.max(hy-margin,hy/2);
  if(atX&&atY)return vertical+horizontal;
  if(atX)return horizontal;
  if(atY)return vertical;
  if(ay>=Math.min(hy-margin,h/2-1.5)&&ay>=Math.min(2,h/2))return vertical;
  if(ax>=Math.min(hx-margin,w/2-1.5)&&ax>=Math.min(2,w/2))return horizontal;
  return null;
}

export function textResizeCursor(edge,angle){
  const direction=textEdges.indexOf(edge)+Math.round(angle/(Math.PI/4));
  return textEdges[(direction%8+8)%8]+'-resize';
}

// dx and dy are in scene units. Project a corner drag onto the original
// diagonal. Both side lengths share one factor and the opposite anchor is fixed.
export function textResizeBox(source,edge,dx,dy){
  if(!textEdges.includes(edge)||!Number.isFinite(dx)||!Number.isFinite(dy))throw new Error('无法识别文本框拖动位置');
  const {x,y,width:w,height:h,angle}=source;
  const offset=toLocal(dx,dy,angle);
  const signX=edge.includes('e')?1:edge.includes('w')?-1:0;
  const signY=edge.includes('s')?1:edge.includes('n')?-1:0;
  const size=source.fontSize||source.customData?.richNote?.fontSize||12;
  const minW=Math.min(w,Math.max(4,size));
  const minH=Math.min(h,Math.max(4,size*(source.lineHeight||1.2)));
  let width=w,height=h;
  if(signX&&signY){
    const scale=Math.max(minW/w,Math.min(4,h)/h,1+(offset.x*w*signX+offset.y*h*signY)/(w*w+h*h));
    width=w*scale;height=h*scale;
  }else if(signX)width=Math.max(minW,w+offset.x*signX);
  else height=Math.max(minH,h+offset.y*signY);
  const shift=toLocal(signX*(width-w)/2,signY*(height-h)/2,-angle);
  return {x:x+(w-width)/2+shift.x,y:y+(h-height)/2+shift.y,width,height};
}
