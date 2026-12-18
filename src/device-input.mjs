export function touchView(previous,current,view,allowZoom=true){
  const center=points=>({x:points.reduce((s,p)=>s+p.x,0)/points.length,y:points.reduce((s,p)=>s+p.y,0)/points.length});
  const a=center(previous),b=center(current);let zoom=view.zoom;
  if(allowZoom&&previous.length>=2&&current.length>=2){const distance=p=>Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);const before=distance(previous);if(before>2)zoom=Math.max(.1,Math.min(30,view.zoom*distance(current)/before));}
  return {zoom,scrollX:view.scrollX+(b.x-view.offsetLeft)/zoom-(a.x-view.offsetLeft)/view.zoom,scrollY:view.scrollY+(b.y-view.offsetTop)/zoom-(a.y-view.offsetTop)/view.zoom};
}
const pinchSlop=span=>Math.max(4,span*.03);
export function createTouchGesture(points,view){return {points:points.map(p=>({...p})),view:{...view},pinching:false};}
export function updateTouchGesture(gesture,current){
  if(current.length>=2&&gesture.points.length>=2){const distance=p=>Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);const initial=distance(gesture.points);if(Math.abs(distance(current)-initial)>=pinchSlop(initial))gesture.pinching=true;}
  return touchView(gesture.points,current,gesture.view,gesture.pinching);
}

export function tabletTouch({userAgent,platform,maxTouchPoints},screen){
  return /iPad|Android(?!.*\bMobile\b)/i.test(userAgent)||
    platform==='MacIntel'&&maxTouchPoints>1||Math.min(screen.width,screen.height)>=600;
}

// A two-finger tap only commits once both original contacts are up. Any
// travel, pinch, third contact or interruption invalidates the entire pair.
export function twoFingerTap(){
  const points=new Map();
  let joinedAt=0,releasedAt=null,span=0;
  const distance=()=>{
    const [a,b]=points.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  };
  const cancel=()=>{points.clear();releasedAt=null;span=0;};
  const down=event=>{
    if(event.pointerType!=='touch'||event.button!==0||points.size>1||releasedAt!==null)return cancel();
    if(!points.size){
      if(!event.isPrimary)return;
      joinedAt=event.timeStamp;
    }else if(event.isPrimary||event.timeStamp-joinedAt>130)return cancel();
    const {clientX:x,clientY:y}=event;
    points.set(event.pointerId,{x,y,startX:x,startY:y});
    if(points.size===2){
      span=distance();
      if(span<16)cancel();
    }
  };
  const move=event=>{
    const p=points.get(event.pointerId);
    if(!p)return;
    if(event.timeStamp-joinedAt>320||releasedAt!==null&&event.timeStamp-releasedAt>130)return cancel();
    const moved=sample=>{
      p.x=sample.clientX;p.y=sample.clientY;
      return Math.hypot(p.x-p.startX,p.y-p.startY)>=5||
        points.size===2&&Math.abs(distance()-span)>=pinchSlop(span);
    };
    // Even a quick swipe that returns to the starting point is not a tap.
    if(event.getCoalescedEvents?.().some(moved)||moved(event))cancel();
  };
  const up=event=>{
    if(event.type!=='pointerup'){cancel();return false;}
    move(event);
    if(!points.delete(event.pointerId))return false;
    if(points.size){releasedAt=event.timeStamp;return false;}
    const success=releasedAt!==null;
    cancel();
    return success;
  };
  return {down,move,up,cancel,get pending(){return points.size>0;}};
}
export function useRawPen(tool,button){return tool==='freedraw'&&button===0;}
// Only quantize samples as they enter a new local stroke. Rounding the
// point before comparing it keeps deduplication and bounds consistent.
export const inkCoordinate=value=>Math.round(value*1_000)/1_000||0;
function appendPoint(stroke,sample,view,ending){
  if(Number.isFinite(sample.timeStamp)){
    if(sample.timeStamp<(stroke.lastTimeStamp??-Infinity))return;
    stroke.lastTimeStamp=sample.timeStamp;
  }
  const x=inkCoordinate((sample.clientX-view.offsetLeft)/view.zoom-view.scrollX-stroke.x);
  const y=inkCoordinate((sample.clientY-view.offsetTop)/view.zoom-view.scrollY-stroke.y);
  const last=stroke.points.at(-1);
  if(last&&last[0]===x&&last[1]===y)return;
  const pressure=ending&&sample.pressure===0?(stroke.pressures.at(-1)||.5):Math.max(.01,Math.min(1,sample.pressure||.01));
  stroke.points.push([x,y]);
  stroke.pressures.push(Math.round(pressure*10_000)/10_000);
  stroke.minX=Math.min(stroke.minX??x,x);
  stroke.maxX=Math.max(stroke.maxX??x,x);
  stroke.minY=Math.min(stroke.minY??y,y);
  stroke.maxY=Math.max(stroke.maxY??y,y);
}
export function appendPenSamples(stroke,samples,view,ending=false){
  for(const sample of samples)appendPoint(stroke,sample,view,ending);
}
export function appendPointerEvent(stroke,event,ending=false){
  // Some Android WebViews report both streams with millisecond-rounded times.
  // Replaying the full pointermove history after its raw samples can trace backwards.
  if(event.type==='pointermove'&&stroke.rawThrough!=null&&event.timeStamp<=stroke.rawThrough)return;
  const coalesced=event.getCoalescedEvents?.();
  if(coalesced)for(const sample of coalesced){
    if(event.type==='pointermove'&&stroke.rawThrough!=null&&sample.timeStamp<=stroke.rawThrough)continue;
    appendPoint(stroke,sample,stroke.view,ending);
  }
  appendPoint(stroke,event,stroke.view,ending);
  if(event.type==='pointerrawupdate')stroke.rawThrough=stroke.lastTimeStamp;
}
