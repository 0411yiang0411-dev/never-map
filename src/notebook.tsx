import {frameNotebook} from './notebook-viewport';
import {useEffect, useRef, useState, type ReactNode} from 'react';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import {CaptureUpdateAction} from '@excalidraw/excalidraw';
import {matchRows,searchRows} from './notebook-model.mjs';
import {checkTask,insertPage,selectedNode} from './notebook-actions';
import {CardTools} from './notebook-cards';
import './notebook.css';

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
function WritingTools({api}:{api:Editor}){
  const [tool,setTool]=useState(api.getAppState().activeTool.type);
  useEffect(()=>{
    let active=api.getAppState().activeTool.type;
    setTool(active);
    return api.onChange((_,app)=>{
      if(active!==app.activeTool.type){active=app.activeTool.type;setTool(active);}
    });
  },[api]);
  const history=(name:string)=>document.querySelector<HTMLButtonElement>('.excalidraw [data-testid="button-'+name+'"]')?.click();
  return <div className="nm-write" data-tool={tool}>
    <button title="画笔" aria-label="切换画笔" aria-pressed={tool==='freedraw'} onClick={()=>api.setActiveTool({type:'freedraw'})}><Icon name="pen"/></button>
    <button title="橡皮" aria-label="切换橡皮" aria-pressed={tool==='eraser'} onClick={()=>api.setActiveTool({type:'eraser'})}><Icon name="eraser"/></button>
    <i/>
    <button title="撤销" aria-label="快速撤销" onClick={()=>history('undo')}><Icon name="undo"/></button>
    <button title="重做" aria-label="快速重做" onClick={()=>history('redo')}><Icon name="redo"/></button>
  </div>;
}
const templates=[
  ['plan','今日计划','三项待办和随手记'],['map','思维导图','一个主题和三个分支'],
  ['paper','横线笔记','留出连续书写空间'],['journal','每日手帐','心情、记录和期待'],
  ['task','单条待办','点方框即可勾选']
];
function Preview({type}:{type:string}){
  const map=type==='map'||type==='branch';
  return <svg viewBox="0 0 100 62" width="90" height="56" aria-hidden="true">
    {map?<><path d="M36 31H46Q50 31 50 26V14Q50 10 54 10H65M36 31H65M36 31H46Q50 31 50 36V48Q50 52 54 52H65" fill="none" stroke="#9391ba" strokeWidth="1.5"/>
      <rect x="5" y="21" width="32" height="20" rx="5" fill="#978fe3"/>
      {['#65bea9','#edb973','#e997a6'].map((c,i)=><rect key={c} x="63" y={4+i*21} width="31" height="12" rx="4" fill={c}/>)}</>:
    type==='plan'||type==='task'?<>
      {['#aaa3f6','#73ceba','#eec38a'].map((c,i)=><g key={c}><rect x="5" y={6+i*18} width="55" height="14" rx="4" fill={c}/><path d={'M18 '+(13+i*18)+'h33'} stroke="#fff" strokeWidth="2"/><rect x="10" y={11+i*18} width="4" height="4" fill="white"/></g>)}
      <rect x="65" y="6" width="29" height="50" rx="4" fill="#f1b2bb"/></>:<>
      {[0,1,2,3,4,5].map(i=><path key={i} d={'M11 '+(9+i*9)+'h78'} stroke="#bcbad6" strokeWidth="1.5"/>)}
      {type==='journal'?<><rect x="51" y="17" width="36" height="30" rx="3" fill="#f6c989" transform="rotate(8 70 30)"/><path d="M15 8h32m-32 27h26" stroke="#9186d8" strokeWidth="4"/></>:<path d="M22 32Q48 0 32 26T60 23L69 20" stroke="#7565c0" strokeWidth="2" fill="none"/>}</>}
  </svg>;
}
type Tab='画布'|'查找'|'待办'|'插入';
type Props={api:Editor|null;id:string;name:string;list:{id:string;name:string}[];message:string;connected:boolean;locked:boolean;align:ReactNode;onSwitch:(id:string)=>void;onCloud:()=>void;onSync:()=>void;onNew:()=>void;onRename:()=>void};
function pins():string[]{try{const ids=JSON.parse(localStorage.getItem('nm-pins')||'[]');return Array.isArray(ids)?ids:[];}catch{return [];}}
export function Notebook({api,id,name,list,message,connected,locked,align,onSwitch,onCloud,onSync,onNew,onRename}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const [tab,setTab]=useState<Tab|null>(null),[query,setQuery]=useState(''),[pinned,setPinned]=useState(pins);
  const [rows,setRows]=useState<ReturnType<typeof searchRows>>([]),[error,setError]=useState(''),[saving,setSaving]=useState(false);
  const [limit,setLimit]=useState(50);
  const [focus,setFocus]=useState(false);
  const [touchEdit,setTouchEdit]=useState(()=>localStorage.getItem('nm-touch-edit')==='yes');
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
    if(locked||!api||document.querySelector('.inline-rich-editor,.nm-table-inline,.nm-pen-preview,.canvas-name-modal')||api.getAppState().editingTextElement)return;
    setTip('');setTab(t);setQuery('');setLimit(50);setError('');
    if(t==='查找'||t==='待办')setRows(searchRows(api.getSceneElements()));
  };
  useEffect(()=>{
    const boards=()=>open('画布');
    const branch=()=>insert('branch');
    window.addEventListener('nm-boards',boards);window.addEventListener('nm-branch',branch);
    return()=>{window.removeEventListener('nm-boards',boards);window.removeEventListener('nm-branch',branch);};
  });
  const focusEditor=()=>document.querySelector<HTMLElement>('.canvas .excalidraw')?.focus({preventScroll:true});
  const hide=()=>{dialog.current?.close();setTab(null);focusEditor();};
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
    if(!dialog.current.open)dialog.current.showModal();
    if(matchMedia('(pointer:fine)').matches)input.current?.focus();
  },[tab]);
  useEffect(()=>{
    if(tab!=='待办'&&tab!=='查找'||!api)return;
    let timer=0;
    const remove=api.onChange(()=>{if(!timer)timer=window.setTimeout(()=>{timer=0;setRows(searchRows(api.getSceneElements()));},160);});
    return()=>{clearTimeout(timer);remove();};
  },[api,tab]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.isComposing||e.repeat||!api||e.target instanceof Element&&e.target.closest('input,select,textarea,[contenteditable=true]')||document.querySelector('dialog[open],.nm-cloud-panel,.canvas-name-modal,.nm-table-inline,.inline-rich-editor'))return;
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
  const canvases=tab==='画布'?(list.length?list:[{id,name}]).filter(c=>c.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a,b)=>Number(pinned.includes(b.id))-Number(pinned.includes(a.id))):[];
  const warning=/失败|错误|暂缓|暂停|冲突|两端|失效|上限|未恢复|需处理|请立即|异常|不同版本|请确认|请在云端|无法|检查失败|暂未恢复|尚未/.test(message);
  const state=warning?'warn':!online?'offline':!connected?'local':/已同步|与云端同步|云端已|已恢复原/.test(message)?'ok':/正在|稍后|等待|已排队/.test(message)?'pending':'ready';
  const label=({warn:'检查同步',offline:'离线',local:'本机',ok:'已同步',ready:'已连接',pending:'同步中'})[state];
  return <>
    {api&&!locked&&!tab&&<CardTools api={api} add={()=>insert('branch')}/>}
    <div className="nm-notebook" data-focus={focus} data-state={state} role="group" aria-label="笔记工具">
      <button className="nm-open" title={name+' · 画布、查找 (Ctrl / ⌘ K) 和待办'} aria-label="画布与笔记" onClick={()=>open('画布')}><Icon name="pages"/><b>{name}</b></button>
      <button className="nm-add" title="插入计划、导图、手帐或笔记" aria-label="插入模板" onClick={()=>open('插入')}><Icon name="plus"/></button>
      <i/>{align}
      <button className="nm-touch-mode" aria-label="手指编辑" title="手指编辑" aria-pressed={touchEdit} onClick={()=>{
        setTouchEdit(!touchEdit);
        setTip(touchEdit?'单指移动，双指缩放':'手指可选取、移动和编辑，手写在画笔中开启');
      }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 10V5a1.65 1.65 0 0 1 3.3 0v6-2a1.6 1.6 0 0 1 3.2 0v2a1.6 1.6 0 0 1 3.2 0v1a1.45 1.45 0 0 1 2.9 0v3c0 4-2 6.2-6.3 6.2h-2c-2 0-3.5-1-5.2-3L4 13.4c-1.4-2 .5-3.4 2-2.4l3 2.2V10Z"/>
        </svg>
      </button>
      {focus&&api&&<WritingTools api={api}/>}
      <button title={focus?'退出专注':'专注书写'} aria-label="专注书写" aria-pressed={focus} onClick={()=>{setFocus(!focus);setTip(focus?'':'专注书写 · 再点一次退出');}}><Icon name="focus"/></button>
      <i/>
      <button className="nm-state" title={message+' · 查看云端与共享'} aria-label={'云端与共享，'+label} onClick={onCloud}><span/>{label}</button>
      {connected&&<button className="nm-sync-button" disabled={locked} title="立即以本机版本覆盖云端" aria-label="同步：以本机内容覆盖云端" onClick={onSync}><Icon name="sync"/></button>}
    </div>
    {tip&&online&&!warning&&<span className="nm-tip" role="status">{tip}</span>}
    <button className="nm-sync-status" role="status" data-alert={warning||!online} title={message} onClick={onCloud}>{online?message:connected?'离线编辑中，联网后自动同步':'离线编辑中，内容保存在本机'}</button>
    <dialog className="nm-book" aria-label="画布与笔记" ref={dialog} onCancel={e=>{e.preventDefault();hide();}} onClick={e=>{if(e.target===e.currentTarget)hide();}} onKeyDown={e=>e.stopPropagation()}>
      <div className="nm-book-inner">
        <div className="nm-book-top">
          {(['画布','查找','待办','插入'] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>open(t)}>{t}</button>)}
          <button className="nm-dismiss" aria-label="关闭笔记工具" onClick={hide}><Icon name="close"/></button>
        </div>
        {tab!=='插入'&&<label className="nm-query"><Icon name="search"/><input ref={input} type="search" aria-label="关键词" placeholder={tab==='画布'?'搜索画布名称':tab==='待办'?'筛选本页待办':'查找本页文字、表格和笔记'} value={query} onChange={e=>{setQuery(e.target.value);setLimit(50);}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&found.length){e.preventDefault();e.stopPropagation();locate(found[0].target);}}}/></label>}
        {error&&<p role="alert">{error}</p>}
        <div className="nm-book-list" key={tab+query}>
          {tab==='画布'&&<>
            {canvases.map(c=><div className="nm-row" key={c.id} data-current={c.id===id}>
              <button className="nm-result" disabled={locked||(!connected&&c.id!==id)} onClick={()=>{hide();onSwitch(c.id);}}><Icon name="pages"/><span>{c.name}</span>{c.id===id&&<Icon name="tick"/>}</button>
              <button aria-label={(pinned.includes(c.id)?'取消置顶':'置顶')+c.name} title="在此设备置顶" aria-pressed={pinned.includes(c.id)} onClick={()=>togglePin(c.id)}><Icon name="pin"/></button>
            </div>)}
            {!canvases.length&&<p>没有匹配的画布</p>}
          </>}
          {(tab==='查找'||tab==='待办')&&<>
            <small>{tab==='待办'?found.filter(r=>r.done).length+' / '+found.length+' 已完成':'本页 '+found.length+' 条结果'}</small>
            {found.slice(0,limit).map(row=><div className="nm-row" key={row.id+':'+row.block} data-done={row.done}>
              {row.type==='待办'&&<button className="nm-check" disabled={saving||locked} role="checkbox" aria-checked={row.done} aria-label={row.label} onClick={async()=>{
                if(!api)return;setSaving(true);
                try{await checkTask(api,row);setRows(searchRows(api.getSceneElements()));setError('');}
                catch(e){setError((e as Error).message);}finally{setSaving(false);}
              }}>{row.done?<Icon name="tick"/>:<span/>}</button>}
              <button className="nm-result" onClick={()=>locate(row.target)}>{row.type!=='待办'&&<small>{row.type}</small>}<span>{row.label}</span><Icon name="more"/></button>
            </div>)}
            {found.length>limit&&<button onClick={()=>setLimit(limit+50)}>显示更多</button>}
            {!found.length&&<p>{query?'没有匹配的内容':tab==='待办'?'添加待办，或选中文字并使用「待办勾选」。':'本页还没有可查找的文字。'}</p>}
          </>}
          {tab==='插入'&&<div className="nm-templates">{templates.map(([type,title,desc])=>
            <button key={type} aria-label={title} disabled={!api||locked} onClick={()=>insert(type)}>
              {type==='task'?<Icon name="tick"/>:<Preview type={type}/>}
              <strong>{title}</strong><small>{desc}</small>
            </button>)}</div>}
        </div>
        <div className="nm-book-actions">
          {tab==='画布'&&<><button disabled={!connected||locked} onClick={()=>{hide();onRename();}}><Icon name="pen"/>重命名画布</button>
          <button className="nm-primary" disabled={!connected||locked} onClick={()=>{hide();onNew();}}><Icon name="plus"/>新建画布</button></>}
          {tab==='待办'&&<button className="nm-primary" disabled={locked} onClick={()=>insert('task')}><Icon name="plus"/>添加待办</button>}
          {tab==='插入'&&<small>插入本页空白处，可直接编辑或撤销。</small>}
          {tab==='查找'&&<small>点选结果定位原文，回车打开首项。</small>}
        </div>
      </div>
    </dialog>
  </>;
}
