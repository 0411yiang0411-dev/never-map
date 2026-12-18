import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {CaptureUpdateAction,convertToExcalidrawElements,FONT_FAMILY,newElementWith,restoreElements} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import type {ExcalidrawElement,ExcalidrawLinearElement as Link,ExcalidrawTextElement as Label} from '@excalidraw/excalidraw/element/types';
import {dockSpace} from './dock-space';
import {textRoom} from './side-text-tools.position.mjs';
import {linkAnchor} from './link-label-model.mjs';
import './link-label.css';

const isLine=(el?:ExcalidrawElement):el is Link=>el?.type==='arrow'||el?.type==='line';
const textOf=(label?:Label)=>label?.originalText||label?.text||'';
const DEFAULT_SIZE=16;
type Edit={link:Link;label?:Label};

function findLabel(elements:readonly ExcalidrawElement[],link:Link){
  const id=link.boundElements?.find(b=>b.type==='text')?.id;
  return elements.find((e):e is Label=>e.type==='text'&&!e.isDeleted&&
    (e.containerId===link.id||e.id===id&&!e.containerId));
}

// Measure only a detached connector and label. Feeding originalText back into
// native wrapping lets narrower routes expand again without hard line breaks.
function layout(link:Link,label:Label){
  const text=textOf(label);
  const [,measured]=restoreElements([
    {...link,frameId:null,index:null,groupIds:[],elbowed:false,startBinding:null,endBinding:null,
      boundElements:[{type:'text',id:label.id}]},
    {...label,frameId:null,index:null,groupIds:[],boundElements:null,autoResize:true,text,originalText:text},
  ],null,{refreshDimensions:true,repairBindings:true});
  if(measured?.type!=='text')throw new Error('无法计算标注尺寸');
  const center=linkAnchor(link,label.fontSize);
  const {width,height}=measured;
  return {x:center.x-width/2,y:center.y-height/2,width,height,text:measured.text};
}

export function reflowLinkLabel(link:Link,label:Label):Label {
  if(!label.customData?.nmLinkLabel||label.containerId!==link.id||label.isDeleted||link.isDeleted)return label;
  const next=layout(link,label);
  if(next.text===label.text && next.x===label.x && next.y===label.y &&
    next.width===label.width && next.height===label.height)return label;
  return newElementWith(label,next);
}

function commit(api:Editor,edit:Edit,value:string){
  const text=value.replace(/\r\n?/g,'\n').trim();
  if(text===textOf(edit.label))return;
  const elements=api.getSceneElementsIncludingDeleted();
  const link=elements.find(e=>e.id===edit.link.id);
  if(!isLine(link)||link.isDeleted||link.locked||api.getAppState().viewModeEnabled)
    throw new Error('连线不可编辑');
  const previous=findLabel(elements,link);
  if(previous?.locked||previous?.id!==edit.label?.id||textOf(previous)!==textOf(edit.label))
    throw new Error('标注已在其他位置更新，请取消并重新编辑');
  let label:Label|undefined;
  // A line becomes a native arrow without arrowheads only while it has a
  // label. Native bindings then handle cloning, deletion, undo and export.
  const plain=link.type==='line'||!!previous?.customData?.nmLinkLabel?.plain;
  const bindings=(link.boundElements||[]).filter(b=>b.type!=='text');
  if(text){
    const seed=previous??convertToExcalidrawElements([{
      type:'text',x:link.x,y:link.y,text,fontSize:DEFAULT_SIZE,fontFamily:FONT_FAMILY.Nunito,
      strokeColor:link.strokeColor,textAlign:'center',verticalAlign:'middle',opacity:link.opacity,
    }])[0];
    if(seed?.type!=='text')throw new Error('无法创建标注');
    label={...seed,text,originalText:text,autoResize:true,containerId:link.id,frameId:link.frameId,
      groupIds:link.groupIds,customData:{...seed.customData,nmLinkLabel:{linkId:link.id,plain}}};
    bindings.push({type:'text',id:label.id});
  }
  const nextLink=newElementWith({
    ...link,
    ...(link.type==='line'&&label?{type:'arrow',elbowed:false,startArrowhead:null,endArrowhead:null}:{}),
    ...(!label&&plain&&!link.startArrowhead&&!link.endArrowhead?{type:'line'}:{}),
  } as Link,{boundElements:bindings});
  if(label){
    const measured=layout(nextLink,label);
    // Start with the original object when editing. Same-width substitutions
    // (e.g. one Chinese character for another) still need an undo/version.
    label=newElementWith(previous||label,{...measured,originalText:text,autoResize:true,
      containerId:link.id,customData:label.customData});
  }
  const next:ExcalidrawElement[]=[];
  for(const e of elements){
    if(e.id===link.id){
      next.push(nextLink);
      if(!previous&&label)next.push(label);
    }else if(e.id===previous?.id){
      next.push(label??newElementWith(e,{isDeleted:true}));
    }else next.push(e);
  }
  // Nudge just the viewport if the new label would disappear under the dock.
  const app=api.getAppState(),z=app.zoom.value;
  const room=dockSpace();
  let {scrollX,scrollY}=app;
  if(label){
    const x=app.offsetLeft+(label.x+scrollX)*z,y=app.offsetTop+(label.y+scrollY)*z;
    const w=label.width*z,h=label.height*z;
    if(w<room.right-room.left)scrollX+=(Math.max(room.left,Math.min(room.right-w,x))-x)/z;
    if(h<room.bottom-room.top)scrollY+=(Math.max(room.top,Math.min(room.bottom-h,y))-y)/z;
  }
  api.updateScene({elements:next,appState:{selectedElementIds:{[link.id]:true},editingLinearElement:null,scrollX,scrollY},
    captureUpdate:CaptureUpdateAction.IMMEDIATELY});
}

function selectedLink(api:Editor){
  const app=api.getAppState();
  const ids=Object.keys(app.selectedElementIds).filter(id=>app.selectedElementIds[id]);
  if(ids.length!==1||app.editingTextElement||app.viewModeEnabled)return;
  const elements=api.getSceneElements(),item=elements.find(e=>e.id===ids[0]);
  const link=item?.type==='text'&&item.containerId?elements.find(e=>e.id===item.containerId):item;
  if(!isLine(link)||link.locked||link.points.length<2)return;
  const label=findLabel(elements,link);
  if(!label?.locked)return {link,label};
}

export function LinkLabel({api,checkpoint}:{api:Editor|null;checkpoint:()=>void}){
  const [edit,setEdit]=useState<Edit|null>(null);
  useLayoutEffect(()=>{
    if(!api||edit)return;
    const open=()=>{
      const item=selectedLink(api);
      if(item)setEdit(item);
    };
    const double=(e:MouseEvent|TouchEvent,point:MouseEvent|Touch)=>{
      if(!(e.target instanceof Element)||!e.target.matches('.excalidraw canvas'))return;
      const item=selectedLink(api);
      if(!item)return;
      const {link,label}=item, app=api.getAppState();
      const zoom=app.zoom.value,x=(point.clientX-app.offsetLeft)/zoom-app.scrollX,y=(point.clientY-app.offsetTop)/zoom-app.scrollY;
      const center=linkAnchor(link,label?.fontSize||DEFAULT_SIZE,[x,y]);
      const inside=label&&(
        Math.abs(center.x-x)<=label.width/2+4 && Math.abs(center.y-y)<=label.height/2+4 ||
        x>=label.x-4&&x<=label.x+label.width+4&&y>=label.y-4&&y<=label.y+label.height+4
      );
      if(!inside&&center.distance>10/zoom+link.strokeWidth)return;
      e.preventDefault();e.stopImmediatePropagation();
      setEdit(item);
    };
    const mouse=(e:MouseEvent)=>double(e,e);
    // Excalidraw begins its own native text editing on touchstart, before a
    // mouse dblclick. Only claim a second nearby, single-finger tap.
    let first:Touch|null=null,previous:Touch|null=null,deadline=0;
    const touch=(event:TouchEvent)=>{
      first=event.touches.length===1 && event.target instanceof HTMLCanvasElement?event.touches[0]:null;
      if(first && previous && event.timeStamp<deadline &&
        Math.hypot(first.clientX-previous.clientX,first.clientY-previous.clientY)<24){
        double(event,first);
      }
      previous=null;deadline=event.timeStamp+320;
    };
    const release=(event:TouchEvent)=>{
      const end=event.changedTouches[0];
      if(first && !event.touches.length && first.identifier===end?.identifier &&
        Math.hypot(first.clientX-end.clientX,first.clientY-end.clientY)<16)previous=first;
      first=null;
    };
    const cancel=()=>{first=null;previous=null;};
    window.addEventListener('nm-link-label',open);
    window.addEventListener('dblclick',mouse,true);
    window.addEventListener('touchstart',touch,{passive:false,capture:true});
    window.addEventListener('touchend',release,true);
    window.addEventListener('touchcancel',cancel,true);
    return()=>{
      window.removeEventListener('nm-link-label',open);
      window.removeEventListener('dblclick',mouse,true);
      window.removeEventListener('touchstart',touch,true);
      window.removeEventListener('touchend',release,true);
      window.removeEventListener('touchcancel',cancel,true);
    };
  },[api,edit]);
  if(!api||!edit)return null;
  const close=()=>{
    setEdit(null);
    document.querySelector<HTMLElement>('.excalidraw')?.focus({preventScroll:true});
  };
  return createPortal(<Composer api={api} edit={edit} close={close} checkpoint={checkpoint}/>,document.body);
}

function Composer({api,edit,close,checkpoint}:{api:Editor;edit:Edit;close:()=>void;checkpoint:()=>void}){
  const panel=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
  const [error,setError]=useState('');
  const [empty,setEmpty]=useState(!edit.label);
  const save=()=>{
    try{commit(api,edit,input.current!.value);checkpoint();close();}
    catch(err){setError((err as Error).message);}
  };
  useLayoutEffect(()=>{
    const root=panel.current!,box=input.current!,viewport=window.visualViewport;
    const size=edit.label?.fontSize||DEFAULT_SIZE;
    const position=()=>{
      const app=api.getAppState(),room=textRoom(dockSpace(),viewport);
      const link=api.getSceneElements().find(e=>e.id===edit.link.id);
      if(!isLine(link)){close();return;}
      const center=linkAnchor(link,size),z=app.zoom.value;
      const left=app.offsetLeft+(center.x+app.scrollX)*z;
      const top=app.offsetTop+(center.y+app.scrollY)*z;
      const font=Math.min(26,Math.max(16,size*z));
      const width=Math.min(room.right-room.left,Math.max(186,center.width*font/size+20));
      root.style.width=width+'px';
      box.style.fontSize=font+'px';
      box.style.width=Math.max(94,center.width*font/size+2)+'px';
      box.style.height='1px';
      box.style.height=Math.max(font*1.5,Math.min(room.bottom-room.top-72,box.scrollHeight+2))+'px';
      root.style.left=Math.max(room.left,Math.min(room.right-width,left-width/2))+'px';
      root.style.top=Math.max(room.top,Math.min(room.bottom-root.offsetHeight,top-8-box.offsetHeight/2))+'px';
    };
    position();
    box.focus({preventScroll:true});
    box.setSelectionRange(box.value.length,box.value.length);
    const dispose=api.onChange(position);
    const outside=(e:PointerEvent)=>{if(!root.contains(e.target as Node))save();};
    document.addEventListener('pointerdown',outside,true);
    box.addEventListener('input',position);
    window.addEventListener('resize',position);
    viewport?.addEventListener('resize',position);
    viewport?.addEventListener('scroll',position);
    return()=>{
      dispose();document.removeEventListener('pointerdown',outside,true);
      box.removeEventListener('input',position);
      window.removeEventListener('resize',position);
      viewport?.removeEventListener('resize',position);
      viewport?.removeEventListener('scroll',position);
    };
  },[]);
  return <div className="nm-link-editor" role="group" aria-label="连线标注" ref={panel}
    onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{
      e.stopPropagation();
      if(e.nativeEvent.isComposing||e.keyCode===229)return;
      if(e.key==='Escape'){e.preventDefault();close();}
      if(e.key==='Enter'&&!e.shiftKey&&e.target===input.current){e.preventDefault();save();}
    }}>
    <textarea ref={input} aria-label="标注文字" rows={1} defaultValue={textOf(edit.label)}
      placeholder="输入标注" onChange={e=>setEmpty(!e.target.value.trim())}/>
    {error&&<div role="alert">{error}</div>}
    <footer><span>连线标注</span><button onClick={close}>取消</button>
      <button onClick={save}>{edit.label&&empty?'移除':'完成'}</button></footer>
  </div>;
}
