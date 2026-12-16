import {useLayoutEffect,useRef,useState,type ReactNode,type RefObject} from 'react';
import {flushSync} from 'react-dom';
import {dockBounds,dockLocation,dockSide,isSide,readPosition} from './dock-position-model.mjs';
import './dock-position.css';

const storageKey='nm-dock-position-v1';
type Side='left'|'right'|'floating'|'bottom';
type Point={x:number;y:number};
type Position=Point&{side:Side};
type Drag={id:number;start:Point;last:Point;original:Position;moved:boolean;offset:Point};
function stored():Position{
  try{return readPosition(localStorage.getItem(storageKey));}
  catch{return readPosition(null);}
}

export function useDockPosition(root:RefObject<HTMLDivElement|null>,close:()=>void):{handle:ReactNode;vertical:boolean;side:Side}{
  const [initial]=useState(stored);
  const [side,setSide]=useState(initial.side);
  const grip=useRef<HTMLButtonElement>(null);
  const dismiss=useRef(close);
  dismiss.current=close;
  useLayoutEffect(()=>{
    const node=root.current,button=grip.current;
    const strip=node?.querySelector<HTMLElement>('.nm-strip');
    if(!node||!button||!strip)return;
    let position=initial,drag:Drag|null=null,frame=0,tap=0,lastBounds='';
    let animation:Animation|undefined;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const viewport=window.visualViewport;
    const measure=()=>{
      const css=getComputedStyle(node);
      const inset=(edge:string)=>parseFloat(css.getPropertyValue('--dock-inset-'+edge))||0;
      const view={x:viewport?.offsetLeft||0,y:viewport?.offsetTop||0,
        width:Math.min(innerWidth,viewport?.width||innerWidth),
        height:Math.min(innerHeight,viewport?.height||innerHeight)};
      const safe={left:inset('l'),top:inset('t'),right:inset('r'),bottom:inset('b')};
      return {vertical:dockBounds(view,safe,'left'),horizontal:dockBounds(view,safe,'floating')};
    };
    let area=measure();
    const animate=(turned=false)=>{
      animation?.cancel();
      if(reduced.matches||!strip.animate)return;
      animation=strip.animate([
        {transform:turned?'scale(.965)':'scale(.987)',opacity:turned ? .84 : 1},
        {transform:'scale(1)',opacity:1}
      ],{duration:turned?160:115,easing:'cubic-bezier(.22,.8,.3,1)'});
    };
    // Only an edge crossing needs a React render. Commit the new grid before
    // measuring it, including when the last pointer sample is the release.
    const orient=(next:Side)=>{
      if(position.side===next)return false;
      const turned=isSide(position.side)!==isSide(next);
      position={...position,side:next};
      node.dataset.dockSide=next;
      flushSync(()=>setSide(next));
      return turned;
    };
    const persist=()=>{
      try{localStorage.setItem(storageKey,JSON.stringify(position));}
      catch{/* The grip remains usable when browser storage is unavailable. */}
    };
    const layout=(anchor?:Point)=>{
      const bounds=isSide(position.side)?area.vertical:area.horizontal;
      const size={width:node.offsetWidth,height:node.offsetHeight};
      if(!size.width||!size.height)return;
      const {left,top,value}=dockLocation(position,bounds,size,anchor);
      if(anchor)position=value;
      node.style.setProperty('--dock-left',left+'px');
      node.style.setProperty('--dock-top',top+'px');
      if(!drag){
        const signature=[position.side,left,top,size.width,size.height].join('/');
        if(signature===lastBounds)return;
        lastBounds=signature;
        window.dispatchEvent(new Event('nm-dock-positioned'));
      }
    };
    const dragTo=(p:Point)=>{
      if(!drag)return;
      const next=dockSide(p,area.horizontal,position.side,{side:drag.original.side,x:drag.start.x});
      const turned=orient(next);
      layout({x:p.x-drag.offset.x,y:p.y-drag.offset.y});
      if(turned)animate(true);
    };
    const refresh=()=>{
      area=measure();
      if(drag?.moved)layout({x:drag.last.x-drag.offset.x,y:drag.last.y-drag.offset.y});
      else layout();
    };
    const reset=()=>{
      if(drag)return;
      dismiss.current();tap=0;
      const next:Position=readPosition(null);
      const turned=orient(next.side);
      position=next;refresh();persist();animate(turned);
    };
    const down=(event:PointerEvent)=>{
      if(drag||event.button!==0||!event.isPrimary)return;
      event.stopPropagation();event.preventDefault();
      dismiss.current();animation?.cancel();area=measure();
      const rect=node.getBoundingClientRect(),start={x:event.clientX,y:event.clientY};
      drag={id:event.pointerId,start,last:start,original:position,moved:false,
        offset:{x:start.x-rect.left,y:start.y-rect.top}};
      try{button.setPointerCapture(event.pointerId);}catch{drag=null;}
    };
    const move=(event:PointerEvent)=>{
      if(!drag||event.pointerId!==drag.id)return;
      event.stopPropagation();event.preventDefault();
      if(!drag.moved){
        if(Math.hypot(event.clientX-drag.start.x,event.clientY-drag.start.y)<4)return;
        drag.moved=true;node.setAttribute('data-dragging','');
      }
      drag.last={x:event.clientX,y:event.clientY};
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(drag)dragTo(drag.last);});
    };
    const release=()=>{
      if(!drag)return;
      const id=drag.id;
      drag=null;cancelAnimationFrame(frame);frame=0;
      node.removeAttribute('data-dragging');
      if(button.hasPointerCapture(id))button.releasePointerCapture(id);
    };
    const cancel=()=>{
      if(!drag)return;
      const original=drag.original;
      release();tap=0;
      orient(original.side);position=original;refresh();
    };
    const finish=(event:PointerEvent)=>{
      if(!drag||event.pointerId!==drag.id)return;
      event.stopPropagation();
      if(event.type!=='pointerup'){cancel();return;}
      const moved=drag.moved||Math.hypot(event.clientX-drag.start.x,event.clientY-drag.start.y)>=4;
      if(moved){
        dragTo({x:event.clientX,y:event.clientY});
        release();tap=0;layout();persist();animate();
      }else{
        release();
        const now=performance.now();
        if(tap&&now-tap<360)reset();else tap=now;
      }
    };
    const keyDown=(event:KeyboardEvent)=>{
      if(drag||!['Enter',' ','Home','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();
      if(!event.key.startsWith('Arrow')){reset();return;}
      dismiss.current();area=measure();
      const rect=node.getBoundingClientRect();
      const step=event.shiftKey?40:12;
      const dx=event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0;
      const dy=event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0;
      const next=event.ctrlKey&&dx?(dx<0?'left':'right'):
        event.ctrlKey&&dy>0?'bottom':!dx&&isSide(position.side)?position.side:'floating';
      const turned=orient(next);
      layout({x:rect.left+dx,y:rect.top+dy});persist();if(turned)animate(true);
    };
    const click=(event:MouseEvent)=>{event.stopPropagation();if(event.detail===0)reset();};
    const double=(event:MouseEvent)=>{event.stopPropagation();event.preventDefault();if(tap)reset();};
    const touchStart=(event:TouchEvent)=>{if(event.cancelable)event.preventDefault();};
    const escape=(event:KeyboardEvent)=>{if(drag&&event.key==='Escape'){event.stopPropagation();event.preventDefault();cancel();}};
    node.dataset.dockSide=position.side;
    layout();
    const observer=new ResizeObserver(refresh);
    observer.observe(node);
    window.addEventListener('resize',refresh);
    viewport?.addEventListener('resize',refresh);viewport?.addEventListener('scroll',refresh);
    window.addEventListener('blur',cancel);window.addEventListener('keydown',escape,true);
    button.addEventListener('touchstart',touchStart,{passive:false});
    button.addEventListener('pointerdown',down);button.addEventListener('pointermove',move);
    for(const e of ['pointerup','pointercancel','lostpointercapture'] as const)button.addEventListener(e,finish);
    button.addEventListener('keydown',keyDown);button.addEventListener('click',click);button.addEventListener('dblclick',double);
    return()=>{
      release();animation?.cancel();observer.disconnect();
      window.removeEventListener('resize',refresh);
      viewport?.removeEventListener('resize',refresh);viewport?.removeEventListener('scroll',refresh);
      window.removeEventListener('blur',cancel);window.removeEventListener('keydown',escape,true);
      button.removeEventListener('touchstart',touchStart);
      button.removeEventListener('pointerdown',down);button.removeEventListener('pointermove',move);
      for(const e of ['pointerup','pointercancel','lostpointercapture'] as const)button.removeEventListener(e,finish);
      button.removeEventListener('keydown',keyDown);button.removeEventListener('click',click);button.removeEventListener('dblclick',double);
    };
  },[root,initial]);
  const handle=<button ref={grip} type="button" className="nm-dock-grip" aria-label="移动工具栏" title="拖动工具栏 · 靠边吸附 · 双击复位到左侧">
    <svg aria-hidden="true" width="13" height="20" viewBox="0 0 13 20" fill="currentColor">
      {[4,10,16].map(y=><g key={y}><circle cx="3.5" cy={y} r="1.55"/><circle cx="9.5" cy={y} r="1.55"/></g>)}
    </svg>
  </button>;
  return {handle,vertical:isSide(side),side};
}
