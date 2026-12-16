import {useEffect, useRef} from 'react';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import {checkTask} from './notebook-actions';
import {taskInfo} from './notebook-model.mjs';

export function CardTools({api,add}:{api:Editor;add:()=>void}){
  const plus=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const button=plus.current!;
    let last='';
    function position(){
      const app=api.getAppState();
      const picked=Object.keys(app.selectedElementIds);
      const active=app.activeTool.type==='selection'&&!app.viewModeEnabled&&!app.editingTextElement&&
        !app.isResizing&&!app.isRotating&&picked.length===1;
      const el=active?api.getSceneElements().find(e=>e.id===picked[0]):undefined;
      if(!el?.customData?.mapNode||el.locked||el.angle!==0||el.isDeleted){
        if(last){button.hidden=true;last='';}
        return;
      }
      const z=app.zoom.value;
      let x=app.offsetLeft+(el.x+app.scrollX+el.width)*z+18;
      let y=app.offsetTop+(el.y+app.scrollY+el.height/2)*z-20;
      if(x+44>app.offsetLeft+app.width){
        x-=62;
        const below=y+el.height*z/2+34;
        y=below+42<=app.offsetTop+app.height-74?below:y-el.height*z/2-34;
      }
      const next='translate('+Math.round(x)+'px,'+Math.round(y)+'px)';
      if(next!==last){button.style.transform=next;button.hidden=false;last=next;}
    }
    position();
    const dispose=api.onChange(position);
    // Keep the native text marker printable even after select-all and paste.
    // Let the IME commit first and preserve its resulting caret position.
    function preserve(event:Event){
      const box=event.target;
      if(!(box instanceof HTMLTextAreaElement)||!box.matches('.excalidraw-wysiwyg')||
         (event as InputEvent).isComposing||!box.value.trim())return;
      const edited=api.getAppState().editingTextElement;
      if(edited?.type!=='text'||!edited.containerId)return;
      const card=api.getSceneElements().find(e=>e.id===edited.containerId);
      if(!card?.customData?.task)return;
      const symbol=taskInfo(edited,card)?.done?'☑':'☐';
      if(!/^[☐☑]/.test(box.value))box.setRangeText(symbol+'  ',0,0,'preserve');
      else if(box.value[0]!==symbol)box.setRangeText(symbol,0,1,'preserve');
    }
    // Observe a tap without capturing it. A drag starting on a checkbox must
    // still pan or move the card. Drawing, pinching and selection drags win.
    type Tap={id:number;x:number;y:number};
    let tap:Tap|null=null;
    function down(e:PointerEvent){
      tap=e.isPrimary&&e.button===0&&e.target instanceof HTMLCanvasElement&&e.target.closest('.excalidraw')&&
          api.getAppState().activeTool.type==='selection'?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
    }
    function cancel(){tap=null;}
    function move(e:PointerEvent){
      if(tap&&(tap.id!==e.pointerId||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6))cancel();
    }
    function up(e:PointerEvent){
      move(e);if(!tap)return;
      cancel();
      const a=api.getAppState();
      if(a.activeTool.type!=='selection'||a.editingTextElement||a.viewModeEnabled)return;
      const z=a.zoom.value,all=api.getSceneElements();
      for(let i=all.length-1;i>=0;i--){
        const el=all[i];
        if(el.type!=='text'||!el.containerId||el.angle||el.locked||!(/^[☐☑]/.test(el.text)))continue;
        const x=(el.x+a.scrollX+el.fontSize*0.39)*z+a.offsetLeft;
        const y=(el.y+a.scrollY+el.fontSize*el.lineHeight/2)*z+a.offsetTop;
        if(Math.abs(x-e.clientX)>Math.min(22,el.fontSize*z*0.87+2)||Math.abs(y-e.clientY)>Math.min(22,el.fontSize*z+6))continue;
        const parent=all.find(p=>p.id===el.containerId);
        if(!parent?.customData?.task||parent.locked)continue;
        const row={id:el.id,block:-1,done:!!taskInfo(el,parent)?.done};
        requestAnimationFrame(()=>checkTask(api,row).catch(err=>api.setToast({message:err.message})));
        break;
      }
    }
    window.addEventListener('input',preserve,true);
    window.addEventListener('compositionend',preserve,true);
    window.addEventListener('pointerdown',down,true);
    window.addEventListener('pointermove',move,true);
    window.addEventListener('pointerup',up,true);
    window.addEventListener('pointercancel',cancel,true);
    return()=>{
      dispose();
      window.removeEventListener('input',preserve,true);
      window.removeEventListener('compositionend',preserve,true);
      window.removeEventListener('pointerdown',down,true);
      window.removeEventListener('pointermove',move,true);
      window.removeEventListener('pointerup',up,true);
      window.removeEventListener('pointercancel',cancel,true);
    };
  },[api]);
  return <button hidden ref={plus} className="nm-node-add" title="添加分支 (Tab)" aria-label="为选中节点添加分支" onClick={add}>
    <svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 10h12M10 4v12"/></svg>
  </button>;
}
