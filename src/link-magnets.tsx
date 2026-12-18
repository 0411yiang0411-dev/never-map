import {useEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import {closestPort,isConnector,linkBoxes,linkEnds,movedEnd,nearEnd,portPoint,portSides} from './link-ports.mjs';
import './link-magnets.css';

type Point={x:number;y:number};
type End='start'|'end';
type App=ReturnType<Editor['getAppState']>;
type Box=ReturnType<typeof linkBoxes>[number];
type Drag={
  pointer:number;radius:number;start:Point;cursor:Point;boxes:Box[];bypass:boolean;
  id:string;tool:'arrow'|'line'|'selection';end:End;before?:ReturnType<typeof linkEnds>;
  verified:boolean;
};
const drawing=(tool:string)=>tool==='arrow'||tool==='line';
const interactive=(event:PointerEvent)=>event.target instanceof HTMLCanvasElement&&
  event.target.matches('.excalidraw canvas.interactive')&&!event.target.closest('.canvas[data-loading=true]')&&
  (event.pointerType!=='touch'||document.documentElement.dataset.nmTouch==='edit');
const scene=(event:PointerEvent,app:App)=>({
  x:(event.clientX-app.offsetLeft)/app.zoom.value-app.scrollX,
  y:(event.clientY-app.offsetTop)/app.zoom.value-app.scrollY
});
const disabled=(a:App)=>a.viewModeEnabled||a.editingTextElement||a.openDialog||a.contextMenu||
  document.documentElement.dataset.nmPinPlacing==='true'||document.documentElement.dataset.nmTextResizing==='true';

function send(id:string,end:End,port:ReturnType<typeof closestPort>){
  window.dispatchEvent(new CustomEvent('nm-link-drop',{detail:{
    id,end,targetId:port?.id??null,side:port?.side??null
  }}));
}

// The editor retains all pointer capture, selection and undo behavior. This
// layer observes the native gestures and reports their final endpoints.
export function LinkMagnets({api}:{api:Editor|null}){
  const layer=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const root=layer.current;
    if(!api||!root)return;
    const dots=[...root.querySelectorAll<HTMLElement>('[data-port]')];
    let active:Drag|null=null,hover:Point|null=null,targets:Box[]|null=null;
    let drawTool=drawing(api.getAppState().activeTool.type);
    let frame=0;
    let completing:PointerEvent|null=null;
    const pending=new Map<string,number>();
    const hide=()=>{root.hidden=true;hover=null;};
    const paint=()=>{
      frame=0;
      const app=api.getAppState();
      const pos=active?.cursor||hover;
      if(!pos||active?.bypass||disabled(app)||!active&&!drawing(app.activeTool.type)){hide();return;}
      const boxes=active?.boxes||(targets??=linkBoxes(api.getSceneElements()));
      const zoom=app.zoom.value;
      const best=closestPort(boxes,pos,zoom,active?.radius);
      const pad=38/zoom;
      let box:Box|undefined;
      for(let i=boxes.length-1;i>=0;i--){
        const b=boxes[i];
        if(best?b.id===best.id:
          pos.x>=b.x-pad&&pos.x<=b.x+b.width+pad&&pos.y>=b.y-pad&&pos.y<=b.y+b.height+pad){
          box=b;break;
        }
      }
      if(!box){root.hidden=true;return;}
      root.hidden=false;
      root.dataset.targetId=box.id;
      for(const dot of dots){
        const side=dot.dataset.port;
        const p=portPoint(box,side);
        const x=app.offsetLeft+(p.x+app.scrollX)*zoom,y=app.offsetTop+(p.y+app.scrollY)*zoom;
        dot.style.transform='translate3d('+x+'px,'+y+'px,0)';
        dot.toggleAttribute('data-active',best?.side===side);
      }
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(paint);};
    const cancel=()=>{
      active=null;targets=null;hide();
      cancelAnimationFrame(frame);frame=0;
    };
    const down=(event:PointerEvent)=>{
      cancel();completing=null;
      if(event.button!==0||!event.isPrimary||!interactive(event))return;
      const app=api.getAppState(),tool=app.activeTool.type;
      if(disabled(app)||app.openMenu||app.resizingElement||app.selectedElementsAreBeingDragged)return;
      if(tool!=='arrow'&&tool!=='line'&&tool!=='selection')return;
      if(document.querySelector('.nm-table-inline,.inline-rich-editor,.nm-pin-panel,.nm-pin-placement,dialog[open],.nm-cloud-panel'))return;
      const pos=scene(event,app);
      const coarse=event.pointerType==='touch';
      let id='',start=pos,end:End='end',before:Drag['before'];
      if(tool==='selection'){
        const edited=app.editingLinearElement||app.selectedLinearElement;
        if(!edited)return;
        const line=api.getSceneElements().find(e=>e.id===edited.elementId);
        if(!isConnector(line))return;
        id=edited.elementId;
        before=linkEnds(line);
        const which=nearEnd(before,pos,app.zoom.value,coarse?22:13);
        if(!which)return;
        end=which;
      }else if(app.multiElement){
        completing=event;
        id=app.multiElement.id;
        if(app.multiElement.points.length)start=linkEnds(app.multiElement).start;
      }
      active={id,pointer:event.pointerId,tool,start,end,before,cursor:pos,verified:false,
        boxes:linkBoxes(api.getSceneElements()),radius:coarse?26:20,bypass:event.ctrlKey||event.metaKey};
      schedule();
    };
    const move=(event:PointerEvent)=>{
      if(active){
        if(event.pointerId!==active.pointer)return;
        active.cursor=scene(event,api.getAppState());
        active.bypass=event.ctrlKey||event.metaKey;
      }else{
        if(!drawTool)return;
        if(!interactive(event)||event.ctrlKey||event.metaKey){hide();return;}
        hover=scene(event,api.getAppState());
      }
      schedule();
    };
    const inspect=(app:App)=>{
      const g=active;
      if(!g)return;
      if(g.tool!=='selection'){
        if(!g.id&&app.newElement?.type===g.tool)g.id=app.newElement.id;
        return;
      }
      const editor=app.editingLinearElement||app.selectedLinearElement;
      if(!editor?.isDragging||editor.elementId!==g.id)return;
      const indices=editor.selectedPointsIndices;
      const el=api.getSceneElements().find(e=>e.id===g.id);
      if(!el||!drawing(el.type)||!('points' in el)||indices?.length!==1||
         indices[0]!== (g.end==='start'?0:el.points.length-1)){cancel();return;}
      g.verified=true;
    };
    const unsubscribe=api.onChange((_,app)=>{
      drawTool=drawing(app.activeTool.type);
      if(active){inspect(app);return;}
      if(!drawTool){if(hover||targets){hide();targets=null;}return;}
      targets=null;
      if(hover)schedule();
    });
    const queueDrop=(g:Pick<Drag,'id'|'radius'|'start'|'before'|'end'|'verified'>,drop:Point|null,bypass:boolean)=>{
      const previous=pending.get(g.id);
      if(previous!==undefined)cancelAnimationFrame(previous);
      // On pointerup the native line editor is still updating its final point.
      // Defer routing until that update has completed. A polyline in progress
      // has no final end yet and must not be attached on an intermediate click.
      const raf=requestAnimationFrame(()=>{
        pending.delete(g.id);
        const app=api.getAppState(),elements=api.getSceneElements();
        const line=elements.find(e=>e.id===g.id);
        if(!isConnector(line)||app.viewModeEnabled||app.multiElement?.id===g.id)return;
        const boxes=linkBoxes(elements);
        const target=(p:Point)=>bypass?null:closestPort(boxes,p,app.zoom.value,g.radius);
        if(g.before){
          if(drop&&movedEnd(g.before,linkEnds(line),g.end,app.zoom.value,g.verified))send(g.id,g.end,target(drop));
        }else{
          send(g.id,'start',target(g.start));
          send(g.id,'end',target(drop??linkEnds(line).end));
        }
      });
      pending.set(g.id,raf);
    };
    const finish=(event:PointerEvent)=>{
      if(!active||active.pointer!==event.pointerId)return;
      if(event.type!=='pointerup'){cancel();completing=null;return;}
      const app=api.getAppState();
      inspect(app);
      if(!active)return;
      const g=active;
      cancel();
      if(g.id&&!disabled(app))queueDrop(g,scene(event,app),event.ctrlKey||event.metaKey);
    };
    const complete=(event:MouseEvent)=>{
      // The second click has already finished a multipoint line. Its trailing
      // dblclick must not immediately open a separate label at the same tip.
      if(!completing||event.target!==completing.target||event.timeStamp-completing.timeStamp>500||
         api.getAppState().multiElement)return;
      completing=null;event.preventDefault();event.stopImmediatePropagation();
    };
    const abort=()=>{
      cancel();completing=null;pending.forEach(id=>cancelAnimationFrame(id));pending.clear();
    };
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){abort();return;}
      if(e.key!=='Enter'||e.repeat||e.isComposing||active||!drawTool)return;
      const app=api.getAppState(),line=app.multiElement;
      if(!line||disabled(app)||!isConnector(line)||e.target instanceof Element&&
         e.target.closest('button,input,textarea,[contenteditable=true],dialog'))return;
      queueDrop({id:line.id,start:linkEnds(line).start,radius:20,end:'end',verified:false},null,e.ctrlKey||e.metaKey);
    };
    window.addEventListener('dblclick',complete,true);
    window.addEventListener('pointerdown',down,true);
    window.addEventListener('pointermove',move,true);
    window.addEventListener('pointerup',finish,true);
    window.addEventListener('pointercancel',finish,true);
    window.addEventListener('blur',abort);
    window.addEventListener('keydown',key,true);
    return()=>{
      unsubscribe();abort();
      window.removeEventListener('dblclick',complete,true);
      window.removeEventListener('pointerdown',down,true);
      window.removeEventListener('pointermove',move,true);
      window.removeEventListener('pointerup',finish,true);
      window.removeEventListener('pointercancel',finish,true);
      window.removeEventListener('blur',abort);
      window.removeEventListener('keydown',key,true);
    };
  },[api]);
  return createPortal(<div className="nm-link-magnets" ref={layer} aria-hidden="true" hidden>
    {portSides.map(side=><i data-port={side} key={side}/>)}
  </div>,document.body);
}
