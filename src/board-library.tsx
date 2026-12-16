import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {boardPage,readBoardView,saveBoardView} from './board-library-model.mjs';
import './board-library.css';

type Board={id:string;name:string;folderId?:string|null;updatedAt?:string};
type Entry={id:string;name:string};
type Op='newFolder'|'renameFolder'|'deleteFolder'|'trash'|'restore'|'move'|'export'|'png';
type Props={
  id:string;list:Board[];folders:Entry[];trash:(Entry&{deletedAt:string})[];
  connected:boolean;locked:boolean;query:string;pinned:string[];
  onPin:(id:string)=>void;onSwitch:(id:string)=>void;
  onAction:(op:Op,id:string,value?:string)=>Promise<void>;
  preview:(id:string)=>Promise<any[]|null>;
};
type Edit={op:'newFolder'|'renameFolder'|'deleteFolder'|'move'|'trash';entry:Entry;value:string};
const titles={newFolder:'新建文件夹',renameFolder:'重命名文件夹',deleteFolder:'删除文件夹',move:'移动画布',trash:'移到回收站'};
const shapes:Record<string,string>={
  file:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3z',
  add:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3zM9 13h6m-3-3v6',
  star:'M12 3l3 6 6.7 1-4.9 4.7 1.2 6.5-6-3.1-6 3.1 1.2-6.5L2.3 10 9 9z',
  trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  restore:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2',
  move:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3zM8 13h8m-3-3 3 3-3 3',
  export:'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
  list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  edit:'m14 5 5 5M5 14 16 3q1-1 2 0l3 3q1 1 0 2L10 19l-7 2z',
  first:'M7 5v14m10-13-6 6 6 6',
  prev:'m15 6-6 6 6 6',
  next:'m9 6 6 6-6 6',
  last:'M17 5v14M7 6l6 6-6 6',
  all:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z'
};
function Glyph({name,size=18}:{name:string;size?:number}){
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={shapes[name]}/></svg>;
}

const date=(value?:string)=>{
  if(!value)return '';
  const d=new Date(value);
  return Number.isFinite(d.getTime())?d.toLocaleDateString('zh-CN',{year:'numeric',month:'short',day:'numeric'}):'';
};
function message(error:unknown){return error instanceof Error&&error.message?error.message:String(error||'操作失败，请重试');}

export function BoardLibrary(props:Props){
  const {id,list,folders,trash,connected,locked,query,pinned,onPin,onSwitch,onAction,preview}=props;
  const [tab,setTab]=useState<'all'|'star'|'trash'>('all');
  const [folder,setFolder]=useState('');
  const [edit,setEdit]=useState<Edit|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [online,setOnline]=useState(()=>navigator.onLine);
  const [view,setView]=useState<'gallery'|'list'>(()=>readBoardView());
  const [anchor,setAnchor]=useState(0);
  const [box,setBox]=useState({width:0,height:0});
  const modal=useRef<HTMLDialogElement>(null),stage=useRef<HTMLDivElement>(null);
  const activeFolder=folders.find(item=>item.id===folder);
  const selected=activeFolder?.id||(folder===':none'?folder:'');
  const trashView=tab==='trash';
  const blocked=busy||locked,offline=!connected||!online;
  const names=useMemo(()=>new Map(folders.map(f=>[f.id,f.name])),[folders]);
  const stars=useMemo(()=>new Set(pinned),[pinned]);
  const key=query.trim().toLocaleLowerCase();
  const matches=(board:Entry)=>board.name.toLocaleLowerCase().includes(key);
  const grouped=new Map<string,number>();
  for(const board of list){
    const group=board.folderId&&names.has(board.folderId)?board.folderId:':none';
    grouped.set(group,(grouped.get(group)||0)+1);
  }
  const filtered=list.filter(board=>matches(board)&&(tab!=='star'||stars.has(board.id))
    &&(!selected||(selected===':none'?!names.has(board.folderId||''):board.folderId===selected)))
    .sort((a,b)=>Number(stars.has(b.id))-Number(stars.has(a.id)));
  const deleted=trash.filter(matches);
  const total=Math.max(list.length,trash.length);
  useEffect(()=>{
    const check=()=>setOnline(navigator.onLine);
    window.addEventListener('online',check);window.addEventListener('offline',check);
    return()=>{window.removeEventListener('online',check);window.removeEventListener('offline',check);};
  },[]);
  const count=trashView?deleted.length:filtered.length;
  const {start,end,cols,gap,pager,inline,size,pages,page,rowHeight,compact}=boardPage(box.width,box.height,count,anchor,view);
  useLayoutEffect(()=>{setAnchor(0);},[tab,selected,query]);
  useLayoutEffect(()=>{
    const node=stage.current;
    if(!node)return;
    const measure=()=>{
      const width=node.clientWidth,height=node.clientHeight;
      setBox(previous=>previous.width===width&&previous.height===height?previous:{width,height});
    };
    measure();
    if(typeof ResizeObserver==='undefined'){
      window.addEventListener('resize',measure);
      return()=>window.removeEventListener('resize',measure);
    }
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    return()=>observer.disconnect();
  },[]);
  function changeView(next:'gallery'|'list'){
    setView(next);
    setAnchor(start);
    setError(saveBoardView(next)?'':'此设备无法保存视图偏好');
  }
  useLayoutEffect(()=>{
    const node=modal.current;
    if(!node)return;
    node.showModal();
    node.querySelector('input')?.select();
    return()=>node.close();
  },[edit?.op]);
  const ask=(op:Edit['op'],entry:Entry={id:'',name:''},value='')=>{
    setError('');
    setEdit({op,entry,value});
  };
  const cancel=()=>{if(!busy){setError('');setEdit(null);}};
  const perform=async(op:Op,target:string,value?:string)=>{
    if(blocked)return;
    if(op==='trash'&&list.length<2){setError('至少保留一张画布');return;}
    if(op==='deleteFolder'&&grouped.has(target)){setError('请先移出文件夹内的画布');return;}
    if(op==='newFolder'||op==='renameFolder'){
      value=value?.trim();
      if(!value){setError('请输入文件夹名称');return;}
      if(folders.some(item=>item.id!==target&&item.name.trim()===value)){setError('已有同名文件夹');return;}
    }
    setBusy(true);setError('');
    try{
      await onAction(op,target,value);
      if(op==='deleteFolder')setFolder('');
      setEdit(null);
    }catch(e){setError(message(e));}finally{setBusy(false);}
  };
  const localAction=async(fn:()=>void)=>{
    setError('');
    try{await fn();}catch(e){setError(message(e));}
  };
  const choose=(key:typeof tab)=>{setTab(key);setFolder('');setError('');};
  return <section className="nm-library" aria-label="画布目录" data-view={view} data-size={total<=1?'single':total<=2?'small':total<=6?'medium':'large'}>
    <div className="nm-lib-filter">
      <nav aria-label="画布分类">
        {(['all','star','trash'] as const).map(item=><button key={item} type="button" aria-pressed={item===tab}
          onClick={()=>choose(item)}><Glyph name={item}/>{{all:'全部',star:'星标',trash:'回收站'}[item]}
          <small>{item==='all'?list.length:item==='star'?list.filter(c=>stars.has(c.id)).length:trash.length}</small></button>)}
      </nav>
      {!trashView&&<div className="nm-lib-folders">
        <label><Glyph name="folder"/><select aria-label="筛选文件夹" value={selected} onChange={e=>{setFolder(e.target.value);setError('');}}>
          <option value="">所有文件夹</option><option value=":none">未分类 ({grouped.get(':none')||0})</option>
          {folders.map(f=><option key={f.id} value={f.id}>{f.name} ({grouped.get(f.id)||0})</option>)}
        </select></label>
        <button type="button" aria-label="新建文件夹" title="新建文件夹" disabled={blocked||offline} onClick={()=>ask('newFolder')}><Glyph name="add"/><span>新建文件夹</span></button>
        {activeFolder&&<>
          <button type="button" aria-label="重命名" title="重命名文件夹" disabled={blocked||offline} onClick={()=>ask('renameFolder',activeFolder,activeFolder.name)}><Glyph name="edit"/></button>
          <button type="button" aria-label="删除文件夹" title="删除文件夹" disabled={blocked||offline} onClick={()=>ask('deleteFolder',activeFolder)}><Glyph name="trash"/></button>
        </>}
      </div>}
      <div className="nm-lib-view" role="group" aria-label="显示方式">
        <button type="button" aria-pressed={view==='gallery'} onClick={()=>changeView('gallery')}><Glyph name="all" size={16}/>橱窗</button>
        <button type="button" aria-pressed={view==='list'} onClick={()=>changeView('list')}><Glyph name="list" size={16}/>列表</button>
      </div>
    </div>
    {offline&&(!error||edit)&&<small className="nm-lib-note">{connected?'设备离线，联网后可整理画布和文件夹':'连接云端后可整理画布和文件夹'}</small>}
    {error&&!edit&&<p className="nm-lib-error" role="alert" title={error}>{error}</p>}
    <div className="nm-lib-stage" ref={stage} aria-busy={busy} data-row={view==='list'||compact} data-inline={inline} data-tight={rowHeight<52}>
      {count>0&&box.height>0&&<div className="nm-lib-grid" style={{gridTemplateColumns:'repeat('+cols+',minmax(0,1fr))',gridAutoRows:rowHeight,gap}}>
        {trashView?deleted.slice(start,end).map(item=><article key={item.id} className="nm-lib-card nm-lib-deleted">
          <div className="nm-lib-open">
            <span className="nm-lib-thumb"><Glyph name="file" size={32}/></span>
            <span className="nm-lib-caption"><strong title={item.name}>{item.name}</strong><small>{date(item.deletedAt)} 移入回收站</small></span>
          </div>
          <div className="nm-lib-tools"><button type="button" disabled={blocked||offline} aria-label={'恢复'+item.name} onClick={()=>perform('restore',item.id)}><Glyph name="restore"/>恢复</button></div>
        </article>):filtered.slice(start,end).map(board=>{
          const current=board.id===id,star=stars.has(board.id),folderName=names.get(board.folderId||'')||'未分类';
          const unavailable=blocked||(!connected&&!current);
          return <article key={board.id} className="nm-lib-card" data-current={current} aria-label={board.name}>
            <button type="button" className="nm-lib-open" aria-current={current?'page':undefined} aria-label={'打开'+board.name} disabled={unavailable}
              onClick={()=>localAction(()=>onSwitch(board.id))}>
              {view==='gallery'?<Thumbnail board={board} preview={preview}/>:<Glyph name="file" size={21}/>}
              <span className="nm-lib-caption">
                <strong title={board.name}>{board.name}</strong>
                <small>{folderName}{board.updatedAt&&' · '+date(board.updatedAt)}</small>
              </span>
              {current&&<span className="nm-lib-current">当前</span>}
            </button>
            <button type="button" className="nm-lib-star" aria-pressed={star} disabled={busy} title={star?'取消星标':'星标'}
              aria-label={(star?'取消星标':'星标')+board.name} onClick={()=>localAction(()=>onPin(board.id))}><Glyph name="star"/></button>
            <div className="nm-lib-tools">
              <button type="button" title="导出备份" disabled={unavailable} aria-label={'导出备份 '+board.name} onClick={()=>perform('export',board.id)}><Glyph name="export"/></button>
              <button type="button" title="导出 PNG" disabled={unavailable} aria-label={'导出 PNG '+board.name} onClick={()=>perform('png',board.id)}>PNG</button>
              <button type="button" title="移动到文件夹" disabled={blocked||offline} aria-label={'移动 '+board.name} onClick={()=>ask('move',board,board.folderId||'')}><Glyph name="move"/></button>
              <button type="button" title={list.length<2?'至少保留一张画布':'移到回收站'} disabled={blocked||offline||list.length<2} aria-label={'删除 '+board.name} onClick={()=>ask('trash',board)}><Glyph name="trash"/></button>
            </div>
          </article>;
        })}
      </div>}
      {!count&&<div className="nm-lib-empty"><Glyph name={trashView?'trash':'folder'} size={32}/>
        <strong>{key?'没有匹配的画布':trashView?'回收站为空':tab==='star'?'还没有星标画布':'这里还没有画布'}</strong>
        {tab==='star'&&!key&&<small>点画布右上角的星标，即可收藏。</small>}
      </div>}
      {pages>1&&<nav className="nm-lib-pages" style={{height:pager}} aria-label={'画布翻页，第'+(page+1)+'页，共'+pages+'页'}>
        {pages>4&&<button type="button" title="首页" aria-label="首页" disabled={!page} onClick={()=>setAnchor(0)}><Glyph name="first"/></button>}
        <button type="button" aria-label="上一页" title="上一页" disabled={!page} onClick={()=>setAnchor(start-size)}><Glyph name="prev"/></button>
        <span aria-live="polite" aria-atomic="true"><b>{page+1}</b> / {pages}</span>
        <button type="button" aria-label="下一页" title="下一页" disabled={page+1===pages} onClick={()=>setAnchor(start+size)}><Glyph name="next"/></button>
        {pages>4&&<button type="button" title="末页" aria-label="末页" disabled={page+1===pages} onClick={()=>setAnchor((pages-1)*size)}><Glyph name="last"/></button>}
      </nav>}
    </div>
    {edit&&<dialog className="nm-lib-modal" ref={modal} aria-label={titles[edit.op]} onCancel={e=>{e.preventDefault();e.stopPropagation();cancel();}}>
      <form onSubmit={e=>{e.preventDefault();void perform(edit.op,edit.entry.id,edit.value);}}>
        <h3>{titles[edit.op]}</h3>
        {edit.op==='move'?<label>将「{edit.entry.name}」移至<select value={edit.value} onChange={e=>setEdit({...edit,value:e.target.value})}>
          <option value="">未分类</option>{folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
        </select></label>:edit.op==='trash'?<p>确认将「{edit.entry.name}」移到回收站？之后可以恢复。</p>:
          edit.op==='deleteFolder'?<p>{grouped.has(edit.entry.id)?'文件夹内还有画布，请先将它们移出。':'确认删除空文件夹「'+edit.entry.name+'」？'}</p>:
          <label>文件夹名称<input value={edit.value} onChange={e=>setEdit({...edit,value:e.target.value})}/></label>}
        {error&&<p role="alert" className="nm-lib-error">{error}</p>}
        <div><button type="button" disabled={busy} onClick={cancel}>取消</button>
          <button className="nm-primary" data-danger={edit.op==='trash'||edit.op==='deleteFolder'} type="submit"
            disabled={offline||blocked||edit.op==='deleteFolder'&&grouped.has(edit.entry.id)||edit.op==='trash'&&list.length<2}>
            {busy?'处理中…':edit.op==='trash'?'确认移入':edit.op==='deleteFolder'?'确认删除':edit.op==='move'?'移动':'保存'}
          </button></div>
      </form>
    </dialog>}
  </section>;
}

// Draw an inexpensive local scene overview, never loading files, remote URLs,
// SVG markup or external fonts. Images use a neutral frame at their true bounds.
function paintScene(canvas:HTMLCanvasElement,elements:any[]){
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('此设备无法绘制缩略图');
  const visible=elements.filter(e=>e&&!e.isDeleted&&Number.isFinite(e.x)&&Number.isFinite(e.y));
  if(!visible.length)return false;
  const width=canvas.width,height=canvas.height;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  const include=(x:number,y:number)=>{
    if(!Number.isFinite(x)||!Number.isFinite(y))return;
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
  };
  const items=visible.map(e=>{
    const w=Math.max(0,Number(e.width)||0),h=Math.max(0,Number(e.height)||0);
    const points=Array.isArray(e.points)?e.points:[];
    let x=0,y=0;
    for(const point of points){x=Math.min(x,Number(point?.[0])||0);y=Math.min(y,Number(point?.[1])||0);}
    const angle=e.angle||0,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
    const cx=e.x+x+w/2,cy=e.y+y+h/2,rx=(w*c+h*s)/2,ry=(w*s+h*c)/2;
    include(cx-rx,cy-ry);include(cx+rx,cy+ry);
    return {e,w,h,x,y,cx,cy,angle,points};
  });
  const z=Math.min((width-42)/Math.max(1,right-left),(height-42)/Math.max(1,bottom-top),3);
  ctx.clearRect(0,0,width,height);
  ctx.save();
  ctx.translate(width/2,height/2);ctx.scale(z,z);ctx.translate(-(right+left)/2,-(bottom+top)/2);
  for(const {e,w,h,x,y,cx,cy,angle,points} of items){
    const rich=e.customData?.richNote,table=e.customData?.richTable;
    const color=rich?.color||e.strokeColor;
    const ink=typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color)&&!/^#(ff|f5|fa){3}$/i.test(color)?color:'#333347';
    ctx.save();
    ctx.translate(cx,cy);ctx.rotate(angle);ctx.translate(-x-w/2,-y-h/2);
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.lineWidth=Math.max(1/z,Number(e.strokeWidth)||1);
    ctx.globalAlpha=Math.min(1,Math.max(0,(e.opacity??100)/100));
    ctx.strokeStyle=ink;
    if(points.length){
      ctx.beginPath();
      const step=Math.max(1,Math.ceil(points.length/260));
      for(let i=0;i<points.length;i+=step)ctx.lineTo(points[i][0],points[i][1]);
      const [px,py]=points[points.length-1];ctx.lineTo(px,py);ctx.stroke();
      if(e.type==='arrow'&&points.length>1){
        const [ax,ay]=points[points.length-2],a=Math.atan2(py-ay,px-ax);
        const r=Math.min(16,Math.hypot(px-ax,py-ay)/3);
        for(const side of [-.5,.5]){
          ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px-Math.cos(a+side)*r,py-Math.sin(a+side)*r);ctx.stroke();
        }
      }
    }else if(e.type==='text'||rich){
      const lines:string[]=rich?.blocks?.map((b:any)=>b.runs?.map((r:any)=>r.text).join('')||'')||String(e.text||'').split('\n');
      const fontSize=rich?.fontSize||e.fontSize||16;
      ctx.font=fontSize+'px system-ui';ctx.textBaseline='top';ctx.fillStyle=ink;
      lines.slice(0,40).forEach((line,i)=>ctx.fillText(line.slice(0,200),0,i*fontSize*1.24,w||1));
    }else if(table){
      const rows=Math.min(14,table.cells?.length||1),cols=Math.min(10,table.cells?.[0]?.length||1);
      ctx.fillStyle='#dfe2f7';ctx.fillRect(0,0,w,h/rows);ctx.beginPath();
      for(let i=0;i<=rows;i++){const v=h*i/rows;ctx.moveTo(0,v);ctx.lineTo(w,v);}
      for(let i=0;i<=cols;i++){const v=w*i/cols;ctx.moveTo(v,0);ctx.lineTo(v,h);}
      ctx.stroke();
    }else{
      ctx.beginPath();
      if(e.type==='ellipse')ctx.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2);
      else if(e.type==='diamond'){ctx.moveTo(w/2,0);ctx.lineTo(w,h/2);ctx.lineTo(w/2,h);ctx.lineTo(0,h/2);ctx.closePath();}
      else ctx.rect(0,0,w,h);
      const fill=e.type==='image'?'#dee1ee':e.backgroundColor;
      if(typeof fill==='string'&&/^#[a-f0-9]{6}$/i.test(fill)){ctx.fillStyle=fill;ctx.fill();}
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  return true;
}

function Thumbnail({board,preview}:{board:Board;preview:Props['preview']}){
  const canvas=useRef<HTMLCanvasElement>(null),host=useRef<HTMLSpanElement>(null);
  const provider=useRef(preview);provider.current=preview;
  const [state,setState]=useState<'file'|'empty'|'painted'|'error'>('file');
  const [reason,setReason]=useState('');
  useEffect(()=>{
    const node=host.current;if(!node)return;
    let live=true,frame=0;
    setState('file');
    const load=()=>{
      frame=requestAnimationFrame(async()=>{
        if(!live)return;
        try{
          const elements=await provider.current(board.id);
          if(!live||!canvas.current)return;
          setState(!elements?'file':paintScene(canvas.current,elements)?'painted':'empty');
        }catch(e){if(live){setReason(message(e));setState('error');}}
      });
    };
    // Keep the actual scene out of React state. A large catalog only asks
    // IndexedDB for previews as the corresponding cards enter the viewport.
    if(typeof IntersectionObserver==='undefined'){load();return()=>{live=false;cancelAnimationFrame(frame);};}
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();load();}
    });
    observer.observe(node);
    return()=>{live=false;observer.disconnect();cancelAnimationFrame(frame);};
  },[board.id,board.updatedAt]);
  return <span ref={host} className="nm-lib-thumb">
    <canvas ref={canvas} width="440" height="216" aria-hidden="true" hidden={state!=='painted'}/>
    {state==='file'&&<Glyph name="file" size={32}/>}
    {state==='empty'&&<span>空白画布</span>}
    {state==='error'&&<span role="alert" title={reason}>预览失败 · {reason}</span>}
  </span>;
}
