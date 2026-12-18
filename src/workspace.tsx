import {repairMapCaptions} from './map-captions.mjs';
import {SmartLinks} from './smart-links';
import {LinkLabel} from './link-label';
import {LinkMagnets} from './link-magnets';
import {TextResize} from './text-resize';
import React,{forwardRef,useCallback,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {Excalidraw,exportToBlob,serializeAsJSON,CaptureUpdateAction,MainMenu} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI,BinaryFiles} from '@excalidraw/excalidraw/types';
import {RichNotes} from './rich-notes';
import {TableTools,handleTablePaste} from './table-tools';
import {LassoTools} from './lasso-tools';
import {AutoAlign} from './auto-align-tools';
import {DeviceInput} from './device-input-tools';
import {HandwritingEraser} from './handwriting-eraser-tools';
import {createSceneGate} from './scene-gate.mjs';
import {retryPolicy,resumeDecision,initialCloudShouldWin} from './sync-policy.mjs';
import {sceneBaseline,sceneSignature as signature,mergeIndependent,prepareUpload} from './sync-merge.mjs';
import {storedAccess,rememberAccess,forgetAccess} from './session.mjs';
import './workspace.css';
import {Notebook} from './notebook';
import {frameNotebook} from './notebook-viewport';
import {QuickBar} from './quick-bar';

type Drawing={elements:any[];appState:any;files:BinaryFiles};
type Canvas={id:string;name:string;revision:number;folderId?:string|null;updatedAt?:string};
type Directory={canvases:Canvas[];folders?:{id:string;name:string}[];trash?:(Canvas&{deletedAt:string})[]};
type LibraryAction=React.ComponentProps<typeof Notebook>['onAction'];
type Cache={drawing:Drawing;revision:number|null;pending:boolean;fileKeys:Record<string,string>;lastUploadSignature?:string;manualOverwrite?:boolean;reviewRequired?:boolean;base?:ReturnType<typeof sceneBaseline>;view?:any};
type BoardHandle={editing:()=>boolean;preview:()=>any[];flush:()=>Promise<boolean>;flushLocal:()=>Promise<void>;readCloud:()=>Promise<void>;overwrite:()=>Promise<void>;recover:()=>Promise<void>;recoverCloud:()=>Promise<void>;exportDrawing:()=>Promise<void>;exportPNG:()=>Promise<void>;fitContents:()=>void};
const params=new URLSearchParams(location.hash.slice(1));
const shareToken=params.get('share');
const nativeBridge=(window as Window & {NeverMapAndroid?:{postMessage:(message:string)=>void}}).NeverMapAndroid;
const androidApp=!!nativeBridge || new URLSearchParams(location.search).get('app')==='android';
const firstId=params.get('canvas') || (shareToken?'main':localStorage.getItem('never-map-last-canvas') || 'main');
const blank=():Drawing=>({elements:[],appState:{viewBackgroundColor:'#ffffff',theme:'light'},files:{}});
const POLL_MS=4000, AUTO_SAVE_MS=1800;
function editingOverlay(){
  return document.documentElement.dataset.nmTextResizing==='true'||document.documentElement.dataset.nmInking==='true' || !!document.querySelector('.nm-pin-panel[data-editing=true],.nm-pin-placement,.note-modal,.inline-rich-editor,.nm-table-editor,.nm-table-inline');
}
const json=(response:Response):Promise<any>=>response.json();
async function request(path:string,options:RequestInit={},token=storedAccess()) {
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
  try {
    const response=await fetch(`/api/${path}`,{...options,signal:controller.signal,cache:'no-store',headers:{...options.headers,Authorization:`Bearer ${token}`}});
    if (!response.ok) {const body=await json(response).catch(()=>({}));const error=new Error(body.error || `云端请求失败（${response.status}）`) as Error&{status:number};error.status=response.status;throw error;}
    if(response.status===204)return response;
    // Keep the deadline through the body, including stalled WebView downloads.
    return new Response(await response.blob(),{status:response.status,headers:response.headers});
  } finally {clearTimeout(timeout);}
}
function cachedCanvases():Canvas[]{try{return JSON.parse(localStorage.getItem('never-map-canvases') || '[]');}catch{return [];}}
async function db() {
  return new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('never-map',1);r.onupgradeneeded=()=>r.result.createObjectStore('drawing');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
}
async function readCache(key:string):Promise<any> {
  const database=await db();return new Promise((resolve,reject)=>{const tx=database.transaction('drawing');const r=tx.objectStore('drawing').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);tx.oncomplete=()=>database.close();});
}
async function writeCache(key:string,value:unknown) {
  const database=await db();return new Promise<void>((resolve,reject)=>{const tx=database.transaction('drawing','readwrite');tx.objectStore('drawing').put(value,key);tx.oncomplete=()=>{database.close();resolve();};tx.onerror=()=>{database.close();reject(tx.error);};});
}
function download(blob:Blob,name:string) {const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

async function decodeDrawing(remote:any,cached:BinaryFiles,known:Map<string,{key:string;dataURL:string}>):Promise<{drawing:Drawing;keys:Record<string,string>}> {
  if(!remote.scene)return {drawing:blank(),keys:{}};
  const files:BinaryFiles={};
  const keys:Record<string,string>={};
  const entries=Object.entries(remote.scene.files) as [string,any][];
  const downloads=new Map<string,Promise<string>>();
  for(let offset=0;offset<entries.length;offset+=4)await Promise.all(entries.slice(offset,offset+4).map(async([fileId,entry])=>{
    const local=cached[fileId];
    let dataURL=local && known.get(fileId)?.key===entry.key && known.get(fileId)?.dataURL===local.dataURL ? local.dataURL : '';
    if(!dataURL){let download=downloads.get(entry.key);if(!download){download=(async()=>{const blob=await(await request(`files/${entry.key}`)).blob();return new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result as string);r.onerror=reject;r.readAsDataURL(blob);});})();downloads.set(entry.key,download);}dataURL=await download;}
    const {key,...metadata}=entry;files[fileId]={...metadata,dataURL};keys[fileId]=key;
  }));
  const {viewBackgroundColor,theme}=remote.scene.appState || {};
  return {drawing:{elements:remote.scene.elements,appState:{viewBackgroundColor:viewBackgroundColor||'#ffffff',theme:theme||'light'},files},keys};
}

async function exportCanvas(drawing:Drawing,name:string,png:boolean){
  const elements=drawing.elements.filter(el=>!el.isDeleted);
  if(png&&!elements.length)throw new Error('空画布没有可导出的图形，请导出备份');
  const blob=png?await exportToBlob({...drawing,elements}):new Blob([serializeAsJSON(elements,drawing.appState,drawing.files,'local')],{type:'application/json'});
  download(blob,name+(png?'.png':'.excalidraw'));
}

function localDirectory():Omit<Directory,'canvases'>{
  try{return JSON.parse(localStorage.getItem('nm-directory')||'{}')||{};}catch{return {};}
}
export default function Workspace() {
  const [canvases,setCanvases]=useState<Canvas[]>(cachedCanvases);
  const [directory,setDirectory]=useState(localDirectory);
  const directorySeq=useRef(0);
  const [canvasId,setCanvasId]=useState(firstId);
  const [connected,setConnected]=useState(false);
  const [authEpoch,setAuthEpoch]=useState(0);
  const [ready]=useState(true);
  const [panel,setPanel]=useState(false);
  const [cloudPage,setCloudPage]=useState('连接');
  const [password,setPassword]=useState(shareToken || storedAccess());
  const [message,setMessage]=useState('正在连接…');
  const [working,setWorking]=useState(false);
  const [progress,setProgress]=useState<{value:number;label:string}|null>(null);
  const [usage,setUsage]=useState<any>(null);
  const [shareURL,setShareURL]=useState('');
  const [dialog,setDialog]=useState<'new'|'rename'|null>(null);
  const [name,setName]=useState('');

  const board=useRef<BoardHandle|null>(null);
  const connectedRef=useRef(false),connecting=useRef(false),connectRetry=useRef(0),connectFailures=useRef(0),currentId=useRef(canvasId),alive=useRef(true);
  currentId.current=canvasId;
  const selected=canvases.find(c=>c.id===canvasId);
  useEffect(()=>{if(androidApp)nativeBridge?.postMessage(JSON.stringify({type:'chromeReady'}));},[]);

  async function connect(value=password,boot=false) {
    if(connecting.current || !value)return;connecting.current=true;
    if(!boot){setWorking(true);setProgress({value:10,label:'正在验证访问密码…'});}
    try {
      if (!boot) await board.current?.flushLocal();
      const quota=await json(await request('usage',{},value));if(!alive.current)return;setUsage(quota);rememberAccess(value);
      if(quota.paused)throw Object.assign(new Error(quota.reason),{status:429});
      if(!boot)setProgress({value:50,label:'正在读取画布列表…'});
      const data:Directory=await json(await request('canvases',{},value));
      const list=data.canvases;
      if(!list.length)throw new Error('云端没有可用画布，本机内容已保留');
      if(!alive.current)return;
      rememberAccess(value);rememberList(data);
      const id=list.some(c=>c.id===currentId.current)?currentId.current:list[0].id;
      if(id!==currentId.current){
        if(board.current?.editing())throw new Error('请完成当前编辑后再切换已移入回收站的画布');
        await board.current?.flushLocal();
      }
      setCanvasId(id);connectedRef.current=true;setConnected(true);setAuthEpoch(e=>e+1);connectFailures.current=0;connectRetry.current=0;
      setProgress({value:100,label:'连接完成 · 正在自动读取云端画布'});
      setMessage('已登录，正在读取云端内容…');setPanel(false);
    } catch(error) {
      if(!alive.current)return;connectedRef.current=false;setConnected(false);
      const policy=retryPolicy((error as any).status,connectFailures.current++);connectRetry.current=Date.now()+policy.delay;
      if(policy.kind==='auth'){forgetAccess();setPanel(true);setMessage('登录已失效，请重新输入访问密码');}
      else{setMessage(`连接暂未恢复：${(error as Error).message}；本机画布可用，将自动重连`);if(!boot)setPanel(true);}
      if(!boot)setProgress({value:0,label:(error as Error).message});
    }
    finally {connecting.current=false;if(alive.current)setWorking(false);}
  }
  useEffect(()=>{
    alive.current=true;
    const token=shareToken || storedAccess();
    if(token)void connect(token,true);else{setPanel(true);setMessage('本地编辑模式 · 登录后自动读取云端');}
    let lastListCheck=0;
    const resume=()=>{
      if(document.visibilityState==='hidden')return;
      const value=storedAccess() || token;
      if(!connectedRef.current && value && Date.now()>=connectRetry.current)void connect(value,true);
      else if(connectedRef.current && Date.now()-lastListCheck>30000){lastListCheck=Date.now();void refreshList().catch(()=>{});}
    };
    const wake=()=>{if(Number.isFinite(connectRetry.current))connectRetry.current=0;resume();};
    const interval=setInterval(resume,10000);
    for(const event of ['online','focus','never-map-resume'])window.addEventListener(event,wake);
    document.addEventListener('visibilitychange',wake);
    return()=>{alive.current=false;clearInterval(interval);for(const event of ['online','focus','never-map-resume'])window.removeEventListener(event,wake);document.removeEventListener('visibilitychange',wake);};
  },[]);
  useEffect(()=>{
    if (!connected) return;
    localStorage.setItem('never-map-last-canvas',canvasId);
    setShareURL('');
    request(`share?canvas=${encodeURIComponent(canvasId)}`).then(json).then(v=>{if(currentId.current===canvasId&&connectedRef.current)setShareURL(v.url);}).catch(error=>{if(currentId.current===canvasId)setMessage(error.message);});
    const hash=new URLSearchParams(location.hash.slice(1));if(canvasId==='main')hash.delete('canvas');else hash.set('canvas',canvasId);history.replaceState(null,'',`${location.pathname}${location.search}${hash.size?'#'+hash:''}`);
  },[canvasId,connected]);
  function rememberList({canvases:items,folders=[],trash=[]}:Directory){
    setCanvases(items);setDirectory({folders,trash});
    try{
      localStorage.setItem('never-map-canvases',JSON.stringify(items));
      localStorage.setItem('nm-directory',JSON.stringify({folders,trash}));
    }catch{}
  }
  async function refreshList(){
    const seq=++directorySeq.current;
    const data:Directory=await json(await request('canvases'));
    if(alive.current&&seq===directorySeq.current&&connectedRef.current){
      rememberList(data);
      // A second device may have sent this page to the bin. Preserve local
      // changes separately and let the user restore it before uploading.
      if(data.trash?.some(page=>page.id===currentId.current)&&data.canvases.length&&!board.current?.editing()){
        await board.current?.flushLocal();
        if(seq===directorySeq.current&&alive.current){
          setCanvasId(data.canvases[0].id);
          setMessage('当前画布已移到回收站，可在画布目录中恢复');
        }
      }
    }
    return data;
  }
  const preview=useCallback(async(target:string)=>{
    if(target===canvasId&&board.current)return board.current.preview();
    const cached:Cache|undefined=await readCache('canvas:'+target);
    return cached?.drawing.elements||null;
  },[canvasId]);
  const onAction:LibraryAction=async(op,target,value)=>{
    if(working)throw new Error('正在处理上一项操作');
    const item=canvases.find(c=>c.id===target);
    if(op==='export'||op==='png'){
      const png=op==='png';
      if(target===canvasId&&board.current){
        if(png)await board.current.exportPNG();else await board.current.exportDrawing();
        return;
      }
      if(!item)throw new Error('请先恢复画布');
      const cache:Cache|undefined=await readCache('canvas:'+target);
      let drawing=cache?.drawing;
      // A pending local version takes priority. Exporting another board never
      // switches the editor or modifies its revision or upload state.
      if(connected&&navigator.onLine&&!cache?.pending){
        const response=await request('canvases/'+encodeURIComponent(target)+'/scene'+(cache?.revision!=null?'?after='+cache.revision:''));
        if(response.status!==204){
          const files=cache?.drawing.files||{};
          const known=new Map(Object.entries(files).map(([key,file])=>[key,{key:cache?.fileKeys?.[key]||'',dataURL:file.dataURL}]));
          drawing=(await decodeDrawing(await json(response),files,known)).drawing;
        }
      }
      if(!drawing)throw new Error('本机未缓存该画布，请联网后导出');
      await exportCanvas(drawing,item.name,png);
      return;
    }
    if(!connected||!navigator.onLine)throw new Error('请联网并连接云端后整理画布');
    const key=encodeURIComponent(target);
    const routes={
      newFolder:['folders','POST',{name:value}],
      renameFolder:['folders/'+key,'PATCH',{name:value}],
      deleteFolder:['folders/'+key,'DELETE'],
      trash:['canvases/'+key,'DELETE'],
      restore:['canvases/'+key+'/restore','POST'],
      move:['canvases/'+key,'PATCH',{folderId:value||null}]
    } as const;
    const [path,method,payload]=routes[op];
    setWorking(true);
    try{
      if(op==='trash'&&target===canvasId&&(board.current?.editing()||!(await board.current?.flush())))throw new Error('当前画布尚有未同步修改，请先同步或导出备份');
      await request(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      await refreshList();
    }finally{setWorking(false);}
  };
  useEffect(()=>{
    if(panel)setCloudPage(/两端有未同步|不同版本|冲突/.test(message)?'恢复':'连接');
  },[panel]);
  useEffect(()=>{
    if(panel&&/两端有未同步|不同版本|冲突/.test(message))setCloudPage('恢复');
  },[message]);
  useEffect(()=>{
    if(!panel)return;
    const outside=(e:PointerEvent)=>{
      if(e.target instanceof Element&&!e.target.closest('.nm-cloud-panel,.nm-state,.nm-sync-status')&&!working)setPanel(false);
    };
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopImmediatePropagation();setPanel(false);}};
    window.addEventListener('pointerdown',outside,true);
    window.addEventListener('keydown',escape,true);
    return()=>{window.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true);};
  },[panel,working]);
  function authLost(){forgetAccess();connectedRef.current=false;setConnected(false);connectRetry.current=Infinity;setPanel(true);setMessage('登录已失效，请重新输入访问密码');}
  async function logout(){await board.current?.flushLocal();forgetAccess();connectedRef.current=false;setConnected(false);connectRetry.current=Infinity;setPassword('');setShareURL('');const hash=new URLSearchParams(location.hash.slice(1));hash.delete('share');history.replaceState(null,'',`${location.pathname}${location.search}${hash.size?'#'+hash:''}`);setMessage('已退出云端登录，本机画布仍保留');}
  async function switchCanvas(id:string) {
    if(id===canvasId || working) return;
    if(editingOverlay()){setMessage('请先完成书写、文字或表格编辑');return;}
    setWorking(true);
    try {if(!(await board.current?.flush()))return;setCanvasId(id);setMessage('正在切换画布…');}
    finally {setWorking(false);}
  }
  async function submitName() {
    if(working || !name.trim())return;
    if(editingOverlay()){setMessage('请先完成书写、文字或表格编辑');return;}
    setWorking(true);
    try {
      if(dialog==='new') {
        if(!(await board.current?.flush()))return;
        const created=await json(await request('canvases',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})}));
        await refreshList();setCanvasId(created.id);setMessage('新画布已创建');
      } else {await request(`canvases/${canvasId}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});await refreshList();setMessage('画布已重命名');}
      setDialog(null);
    } catch(error){setMessage((error as Error).message);} finally {setWorking(false);}
  }
  return <main>
    {panel && <aside className="nm-cloud-panel" aria-label="云端与共享" onKeyDown={e=>{if(e.key==='Escape')setPanel(false);e.stopPropagation();}}>
      <button className="nm-dismiss" aria-label="关闭" onClick={()=>setPanel(false)}>×</button>
      <h2>{connected?'云端与共享':'连接个人画布'}</h2>
      <div className="nm-cloud-tabs">{['连接',...(shareURL?['共享']:[]),'恢复'].map(t=><button key={t} aria-pressed={t===cloudPage} onClick={()=>setCloudPage(t)}>{t}</button>)}</div>
      <p role="status">{message}</p>
      {cloudPage==='连接'&&<>
      {!connected&&<form onSubmit={e=>{e.preventDefault();void connect();}}>
        <label>个人访问密码<input type="password" placeholder="输入密码读取已有画布" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="off"/></label>
        <button className="nm-primary" disabled={working||!password} type="submit">{working?'正在连接…':'连接并检查'}</button>
        <button type="button" onClick={()=>setPanel(false)}>先在本机编辑</button>
      </form>}
      {connected&&<button className="nm-primary" disabled={working} onClick={()=>void connect()}>连接并检查</button>}
      {progress && <div className="connection-progress" role="status"><progress value={progress.value} max={100}/><p>{progress.label}</p></div>}
      {usage && <p>{usage.reason || '免费额度正常'} · 90% 提醒，99% 暂停。</p>}
      {connected&&<button disabled={working} onClick={()=>void logout()}>退出云端登录</button>}
      </>}
      {cloudPage==='共享'&&shareURL && <div className="share-link"><label>当前画布共享链接<input value={shareURL} readOnly onFocus={e=>e.currentTarget.select()}/></label><button onClick={async()=>{try{await navigator.clipboard.writeText(shareURL);setMessage('当前画布链接已复制');}catch{setMessage('请选中链接并手动复制');}}}>复制链接</button><small>链接持有人可编辑此工作区的画布。链接会直接打开当前选定画布。</small></div>}
      {cloudPage==='恢复'&&<div className="nm-recovery">
        <p>不同元素的修改会尝试自动合并。发生冲突时请先导出备份，再选择要保留的版本。</p>
        <button disabled={!connected || working} onClick={()=>void board.current?.readCloud()}>读取云端</button>
        <button disabled={!connected || working} onClick={()=>void board.current?.overwrite()}>以本机版本覆盖云端</button>
        <button disabled={working} onClick={()=>void board.current?.recover()}>恢复本机未同步备份</button>
        <button disabled={working} onClick={()=>void board.current?.recoverCloud()}>恢复覆盖前云端版本</button>
      </div>}
    </aside>}
    {dialog && <div className="canvas-name-modal"><form onSubmit={e=>{e.preventDefault();void submitName();}}><h2>{dialog==='new'?'新建画布':'重命名画布'}</h2><label>画布名称<input autoFocus maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><div><button disabled={working || !name.trim()} type="submit">保存</button><button type="button" disabled={working} onClick={()=>setDialog(null)}>取消</button></div></form></div>}
    {ready && <Board key={canvasId} ref={board} id={canvasId} name={selected?.name || '我的画布'} connected={connected} authEpoch={authEpoch} onAuthLost={authLost} locked={working} notebook={{cloudOpen:panel,list:canvases,folders:directory.folders||[],trash:directory.trash||[],onAction,preview,message,onFit:()=>board.current?.fitContents(),onSwitch:switchCanvas,onCloud:(open?:boolean)=>setPanel(value=>open??!value),onSync:()=>void board.current?.overwrite(),onNew:()=>{setName('');setDialog('new');},onRename:()=>{setName(selected?.name||'我的画布');setDialog('rename');}}} menu={<MainMenu>
      <MainMenu.Item icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round"><path d="M5 3h12l3 3v15H4V3h1zM8 3v6h8V3M8 21v-7h8v7"/></svg>} onSelect={()=>void board.current?.exportDrawing().catch(e=>setMessage('导出失败 · '+e.message))}>导出备份</MainMenu.Item>
      <MainMenu.Item icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round"><path d="M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 6M15 8a1.5 1.5 0 1 0 .1 0"/></svg>} onSelect={()=>void board.current?.exportPNG().catch(e=>setMessage('PNG 导出失败 · '+e.message))}>导出 PNG</MainMenu.Item>
      <MainMenu.DefaultItems.LoadScene/><MainMenu.Separator/>
      {nativeBridge&&<MainMenu.Item onSelect={()=>nativeBridge.postMessage(JSON.stringify({type:'appMenu'}))}>应用与检查更新</MainMenu.Item>}
      <MainMenu.Item icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d="M3 18C16 18 8 6 21 6M17 2l4 4-4 4"/></svg>} onSelect={()=>window.dispatchEvent(new Event('nm-link-settings'))}>连线设置</MainMenu.Item>
      <MainMenu.DefaultItems.ToggleTheme/>
      <MainMenu.DefaultItems.ChangeCanvasBackground/>
    </MainMenu>} onStatus={setMessage}/>}
  </main>;
}

const Board=forwardRef<BoardHandle,{id:string;name:string;connected:boolean;authEpoch:number;onAuthLost:()=>void;locked:boolean;notebook:Omit<React.ComponentProps<typeof Notebook>,'align'|'api'|'id'|'name'|'connected'|'locked'>;menu:React.ReactNode;onStatus:(s:string)=>void}>(function Board({id,name,connected,authEpoch,onAuthLost,locked,notebook,menu,onStatus},ref){
  const [initial,setInitial]=useState<Drawing|null>(null);
  const [loading,setLoading]=useState(true);
  const [localReady,setLocalReady]=useState(false);
  const [apiReady,setApiReady]=useState<ExcalidrawImperativeAPI|null>(null);
  const [selection,setSelection]=useState<{id:string;version:number}|null>(null);
  const [tableSelection,setTableSelection]=useState<{id:string;version:number}|null>(null);
  const [alignEnabled,setAlignEnabled]=useState(()=>localStorage.getItem('never-map-auto-align')!=='off');
  const api=useRef<ExcalidrawImperativeAPI|null>(null);
  const latest=useRef<Drawing>(blank());
  const revision=useRef<number|null>(null);
  const forceUpload=useRef(false),fitDone=useRef(false),savedView=useRef<any>(null);
  const base=useRef<ReturnType<typeof sceneBaseline>>(null),cacheReady=useRef(false),reviewRequired=useRef(false);
  const pending=useRef(false),active=useRef(false),mounted=useRef(true),loadingRef=useRef(true);
  const fileKeys=useRef<Record<string,string>>({});
  const known=useRef(new Map<string,{key:string;dataURL:string}>());
  const sceneGate=useRef(createSceneGate()),selectionKey=useRef('');
  const selectionDirty=useRef(false),selectionTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null),localTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const flight=useRef<Promise<boolean>|null>(null);
  const onlineSession=useRef(connected),recoveryFlight=useRef<Promise<void>|null>(null),retryAt=useRef(0),failures=useRef(0),blocked=useRef(''),lastUpload=useRef('');
  onlineSession.current=connected;
  const path=`canvases/${encodeURIComponent(id)}/scene`,slot=`canvas:${id}`;
  const status=(text:string)=>{if(mounted.current)onStatus(text);};
  function editing(){
    const app=api.current?.getAppState();
    return !!(editingOverlay()||app?.editingTextElement||app?.selectedElementsAreBeingDragged||app?.resizingElement||app?.newElement||app?.multiElement);
  }
  async function persist(){
    // A pause during IndexedDB startup must not write the initial blank scene over the real canvas.
    if(!cacheReady.current)return;
    const state=api.current?.getAppState();
    await writeCache(slot,{drawing:latest.current,revision:revision.current,pending:pending.current,fileKeys:fileKeys.current,
      lastUploadSignature:lastUpload.current,manualOverwrite:forceUpload.current,base:base.current,reviewRequired:reviewRequired.current,
      view:state?{scrollX:state.scrollX,scrollY:state.scrollY,zoom:state.zoom}:savedView.current} satisfies Cache);
  }
  function failed(error:any){active.current=false;const policy=retryPolicy(error.status,failures.current++);blocked.current=policy.kind;retryAt.current=Date.now()+(policy.kind==='conflict'&&forceUpload.current?1000:policy.delay);if(policy.kind==='auth')onAuthLost();status(policy.kind==='conflict'?'两端有未同步修改，已保留本机备份；请在云端面板选择版本':`同步暂缓：${error.message || '网络连接未完成'}；本机已保留${Number.isFinite(policy.delay)?'，将自动重连':''}`);}
  function healthy(){active.current=true;blocked.current='';retryAt.current=0;failures.current=0;}
  function fitContents(){const live=api.current?.getSceneElements().filter(e=>!e.isDeleted);if(api.current&&live?.length){frameNotebook(api.current,live,false,1);fitDone.current=true;}else status('当前本机画布为空；请登录后读取云端');}
  function fitFirstContent(){if(!fitDone.current&&latest.current.elements.some(e=>!e.isDeleted))requestAnimationFrame(()=>{if(mounted.current)fitContents();});}
  useEffect(()=>{if(apiReady)fitFirstContent();},[apiReady]);
  function show(drawing:Drawing) {
    const elements=repairMapCaptions(drawing.elements);
    if(elements!==drawing.elements)drawing={...drawing,elements};
    latest.current=drawing;
    sceneGate.current.reset(drawing.elements,drawing.appState.viewBackgroundColor+'|'+(drawing.appState.theme||'light'));
    if(api.current) {api.current.addFiles(Object.values(drawing.files));api.current.updateScene({elements:drawing.elements,appState:drawing.appState,captureUpdate:CaptureUpdateAction.NEVER});}
    else setInitial(drawing);
  }
  function decode(remote:any){
    return decodeDrawing(remote,latest.current.files,known.current);
  }
  function rememberFiles(drawing:Drawing,keys:Record<string,string>){
    fileKeys.current={...fileKeys.current,...keys};
    for(const [fileId,file] of Object.entries(drawing.files))known.current.set(fileId,{key:keys[fileId],dataURL:file.dataURL});
  }
  async function applyRemote(remote:any,mode:'clean'|'initial'|'manual'|'merge'='clean') {
    if(mode==='clean' && pending.current)return;
    const start=latest.current,initialSignature=signature(start);
    status(`正在读取云端画布 · ${remote.scene?.elements?.filter((e:any)=>!e.isDeleted).length||0} 个元素`);
    const {drawing,keys}=await decode(remote);
    // Downloads may take seconds. Never close an editor or throw away a stroke
    // started after the GET, even when it has not yet fired onChange.
    if(!mounted.current||!onlineSession.current||editing()||start!==latest.current||signature(start)!==initialSignature)return;
    if(mode==='clean' && pending.current || mode==='merge' && forceUpload.current)return;
    const resolved=mode==='merge'?mergeIndependent(base.current,start,drawing) as Drawing|null:drawing;
    if(!resolved){
      await writeCache(`recovery:${id}`,{drawing:latest.current,revision:revision.current,pending:true,fileKeys:fileKeys.current});
      reviewRequired.current=true;
      throw Object.assign(new Error('两端修改了同一内容'),{status:409});
    }
    rememberFiles(drawing,keys);
    base.current=sceneBaseline(drawing);
    const wasLoading=loadingRef.current;loadingRef.current=true;
    revision.current=remote.revision;pending.current=mode==='merge' && signature(resolved)!==signature(drawing);
    reviewRequired.current=false;forceUpload.current=false;lastUpload.current='';
    try{show(resolved);}finally{loadingRef.current=wasLoading;}
    await persist();healthy();fitFirstContent();
    if(pending.current){status('已合并两端改动 · 正在上传');await sync();}
    else status(mode==='initial'?'已恢复原云端画布 · 已定位内容':'已与云端同步');
  }
  function queue(delay=AUTO_SAVE_MS){
    if(!timer.current)timer.current=setTimeout(()=>{
      timer.current=null;
      if(pending.current)void resumeCloud();
    },delay);
  }
  async function sync():Promise<boolean> {
    if(flight.current)return flight.current;
    if(!onlineSession.current || !active.current || !pending.current || reviewRequired.current)return Promise.resolve(!pending.current || !onlineSession.current);
    const snapshot=prepareUpload(latest.current,revision.current || 0);
    flight.current=(async()=>{
      try {
        status('正在上传当前画布…');
        const files:Record<string,any>={};
        for(const [fileId,file] of snapshot.images) {
          const cached=known.current.get(fileId);let key=cached&&cached.dataURL===file.dataURL?cached.key:'';
          if(!key){const data=await(await(await fetch(file.dataURL)).blob()).arrayBuffer();key=[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('');await request(`files/${key}`,{method:'PUT',headers:{'Content-Type':file.mimeType},body:data});known.current.set(fileId,{key,dataURL:file.dataURL});}
          fileKeys.current[fileId]=key;const {dataURL:_url,...metadata}=file;files[fileId]={...metadata,key};
        }
        lastUpload.current=snapshot.signature;await persist();
        if(!mounted.current||!onlineSession.current)return false;
        const body=snapshot.body(files);
        const remote=await json(await request(path,{method:'PUT',headers:{'Content-Type':'application/json'},body,
          keepalive:document.visibilityState==='hidden'&&body.length<15000}));
        revision.current=remote.revision;base.current=snapshot.base;lastUpload.current='';
        pending.current=signature(latest.current)!==snapshot.signature;forceUpload.current=false;
        healthy();await persist();status(pending.current?'正在保存后续修改…':'已同步到云端');
        return true;
      } catch(error){
        if((error as any).status===409) {
          // Another device won this CAS. Read and reconcile before another PUT.
          active.current=false;retryAt.current=0;status('另一端刚有修改 · 正在核对');queue(400);
        }else failed(error);
        await persist().catch(()=>{});return false;
      }
      finally {flight.current=null;if(pending.current && active.current && mounted.current)queue();}
    })();
    return flight.current;
  }
  async function flush(){
    if(timer.current){clearTimeout(timer.current);timer.current=null;}
    await persist();
    if(recoveryFlight.current)await recoveryFlight.current;
    for(let i=0;i<3&&pending.current&&active.current;i++)await resumeCloud();
    return !pending.current || !onlineSession.current;
  }
  async function manualRead(source:'cloud'|'recovery'|'cloud-before-overwrite'){
    if(loadingRef.current||editing()){status('请先完成当前编辑，再切换版本');return;}
    loadingRef.current=true;setLoading(true);
    try {
      if(recoveryFlight.current)await recoveryFlight.current;
      if(!mounted.current)return;
      if(source==='cloud'){
        if(pending.current)await writeCache(`recovery:${id}`,{drawing:latest.current,revision:revision.current,pending:true,fileKeys:fileKeys.current});
        await applyRemote(await json(await request(path)),'manual');return;
      }
      const backup=await readCache(`${source}:${id}`);
      if(!backup){status(source==='recovery'?'此画布没有本机恢复备份':'没有覆盖前的云端备份');return;}
      const restored=source==='recovery'?{drawing:backup.drawing as Drawing,keys:backup.fileKeys||{}}:await decode(backup.remote);
      if(!mounted.current)return;
      await writeCache(`recovery:${id}`,{drawing:latest.current,revision:revision.current,pending:true,fileKeys:fileKeys.current});
      if(source==='recovery'){fileKeys.current=restored.keys;known.current.clear();}
      else rememberFiles(restored.drawing,restored.keys);
      show(restored.drawing);
      pending.current=true;reviewRequired.current=true;forceUpload.current=false;active.current=false;
      blocked.current='conflict';retryAt.current=Infinity;await persist();
      status('备份已在本机恢复 · 确认后点击同步上传');
    }catch(error){if(source==='cloud')failed(error);else status((error as Error).message);}
    finally {loadingRef.current=false;if(mounted.current)setLoading(false);}
  }
  async function overwrite(){
    if(loadingRef.current||!api.current){status('正在读取本机画布，请稍后再同步');return;}
    if(editing()){status('请先完成当前文字、表格或笔画编辑，再点击同步');return;}
    const desired=latest.current;
    if(recoveryFlight.current)await recoveryFlight.current;
    if(!mounted.current||loadingRef.current||desired!==latest.current||editing()){status('画布已发生变化，请确认后再点击同步');return;}
    forceUpload.current=true;pending.current=true;reviewRequired.current=false;
    try{await persist();}catch{status('本地保存失败，请立即导出备份');return;}
    status('已排队上传本机内容 · 网络恢复后立即同步');
    if(blocked.current==='network'||blocked.current==='conflict'||blocked.current==='content')retryAt.current=0;
    await resumeCloud();
  }
  useImperativeHandle(ref,()=>({editing,preview:()=>latest.current.elements,flush,flushLocal:persist,exportDrawing,exportPNG,fitContents,
    readCloud:()=>manualRead('cloud'),overwrite,recoverCloud:()=>manualRead('cloud-before-overwrite'),recover:()=>manualRead('recovery')}));
  function resumeCloud(background=false):Promise<void>{
    if(recoveryFlight.current)return recoveryFlight.current;
    if(!onlineSession.current||loadingRef.current||flight.current||Date.now()<retryAt.current||
      document.visibilityState==='hidden'&&!background)return Promise.resolve();
    if(reviewRequired.current){status('本机与云端有不同版本 · 请在云端面板选择');return Promise.resolve();}
    if(editing()&&!background){
      const app=api.current?.getAppState();
      const canSave=active.current&&pending.current&&!forceUpload.current&&revision.current!==null
        &&document.documentElement.dataset.nmInking!=='true'&&!app?.selectedElementsAreBeingDragged&&!app?.resizingElement&&!app?.newElement&&!app?.multiElement;
      if(!canSave){if(pending.current)queue(450);return Promise.resolve();}
    }
    recoveryFlight.current=(async()=>{
      try{
        if(blocked.current==='quota'){const quota=await json(await request('usage'));if(quota.paused)throw Object.assign(new Error(quota.reason),{status:429});}
        if(active.current&&pending.current&&!forceUpload.current&&revision.current!==null){await sync();return;}
        const response=await request(forceUpload.current||revision.current===null?path:`${path}?after=${revision.current}`);
        if(!mounted.current||!onlineSession.current)return;
        if(response.status===204){healthy();if(pending.current)await sync();else status('已与云端同步');return;}
        const remote=await json(response),remoteSignature=signature(remote.scene || blank());
        if(initialCloudShouldWin(revision.current,latest.current.elements,remote.scene?.elements||[])){
          await applyRemote(remote,'initial');return;
        }
        if(forceUpload.current&&pending.current){
          await writeCache(`cloud-before-overwrite:${id}`,{remote,savedAt:Date.now()});
          // The explicit overwrite applies only to the backed-up version. If a
          // newer edit wins the CAS or the response is lost, reconcile normally.
          revision.current=remote.revision;base.current=sceneBaseline(remote.scene);
          forceUpload.current=false;healthy();await persist();await sync();return;
        }
        const decision=resumeDecision({pending:pending.current,revision:revision.current,localSignature:signature(latest.current),lastUploadSignature:lastUpload.current},remote.revision,remoteSignature);
        if(decision==='download')await applyRemote(remote);
        else if(decision==='upload'){healthy();await sync();}
        else if(decision==='acknowledged'||decision==='acknowledged-upload-again'){
          revision.current=remote.revision;base.current=sceneBaseline(remote.scene);lastUpload.current='';
          pending.current=decision!=='acknowledged';healthy();await persist();if(pending.current)await sync();else status('已与云端同步');
        }else await applyRemote(remote,'merge');
      }catch(error){failed(error);if(reviewRequired.current)await persist().catch(()=>status('本机保存失败，请立即导出备份'));}
      finally{recoveryFlight.current=null;}
    })();return recoveryFlight.current;
  }
  useEffect(()=>{
    mounted.current=true;
    (async()=>{
      try {
        let cache=await readCache(slot) as Cache|undefined;
        if(!cache && id==='main'){const legacy=await readCache(shareToken?'shared-current':'current');if(legacy)cache={drawing:legacy,revision:null,pending:true,fileKeys:{}};}
        if(!mounted.current)return;
        if(cache){
          savedView.current=cache.view||null;fitDone.current=!!cache.view&&cache.drawing.elements.some(e=>!e.isDeleted);
          latest.current={...cache.drawing,appState:{...cache.drawing.appState,...(cache.view||{})}};
          revision.current=cache.revision;pending.current=cache.pending;fileKeys.current=cache.fileKeys || {};
          lastUpload.current=cache.lastUploadSignature || '';
          // Older caches set forceUpload for every offline edit. Only honor the
          // newer, explicit manual action, and never infer an unknown revision.
          forceUpload.current=!!cache.manualOverwrite;
          reviewRequired.current=!!cache.reviewRequired;
          base.current=cache.base || (cache.pending?null:sceneBaseline(cache.drawing));
          if(!cache.pending)for(const [fileId,file] of Object.entries(cache.drawing.files))if(fileKeys.current[fileId])known.current.set(fileId,{key:fileKeys.current[fileId],dataURL:file.dataURL});
        }else base.current=sceneBaseline(blank());
        cacheReady.current=true;
        show(latest.current);
        status(reviewRequired.current?'本机与云端有不同版本，请在云端面板选择':!storedAccess()&&!shareToken?'本机编辑模式 · 登录后自动读取云端':cache?'已读取本机画布 · 正在核对云端':'正在准备画布…');
      }catch(error){show(latest.current);status('本机缓存读取失败，请保留设备数据并导出备份');}
      finally {loadingRef.current=false;if(mounted.current){setLoading(false);setLocalReady(true);}}
    })();
    const poll=setInterval(()=>void resumeCloud(),POLL_MS);
    const wake=()=>{if(blocked.current==='network')retryAt.current=0;void resumeCloud();};
    const save=()=>{
      if(!cacheReady.current)return;
      void persist().catch(()=>status('本机保存失败，请立即导出备份'));
      if(pending.current&&onlineSession.current&&navigator.onLine)void resumeCloud(true);
    };
    const background=()=>{if(document.visibilityState==='hidden')save();else wake();};
    const offline=()=>{
      active.current=false;if(!blocked.current)blocked.current='network';
      if(cacheReady.current)void persist().catch(()=>status('本机保存失败，请立即导出备份'));
      status(pending.current?'当前离线 · 修改将在联网后同步':'当前离线 · 可继续编辑');
    };window.addEventListener('offline',offline);
    for(const event of ['online','focus','never-map-resume'])window.addEventListener(event,wake);
    for(const event of ['pagehide','never-map-pause'])window.addEventListener(event,save);
    document.addEventListener('visibilitychange',background);
    const unload=(event:BeforeUnloadEvent)=>{if(pending.current || flight.current){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',unload);
    return()=>{mounted.current=false;clearInterval(poll);window.removeEventListener('offline',offline);for(const event of ['online','focus','never-map-resume'])window.removeEventListener(event,wake);for(const event of ['pagehide','never-map-pause'])window.removeEventListener(event,save);document.removeEventListener('visibilitychange',background);window.removeEventListener('beforeunload',unload);if(timer.current)clearTimeout(timer.current);if(localTimer.current)clearTimeout(localTimer.current);if(!loadingRef.current)void persist().catch(()=>{});};
  },[]);
  useEffect(()=>{if(localReady && connected){if(blocked.current==='auth'){blocked.current='';retryAt.current=0;}void resumeCloud();}},[localReady,connected,authEpoch]);
  async function exportDrawing(){if(!api.current)return;await exportCanvas({elements:[...api.current.getSceneElements()],appState:api.current.getAppState(),files:api.current.getFiles()},name,false);}
  async function exportPNG(){if(!api.current)return;await exportCanvas({elements:[...api.current.getSceneElements()],appState:api.current.getAppState(),files:api.current.getFiles()},name,true);}
  function refreshSelection(elements:readonly any[],appState:any){
    selectionDirty.current=false;
    const picked=elements.find(e=>!e.isDeleted && (appState.selectedElementIds[e.id] || appState.editingTextElement?.id===e.id) && (e.type==='text' || e.customData?.richNote)) || elements.find(e=>e.type==='text' && !e.isDeleted && e.containerId && appState.selectedElementIds[e.containerId]);
    setSelection(previous=>picked?previous&&previous.id===picked.id&&previous.version===picked.version?previous:{id:picked.id,version:picked.version}:previous?null:previous);
    const table=elements.find(e=>!e.isDeleted&&appState.selectedElementIds[e.id]&&e.customData?.richTable);
    setTableSelection(previous=>table?previous&&previous.id===table.id&&previous.version===table.version?previous:{id:table.id,version:table.version}:previous?null:previous);
  }
  useEffect(()=>()=>{if(selectionTimer.current)clearTimeout(selectionTimer.current);},[]);
  // Explicit connector edits checkpoint as soon as Excalidraw delivers the
  // scene. Do not change the regular pen throttle or cloud upload schedule.
  const checkpoint=()=>{
    requestAnimationFrame(()=>{
      if(!mounted.current||loadingRef.current||!pending.current)return;
      if(localTimer.current)clearTimeout(localTimer.current);
      localTimer.current=null;
      void persist().catch(()=>status('本地保存失败，请立即导出备份'));
    });
  };
  const toolbar=<div className="nm-canvas-tools"><TableTools api={apiReady} selection={tableSelection} onStatus={status}/><LassoTools api={apiReady}/></div>;
  return <>
    {apiReady&&!locked&&!loading&&<QuickBar api={apiReady}/>}
    {apiReady&&!locked&&!loading&&<><SmartLinks api={apiReady} checkpoint={checkpoint}/><LinkMagnets api={apiReady}/><LinkLabel api={apiReady} checkpoint={checkpoint}/></>}
    {!locked&&!loading&&<TextResize api={apiReady}/>}
    <DeviceInput api={apiReady}/>
    <HandwritingEraser api={apiReady}/>
    <div hidden>{toolbar}</div>
    <RichNotes api={apiReady} selection={selection} onStatus={status}/>
    <Notebook {...notebook} api={apiReady} id={id} name={name} locked={locked} connected={connected} align={<AutoAlign api={apiReady} enabled={alignEnabled} onToggle={()=>setAlignEnabled(previous=>{const next=!previous;localStorage.setItem('never-map-auto-align',next?'on':'off');return next;})}/>}/>
    <section className="canvas" data-loading={loading || locked}>{initial && <Excalidraw initialData={{...initial,appState:{...initial.appState,objectsSnapModeEnabled:alignEnabled}}} langCode="zh-CN" objectsSnapModeEnabled={alignEnabled} gridModeEnabled={alignEnabled?false:undefined} onPaste={(data,event)=>handleTablePaste(api.current,event,data.text || '',status)} excalidrawAPI={value=>{api.current=value;setApiReady(value);}} onChange={(elements,appState,files)=>{
      const contentChanged=sceneGate.current.changed(elements,appState.viewBackgroundColor+'|'+(appState.theme||'light')),key=Object.keys(appState.selectedElementIds).join('|')+'|'+(appState.editingTextElement?.id||'');
      if(contentChanged||key!==selectionKey.current||selectionDirty.current){selectionKey.current=key;
        if(appState.selectedElementsAreBeingDragged||appState.resizingElement){selectionDirty.current=true;if(!selectionTimer.current)selectionTimer.current=setTimeout(()=>{selectionTimer.current=null;if(api.current&&mounted.current)refreshSelection(api.current.getSceneElements(),api.current.getAppState());},120);}
        else{if(selectionTimer.current){clearTimeout(selectionTimer.current);selectionTimer.current=null;}refreshSelection(elements,appState);}
      }
      if(loadingRef.current||!contentChanged)return;
      const drawing={elements:[...elements],appState:{viewBackgroundColor:appState.viewBackgroundColor,theme:appState.theme},files};
      latest.current=drawing;pending.current=true;
      if(blocked.current==='content'){retryAt.current=0;blocked.current='';}
      if(reviewRequired.current)status('本机与云端有不同版本 · 请在云端面板选择');
      else status(active.current?'有修改 · 稍后自动同步':'本机已修改 · 等待云端同步');
      // Throttle rather than debounce. Continuous ink still gets checkpoints.
      if(!localTimer.current)localTimer.current=setTimeout(()=>{
        localTimer.current=null;void persist().catch(()=>status('本地保存失败，请立即导出备份'));
      },550);
      if(onlineSession.current&&!reviewRequired.current)queue();
    }}>{menu}</Excalidraw>}</section>
  </>;
});
