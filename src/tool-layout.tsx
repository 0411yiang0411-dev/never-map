import {dockSpace} from './dock-space';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {TOOLS,TOOL_STORAGE,moveTool,toggleTool,readModeLayout,defaultTools,layoutKey} from './tool-layout-model.mjs';
import './tool-layout.css';

type Layout={order:string[];hidden:string[]};
const tools=new Map(TOOLS.map(tool=>[tool.id,tool]));
const paths:Record<string,string>={
  freedraw:'M4 20l4-1L20 7a2.2 2.2 0 0 0-3-3L5 16zM14 7l3 3',
  eraser:'M9 19h-2l-4-4 11-12 7 6-9 10H9m-2-8 7 6m-5 2h12',
  text:'M5 7V4h14v3M12 4v16m-4 0h8',
  lasso:'M15 17c6-1 8-8 1-11S1 7 3 13c1 4 6 5 10 4m4 4c-5 1-6-7-2-6s3 6 0 6',
  table:'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16',
  rectangle:'M4 4h16v16H4z',diamond:'M12 2l10 10-10 10L2 12z',
  ellipse:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',
  arrow:'M4 19 20 5m-9 0h9v9',line:'M4 19 20 5',
  image:'M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 6M15 8a1.5 1.5 0 1 0 .1 0',
  up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',close:'M6 6l12 12M6 18 18 6',
  visible:'M2 12q10-15 20 0Q12 27 2 12Zm10-3a3 3 0 1 0 .1 0',
  hidden:'M3 3l18 18M7 7q-3 2-5 5 7 10 15 5M11 5q6-1 11 7l-2 3',
  customize:'M3 7h5m5 0h8M3 17h8m5 0h5M8 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0m3 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0'
};
export function ToolIcon({name}:{name:string}){
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}

type Mode='pen'|'computer';
function loadMode(mode:Mode):Layout{
  try{return readModeLayout(window.localStorage,mode);}
  catch{return defaultTools(mode);}
}

export function useToolLayout(mode:Mode,activate:(id:string)=>void){
  const [layouts,setLayouts]=useState(()=>({pen:loadMode('pen'),computer:loadMode('computer')}));
  const layout=layouts[mode];
  const [open,setOpen]=useState(false);
  const [failed,setFailed]=useState<Mode|null>(null);
  const dialogRef=useRef<HTMLDialogElement>(null);
  const [first,setFirst]=useState(0);
  const [height,setHeight]=useState(innerHeight);
  const count=Math.max(1,Math.floor((height-(height<=360?155:203))/45));
  const page=Math.floor(first/count);
  useLayoutEffect(()=>{
    const resize=()=>{const r=dockSpace();setHeight(r.bottom-r.top);};
    resize();window.addEventListener('nm-dock-positioned',resize);
    window.addEventListener('resize',resize);
    return()=>{window.removeEventListener('resize',resize);window.removeEventListener('nm-dock-positioned',resize);};
  },[]);
  const customize=useCallback(()=>{setFirst(0);setOpen(true);},[]);
  useEffect(()=>{
    const modes:Mode[]=['computer','pen'];
    // Keep v1 intact for older clients. Keying each mode independently also
    // avoids overwriting the other mode when another tab changes its layout.
    try{
      if(localStorage.getItem(TOOL_STORAGE)){
        for(const target of modes){
          if(localStorage.getItem(layoutKey(target))===null){
            localStorage.setItem(layoutKey(target),JSON.stringify(loadMode(target)));
          }
        }
      }
    }catch{/* Keep in-memory preferences when persistence is unavailable. */}
    const storage=(event:StorageEvent)=>{
      for(const target of modes){
        if(event.key!==null&&event.key!==layoutKey(target))continue;
        const next=loadMode(target);
        setLayouts(previous=>({...previous,[target]:next}));
      }
    };
    window.addEventListener('storage',storage);
    return()=>window.removeEventListener('storage',storage);
  },[]);
  useLayoutEffect(()=>{
    const node=dialogRef.current;
    if(!node||!open)return;
    if(!node.open)node.show();
    const keys=(event:KeyboardEvent)=>{
      // Keep native toolbar shortcuts from firing behind the modal.
      if(event.key==='Escape'){event.preventDefault();node.close();}
      event.stopPropagation();
    };
    window.addEventListener('keydown',keys,true);
    return()=>{window.removeEventListener('keydown',keys,true);if(node.open)node.close();};
  },[open]);
  const save=(next:Layout)=>{
    setLayouts(previous=>({...previous,[mode]:next}));
    try{localStorage.setItem(layoutKey(mode),JSON.stringify(next));setFailed(null);}
    catch{setFailed(mode);}
  };
  const useOnce=(id:string)=>{
    dialogRef.current?.close();
    // Keep the browser gesture live for tools which open the image picker.
    activate(id);
  };
  const move=(id:string,offset:number)=>{
    const next=moveTool(layout,id,offset);
    save(next);
    setFirst(next.order.indexOf(id));
  };
  const dialog=open?createPortal(<><div className="nm-dim" aria-hidden="true" onClick={()=>dialogRef.current?.close()}/><dialog className="nm-tool-dialog" ref={dialogRef} aria-labelledby="nm-tool-title"
      onClose={()=>setOpen(false)} onClick={event=>{if(event.target===event.currentTarget)event.currentTarget.close();}}>
      <div className="nm-tool-body">
        <div className="nm-tool-head">
          <h2 id="nm-tool-title">{mode==='pen'?'画笔':'电脑'}模式快捷栏</h2>
          <button type="button" aria-label="关闭工具栏设置" onClick={()=>dialogRef.current?.close()}><ToolIcon name="close"/></button>
        </div>
        <p>箭头调序，眼睛控制快捷栏显示。点工具名称可直接使用。</p>
        <div className="nm-tool-list">
          <ol aria-label="工具排列顺序">
            {layout.order.slice(page*count,(page+1)*count).map((id,offset)=>{
              const index=page*count+offset;
              const tool=tools.get(id)!,hidden=layout.hidden.includes(id);
              const label=(hidden?'显示':'隐藏')+tool.label;
              return <li key={id} data-row={id} data-hidden={hidden}>
                <button className="nm-tool-label" type="button" aria-label={'使用'+tool.label} onClick={()=>useOnce(id)}><ToolIcon name={id}/><strong>{tool.label}</strong><small>{hidden?'临时使用':tool.group}</small></button>
                {tool.key&&<kbd>{tool.key}</kbd>}
                <button type="button" disabled={!index} aria-label={'上移'+tool.label} title="上移" onClick={()=>move(id,-1)}><ToolIcon name="up"/></button>
                <button type="button" disabled={index===layout.order.length-1} aria-label={'下移'+tool.label} title="下移" onClick={()=>move(id,1)}><ToolIcon name="down"/></button>
                <button type="button" className="nm-tool-visibility" aria-label={label} title={label} onClick={()=>save(toggleTool(layout,id))}><ToolIcon name={hidden?'hidden':'visible'}/></button>
              </li>;
            })}
          </ol>
        </div>
        {count<layout.order.length&&<div className="nm-tool-pages">
          <button type="button" disabled={!page} onClick={()=>setFirst((page-1)*count)}>上一页</button>
          <small>{page+1} / {Math.ceil(layout.order.length/count)}</small>
          <button type="button" disabled={(page+1)*count>=layout.order.length} onClick={()=>setFirst((page+1)*count)}>下一页</button>
        </div>}
        <div className="nm-tool-foot">
          <button type="button" onClick={()=>save(defaultTools(mode))}>恢复默认</button>
          <small role="status">{failed===mode?'仅此次有效':'仅保存到本机'}</small>
          <button type="button" className="nm-tool-done" onClick={()=>dialogRef.current?.close()}>完成</button>
        </div>
      </div>
    </dialog></>,document.body):null;
  return {layout,customize,dialog};
}
