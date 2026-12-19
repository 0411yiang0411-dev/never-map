import {useLayoutEffect,useRef,useState} from 'react';
import {CaptureUpdateAction,newElementWith} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import type {ExcalidrawElement as Element} from '@excalidraw/excalidraw/element/types';
import {isSmartCandidate,linkChanges} from './link-engine.mjs';
import {linkBoxes} from './link-ports.mjs';
import {reflowLinkLabel} from './link-label';
import './smart-links.css';

type Mode='smooth'|'square';
const preference='never-map-link-mode';
const defaultMode=():Mode=>localStorage.getItem(preference)==='square'?'square':'smooth';
type Box=ReturnType<typeof linkBoxes>[number];
type Change={moved?:Map<string,Box>;only?:Set<string>;drops?:Map<string,any>;mode?:Mode;force?:boolean};

export function routedScene(elements:readonly Element[],options:Change){
  const patches=linkChanges(elements,{mode:defaultMode(),...options} as any);
  if(!patches.size)return elements;
  const changed=new Map<string,Element>();
  for(const el of elements){
    const patch=patches.get(el.id);
    if(patch)changed.set(el.id,newElementWith(el,patch));
  }
  return elements.map(el=>{
    if(el.type==='text'&&el.containerId&&el.customData?.nmLinkLabel){
      const line=changed.get(el.containerId);
      if(line?.type==='arrow'||line?.type==='line')return reflowLinkLabel(line,el);
    }
    return changed.get(el.id)||el;
  });
}

function apply(api:Editor,options:Change){
  const before=api.getSceneElementsIncludingDeleted();
  const elements=routedScene(before,options);
  if(before!==elements)api.updateScene({elements,captureUpdate:options.force?CaptureUpdateAction.IMMEDIATELY:CaptureUpdateAction.NEVER});
}

function trackLinks(api:Editor){
  // Take snapshots of geometry, never references to mutable Excalidraw objects.
  // Only local edits start tracking. Opening a cloud canvas must not dirty it.
  let baseline:Map<string,Box>|undefined,frame=0,settle=0,active=false,finishing=false;
  const drops=new Map<string,Record<string,{id:string;side:string}|null>>();
  const touched=new Map<string,Box>();
  const snapshot=()=>new Map<string,Box>(linkBoxes(api.getSceneElements()).map(box=>[box.id,box]));
  function begin(){
    if(!baseline&&api.getSceneElements().some(isSmartCandidate))baseline=snapshot();
  }
  function flush(){
    frame=0;
    if(api.getAppState().viewModeEnabled){touched.clear();drops.clear();baseline=undefined;active=false;return;}
    let changed=false;
    if(baseline){
      const now=snapshot();
      for(const [id,b] of now){
        const a=baseline.get(id);
        if(!a||a.x!==b.x||a.y!==b.y||a.width!==b.width||a.height!==b.height){
          // A single large drag can skip the old detour entirely. Include the
          // vacated area as well so a clear connector straightens immediately.
          changed=true;
          if(a&&!touched.has('old:'+id))touched.set('old:'+id,a);
          touched.set(id,b);
        }
      }
      for(const [id,b] of baseline)if(!now.has(id)){changed=true;touched.set(id,b);}
      baseline=now;
    }
    // A link update also emits onChange. If no box changed, do not feed
    // the last set of touched nodes back into the router on every frame.
    if((changed||!active)&&touched.size||drops.size){
      const moved=new Map(touched),pending=new Map(drops);
      if(!active){touched.clear();baseline=undefined;}
      drops.clear();
      apply(api,{moved,drops:pending});
    }
    else if(finishing&&!active){
      // A native pointer-up may recalculate focus and nudge an attached
      // endpoint even when the user only selected the line. Restore both
      // ports after native binding, without interfering with endpoint drops.
      const id=api.getAppState().selectedLinearElement?.elementId;
      if(id&&api.getSceneElements().some(e=>e.id===id&&e.customData?.nmLink)){
        apply(api,{only:new Set([id])});
      }
    }
    if(finishing&&!active){baseline=undefined;finishing=false;}
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(flush);}
  function finish(){
    if(!baseline)return;
    active=false;
    cancelAnimationFrame(settle);
    settle=requestAnimationFrame(()=>{finishing=true;schedule();});
  }
  function down(ev:PointerEvent){
    if(!(ev.target instanceof HTMLElement||ev.target instanceof SVGElement))return;
    if(!ev.target.closest('canvas.interactive,.nm-text-resize,.nm-quick,.nm-properties,.nm-link-editor,.undo-redo-buttons,.inline-rich-editor,.excalidraw-wysiwyg'))return;
    const app=api.getAppState();
    if(app.viewModeEnabled||['freedraw','hand','eraser','arrow','line'].includes(app.activeTool.type))return;
    begin();active=!!baseline;finishing=false;
  }
  function typing(){
    begin();
    if(!active)finish();
  }
  function key(ev:KeyboardEvent){
    if(ev.key.startsWith('Arrow')||['Delete','Backspace','Enter','Escape'].includes(ev.key)||ev.ctrlKey||ev.metaKey)typing();
  }
  function resized(event:Event){
    const {api:owner,source}=(event as CustomEvent).detail;
    if(owner!==api)return;
    touched.set(source.id,source);
    active=false;
    schedule();
  }
  function drop(event:Event){
    const {id,end,targetId,side}=(event as CustomEvent).detail;
    const item=drops.get(id)||{};
    item[end]=targetId?{id:targetId,side}:null;
    drops.set(id,item);
    schedule();
  }
  const unsubscribe=api.onChange((_,app)=>{
    if(!baseline||!active||frame)return;
    if(app.selectedElementsAreBeingDragged||app.resizingElement||app.isRotating||
        document.documentElement.dataset.nmTextResizing==='true')schedule();
  });
  window.addEventListener('nm-link-drop',drop);
  window.addEventListener('nm-box-resized',resized);
  window.addEventListener('pointerdown',down,true);
  window.addEventListener('pointerup',finish,true);
  window.addEventListener('pointercancel',finish,true);
  window.addEventListener('keydown',key,true);
  window.addEventListener('beforeinput',typing,true);
  window.addEventListener('blur',finish);
  return ()=>{
    unsubscribe();
    cancelAnimationFrame(settle);cancelAnimationFrame(frame);
    window.removeEventListener('nm-link-drop',drop);
    window.removeEventListener('nm-box-resized',resized);
    window.removeEventListener('pointerdown',down,true);
    window.removeEventListener('pointerup',finish,true);
    window.removeEventListener('pointercancel',finish,true);
    window.removeEventListener('keydown',key,true);
    window.removeEventListener('beforeinput',typing,true);
    window.removeEventListener('blur',finish);
  };
}

export function SmartLinks({api,checkpoint}:{api:Editor;checkpoint:()=>void}){
  const [mode,setMode]=useState<Mode>(defaultMode);
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>trackLinks(api),[api]);
  useLayoutEffect(()=>{
    const show=()=>{
      const d=dialog.current;
      if(!d)return;
      if(d.open){d.close();return;}
      const existing=api.getSceneElements().find(e=>isSmartCandidate(e)&&e.customData?.nmLink);
      setMode(existing?.customData?.nmLink?.mode==='square'?'square':existing?'smooth':defaultMode());
      d.showModal();
    };
    window.addEventListener('nm-link-settings',show);
    return ()=>window.removeEventListener('nm-link-settings',show);
  },[api]);
  return <dialog className="nm-routing" ref={dialog} aria-label="连线设置" onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
    <section>
      <header><strong>连线设置</strong><button aria-label="关闭连线设置" onClick={()=>dialog.current?.close()}>×</button></header>
      <div className="nm-routes">{(['smooth','square'] as const).map(k=>
        <button key={k} aria-pressed={mode===k} onClick={()=>setMode(k)}>
          <svg aria-hidden="true" viewBox="0 0 100 40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="10" cy="32" r="3"/><path d={k==='smooth'?'M13 32C64 32 36 8 90 8':'M13 32H50V8H90'}/><path d="M84 2l6 6-6 6"/>
          </svg>
          {k==='smooth'?'平滑曲线':'直角'}
        </button>)}</div>
      <p>应用到当前画布的连接线，并设为本机新建连线的默认样式。</p>
      <footer><button onClick={()=>dialog.current?.close()}>取消</button>
        <button onClick={()=>{localStorage.setItem(preference,mode);apply(api,{force:true,mode});checkpoint();dialog.current?.close();}}>应用</button>
      </footer>
    </section>
  </dialog>;
}
