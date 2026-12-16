import {useLayoutEffect,useRef,useState,type ReactNode,type RefObject} from 'react';
import {dockLocation,dockSide,isSide,readPosition} from './dock-position-model.mjs';
import './dock-position.css';

const key='nm-dock-position-v1';
function stored(){
  try{return readPosition(localStorage.getItem(key));}
  catch{return readPosition(null);}
}
type Point={x:number;y:number};

export function useDockPosition(root:RefObject<HTMLDivElement|null>,close:()=>void):{handle:ReactNode;vertical:boolean}{
  const [initial]=useState(stored);
  const [vertical,setVertical]=useState(isSide(initial.side));
  const grip=useRef<HTMLButtonElement>(null);
  const dismiss=useRef(close);
  dismiss.current=close;
  useLayoutEffect(()=>{
    const node=root.current,button=grip.current;
    const strip=node?.querySelector<HTMLElement>('.nm-strip');
    const rail=node?.querySelector<HTMLElement>('.nm-shortcuts');
    if(!node||!button||!strip||!rail)return;
    let position=initial,frame=0,timer=0;
    let drag:{id:number;start:Point;offset:Point;original:typeof initial;moved:boolean;last:Point}|null=null;
    let tap=0,animation:Animation|undefined,previous='';
    let shell:Animation|undefined;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const animate=(morph=false)=>{
      animation?.cancel();
      if(reduced.matches||!strip.animate)return;
      const vertical=isSide(position.side);
      if(morph){
        // Animate only the visible shell. The grip's pointer capture and the
        // dock's measured hit targets remain stable throughout the turn.
        shell?.cancel();
        const inset=vertical?'inset(0 0 68% 0 round 28px)':'inset(0 68% 0 0 round 28px)';
        shell=node.animate([
          {clipPath:inset,borderRadius:'30px'},
          {clipPath:'inset(0 0 0 0 round 24px)',borderRadius:'24px',offset:.63},
          {clipPath:'inset(-26px round 16px)',borderRadius:'16px'}
        ],{duration:220,easing:'cubic-bezier(.22,.84,.29,1)'});
      }
      const x=morph ? .91 : .97,y=morph ? 1.045 : 1.02;
      animation=strip.animate([
        {transform:vertical?`scale(${x},${y})`:`scale(${y},${x})`},
        {transform:vertical?'scale(1.045,.99)':'scale(.99,1.045)',offset:.58},
        {transform:'scale(1)'}
      ],{duration:morph?240:180,easing:'cubic-bezier(.25,.7,.32,1)'});
    };
    const measure=()=>{
      const css=getComputedStyle(node);
      const safe=(edge:string)=>parseFloat(css.getPropertyValue('--dock-inset-'+edge))||0;
      const width=Math.min(innerWidth,window.visualViewport?.width||innerWidth);
      const height=Math.min(innerHeight,window.visualViewport?.height||innerHeight);
      const bottomSpace=document.querySelector('.excalidraw--mobile')&&width<640?124:64;
      const area={left:7+safe('l'),right:width-7-safe('r'),top:8+safe('t'),bottom:height-bottomSpace-safe('b')};
      const room=Math.max(35,area.bottom-area.top);
      node.style.setProperty('--dock-room-x',Math.max(42,area.right-area.left)+'px');
      node.style.setProperty('--dock-room-y',room+'px');
      node.toggleAttribute('data-dock-short',room<470);
      return area;
    };
    let bounds=measure();
    const notify=()=>{
      clearTimeout(timer);
      timer=window.setTimeout(()=>{
        if(drag)return;
        const rect=node.getBoundingClientRect();
        const token=[position.side,rect.x,rect.y,rect.width,rect.height].join('/');
        if(token===previous)return;
        previous=token;window.dispatchEvent(new Event('nm-dock-positioned'));
      },85);
    };
    const revealTool=()=>{
      const short=node.hasAttribute('data-dock-short');
      const viewport=short?strip:rail;
      rail.toggleAttribute('data-overflow',!short&&rail.scrollHeight>rail.clientHeight);
      const selected=rail.querySelector<HTMLElement>('[aria-pressed=true]');
      if(!selected||viewport.scrollHeight<=viewport.clientHeight)return;
      const y=selected.offsetTop+(short?rail.offsetTop:0);
      const topPadding=short?button.offsetHeight+1:0;
      if(y<viewport.scrollTop+topPadding)viewport.scrollTop=y-topPadding;
      else if(y+selected.offsetHeight>viewport.scrollTop+viewport.clientHeight)
        viewport.scrollTop=y+selected.offsetHeight-viewport.clientHeight;
    };
    const layout=(point?:Point)=>{
      const old=node.dataset.dockSide;
      const side=position.side;
      if(old!==side){
        node.dataset.dockSide=side;
        const v=isSide(side);
        setVertical(v);
        strip.scrollTop=0;
        if(v){rail.scrollLeft=0;rail.style.removeProperty('--cell');}
        else rail.scrollTop=0;
      }
      if(side!=='bottom'&&node.offsetWidth){
        const offset=drag?.offset;
        const anchor=point&&offset?{
          x:point.x-(isSide(side)?node.offsetWidth/2:offset.x),
          y:point.y-(isSide(side)?16:node.offsetHeight/2)
        }:null;
        const result=dockLocation(position,bounds,{width:node.offsetWidth,height:node.offsetHeight},anchor);
        node.style.setProperty('--dock-left',result.left+'px');
        node.style.setProperty('--dock-top',result.top+'px');
        if(point)position=result.value;
      }
      if(old&&old!==side&&isSide(old)!==isSide(side))animate(true);
      if(!drag){if(isSide(side))revealTool();notify();}
    };
    // A full-width phone toolbar starts with its grip inside the snap zone.
    // Allow a vertical drag until the grip is moved towards the left edge.
    const sideAt=(x:number,start:Point)=>{
      const side=dockSide(x,bounds.right+7,position.side);
      return side==='left'&&!isSide(position.side)&&start.x<50&&x>14&&x>=start.x-7
        ? 'floating' : side;
    };
    const schedule=()=>{
      if(!frame)frame=requestAnimationFrame(()=>{
        frame=0;
        if(drag?.moved){
          const point=drag.last;
          position={...position,side:sideAt(point.x,drag.start)};
          layout(point);
        }else{bounds=measure();layout();}
      });
    };
    const persist=()=>{try{localStorage.setItem(key,JSON.stringify(position));}catch{/* In-memory position still works. */}};
    const reset=()=>{
      if(drag)return;
      dismiss.current();tap=0;position=readPosition(null);layout();persist();animate(true);
    };
    const down=(event:PointerEvent)=>{
      if(drag||event.button!==0||!event.isPrimary)return;
      event.stopPropagation();event.preventDefault();
      dismiss.current();bounds=measure();
      const rect=node.getBoundingClientRect();
      const start={x:event.clientX,y:event.clientY};
      drag={id:event.pointerId,start,last:start,original:position,moved:false,offset:{x:start.x-rect.left,y:start.y-rect.top}};
      try{button.setPointerCapture(event.pointerId);}catch{drag=null;}
    };
    const move=(event:PointerEvent)=>{
      if(event.pointerId!==drag?.id||!drag)return;
      event.stopPropagation();event.preventDefault();
      if(!drag.moved&&Math.hypot(event.clientX-drag.start.x,event.clientY-drag.start.y)<4)return;
      drag.moved=true;drag.last={x:event.clientX,y:event.clientY};
      if(!node.hasAttribute('data-dragging'))node.setAttribute('data-dragging','');
      schedule();
    };
    const finish=(event:PointerEvent)=>{
      if(!drag||event.pointerId!==drag.id)return;
      event.stopPropagation();
      cancelAnimationFrame(frame);frame=0;
      const ended=drag;
      if(event.type==='pointercancel'||event.type==='lostpointercapture')position=ended.original;
      else if(ended.moved){
        position={...position,side:sideAt(event.clientX,ended.start)};
        layout({x:event.clientX,y:event.clientY});
      }
      drag=null;
      node.removeAttribute('data-dragging');
      if(button.hasPointerCapture(event.pointerId))button.releasePointerCapture(event.pointerId);
      if(ended.moved){
        tap=0;layout();persist();animate();
      }else if(event.type==='pointerup'){
        const now=performance.now();
        if(tap&&now-tap<380)reset();else tap=now;
      }
    };
    const keyDown=(event:KeyboardEvent)=>{
      if(drag||!['Enter',' ','Home','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();
      if(!event.key.startsWith('Arrow')){reset();return;}
      dismiss.current();bounds=measure();
      const rect=node.getBoundingClientRect();
      const step=event.shiftKey?40:12;
      const dx=event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0;
      const dy=event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0;
      const side=dx?(event.ctrlKey?(dx<0?'left':'right'):'floating'):isSide(position.side)?position.side:'floating';
      position={...position,side};
      layout();
      position=dockLocation(position,bounds,{width:node.offsetWidth,height:node.offsetHeight},{x:rect.left+dx,y:rect.top+dy}).value;
      layout();persist();
    };
    const click=(event:MouseEvent)=>{event.stopPropagation();if(event.detail===0&&!drag)reset();};
    const double=(event:MouseEvent)=>{event.stopPropagation();event.preventDefault();if(position.side!=='bottom'&&tap)reset();};
    // Suppress the delayed compatibility click. After a touch reset the grip
    // moves away and Android can dispatch that click to the underlying canvas.
    const touchStart=(event:TouchEvent)=>{if(event.cancelable)event.preventDefault();};
    button.addEventListener('touchstart',touchStart,{passive:false});
    button.addEventListener('pointerdown',down);
    button.addEventListener('pointermove',move);
    for(const e of ['pointerup','pointercancel','lostpointercapture'] as const)button.addEventListener(e,finish);
    button.addEventListener('keydown',keyDown);
    button.addEventListener('click',click);
    button.addEventListener('dblclick',double);
    layout();
    const observer=new ResizeObserver(schedule);observer.observe(node);observer.observe(rail);
    const tools=new MutationObserver(()=>{if(isSide(position.side))schedule();});
    tools.observe(rail,{childList:true,subtree:true,attributeFilter:['aria-pressed']});
    window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);
    return()=>{
      observer.disconnect();tools.disconnect();cancelAnimationFrame(frame);clearTimeout(timer);animation?.cancel();shell?.cancel();
      button.removeEventListener('touchstart',touchStart);
      button.removeEventListener('pointerdown',down);
      button.removeEventListener('pointermove',move);
      for(const e of ['pointerup','pointercancel','lostpointercapture'] as const)button.removeEventListener(e,finish);
      button.removeEventListener('keydown',keyDown);button.removeEventListener('click',click);button.removeEventListener('dblclick',double);
      window.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('resize',schedule);
    };
  },[root,initial]);
  const handle=<button ref={grip} type="button" className="nm-dock-grip" aria-label="移动工具栏" title="拖动工具栏 · 靠边竖排 · 双击回到底部">
    <svg aria-hidden="true" width="13" height="20" viewBox="0 0 13 20" fill="currentColor">
      {[4,10,16].map(y=><g key={y}><circle cx="3.5" cy={y} r="1.55"/><circle cx="9.5" cy={y} r="1.55"/></g>)}
    </svg>
  </button>;
  return {handle,vertical};
}
