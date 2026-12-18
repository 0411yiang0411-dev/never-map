import {useEffect,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {CaptureUpdateAction,convertToExcalidrawElements} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import {appendPointerEvent,inkCoordinate,createTouchGesture,updateTouchGesture,useRawPen,tabletTouch,twoFingerTap} from './device-input.mjs';
import {penSettings} from './pen-pressure.mjs';
import {createInkPreview} from './pen-ink.mjs';
import {PenSettings} from './pen-settings';
import {placeTextareaCaret} from './text-caret';

// Excalidraw starts editing on the second touchstart. Android then sends
// compatibility mouse events for that same gesture, opening a second editor
// and immediately blurring both. Suppress only the touchend that opened one.
function preserveTouchEditor(){
  let candidate:Touch|null=null,frame=0;
  let previous:Touch|null=null,expires=0;
  const nearby=(a:Touch,b:Touch)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)<=26;
  const editor=()=>document.querySelector<HTMLTextAreaElement>('textarea.excalidraw-wysiwyg');
  const down=(event:TouchEvent)=>{
    candidate=event.touches.length===1&&event.target instanceof HTMLCanvasElement&&
      event.target.closest('.excalidraw')&&!editor()?event.touches[0]:null;
    if(!candidate){previous=null;return;}
    // The native double-tap handler checks time only. A quick tap after a
    // drag, pinch or tap elsewhere must not open an editor at this new point.
    if(event.timeStamp<expires&&(!previous||!nearby(candidate,previous))){
      candidate=null;event.stopPropagation();return;
    }
    expires=event.timeStamp+300;
    previous=null;
  };
  const cancel=()=>{candidate=null;};
  const up=(event:TouchEvent)=>{
    const start=candidate;
    candidate=null;
    if(!start||event.touches.length||event.changedTouches[0]?.identifier!==start.identifier)return;
    if(nearby(start,event.changedTouches[0]))previous=start;
    const textarea=editor();
    if(!textarea)return;
    if(event.cancelable)event.preventDefault();
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{
      if(textarea.isConnected&&document.activeElement===textarea)placeTextareaCaret(textarea,start.clientX,start.clientY);
    });});
  };
  document.addEventListener('touchstart',down,{capture:true,passive:true});
  document.addEventListener('touchcancel',cancel,true);
  document.addEventListener('touchend',up,{capture:true,passive:false});
  return()=>{
    cancelAnimationFrame(frame);
    document.removeEventListener('touchstart',down,true);
    document.removeEventListener('touchcancel',cancel,true);
    document.removeEventListener('touchend',up,true);
  };
}

const key='never-map-pen-settings';
function loadSettings(){
  try{
    const value=JSON.parse(localStorage.getItem(key)||'{}');
    return {...penSettings(value),finger:value.finger===true};
  }catch{return {...penSettings(),finger:false};}
}

export function DeviceInput({api}:{api:ExcalidrawImperativeAPI|null}){
  useEffect(preserveTouchEditor,[]);
  const [settings,setSettings]=useState(loadSettings);
  const settingsRef=useRef(settings);
  settingsRef.current=settings;
  const changeSettings=(value:typeof settings)=>{
    const next={...penSettings(value),finger:value.finger===true};
    settingsRef.current=next;
    setSettings(next);
    try{localStorage.setItem(key,JSON.stringify(next));}catch{/* Private mode still allows drawing. */}
  };
  useEffect(()=>{
    if(!api)return;
    const touches=new Map<number,{x:number;y:number}>(),palms=new Set<number>();
    const preview=createInkPreview();
    const undoTap=twoFingerTap();
    const permitsUndo=()=>{
      const a=api.getAppState(),flags=document.documentElement.dataset;
      return flags.nmTouch!=='edit'&&flags.nmPinPlacing!=='true'&&flags.nmTextResizing!=='true'&&flags.nmInking!=='true'&&
        !a.viewModeEnabled&&!a.openDialog&&!a.openMenu&&!a.openSidebar&&!a.contextMenu&&!a.editingTextElement&&
        !a.editingLinearElement&&!a.croppingElementId&&!a.selectedElementsAreBeingDragged&&!a.resizingElement&&
        !a.newElement&&!a.multiElement&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')&&
        !document.querySelector('.canvas[data-loading=true],.nm-notebook[data-expanded=true],dialog[open],.canvas-name-modal,.nm-cloud-panel,.inline-rich-editor,.nm-table-inline,.excalidraw-wysiwyg,.nm-pin-placement,.nm-pin-panel');
    };
    let pen:any=null,touchFrame=0,gesture:any=null,nativePen:number|null=null;
    const view=()=>{
      const app=api.getAppState();
      return {scrollX:app.scrollX,scrollY:app.scrollY,zoom:app.zoom.value,offsetLeft:app.offsetLeft,offsetTop:app.offsetTop};
    };
    const surface=(target:EventTarget|null)=>target instanceof Element&&(target.matches('.excalidraw canvas')||!!target.closest('.nm-table-inline,.inline-rich-editor'));
    const stop=(event:PointerEvent)=>{event.preventDefault();event.stopImmediatePropagation();};
    const capture=(event:PointerEvent)=>{try{(event.target as Element).setPointerCapture(event.pointerId);}catch{}};
    const release=(event:PointerEvent)=>{try{(event.target as Element).releasePointerCapture(event.pointerId);}catch{}};
    const flushTouch=()=>{
      if(touchFrame){cancelAnimationFrame(touchFrame);touchFrame=0;}
      // Suppress only sub-threshold jitter. Once a drag or pinch starts, the
      // original gesture baseline still includes all of the first movements.
      if(!gesture||!touches.size||undoTap.pending)return;
      const next=updateTouchGesture(gesture,[...touches.values()]);
      const current=view();
      if(next.scrollX===current.scrollX&&next.scrollY===current.scrollY&&next.zoom===current.zoom)return;
      api.updateScene({appState:{scrollX:next.scrollX,scrollY:next.scrollY,zoom:{value:next.zoom as any}},captureUpdate:CaptureUpdateAction.NEVER});
    };
    const resetGesture=()=>{gesture=touches.size?createTouchGesture([...touches.values()],view()):null;};
    const sample=(event:PointerEvent,ending=false)=>{
      appendPointerEvent(pen,event,ending);
      preview.paint(pen);
      if(pen.finger){pen.clientX=event.clientX;pen.clientY=event.clientY;}
    };
    const raw=(input:Event)=>{
      const event=input as PointerEvent;
      if(pen?.id===event.pointerId)sample(event);
    };
    const begin=(event:PointerEvent)=>{
      const app=api.getAppState(),v=view();
      pen={
        id:event.pointerId,finger:event.pointerType==='touch',view:v,settings:penSettings(settingsRef.current),
        x:(event.clientX-v.offsetLeft)/v.zoom-v.scrollX,y:(event.clientY-v.offsetTop)/v.zoom-v.scrollY,
        color:app.currentItemStrokeColor,opacity:app.currentItemOpacity,points:[],pressures:[],drawn:0
      };
      document.documentElement.dataset.nmInking='true';
      capture(event);
      preview.begin(pen,getComputedStyle(event.target as Element).filter);
      sample(event);
      // Avoid high-frequency hover events when there is no active stroke.
      if('onpointerrawupdate' in window)document.addEventListener('pointerrawupdate',raw,true);
    };
    const finish=(commit=true)=>{
      if(!pen)return;
      const stroke=pen;
      pen=null;
      document.removeEventListener('pointerrawupdate',raw,true);
      delete document.documentElement.dataset.nmInking;
      if(!commit){preview.clear();return;}
      // Both fixed and pressure ink update the native scene exactly once.
      // Coordinates, bounds and pressures are already final, so no rescan or
      // intermediate scene snapshots are needed, even on a long stroke.
      const {x,y,points,pressures,color,opacity,settings:s}=stroke;
      const [base]=convertToExcalidrawElements([{
        type:'line',x:inkCoordinate(x),y:inkCoordinate(y),points:[[0,0]],strokeColor:color,strokeWidth:s.width,opacity,
        roughness:0,roundness:null,strokeStyle:'solid',startArrowhead:null,endArrowhead:null
      }]);
      // Excalidraw may filter out single-point elements on restore.
      if(points.length===1){points.push([.001,.001]);pressures.push(pressures[0]);stroke.maxX=stroke.maxY=.001;}
      // A converted standalone element has no position in this board yet.
      // The host assigns its final stacking index in updateScene.
      const geometry={index:null,points,lastCommittedPoint:points[points.length-1],
        width:inkCoordinate(stroke.maxX-stroke.minX),height:inkCoordinate(stroke.maxY-stroke.minY)};
      const element=s.enabled
        ?{...base,...geometry,type:'freedraw',pressures,simulatePressure:false,customData:{neverMapPen:true,pressurePenV2:{settings:s}}}
        :{...base,...geometry,customData:{neverMapPen:true,rawPenV2:true}};
      try{
        api.updateScene({elements:[...api.getSceneElements(),element as any],captureUpdate:CaptureUpdateAction.IMMEDIATELY});
      }finally{preview.finish();}
    };
    const down=(event:PointerEvent)=>{
      const interactive=event.target instanceof HTMLCanvasElement&&event.target.matches('.excalidraw canvas.interactive');
      if(undoTap.pending&&(!interactive||event.pointerType!=='touch'))undoTap.cancel();
      if(!surface(event.target))return;
      const isCanvas=(event.target as Element).matches('.excalidraw canvas');
      if(event.pointerType==='touch'){
        // Leave controls in an active inline editor available to the soft keyboard.
        // Never hand a palm event through to the editor during a real pen stroke.
        if(!pen&&nativePen===null&&!touches.size){
          if(!isCanvas)return;
          if(document.documentElement.dataset.nmTouch==='edit'){
            const app=api.getAppState();
            if(app.activeTool.type!=='freedraw'){
              // A stylus automatically enables Excalidraw's pen-only mode.
              // Honor explicit finger editing before this same down reaches the canvas.
              if(interactive&&event.isPrimary&&!palms.size&&app.penMode&&!app.viewModeEnabled){
                flushSync(()=>api.updateScene({appState:{penMode:false},captureUpdate:CaptureUpdateAction.NEVER}));
              }
              return;
            }
          }
        }
        stop(event);
        if(nativePen!==null||pen&&!pen.finger){palms.add(event.pointerId);return;}
        if(pen?.finger){
          // A second finger takes over an uncommitted finger stroke for pinch.
          touches.set(pen.id,{x:pen.clientX,y:pen.clientY});
          finish(false);
        }else if(!touches.size&&isCanvas&&settingsRef.current.finger&&useRawPen(api.getAppState().activeTool.type,event.button)){
          begin(event);
          return;
        }
        if(interactive&&!palms.size&&(!touches.size||undoTap.pending)&&tabletTouch(navigator,screen)&&permitsUndo())
          undoTap.down(event);
        else undoTap.cancel();
        flushTouch();
        touches.set(event.pointerId,{x:event.clientX,y:event.clientY});
        resetGesture();
        capture(event);
        return;
      }
      if(event.pointerType!=='pen'||!isCanvas)return;
      if(pen?.finger){palms.add(pen.id);finish(false);}
      flushTouch();
      for(const id of touches.keys())palms.add(id);
      touches.clear();
      resetGesture();
      if(!useRawPen(api.getAppState().activeTool.type,event.button)){nativePen=event.pointerId;return;}
      stop(event);
      if(!pen)begin(event);
    };
    const move=(event:PointerEvent)=>{
      if(pen?.id===event.pointerId){stop(event);sample(event);return;}
      if(palms.has(event.pointerId)){stop(event);return;}
      if(event.pointerType==='touch'&&(touches.has(event.pointerId)||pen||nativePen!==null)){
        stop(event);
        if(pen||nativePen!==null)return;
        if(undoTap.pending)undoTap.move(event);
        touches.set(event.pointerId,{x:event.clientX,y:event.clientY});
        if(!touchFrame)touchFrame=requestAnimationFrame(()=>{touchFrame=0;flushTouch();});
      }
    };
    const up=(event:PointerEvent)=>{
      if(nativePen===event.pointerId){nativePen=null;return;}
      if(pen?.id===event.pointerId){
        stop(event);
        if(event.type==='pointerup')sample(event,true);
        finish();
        release(event);
        return;
      }
      if(palms.delete(event.pointerId)){stop(event);release(event);return;}
      if(event.pointerType==='touch'&&(touches.has(event.pointerId)||pen||nativePen!==null)){
        stop(event);
        flushTouch();
        const undo=undoTap.pending&&undoTap.up(event);
        touches.delete(event.pointerId);
        resetGesture();
        release(event);
        if(undo&&!touches.size&&!pen&&nativePen===null&&permitsUndo()&&event.target instanceof Element){
          // Use the same history as the native undo button, including redo.
          event.target.closest('.excalidraw')?.querySelector<HTMLButtonElement>('button[data-testid="button-undo"]:enabled')?.click();
        }
      }
    };
    const blur=()=>{
      finish();flushTouch();undoTap.cancel();
      touches.clear();palms.clear();gesture=null;nativePen=null;
    };
    const visibility=()=>{if(document.hidden)blur();};
    const warn=(event:BeforeUnloadEvent)=>{if(pen){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',warn);
    for(const event of ['blur','pagehide','never-map-pause'])window.addEventListener(event,blur,true);
    document.addEventListener('visibilitychange',visibility,true);
    document.addEventListener('pointerdown',down,{capture:true,passive:false});
    document.addEventListener('pointermove',move,{capture:true,passive:false});
    document.addEventListener('pointerup',up,true);
    document.addEventListener('pointercancel',up,true);
    document.addEventListener('lostpointercapture',up,true);
    return()=>{
      finish();
      preview.clear();
      if(touchFrame)cancelAnimationFrame(touchFrame);
      document.removeEventListener('pointerdown',down,true);
      document.removeEventListener('pointermove',move,true);
      document.removeEventListener('pointerup',up,true);
      document.removeEventListener('pointercancel',up,true);
      document.removeEventListener('lostpointercapture',up,true);
      for(const event of ['blur','pagehide','never-map-pause'])window.removeEventListener(event,blur,true);
      document.removeEventListener('visibilitychange',visibility,true);
      window.removeEventListener('beforeunload',warn);
    };
  },[api]);
  return <PenSettings api={api} settings={settings} onChange={changeSettings}/>;
}
