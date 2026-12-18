import {useLayoutEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import type {ExcalidrawElement} from '@excalidraw/excalidraw/element/types';
import {pinRows,allowedParents} from './pin-model.mjs';
import {colorOf,jumpToPin,pinColors,pinSymbols,savePin,symbolOf,type PinRow,type PinDraft} from './pin-actions';
import {dockSpace} from './dock-space';
import './pin-board.css';

const paths:Record<string,string>={
  plus:'M12 5v14M5 12h14',close:'M6 6l12 12M6 18 18 6',next:'m9 6 6 6-6 6',back:'m15 6-6 6 6 6',
  edit:'M4 15 16 3l5 5L9 20l-6 1zM13 6l5 5',search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6',
  eye:'M2 12Q12-3 22 12 12 27 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hide:'M3 3l18 18M4 9l-2 3q6 9 13 6M9 5q7-2 13 7l-3 4',ok:'m5 12 5 5 9-10',
  remove:'M4 6h16m-14 0 1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
  move:'M3 12h18M12 3v18M6 9l-3 3 3 3M9 6l3-3 3 3m3 3 3 3-3 3m-9 3 3 3 3-3'
};
function Icon({id,size=18}:{id:string;size?:number}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[id]||symbolOf(id)[2]}/></svg>;
}
type LayerProps={api:Editor;open:boolean;inactive:boolean;target:string|null;show:(id:string)=>void;close:()=>void};
const anchors=(api:Editor)=>api.getSceneElements().filter(el=>el.type==='text'&&el.customData?.nmPin&&!el.isDeleted);
export function PinBoard({api,open,inactive,target,show,close}:LayerProps){
  const [pins,setPins]=useState(()=>anchors(api));
  const [visible,setVisible]=useState(true);
  const [flash,highlight]=useState('');
  const layer=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    // Move annotations with the viewport without re-rendering the drawing UI on every stylus sample.
    let previous:readonly ExcalidrawElement[]|null=null,fingerprint=pins.map(el=>el.id+':'+el.versionNonce).join('|'),lastView='';
    const sync=()=>{
      const elements=api.getSceneElements();
      if(previous!==elements){
        previous=elements;
        const current=anchors(api);
        const key=current.map(el=>el.id+':'+el.versionNonce).join('|');
        if(key!==fingerprint){fingerprint=key;setPins(current);}
      }
      const node=layer.current;
      if(!node||!node.childElementCount||!visible)return;
      const {offsetLeft,offsetTop,scrollX,scrollY,zoom}=api.getAppState();
      const z=zoom.value;
      const view=[offsetLeft,offsetTop,scrollX,scrollY,z,innerWidth,fingerprint].join('|');
      if(lastView===view)return;
      lastView=view;

      for(const mark of node.children as HTMLCollectionOf<HTMLElement>){
        const x=offsetLeft+(Number(mark.dataset.x)+scrollX)*z;
        const y=offsetTop+(Number(mark.dataset.y)+scrollY)*z;
        mark.style.transform='translate3d('+x+'px,'+y+'px,0)';
        mark.dataset.left=String(x>innerWidth-162&&x>innerWidth/2);
        mark.dataset.below=String(y<52);
      }
    };
    sync();
    const release=api.onChange(sync);
    window.addEventListener('resize',sync);
    return()=>{release();window.removeEventListener('resize',sync);};
  },[api,pins,visible]);
  useLayoutEffect(()=>{
    if(!flash)return;
    const timer=setTimeout(()=>highlight(''),1800);
    return()=>clearTimeout(timer);
  },[flash]);
  const jump=(e:ExcalidrawElement)=>{
    close();setVisible(true);jumpToPin(api,e);highlight(e.id);
  };
  return <>
    <div ref={layer} className="nm-pin-layer" data-inactive={inactive} hidden={!visible}>
      {pins.map(el=>{
        const d=el.customData!.nmPin;
        return <div key={el.id+':'+el.versionNonce} className="nm-pin-locus" data-x={el.x} data-y={el.y} data-flash={flash===el.id} style={{'--pin':colorOf(d.color)} as CSSProperties}>
          <button type="button" className="nm-pin-marker" disabled={inactive} aria-label={'编辑图钉 '+d.name} title={d.name}
            onClick={()=>{if(!api.getAppState().viewModeEnabled)show(el.id);}}>
            <span><Icon id={d.icon} size={21}/></span><b>{String(d.name)}</b>
          </button>
        </div>;
      })}
    </div>
    {open&&<PinPanel api={api} elements={pins} target={target} visible={visible}
      toggle={()=>setVisible(!visible)} close={close} jump={jump} reveal={()=>setVisible(true)}/>}
  </>;
}

type PanelProps={api:Editor;elements:readonly ExcalidrawElement[];target:string|null;visible:boolean;toggle:()=>void;close:()=>void;jump:(el:ExcalidrawElement)=>void;reveal:()=>void};
const toDraft=({id,element:e,name,icon,color,parentId}:PinRow):PinDraft=>({id,x:e.x,y:e.y,name,icon,color,parentId,version:e.versionNonce});
const size=()=>{const r=dockSpace();return {w:r.right-r.left,h:r.bottom-r.top};};
function PinPanel({api,elements,target,visible,toggle,close,jump,reveal}:PanelProps){
  const all=useMemo(()=>pinRows(elements) as PinRow[],[elements]);
  const initial=target&&all.find(p=>p.id===target);
  const [draft,setDraft]=useState<PinDraft|null>(()=>initial?toDraft(initial):null);
  const [placing,place]=useState(false),[removing,remove]=useState(false);
  const [query,search]=useState(''),[collapsed,fold]=useState<string[]>([]),[page,go]=useState(0);
  const [error,notify]=useState('');
  const [room,resize]=useState(size);
  const point=useRef<{x:number;y:number}|null>(null);
  const nameInput=useRef<HTMLInputElement>(null);
  const parentOptions=useMemo(()=>draft?allowedParents(elements,draft.id||'') as PinRow[]:[],[elements,draft?.id,!!draft]);
  const rows=useMemo(()=>pinRows(elements,query,collapsed) as PinRow[],[elements,query,collapsed]);
  const compact=room.h<320;
  const bodyHeight=compact?(room.w>=470?98:148):166;
  const capacity=Math.max(1,Math.min(8,Math.floor((room.h-bodyHeight)/(compact?38:48))));
  const pages=Math.max(1,Math.ceil(rows.length/capacity)),index=Math.min(page,pages-1);
  useLayoutEffect(()=>{
    const update=()=>resize(size());
    window.addEventListener('nm-dock-positioned',update);window.addEventListener('resize',update);
    return()=>{window.removeEventListener('nm-dock-positioned',update);window.removeEventListener('resize',update);};
  },[]);
  useLayoutEffect(()=>{
    if(placing)document.documentElement.dataset.nmPinPlacing='true';
    else if(!removing&&draft&&matchMedia('(pointer:fine)').matches){
      nameInput.current?.focus({preventScroll:true});nameInput.current?.select();
    }
    return()=>{delete document.documentElement.dataset.nmPinPlacing;};
  },[placing,removing,!!draft]);
  function back(){
    notify('');
    if(removing)remove(false);
    else if(placing&&draft?.id)place(false);
    else {setDraft(null);place(false);}
  }
  useLayoutEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(draft)back();else close();}
    };
    window.addEventListener('keydown',key,true);
    return()=>window.removeEventListener('keydown',key,true);
  });
  function add(parent?:PinRow){
    notify('');
    setDraft({x:0,y:0,name:'',color:parent?.color||pinColors[0][1],icon:parent?.icon||'pin',parentId:parent?.id||null});place(true);
  }
  function save(del=false){
    if(!draft||api.getAppState().viewModeEnabled)return;
    try{savePin(api,draft,del);if(!del)reveal();close();}
    catch(e){notify((e as Error).message);remove(false);}
  }
  if(placing&&draft)return <div className="nm-pin-placement" onPointerDown={e=>{
    point.current=e.button===0&&e.isPrimary&&e.target===e.currentTarget?{x:e.clientX,y:e.clientY}:null;
  }} onPointerCancel={()=>{point.current=null;}} onClick={e=>{
    // Wait for the actual click. Swapping to the form at pointerup lets
    // Android's compatibility click land on the new save or move button.
    const start=point.current;point.current=null;
    if(!start||e.target!==e.currentTarget||Math.hypot(start.x-e.clientX,start.y-e.clientY)>14)return;
    const {offsetLeft,offsetTop,zoom,scrollX,scrollY}=api.getAppState();
    setDraft({...draft,x:(start.x-offsetLeft)/zoom.value-scrollX,y:(start.y-offsetTop)/zoom.value-scrollY});
    place(false);
  }}>
    <div className="nm-pin-hint" role="status"><Icon id="pin"/>点击画布放置{draft.parentId?'子图钉':'图钉'}<button onClick={back}>取消</button></div>
  </div>;
  const wide=compact&&room.w>=470;
  const minWidth=wide?510:290;
  const fit=Math.min(1,room.w/minWidth,room.h/(draft?(wide?226:332):wide?144:205));
  return <><div className="nm-dim" onClick={close}/>
    <section className="nm-pin-panel" role="dialog" aria-label={draft?'图钉设置':'图钉列表'}
      data-editing={!!draft} data-compact={compact} data-wide={wide} onKeyDown={e=>e.stopPropagation()}
      style={{width:Math.max(minWidth,Math.min(room.w,wide?600:398)),transform:'scale('+fit+')'}}>
    {draft?<form onSubmit={e=>{e.preventDefault();save();}}>
      <div className="nm-pin-head">
        <button type="button" aria-label="返回图钉列表" onClick={back}><Icon id="back"/></button>
        <strong>{removing?'删除图钉':draft.id?'编辑图钉':draft.parentId?'新建子图钉':'新建图钉'}</strong>
        <button type="button" aria-label="关闭图钉" onClick={close}><Icon id="close"/></button>
      </div>
      {removing?<><p>确定删除「{draft.name}」？子图钉将保留并上移一级。</p>
        <footer><button type="button" onClick={back}>取消</button><button className="nm-pin-danger" type="button" onClick={()=>save(true)}>确认删除</button></footer></>:
      <>
        <div className="nm-pin-fields"><div>
          <label>名称<input aria-label="图钉名称" placeholder="例如，下周计划" maxLength={64} ref={nameInput}
            value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
          <label>上级<select aria-label="上级图钉" value={draft.parentId||''} onChange={e=>setDraft({...draft,parentId:e.target.value||null})}>
            <option value="">无上级 · 顶层图钉</option>
            {parentOptions.map(row=><option key={row.id} value={row.id}>{row.path.join('  /  ')}</option>)}
          </select></label>
        </div><div>
          <div className="nm-pin-options" role="group" aria-label="颜色">{pinColors.map(([label,c])=>
            <button type="button" key={c} aria-label={label} title={label} aria-pressed={c===draft.color} onClick={()=>setDraft({...draft,color:c})}>
              <span style={{backgroundColor:c}}>{draft.color===c&&<Icon id="ok" size={17}/>}</span></button>)}</div>
          <div className="nm-pin-options" role="group" aria-label="图标">{pinSymbols.map(([id,label])=>
            <button key={id} type="button" aria-label={label+'图标'} title={label} aria-pressed={draft.icon===id}
              onClick={()=>setDraft({...draft,icon:id})}><Icon id={id} size={19}/></button>)}</div>
        </div></div>
        {error&&<small role="alert">{error}</small>}
        <footer>
          {draft.id&&<button type="button" aria-label="删除图钉" title="删除图钉" className="nm-pin-remove" onClick={()=>remove(true)}><Icon id="remove"/></button>}
          <button type="button" onClick={()=>place(true)}><Icon id="move" size={16}/>重新定位</button>
          <button className="nm-pin-primary" disabled={!draft.name.trim()} type="submit">保存图钉</button>
        </footer>
      </>}
    </form>:<>
      <div className="nm-pin-head">
        <strong>图钉 <small>{all.length}</small></strong>
        <button title={visible?'隐藏画布图钉':'显示画布图钉'} aria-label={visible?'隐藏画布图钉':'显示画布图钉'} aria-pressed={!visible} onClick={toggle}><Icon id={visible?'eye':'hide'}/></button>
        <button className="nm-pin-primary" disabled={api.getAppState().viewModeEnabled} onClick={()=>add()}><Icon id="plus" size={17}/>新建图钉</button>
        <button aria-label="关闭图钉" onClick={close}><Icon id="close"/></button>
      </div>
      <label className="nm-pin-search"><Icon id="search" size={17}/><input type="search" aria-label="搜索图钉" placeholder="搜索本画布图钉" value={query}
        onChange={e=>{search(e.target.value);go(0);}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){
          const match=rows.find(r=>r.matched)||rows[0];if(match)jump(match.element);
        }}}/></label>
      {rows.length===0?<div className="nm-pin-empty">{!query&&<Icon id="pin" size={28}/>}<strong>{query?'没有匹配的图钉':'标记常用位置'}</strong>
        {!query&&<small>点「新建图钉」，再点画布上的位置。</small>}</div>:
      <div className="nm-pin-tree">
        {rows.slice(index*capacity,(index+1)*capacity).map(row=>
          <div key={row.id} className="nm-pin-row" style={{paddingLeft:Math.min(row.depth,room.w<325?2:5)*14}}
            data-child={row.depth>0} data-muted={!!query&&!row.matched}>
            {row.hasChildren&&!query.trim()?<button aria-label={(collapsed.includes(row.id)?'展开 ':'收起 ')+row.name} aria-expanded={!collapsed.includes(row.id)}
              onClick={()=>{fold(collapsed.includes(row.id)?collapsed.filter(k=>k!==row.id):[...collapsed,row.id]);}}>
              <Icon id="next" size={15}/></button>:<i/>}
            <button className="nm-pin-go" title={row.path.join(' / ')} aria-label={'前往 '+row.name} onClick={()=>jump(row.element)}>
              <span style={{background:colorOf(row.color)}}><Icon id={row.icon} size={17}/></span>
              <b>{row.name}{row.depth>0&&<small>{row.path.slice(0,-1).join(' / ')}</small>}</b>
            </button>
            <button title="添加子图钉" disabled={api.getAppState().viewModeEnabled} aria-label={'添加子图钉 '+row.name} onClick={()=>add(row)}><Icon id="plus"/></button>
            <button title="编辑图钉" disabled={api.getAppState().viewModeEnabled} aria-label={'修改 '+row.name} onClick={()=>setDraft(toDraft(row))}><Icon id="edit" size={16}/></button>
          </div>)}
      </div>}
      {pages>1&&<nav aria-label="图钉翻页">
        <button aria-label="上一页图钉" disabled={!index} onClick={()=>go(index-1)}><Icon id="back"/></button>
        <small>{index+1} / {pages}</small>
        <button aria-label="下一页图钉" disabled={index===pages-1} onClick={()=>go(index+1)}><Icon id="next"/></button>
      </nav>}
    </>}
    </section>
  </>;
}
