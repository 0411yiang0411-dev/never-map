import {PinBoard} from './pin-board';
import {dockSpace} from './dock-space';
import {frameNotebook} from './notebook-viewport';
import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import {CaptureUpdateAction} from '@excalidraw/excalidraw';
import {matchRows,searchRows} from './notebook-model.mjs';
import {checkTask,insertPage,selectedNode} from './notebook-actions';
import {CardTools} from './notebook-cards';
import './notebook.css';
import {Dock} from './dock';
import {BoardLibrary} from './board-library';

const paths={
  pen:'M15 5l4 4M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16Z',
  eraser:'m8 20-5-5a2 2 0 0 1 0-3L13 2a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 20H8Zm-1-12 9 8m-7 4h12',
  undo:'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
  redo:'M15 5l6 6-6 6m6-6H10a6 6 0 0 0-6 6v2',
  pages:'M5 3h13a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1ZM8 3v18m4-13h5m-5 4h3',
  plus:'M5 12h14M12 5v14', close:'M6 6l12 12M6 18 18 6',
  sync:'M20 10a8 8 0 0 0-14-3L4 9m0-5v5h5m-5 5a8 8 0 0 0 14 3l2-2m0 5v-5h-5',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
  pin:'M12 3l2.9 5.8 6.4 1-4.7 4.5 1.2 6.4-5.8-3-5.8 3 1.2-6.4-4.7-4.5 6.4-1Z',
  tick:'m4 12 5 5L20 6', more:'m9 6 6 6-6 6',
  cloud:'M6 18a4.5 4.5 0 0 1-.5-9 6.7 6.7 0 0 1 13 1 4 4 0 0 1-.5 8H6Z',
  focus:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M9 12h6'
};
function Icon({name}:{name:keyof typeof paths}){
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
type Tab='图钉'|'画布'|'查找'|'待办';
type Props=Pick<React.ComponentProps<typeof BoardLibrary>,'folders'|'trash'|'onAction'|'preview'|'list'>&{api:Editor|null;cloudOpen:boolean;id:string;name:string;message:string;connected:boolean;locked:boolean;align:ReactNode;onSwitch:(id:string)=>void;onCloud:(open?:boolean)=>void;onSync:()=>void;onFit:()=>void;onNew:()=>void;onRename:()=>void};
function pins():string[]{try{const ids=JSON.parse(localStorage.getItem('nm-pins')||'[]');return Array.isArray(ids)?ids:[];}catch{return [];}}
export function Notebook({api,cloudOpen,id,name,list,folders,trash,onAction,preview,message,connected,locked,align,onSwitch,onCloud,onSync,onFit,onNew,onRename}:Props){
  const [pinTarget,setPinTarget]=useState<string|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const [tab,setTab]=useState<Tab|null>(null),[query,setQuery]=useState(''),[pinned,setPinned]=useState(pins);
  const [rows,setRows]=useState<ReturnType<typeof searchRows>>([]),[error,setError]=useState(''),[saving,setSaving]=useState(false);
  const [page,setPage]=useState(0);
  const [height,setHeight]=useState(innerHeight);
  useLayoutEffect(()=>{
    const resize=()=>{const r=dockSpace();setHeight(r.bottom-r.top);};
    resize();
    window.addEventListener('nm-dock-positioned',resize);
    window.addEventListener('resize',resize);
    return()=>{window.removeEventListener('resize',resize);window.removeEventListener('nm-dock-positioned',resize);};
  },[]);
  const [focus,setFocus]=useState(false);
  const [touchEdit,setTouchEdit]=useState(()=>{try{return localStorage.getItem('nm-touch-edit')==='yes';}catch{return false;}});
  useEffect(()=>{
    document.documentElement.dataset.nmTouch=touchEdit?'edit':'pan';
    try{localStorage.setItem('nm-touch-edit',touchEdit?'yes':'no');}catch{}
    return()=>{delete document.documentElement.dataset.nmTouch;};
  },[touchEdit]);
  const [tip,setTip]=useState('');
  useEffect(()=>{
    if(!tip)return;
    const timer=setTimeout(()=>setTip(''),2300);
    return()=>clearTimeout(timer);
  },[tip]);
  const [online,setOnline]=useState(navigator.onLine);
  const input=useRef<HTMLInputElement>(null);
  const open=(t:Tab)=>{
    if(tab===t){hide();return;}
    if(!tab){
      window.dispatchEvent(new Event('nm-close-tools'));
      if(cloudOpen)onCloud(false);
      if(api?.getAppState().openSidebar)api.toggleSidebar({name:'default',force:false});
    }
    if(locked||!api||document.querySelector('.inline-rich-editor,.nm-table-inline,.nm-pen-preview,.canvas-name-modal')||api.getAppState().editingTextElement)return;
    setTip('');setTab(t);setQuery('');setPage(0);setError('');
    if(t==='查找'||t==='待办')setRows(searchRows(api.getSceneElements()));
  };
  useEffect(()=>{
    const branch=()=>insert('branch');
    window.addEventListener('nm-branch',branch);
    return()=>{window.removeEventListener('nm-branch',branch);};
  });
  const focusEditor=()=>document.querySelector<HTMLElement>('.canvas .excalidraw')?.focus({preventScroll:true});
  const hide=()=>{dialog.current?.close();setPinTarget(null);setTab(null);focusEditor();};
  useEffect(()=>{
    if(!api)return;
    let dark:boolean|undefined;
    const theme=()=>{const d=api.getAppState().theme==='dark';if(d!==dark){dark=d;document.documentElement.dataset.nmTheme=d?'dark':'light';}};
    theme();const remove=api.onChange(theme);
    const network=()=>setOnline(navigator.onLine);
    window.addEventListener('online',network);window.addEventListener('offline',network);
    return()=>{remove();window.removeEventListener('online',network);window.removeEventListener('offline',network);};
  },[api]);
  useEffect(()=>{
    if(!tab||!dialog.current)return;
    if(tab==='图钉'){dialog.current.close();return;}
    if(!dialog.current.open)dialog.current.show();
    const key=(e:KeyboardEvent)=>{
      if(document.querySelector('.nm-lib-modal[open]'))return;
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();hide();}
      else if(!e.ctrlKey&&!e.metaKey&&!['Enter','Tab',' '].includes(e.key)&&!(e.target instanceof Element&&e.target.closest('.nm-book')))e.stopPropagation();
    };
    window.addEventListener('keydown',key,true);
    if(matchMedia('(pointer:fine)').matches)input.current?.focus();
    return()=>window.removeEventListener('keydown',key,true);
  },[tab]);
  useEffect(()=>{
    if(tab!=='待办'&&tab!=='查找'||!api)return;
    let timer=0;
    const remove=api.onChange(()=>{if(!timer)timer=window.setTimeout(()=>{timer=0;setRows(searchRows(api.getSceneElements()));},160);});
    return()=>{clearTimeout(timer);remove();};
  },[api,tab]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.isComposing||e.repeat||!api||document.querySelector('.nm-lib-modal[open],.nm-tool-dialog[open],.canvas-name-modal,.nm-table-inline,.inline-rich-editor'))return;
      if(tab&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();e.stopImmediatePropagation();open('查找');return;}
      if(tab||e.target instanceof Element&&e.target.closest('input,select,textarea,[contenteditable=true]'))return;
      if(e.key==='Escape'&&focus){setFocus(false);return;}
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){
        e.preventDefault();e.stopImmediatePropagation();open('查找');
      }else if(e.key==='Tab'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&selectedNode(api)?.customData?.mapNode&&!locked&&
        (document.activeElement===document.body||document.activeElement?.matches('.excalidraw,canvas,.excalidraw-container'))){
        e.preventDefault();e.stopImmediatePropagation();insert('branch');
      }
    };
    window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
  });
  function insert(type:string){
    if(!api||locked)return;
    try{
      insertPage(api,type);hide();
      focusEditor();
      setTip(type==='map'||type==='branch'?'点节点旁的 ＋ 或按 Tab 加分支':type==='plan'||type==='task'?'轻点方框勾选，双击文字编辑':'选择画笔即可书写');
    }
    catch(e){setError((e as Error).message);api.setToast({message:(e as Error).message});}
  }
  function locate(target:string){
    if(!api)return;const el=api.getSceneElements().find(e=>e.id===target&&!e.isDeleted);
    if(!el){setError('此内容已更新，请重新查找');return;}
    hide();api.setActiveTool({type:'selection'});
    api.updateScene({appState:{selectedElementIds:{[el.id]:true}},captureUpdate:CaptureUpdateAction.NEVER});
    frameNotebook(api,[el],true,1.25);
  }
  const togglePin=(key:string)=>{
    const next=pinned.includes(key)?pinned.filter(i=>i!==key):[key,...pinned];
    setPinned(next);try{localStorage.setItem('nm-pins',JSON.stringify(next));}catch{setError('已在本次会话置顶');}
  };
  const found=tab==='查找'||tab==='待办'?matchRows(rows,query,tab==='待办') as typeof rows:[];
  const size=Math.max(1,Math.min(8,Math.floor((height-(height<=510?190:height<=680?235:268)-(error?46:0))/42)));
  const pages=Math.max(1,Math.ceil(found.length/size));
  const current=Math.min(page,pages-1);
  const warning=/失败|错误|暂缓|暂停|冲突|两端|失效|上限|未恢复|需处理|请立即|异常|不同版本|请确认|请在云端|无法|检查失败|暂未恢复|尚未/.test(message);
  const state=warning?'warn':!online?'offline':!connected?'local':/已同步|与云端同步|云端已|已恢复原/.test(message)?'ok':/正在|稍后|等待|已排队/.test(message)?'pending':'ready';
  const label=({warn:'检查同步',offline:'离线',local:'本机',ok:'已同步',ready:'已连接',pending:'同步中'})[state];
  return <>
    {api&&!locked&&!tab&&<CardTools api={api} add={()=>insert('branch')}/>}
    {api&&<Dock api={api} book={tab} hideBook={hide} connected={connected} cloudOpen={cloudOpen} state={state} name={name} locked={locked} align={align} focus={focus} touchEdit={touchEdit}
      onPins={()=>{setPinTarget(null);open('图钉');}} onBoard={()=>open('画布')} onSearch={()=>open('查找')} onTodos={()=>open('待办')} onInsert={insert} onFit={onFit}
      onFocus={()=>{setFocus(!focus);setTip(focus?'':'专注书写 · 再点一次退出');}}
      onTouch={()=>{setTouchEdit(!touchEdit);setTip(touchEdit?'单指移动，双指缩放':'手指可选取、移动和编辑，手写在画笔中开启');}}
      cloud={<>
        <button aria-expanded={cloudOpen} className="nm-state" title={message+' · 查看云端与共享'} aria-label={'云端与共享，'+label} onClick={()=>onCloud()}><Icon name="cloud"/><span/><b>{label}</b></button>
        {connected&&<button className="nm-sync-button" disabled={locked} title="立即以本机版本覆盖云端" aria-label="同步：以本机内容覆盖云端" onClick={onSync}><Icon name="sync"/></button>}
      </>}/>}
    {api&&<PinBoard api={api} open={tab==='图钉'} inactive={locked||focus||!!tab||cloudOpen}
      target={pinTarget} show={key=>{setPinTarget(key);open('图钉');}} close={hide}/>}
    {tip&&online&&!warning&&<span className="nm-tip" role="status">{tip}</span>}
    <button className="nm-sync-status" role="status" data-alert={warning||!online} title={message} onClick={()=>onCloud()}>{online?message:connected?'离线编辑中，联网后自动同步':'离线编辑中，内容保存在本机'}</button>
    {tab&&tab!=='图钉'&&<div className="nm-dim" aria-hidden="true" onClick={hide}/>}
    <dialog className="nm-book"  aria-label="画布与笔记" ref={dialog} onCancel={e=>{e.preventDefault();hide();}} onClick={e=>{if(e.target===e.currentTarget)hide();}} onKeyDown={e=>e.stopPropagation()}>
      <div className="nm-book-inner">
        <div className="nm-book-top">
          {(['画布','查找','待办'] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>open(t)}>{t}</button>)}
          <button className="nm-dismiss" aria-label="关闭笔记工具" onClick={hide}><Icon name="close"/></button>
        </div>
        <label className="nm-query"><Icon name="search"/><input ref={input} type="search" aria-label="关键词" placeholder={tab==='画布'?'搜索画布名称':tab==='待办'?'筛选本页待办':'查找本页文字、表格和笔记'} value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&found.length){e.preventDefault();e.stopPropagation();locate(found[0].target);}}}/></label>
        {error&&<p role="alert">{error}</p>}
        {tab==='画布'?<BoardLibrary id={id} list={list.length?list:[{id,name}]} folders={folders} trash={trash}
          query={query} pinned={pinned} connected={connected} locked={locked} onPin={togglePin}
          onSwitch={target=>{hide();onSwitch(target);}} preview={preview} onAction={onAction}/>:
        <div className="nm-book-list" key={tab+query}>
          {(tab==='查找'||tab==='待办')&&<>
            <div className="nm-book-pages"><small>{tab==='待办'?found.filter(r=>r.done).length+' / '+found.length+' 已完成':'本页 '+found.length+' 条结果'}</small>
              {pages>1&&<div><button aria-label="上一页结果" disabled={!current} onClick={()=>setPage(current-1)}>‹</button>
              <small>{current+1} / {pages}</small>
              <button aria-label="下一页结果" disabled={current+1>=pages} onClick={()=>setPage(current+1)}>›</button></div>}
            </div>
            {found.slice(current*size,current*size+size).map(row=><div className="nm-row" key={row.id+':'+row.block} data-done={row.done}>
              {row.type==='待办'&&<button className="nm-check" disabled={saving||locked} role="checkbox" aria-checked={row.done} aria-label={row.label} onClick={async()=>{
                if(!api)return;setSaving(true);
                try{await checkTask(api,row);setRows(searchRows(api.getSceneElements()));setError('');}
                catch(e){setError((e as Error).message);}finally{setSaving(false);}
              }}>{row.done?<Icon name="tick"/>:<span/>}</button>}
              <button className="nm-result" onClick={()=>locate(row.target)}>{row.type!=='待办'&&<small>{row.type}</small>}<span>{row.label}</span><Icon name="more"/></button>
            </div>)}
            {!found.length&&<p>{query?'没有匹配的内容':tab==='待办'?'添加待办，或选中文字并使用「待办勾选」。':'本页还没有可查找的文字。'}</p>}
          </>}
        </div>}
        <div className="nm-book-actions">
          {tab==='画布'&&<><button disabled={!connected||locked} onClick={()=>{hide();onRename();}}><Icon name="pen"/>重命名画布</button>
          <button className="nm-primary" disabled={!connected||locked} onClick={()=>{hide();onNew();}}><Icon name="plus"/>新建画布</button></>}
          {tab==='待办'&&<button className="nm-primary" disabled={locked} onClick={()=>insert('task')}><Icon name="plus"/>添加待办</button>}
          {tab==='查找'&&<small>点选结果定位原文，回车打开首项。</small>}
        </div>
      </div>
    </dialog>
  </>;
}
