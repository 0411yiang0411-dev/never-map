import {useEffect} from 'react';
import {CaptureUpdateAction,newElementWith} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import {isHandwriting,eraserCandidate,hitsCandidate} from './handwriting-eraser.mjs';

export function HandwritingEraser({api}:{api:ExcalidrawImperativeAPI|null}){
  useEffect(()=>{
    if(!api)return;
    let pointer:number|null=null,previous:number[]=[0,0],frame=0;
    let candidates:ReturnType<typeof eraserCandidate>[]=[],segments:number[][][]=[];
    const erased=new Set<string>();
    // The native hint refers to an Alt modifier from the all-object eraser.
    let active=false;
    const syncHint=()=>{
      const next=api.getAppState().activeTool.type==='eraser';
      if(active===next)return;
      active=next;
      document.documentElement.toggleAttribute('data-nm-eraser',active);
    };
    syncHint();
    const unsubscribe=api.onChange(syncHint);
    const overlay=document.createElement('canvas');
    overlay.className='nm-pen-preview';
    overlay.setAttribute('aria-hidden','true');
    // Mark hits until lift. Changing the native scene mid-sweep would split the
    // history entry or hide it from Excalidraw's uncommitted-element filter.
    const mark=(candidate:ReturnType<typeof eraserCandidate>)=>{
      const app=api.getAppState(),z=app.zoom.value;
      if(!overlay.isConnected){
        overlay.width=innerWidth;overlay.height=innerHeight;
        document.body.appendChild(overlay);
      }
      const ctx=overlay.getContext('2d');
      if(!ctx)return;
      ctx.setTransform(z,0,0,z,app.offsetLeft+app.scrollX*z,app.offsetTop+app.scrollY*z);
      ctx.lineJoin='round';
      ctx.beginPath();
      const [[x,y]]=candidate.points;
      ctx.moveTo(x,y);
      for(const [px,py] of candidate.points)ctx.lineTo(px,py);
      // Selected strokes fade into the board. A broken edge is also legible
      // for red ink, dark mode and people who cannot distinguish the colors.
      ctx.save();
      ctx.setLineDash([5/z,5/z]);
      ctx.lineWidth=candidate.width+6/z;
      ctx.strokeStyle='#6360bf';
      ctx.globalAlpha=.5;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap='round';
      ctx.strokeStyle=app.viewBackgroundColor||'#ffffff';
      ctx.lineWidth=candidate.width+3/z;
      ctx.globalAlpha=.78;
      ctx.stroke();
      ctx.restore();
    };
    const point=(event:PointerEvent)=>{
      const app=api.getAppState();
      return [(event.clientX-app.offsetLeft)/app.zoom.value-app.scrollX,(event.clientY-app.offsetTop)/app.zoom.value-app.scrollY];
    };
    const stop=(event:PointerEvent)=>{event.preventDefault();event.stopImmediatePropagation();};
    const flush=(finished=false)=>{
      if(frame){cancelAnimationFrame(frame);frame=0;}
      const radius=12/api.getAppState().zoom.value;
      if(segments.length){
        for(const candidate of candidates){
          if(erased.has(candidate.element.id)||!hitsCandidate(candidate,segments,radius))continue;
          erased.add(candidate.element.id);
          if(!finished)mark(candidate);
        }
        segments=[];
      }
      if(!finished||!erased.size)return;
      const elements=api.getSceneElementsIncludingDeleted();
      api.updateScene({
        elements:elements.map(e=>erased.has(e.id)&&!e.isDeleted&&!e.locked?newElementWith(e,{isDeleted:true}):e),
        captureUpdate:CaptureUpdateAction.IMMEDIATELY
      });
    };
    const down=(event:PointerEvent)=>{
      if(pointer!==null||(event.pointerType==='touch'&&document.documentElement.dataset.nmTouch!=='edit')||!(event.target instanceof Element)||!event.target.matches('.excalidraw canvas'))return;
      const app=api.getAppState();
      if(app.activeTool.type!=='eraser'&&!(event.pointerType==='pen'&&event.button===5))return;
      stop(event);
      overlay.style.filter=getComputedStyle(event.target).filter;
      pointer=event.pointerId;
      document.documentElement.dataset.nmInking='true';
      previous=point(event);
      candidates=api.getSceneElements().filter(e=>!e.locked&&isHandwriting(e)).map(eraserCandidate);
      segments=[[previous,previous]];
      try{event.target.setPointerCapture(event.pointerId);}catch{}
      flush();
    };
    const sample=(event:PointerEvent)=>{
      const next=point(event);
      if(next[0]===previous[0]&&next[1]===previous[1])return;
      segments.push([previous,next]);
      previous=next;
    };
    const move=(event:PointerEvent)=>{
      if(event.pointerId!==pointer)return;
      stop(event);
      for(const sampleEvent of event.getCoalescedEvents?.()||[])sample(sampleEvent);
      sample(event);
      if(!frame&&segments.length)frame=requestAnimationFrame(()=>{frame=0;flush();});
    };
    const finish=()=>{
      if(pointer===null)return;
      flush(true);
      pointer=null;
      overlay.remove();
      delete document.documentElement.dataset.nmInking;
      candidates=[];
      erased.clear();
    };
    const up=(event:PointerEvent)=>{
      if(event.pointerId!==pointer)return;
      stop(event);
      // Lost capture and pointercancel can report (0,0). Never erase a line
      // back to that synthetic coordinate.
      if(event.type==='pointerup')sample(event);
      finish();
    };
    for(const event of ['blur','pagehide','never-map-pause'])window.addEventListener(event,finish,true);
    document.addEventListener('pointerdown',down,{capture:true,passive:false});
    document.addEventListener('pointermove',move,{capture:true,passive:false});
    document.addEventListener('pointerup',up,true);
    document.addEventListener('pointercancel',up,true);
    document.addEventListener('lostpointercapture',up,true);
    return()=>{
      unsubscribe();
      document.documentElement.removeAttribute('data-nm-eraser');
      finish();
      for(const event of ['blur','pagehide','never-map-pause'])window.removeEventListener(event,finish,true);
      document.removeEventListener('pointerdown',down,true);
      document.removeEventListener('pointermove',move,true);
      document.removeEventListener('pointerup',up,true);
      document.removeEventListener('pointercancel',up,true);
      document.removeEventListener('lostpointercapture',up,true);
    };
  },[api]);
  return null;
}
