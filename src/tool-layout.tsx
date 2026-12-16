import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import {TOOLS,TOOL_STORAGE,moveTool,toggleTool,toolLayout} from './tool-layout-model.mjs';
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
function Icon({name}:{name:string}){
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}
function readLayout():Layout{
  try{return toolLayout(JSON.parse(localStorage.getItem(TOOL_STORAGE)||'null'));}catch{return toolLayout(null);}
}

// Only annotate the host. Moving React-owned children would break their
// keyboard bindings or disconnect the inline table and lasso editors.
function arrange(stack:Element,layout:Layout){
  stack.setAttribute('data-nm-layout','');
  const assign=(node:HTMLElement,id:string)=>{
    node.dataset.nmTool=id;
    node.style.setProperty('--nm-tool-position',String(layout.order.indexOf(id)+1));
    node.toggleAttribute('data-nm-hidden',layout.hidden.includes(id));
  };
  for(const input of stack.querySelectorAll<HTMLInputElement>('label input[data-testid^="toolbar-"]')){
    const id=input.dataset.testid?.slice('toolbar-'.length);
    if(id&&(id==='selection'||tools.has(id))&&input.parentElement)assign(input.parentElement,id);
  }
  const lasso=stack.querySelector<HTMLElement>('.nm-lasso-tool');
  const table=stack.querySelector<HTMLElement>('.nm-table-tool');
  if(lasso)assign(lasso,'lasso');
  if(table)assign(table,'table');
}
function release(stack:Element){
  stack.removeAttribute('data-nm-layout');
  for(const node of stack.querySelectorAll<HTMLElement>('[data-nm-tool]')){
    node.removeAttribute('data-nm-tool');
    node.removeAttribute('data-nm-hidden');
    node.style.removeProperty('--nm-tool-position');
  }
}

export function ToolLayout({api}:{api:ExcalidrawImperativeAPI|null}){
  const [host,setHost]=useState<Element|null>(null);
  const [layout,setLayout]=useState<Layout>(readLayout);
  const [open,setOpen]=useState(false),[failed,setFailed]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const current=useRef(layout);
  useLayoutEffect(()=>{
    current.current=layout;
    if(host)arrange(host,layout);
  },[layout,host]);
  useLayoutEffect(()=>{
    if(!api)return;
    const root=document.querySelector('.canvas');
    if(!root)return;
    let stack:Element|null=null;
    const find=()=>{
      const next=root.querySelector('.App-toolbar > .Stack');
      if(next!==stack){
        if(stack)release(stack);
        stack=next;
        setHost(next);
      }
      if(stack)arrange(stack,current.current);
    };
    find();
    // Toolbars are replaced at the compact breakpoint. Ignore changes to
    // selection panels, pen previews, hints and the canvas itself.
    const observer=new MutationObserver(changes=>{
      if(!stack?.isConnected||changes.some(c=>c.target===stack||c.target instanceof Element&&c.target.matches('.nm-canvas-tools')))find();
    });
    observer.observe(root,{childList:true,subtree:true});
    return()=>{observer.disconnect();if(stack)release(stack);};
  },[api]);
  useEffect(()=>{
    const show=()=>setOpen(true);
    const storage=(event:StorageEvent)=>{if(event.key===TOOL_STORAGE)setLayout(readLayout());};
    window.addEventListener('nm-customize-tools',show);
    window.addEventListener('storage',storage);
    return()=>{window.removeEventListener('nm-customize-tools',show);window.removeEventListener('storage',storage);};
  },[]);
  useLayoutEffect(()=>{
    const node=dialog.current;
    if(!node||!open)return;
    if(!node.open)node.showModal();
    const keys=(event:KeyboardEvent)=>{
      // Keep native toolbar shortcuts from firing behind the modal.
      if(event.key==='Escape'){event.preventDefault();node.close();}
      event.stopPropagation();
    };
    window.addEventListener('keydown',keys,true);
    return()=>{window.removeEventListener('keydown',keys,true);if(node.open)node.close();};
  },[open]);
  const save=(next:Layout)=>{
    setLayout(next);
    try{localStorage.setItem(TOOL_STORAGE,JSON.stringify(next));setFailed(false);}
    catch{setFailed(true);}
  };
  const activate=(id:string)=>{
    const target=host?.querySelector<HTMLElement>('[data-nm-tool="'+id+'"]');
    if(!target)return;
    dialog.current?.close();
    // Click the original control, preserving the image picker and custom tools.
    (target.querySelector('input')||target).click();
  };
  const move=(id:string,offset:number)=>{
    const next=moveTool(layout,id,offset);
    save(next);
    requestAnimationFrame(()=>dialog.current?.querySelector('[data-row="'+id+'"]')?.scrollIntoView({block:'nearest'}));
  };
  if(!api)return null;
  return <>
    {host&&createPortal(<button type="button" className="nm-tool-customize" aria-label="自定义工具栏" aria-haspopup="dialog" aria-expanded={open} title="自定义工具栏" onClick={()=>setOpen(true)}><Icon name="customize"/></button>,host)}
    {open&&createPortal(<dialog className="nm-tool-dialog" ref={dialog} aria-labelledby="nm-tool-title"
      onClose={()=>setOpen(false)} onClick={event=>{if(event.target===event.currentTarget)event.currentTarget.close();}}>
      <div className="nm-tool-body">
        <div className="nm-tool-head">
          <h2 id="nm-tool-title">自定义工具栏</h2>
          <button type="button" aria-label="关闭工具栏设置" onClick={()=>dialog.current?.close()}><Icon name="close"/></button>
        </div>
        <p>箭头调序，眼睛控制显示。点工具名称可直接使用。</p>
        <div className="nm-tool-scroll">
          <ol aria-label="工具排列顺序">
            {layout.order.map((id,index)=>{
              const tool=tools.get(id)!,hidden=layout.hidden.includes(id);
              const label=(hidden?'显示':'隐藏')+tool.label;
              return <li key={id} data-row={id} data-hidden={hidden}>
                <button className="nm-tool-label" type="button" aria-label={'使用'+tool.label} onClick={()=>activate(id)}><Icon name={id}/><strong>{tool.label}</strong><small>{hidden?'临时使用':tool.group}</small></button>
                {tool.key&&<kbd>{tool.key}</kbd>}
                <button type="button" disabled={!index} aria-label={'上移'+tool.label} title="上移" onClick={()=>move(id,-1)}><Icon name="up"/></button>
                <button type="button" disabled={index===layout.order.length-1} aria-label={'下移'+tool.label} title="下移" onClick={()=>move(id,1)}><Icon name="down"/></button>
                <button type="button" className="nm-tool-visibility" aria-label={label} title={label} onClick={()=>save(toggleTool(layout,id))}><Icon name={hidden?'hidden':'visible'}/></button>
              </li>;
            })}
          </ol>
        </div>
        <div className="nm-tool-foot">
          <button type="button" onClick={()=>save(toolLayout(null))}>恢复默认</button>
          <small role="status">{failed?'仅此次有效':'仅保存到本机'}</small>
          <button type="button" className="nm-tool-done" onClick={()=>dialog.current?.close()}>完成</button>
        </div>
      </div>
    </dialog>,document.body)}
  </>;
}
