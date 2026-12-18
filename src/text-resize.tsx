import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import type {ExcalidrawElement as ElementData} from '@excalidraw/excalidraw/element/types';
import {commitTextBox} from './text-box-commit';
import {resizableText,textEdges,textHandleAt,textResizeBox,textResizeCursor,textScreenBox} from './text-resize-model.mjs';
import './text-resize.css';

type Bounds={x:number;y:number;width:number;height:number};
type Gesture={id:number;edge:string;source:ElementData;startX:number;startY:number;zoom:number;target:HTMLElement};
const labels:Record<string,string>={
  nw:'左上角等比缩放',n:'调整上边高度',ne:'右上角等比缩放',e:'调整右边宽度',
  se:'右下角等比缩放',s:'调整下边高度',sw:'左下角等比缩放',w:'调整左边宽度'
};
const editors='.excalidraw-wysiwyg,.inline-rich-editor,.nm-table-inline,.nm-pin-panel,.nm-pin-placement,.nm-lib-modal[open],dialog[open]';

export function TextResize({api}:{api:Editor|null}){
  const ref=useRef<HTMLDivElement>(null);
  const [message,setMessage]=useState('');
  useLayoutEffect(()=>{
    const surface=ref.current;
    if(!api||!surface)return;
    const doc=document.documentElement;
    const buttons=[...surface.querySelectorAll<HTMLButtonElement>('[data-text-edge]')];
    let drag:Gesture|null=null,committing=false,disposed=false,raf=0,timer=0;
    let current:Bounds|null=null;
    const selected=():ElementData|null=>resizableText(api.getSceneElements(),api.getAppState());
    const draw=(box:Bounds,angle:number)=>{
      const screen=textScreenBox(box,angle,api.getAppState());
      const {cx,cy,hx,hy}=screen;
      surface.hidden=false;
      surface.style.width=hx*2+'px';
      surface.style.height=hy*2+'px';
      surface.style.transform='translate3d('+(cx-hx)+'px,'+(cy-hy)+'px,0) rotate('+angle+'rad)';
      surface.style.setProperty('--text-corner-x',Math.min(hx,22)+'px');
      surface.style.setProperty('--text-corner-y',Math.min(hy,22)+'px');
      surface.style.setProperty('--text-edge-x',Math.min(18,hx*.75)+'px');
      surface.style.setProperty('--text-edge-y',Math.min(18,hy*.75)+'px');
      for(const b of buttons)b.style.cursor=textResizeCursor(b.dataset.textEdge,angle);
    };
    const refresh=()=>{
      if(drag||committing||disposed)return;
      const el=selected();
      if(!el){surface.hidden=true;return;}
      draw(el,el.angle);
    };
    const schedule=()=>{
      if(!raf)raf=requestAnimationFrame(()=>{
        raf=0;
        if(drag&&current)draw(current,drag.source.angle);
        else refresh();
      });
    };
    const stopPreview=()=>{
      delete doc.dataset.nmTextResizing;
      delete surface.dataset.dragging;
      current=null;
      refresh();
    };
    const apply=async(source:ElementData,box:Bounds,edge:string)=>{
      committing=true;
      try{
        await commitTextBox(api,source,box,edge);
        if(!disposed)window.dispatchEvent(new CustomEvent('nm-box-resized',{detail:{api,source}}));
      }
      catch(error){
        if(!disposed){
          setMessage(error instanceof Error?error.message:'无法调整文本框，请重新选择');
          clearTimeout(timer);timer=window.setTimeout(()=>setMessage(''),3200);
        }
      }finally{
        committing=false;
        if(!disposed){stopPreview();schedule();}
      }
    };
    const release=()=>{
      const item=drag;drag=null;
      window.removeEventListener('touchstart',preventTap,true);
      if(item?.target.hasPointerCapture(item.id))item.target.releasePointerCapture(item.id);
    };
    const cancel=()=>{
      if(!drag)return;
      release();stopPreview();
    };
    const down=(e:PointerEvent)=>{
      if(drag||committing||e.button!==0||!e.isPrimary||surface.hidden)return;
      const target=e.target;
      if(!(target instanceof HTMLElement)||(!surface.contains(target)&&!target.matches('.excalidraw canvas')))return;
      if(target.closest('.nm-pin-marker,.nm-pin-panel,.nm-pin-placement')||document.querySelector(editors))return;
      const el=selected();
      if(!el)return;
      const app=api.getAppState(),screen=textScreenBox(el,el.angle,app);
      const edge=target.dataset.textEdge||textHandleAt(screen,e.clientX,e.clientY,e.pointerType);
      if(!edge)return;
      e.preventDefault();e.stopImmediatePropagation();
      try{target.setPointerCapture(e.pointerId);}catch{/* Window listeners still track the active pointer. */}
      drag={id:e.pointerId,source:{...el},startX:e.clientX,startY:e.clientY,zoom:app.zoom.value,target,edge};
      if(e.pointerType==='touch')window.addEventListener('touchstart',preventTap,{passive:false,capture:true});
      doc.dataset.nmTextResizing='true';
      surface.dataset.dragging=edge;
      setMessage('');
    };
    const geometry=(gesture:Gesture,e:PointerEvent)=>{
      const dx=e.clientX-gesture.startX,dy=e.clientY-gesture.startY;
      if(Math.hypot(dx,dy)<2)return null;
      const box=textResizeBox(gesture.source,gesture.edge,dx/gesture.zoom,dy/gesture.zoom);
      if(Math.max(Math.abs(box.width-gesture.source.width),Math.abs(box.height-gesture.source.height))*gesture.zoom<.5)return null;
      return box;
    };
    const move=(e:PointerEvent)=>{
      if(!drag||e.pointerId!==drag.id)return;
      e.preventDefault();e.stopImmediatePropagation();
      current=geometry(drag,e)||drag.source;
      schedule();
    };
    const up=(e:PointerEvent)=>{
      if(!drag||e.pointerId!==drag.id)return;
      e.preventDefault();e.stopImmediatePropagation();
      const gesture=drag,box=geometry(gesture,e);
      release();
      if(!box){stopPreview();return;}
      draw(box,gesture.source.angle);
      void apply(gesture.source,box,gesture.edge);
    };
    const lost=(e:PointerEvent)=>{if(drag?.id===e.pointerId)cancel();};
    const preventTap=(e:TouchEvent)=>{if(drag&&e.cancelable)e.preventDefault();};
    const key=(e:KeyboardEvent)=>{
      if(drag&&e.key==='Escape'){
        e.preventDefault();e.stopImmediatePropagation();cancel();return;
      }
      if(drag||committing||!(e.target instanceof HTMLElement)||!surface.contains(e.target))return;
      const edge=e.target.dataset.textEdge;
      if(!edge||!e.key.startsWith('Arrow'))return;
      e.preventDefault();e.stopImmediatePropagation();
      const el=selected();
      if(!el)return;
      const step=e.shiftKey?10:1;
      const dx=e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0;
      const dy=e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0;
      const box=textResizeBox(el,edge,dx,dy);
      if(box.width!==el.width||box.height!==el.height)void apply(el,box,edge);
    };
    const change=api.onChange((_,app)=>{
      if(!surface.hidden||Object.keys(app.selectedElementIds).length)schedule();
    });
    refresh();
    window.addEventListener('pointerdown',down,true);
    window.addEventListener('pointermove',move,{passive:false,capture:true});
    window.addEventListener('pointerup',up,true);
    window.addEventListener('pointercancel',lost,true);
    window.addEventListener('lostpointercapture',lost,true);
    window.addEventListener('keydown',key,true);
    window.addEventListener('blur',cancel);
    window.addEventListener('resize',schedule);
    return()=>{
      disposed=true;
      release();
      stopPreview();
      change();
      clearTimeout(timer);cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown',down,true);
      window.removeEventListener('pointermove',move,true);
      window.removeEventListener('pointerup',up,true);
      window.removeEventListener('pointercancel',lost,true);
      window.removeEventListener('lostpointercapture',lost,true);
      window.removeEventListener('keydown',key,true);
      window.removeEventListener('blur',cancel);
      window.removeEventListener('resize',schedule);
    };
  },[api]);
  if(!api)return null;
  return createPortal(<>
    <div className="nm-text-resize" hidden ref={ref} role="group" aria-label="调整文本框大小">
      {textEdges.map(edge=><button key={edge} type="button" data-text-edge={edge} aria-label={labels[edge]} title={labels[edge]} />)}
    </div>
    {message&&<div className="nm-text-resize-message" role="status">{message}</div>}
  </>,document.body);
}
