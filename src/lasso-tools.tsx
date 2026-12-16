import {useEffect,useState} from 'react';
import {CaptureUpdateAction,getCommonBounds} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import {enclosedBounds} from './selection-geometry.mjs';

export function LassoTools({api}:{api:ExcalidrawImperativeAPI|null}){
  const [active,setActive]=useState(false);
  useEffect(()=>{
    if(!api)return;let polygon:number[][]=[],pointer=-1,overlay:SVGSVGElement|null=null,path:SVGPathElement|null=null;
    const unsubscribe=api.onChange((elements,app)=>{setActive(app.activeTool.type==='custom'&&app.activeTool.customType==='lasso');});
    const stop=(e:PointerEvent)=>{e.preventDefault();e.stopImmediatePropagation();};
    const point=(e:PointerEvent)=>{const app=api.getAppState();return [(e.clientX-app.offsetLeft)/app.zoom.value-app.scrollX,(e.clientY-app.offsetTop)/app.zoom.value-app.scrollY];};
    const down=(e:PointerEvent)=>{const app=api.getAppState();if((e.pointerType==='touch'&&document.documentElement.dataset.nmTouch!=='edit')||e.button!==0||app.activeTool.type!=='custom'||app.activeTool.customType!=='lasso'||!(e.target instanceof Element)||!e.target.matches('.excalidraw canvas'))return;
      stop(e);pointer=e.pointerId;polygon=[point(e)];const ns='http://www.w3.org/2000/svg';overlay=document.createElementNS(ns,'svg');overlay.classList.add('nm-lasso-preview');path=document.createElementNS(ns,'path');overlay.appendChild(path);document.body.appendChild(overlay);try{e.target.setPointerCapture(pointer);}catch{}
    };
    const move=(e:PointerEvent)=>{if(e.pointerId!==pointer)return;stop(e);polygon.push(point(e));const app=api.getAppState();path?.setAttribute('d',polygon.map((p,i)=>`${i?'L':'M'}${(p[0]+app.scrollX)*app.zoom.value+app.offsetLeft},${(p[1]+app.scrollY)*app.zoom.value+app.offsetTop}`).join(' ')+'Z');};
    const up=(e:PointerEvent)=>{if(e.pointerId!==pointer)return;stop(e);if(e.type==='pointerup'&&polygon.length>2){const elements=api.getSceneElements(),map=new Map(elements.map(e=>[e.id,e])),ids:Record<string,true>={};
        for(const element of elements)if(!element.isDeleted&&!element.locked&&enclosedBounds(getCommonBounds([element],map),polygon))ids[element.id]=true;
        // Keep groups and bound text together when the enclosing shape is picked.
        const groups=new Set(elements.filter(e=>ids[e.id]).flatMap(e=>e.groupIds));
        for(const e of elements)if(!e.isDeleted&&!e.locked&&(e.groupIds.some(g=>groups.has(g))||(e.type==='text'&&e.containerId&&ids[e.containerId])))ids[e.id]=true;
        api.setActiveTool({type:'selection'});api.updateScene({appState:{selectedElementIds:ids,selectedGroupIds:Object.fromEntries([...groups].map(g=>[g,true]))},captureUpdate:CaptureUpdateAction.NEVER});
      }pointer=-1;overlay?.remove();overlay=null;};
    for(const [name,fn] of [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up]] as const)document.addEventListener(name,fn,{capture:true,passive:false});
    return()=>{unsubscribe();overlay?.remove();for(const [name,fn] of [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up]] as const)document.removeEventListener(name,fn,true);};
  },[api]);
  return <><button className="nm-lasso-tool" aria-label="套索选择" title="套索选择" aria-pressed={active} disabled={!api} onClick={()=>api?.setActiveTool(active?{type:'selection'}:{type:'custom',customType:'lasso'})}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path strokeDasharray="2.4 2.4" d="M18.8 15.2c1.5-1.2 2.4-2.7 2.1-4.5-.6-3.6-5.3-6-10.3-5.3S2 9.4 2.6 13s5.2 5.7 10.3 5.1c1.3-.2 2.5-.5 3.5-.9"/><path d="M15.8 15.2c-2.2.4-2.8 2.8-1.5 4.2s3.8 1.3 4.6-.5c1-2.1-1.1-3.7-3.1-3.7Z"/><path d="M18.1 20c-.2 1.3-1.1 2-2.8 2"/></svg></button>
  </>;
}
