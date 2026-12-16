import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import {dockSpace} from './dock-space';
import {normalizeTable,changeAxis,tableMeasure,fitTableFrame,tableLayout,selectionBounds,cellOwner,mergeSelection,toTSV,insertAtSelection} from './table-model.mjs';
import {clipboardTable,writeTable} from './table-tools';
import './inline-table.css';
import {wheelPixels,edgeVelocity,tableCellAt,tableDividers,tableFrame,tableDelta,resizeFrame} from './table-navigation.mjs';

export function InlineTable({initial,at,source,api,onClose,onStatus}:{initial:any;at?:{x:number;y:number};source:any;api:ExcalidrawImperativeAPI;onClose:()=>void;onStatus:(s:string)=>void}) {
  const measure=useMemo(tableMeasure,[]);
  const [opened]=useState(()=>{
    const initialLayout=tableLayout(initial,measure);
    const original=tableFrame(source,initialLayout);
    const normalScale=Number(source.customData.richTable.normalScale)||Math.min(original.sx,original.sy);
    const frame={...original,sx:source.width/initialLayout.width,sy:source.height/initialLayout.height,normalScale};
    if(Math.abs(frame.sx-frame.sy)>.0001){
      // Older tables and images resized with the native selection handles can
      // have two different scales. Preserve their outer bounds on entry.
      try{return fitTableFrame(initialLayout,frame,measure);}
      catch{/* Keep very large legacy tables editable within their existing limits. */}
    }
    return {table:initialLayout.table,frame};
  });
  const [table,setTable]=useState<any>(opened.table);
  const model=useRef(table),live=useRef<any>(source),root=useRef<HTMLDivElement>(null);
  const [anchor,setAnchor]=useState([0,0]),[end,setEnd]=useState([0,0]);
  const [position,setPosition]=useState({left:0,top:0,sx:1,sy:1,angle:0});
  const [message,setMessage]=useState(''),[showTools,setShowTools]=useState(()=>!compact());
  const [page,setPage]=useState<'format'|'grid'|'size'>('format');
  const [resizing,setResizing]=useState(false);
  const panel=useRef<HTMLElement>(null);
  const changed=useRef(false),busy=useRef(false),queued=useRef(false),mounted=useRef(true),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const dragging=useRef(false),pressedAdd=useRef('');
  const gestureCleanup=useRef<(()=>void)|null>(null),spaceHeld=useRef(false);
  const positionRef=useRef(position),locateRef=useRef<()=>void>(()=>{});
  const layout=useMemo(()=>tableLayout(table,measure),[table,measure]);
  const layoutRef=useRef(layout);layoutRef.current=layout;
  const dividers=useMemo(()=>tableDividers(layout),[layout]);
  const frameRef=useRef(opened.frame);
  const selected=selectionBounds(table,anchor,end);
  const selectedRef=useRef(selected);selectedRef.current=selected;
  async function commit(){
    if(busy.current){queued.current=true;return;}
    if(!changed.current)return;
    busy.current=true;const snapshot=model.current,frame=frameRef.current;
    try{live.current=await writeTable(api,live.current,snapshot,false,frame);if(model.current===snapshot&&frame===frameRef.current)changed.current=false;if(mounted.current){setMessage('');onStatus('表格已更新');}}
    catch(error){if(mounted.current){setMessage((error as Error).message);onStatus((error as Error).message);}}
    finally{busy.current=false;if(mounted.current && (queued.current||model.current!==snapshot||frameRef.current!==frame)){queued.current=false;schedule();}}
  }
  function schedule(){if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>void commit(),350);}
  function update(value:any){try{const next=normalizeTable(value);tableLayout(next,measure);if(JSON.stringify(next)===JSON.stringify(model.current))return true;model.current=next;setTable(next);changed.current=true;setMessage('');schedule();return true;}catch(error){setMessage((error as Error).message);return false;}}
  function modifyCell(r:number,c:number,value:string){const cells=model.current.cells.map((row:string[])=>[...row]);cells[r][c]=value;update({...model.current,cells});}
  function format(patch:any){const styles={...model.current.styles},range=selectedRef.current;for(let r=range.r;r<=range.endR;r++)for(let c=range.c;c<=range.endC;c++)styles[`${r}:${c}`]={...styles[`${r}:${c}`],...patch};update({...model.current,styles});}
  function insert(side:string){
    try{
      const {next,cell}=insertAtSelection(model.current,selectedRef.current,side);
      if(update(next)){setAnchor(cell);setEnd(cell);}
    }catch(error){setMessage((error as Error).message);}
  }
  function remove(axis:'row'|'column'){
    const next=changeAxis(model.current,axis,axis==='row'?selected.r:selected.c,true);
    if(!update(next))return;
    const cell=[Math.min(selected.r,next.cells.length-1),Math.min(selected.c,next.cells[0].length-1)];
    setAnchor(cell);setEnd(cell);
  }
  function dimension(type:'row'|'column',value:number){const next={...model.current};const values=[...(type==='row'?next.rowHeights:next.columnWidths)];const range=selectedRef.current;for(let i=type==='row'?range.r:range.c;i<=(type==='row'?range.endR:range.endC);i++)values[i]=value;if(type==='row')next.rowHeights=values;else next.columnWidths=values;update(next);}
  async function finish(restoreFocus=true){
    if(document.activeElement instanceof HTMLInputElement&&panel.current?.contains(document.activeElement))document.activeElement.blur();
    if(timer.current)clearTimeout(timer.current);
    while(busy.current)await new Promise(resolve=>setTimeout(resolve,20));
    await commit();
    if(changed.current||!mounted.current)return;
    onClose();
    if(restoreFocus)document.querySelector<HTMLElement>('.canvas .excalidraw')?.focus({preventScroll:true});
  }
  function panBy(x:number,y:number){const app=api.getAppState();api.updateScene({appState:{scrollX:app.scrollX+x/app.zoom.value,scrollY:app.scrollY+y/app.zoom.value}});locateRef.current();}
  function viewport(pointer:{x:number;y:number}){
    const room=dockSpace(),bounds=panel.current?.getBoundingClientRect();
    if(bounds&&panel.current?.dataset.open==='true'&&!compact()&&pointer.y>=bounds.top-12&&pointer.y<=bounds.bottom+12){
      if(bounds.left<(room.left+room.right)/2)room.left=Math.max(room.left,bounds.right+10);
      else room.right=Math.min(room.right,bounds.left-10);
    }
    return {left:room.left+8,right:room.right-8,top:room.top+18,bottom:room.bottom-18};
  }
  function choose(event:React.PointerEvent,r:number,c:number){
    if(event.button!==0||spaceHeld.current||!event.isPrimary)return;
    if(compact())setShowTools(false);
    if(event.shiftKey){event.preventDefault();setEnd([r,c]);return;}
    setAnchor([r,c]);setEnd([r,c]);
    gestureCleanup.current?.();const start={x:event.clientX,y:event.clientY},base=[r,c];let pointer=start,frame=0,last=performance.now();
    const extend=()=>{const cell=tableCellAt(pointer,positionRef.current,layoutRef.current);if(cell){setAnchor(base);setEnd(prev=>prev[0]===cell.r&&prev[1]===cell.c?prev:[cell.r,cell.c]);}};
    const tick=(now:number)=>{const dt=Math.min(32,now-last)/1000;last=now;if(dragging.current){const speed=edgeVelocity(pointer,viewport(pointer));if(speed.x||speed.y)panBy(-speed.x*dt,-speed.y*dt);extend();}frame=requestAnimationFrame(tick);};
    const move=(e:PointerEvent)=>{if(e.pointerId!==event.pointerId)return;pointer={x:e.clientX,y:e.clientY};if(!dragging.current&&Math.hypot(pointer.x-start.x,pointer.y-start.y)<5)return;dragging.current=true;e.preventDefault();extend();};
    const stop=()=>{cancelAnimationFrame(frame);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);gestureCleanup.current=null;setTimeout(()=>{dragging.current=false;},0);};gestureCleanup.current=stop;window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',stop,{once:true});window.addEventListener('pointercancel',stop,{once:true});frame=requestAnimationFrame(tick);
  }
  // One captured pointer, one reflow per frame. Keep the opposite edge fixed,
  // including on rotated tables and at non-100% canvas zoom.
  function resize(event:React.PointerEvent,axis:'row'|'column'|'table',index:number,edge=''){
    if(event.button!==0||spaceHeld.current||!event.isPrimary)return;
    event.preventDefault();event.stopPropagation();
    gestureCleanup.current?.();
    const start={x:event.clientX,y:event.clientY},id=event.pointerId;
    const target=event.currentTarget;
    try{target.setPointerCapture(id);}catch{/* Window listeners also handle detached targets. */}
    const base=model.current,frame=frameRef.current,zoom=api.getAppState().zoom.value;
    // At a crossing, infer the intended divider from the drag direction.
    const crossing=axis==='table'?null:document.elementsFromPoint(start.x,start.y)
      .find(el=>el instanceof HTMLElement&&el.dataset.divider&&el.dataset.divider!==axis) as HTMLElement|undefined;
    let directionLocked=!crossing;
    let last=start,raf=0,moved=false;
    setResizing(true);
    const apply=()=>{
      raf=0;
      if(!moved)return;
      const dx=(last.x-start.x)/zoom,dy=(last.y-start.y)/zoom;
      if(axis==='table'){
        try{
          const fitted=fitTableFrame(layout,resizeFrame(frame,layout,edge,dx,dy),measure);
          if(update(fitted.table)){
            frameRef.current=fitted.frame;
            changed.current=true;
            locateRef.current();
          }
        }catch(error){setMessage((error as Error).message);}
      }else{
        const delta=tableDelta(dx,dy,frame.angle);
        if(!directionLocked&&crossing){
          if(Math.hypot(dx,dy)*zoom<2)return;
          directionLocked=true;
          const intended=Math.abs(delta.x)>Math.abs(delta.y)?'column':'row';
          if(intended===crossing.dataset.divider){axis=intended;index=Number(crossing.dataset.index);}
        }
        const key=axis==='column'?'columnWidths':'rowHeights';
        const initial=axis==='column'?base.columnWidths[index]:layout.heights[index];
        const size=initial+(axis==='column'?delta.x/frame.sx:delta.y/frame.sy);
        const values=[...base[key]];
        values[index]=Math.max(axis==='column'?40:32,Math.min(800,Math.round(size)));
        if(values[index]!==model.current[key][index])update({...base,[key]:values});
      }
      if(timer.current)clearTimeout(timer.current);
    };
    const move=(e:PointerEvent)=>{
      if(e.pointerId!==id)return;
      e.preventDefault();last={x:e.clientX,y:e.clientY};moved=true;
      if(!raf)raf=requestAnimationFrame(apply);
    };
    const stop=(e?:PointerEvent)=>{
      if(e&&e.pointerId!==id)return;
      cancelAnimationFrame(raf);
      if(e?.type==='pointerup'&&moved)last={x:e.clientX,y:e.clientY};
      if(mounted.current){apply();setResizing(false);if(moved)void commit();}
      window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);
      window.removeEventListener('pointercancel',stop);
      if(target.hasPointerCapture(id))target.releasePointerCapture(id);
      gestureCleanup.current=null;
    };
    gestureCleanup.current=stop;
    window.addEventListener('pointermove',move,{passive:false});
    window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);
  }
  function correctTouchTarget(event:React.PointerEvent){
    // Android's touch adjustment can retarget a small grip to an adjacent
    // textarea. Respect the actual point before the textarea receives focus.
    if(event.pointerType!=='touch'||!(event.target instanceof HTMLTextAreaElement))return;
    const hit=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-edge],[data-divider]');
    if(!hit||!root.current?.contains(hit))return;
    if(hit.dataset.edge)resize(event,'table',0,hit.dataset.edge);
    else resize(event,hit.dataset.divider==='row'?'row':'column',Number(hit.dataset.index));
  }
  function paste(event:React.ClipboardEvent,r:number,c:number){
    try{const incoming=clipboardTable(event.clipboardData.getData('text/html'),event.clipboardData.getData('text/plain'));if(!incoming)return;event.preventDefault();event.stopPropagation();const current=model.current,cells=current.cells.map((row:string[])=>[...row]);const nr=Math.max(cells.length,r+incoming.cells.length),nc=Math.max(cells[0].length,c+incoming.cells[0].length);if(nr>100||nc>30)throw new Error('粘贴范围超出 100 行或 30 列');while(cells.length<nr)cells.push(Array(nc).fill(''));for(const row of cells)while(row.length<nc)row.push('');incoming.cells.forEach((row:string[],dr:number)=>row.forEach((value,dc)=>{cells[r+dr][c+dc]=value;}));const pasted={r,c,endR:r+incoming.cells.length-1,endC:c+incoming.cells[0].length-1};const clean=mergeSelection({...current,cells},pasted,true);update({...clean,merges:[...clean.merges,...incoming.merges.map((m:any)=>({...m,r:m.r+r,c:m.c+c}))]});setEnd([pasted.endR,pasted.endC]);}
    catch(error){event.preventDefault();setMessage((error as Error).message);}
  }
  function key(event:React.KeyboardEvent,r:number,c:number){event.stopPropagation();if(event.nativeEvent.isComposing)return;if(event.key==='Escape'){event.preventDefault();void finish();return;}if(event.key!=='Tab'&&!(event.key==='Enter'&&!event.shiftKey))return;event.preventDefault();const columns=table.cells[0].length,owner=cellOwner(table,r,c),step=event.shiftKey?-1:1;let index=event.key==='Enter'?(r+owner.rows)*columns+c:r*columns+c+step;while(index>=0&&index<table.cells.length*columns){const nr=Math.floor(index/columns),nc=index%columns,next=cellOwner(table,nr,nc);if(next.r===nr&&next.c===nc)break;index+=step;}if(index<0)return;if(index>=table.cells.length*columns){if(table.cells.length>=100)return;update(changeAxis(model.current,'row',table.cells.length-1));index=table.cells.length*columns+c;}const nr=Math.floor(index/columns),nc=index%columns;setAnchor([nr,nc]);setEnd([nr,nc]);setTimeout(()=>root.current?.querySelector<HTMLTextAreaElement>(`textarea[data-row="${nr}"][data-column="${nc}"]`)?.focus(),0);}
  useLayoutEffect(()=>{
    mounted.current=true;
    const canvas=document.querySelector<HTMLCanvasElement>('.excalidraw canvas.static') as
      (HTMLCanvasElement & {__nmRedrawTables?:()=>void})|null;
    if(canvas){
      canvas.dataset.nmEditingTable=source.id;
      canvas.__nmRedrawTables?.();
    }
    const locate=()=>{
      const app=api.getAppState(),f=frameRef.current,z=app.zoom.value;
      const next={left:(f.x+app.scrollX)*z+app.offsetLeft,top:(f.y+app.scrollY)*z+app.offsetTop,sx:f.sx*z,sy:f.sy*z,angle:f.angle};
      const last=positionRef.current;
      if(last.left!==next.left||last.top!==next.top||last.sx!==next.sx||last.sy!==next.sy||last.angle!==next.angle){
        positionRef.current=next;setPosition(next);
      }
    };
    locateRef.current=locate;locate();
    if(at){
      const cell=tableCellAt(at,positionRef.current,layoutRef.current);
      if(cell){setAnchor([cell.r,cell.c]);setEnd([cell.r,cell.c]);}
    }
    const toggle=()=>{if(compact())setShowTools(false);locate();};
    const clearDock=()=>{
      const rect=root.current?.getBoundingClientRect(),room=dockSpace();
      if(!rect||!rect.width||!rect.height||gestureCleanup.current)return;
      // If moving the toolbar covered a handle, pan only enough to uncover it.
      // Never auto-centre a large table that the user deliberately scrolled.
      const adjust=(start:number,end:number,min:number,max:number)=>{
        if(end-start>max-min||end<min||start>max)return 0;
        const pad=Math.min(32,(max-min-(end-start))/2);
        return Math.max(min+pad-start,Math.min(0,max-pad-end));
      };
      const x=adjust(rect.left,rect.right,room.left,room.right);
      const y=adjust(rect.top,rect.bottom,room.top,room.bottom);
      if(x||y)panBy(x,y);
    };
    window.addEventListener('nm-dock-positioned',clearDock);
    window.addEventListener('resize',toggle);
    const unsubscribe=api.onChange(locate);
    const outside=(event:PointerEvent)=>{pressedAdd.current='';const target=event.target as Element;if(panel.current?.contains(target)||target.closest('.nm-dock-grip,.nm-all,.nm-table-tool,[data-dock-tool="table"],[data-catalog="table"]'))return;
      if(event.button===1||(event.button===0&&spaceHeld.current)){event.preventDefault();event.stopPropagation();gestureCleanup.current?.();let point={x:event.clientX,y:event.clientY};const move=(e:PointerEvent)=>{e.preventDefault();panBy(e.clientX-point.x,e.clientY-point.y);point={x:e.clientX,y:e.clientY};};const stop=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);gestureCleanup.current=null;};gestureCleanup.current=stop;window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',stop,{once:true});window.addEventListener('pointercancel',stop,{once:true});return;}
      if(root.current?.contains(target)||event.button!==0)return;void finish(false);};document.addEventListener('pointerdown',outside,true);
    const wheel=(event:WheelEvent)=>{if(!root.current?.contains(event.target as Node))return;event.preventDefault();event.stopPropagation();const app=api.getAppState();if(event.ctrlKey||event.metaKey){const zoom=Math.max(.1,Math.min(30,app.zoom.value*Math.exp(-event.deltaY*.01))),x=event.clientX-app.offsetLeft,y=event.clientY-app.offsetTop;api.updateScene({appState:{zoom:{value:zoom as any},scrollX:app.scrollX+x/zoom-x/app.zoom.value,scrollY:app.scrollY+y/zoom-y/app.zoom.value}});locate();}else{const delta=wheelPixels(event,app.height);panBy(-delta.x,-delta.y);}};document.addEventListener('wheel',wheel,{capture:true,passive:false});
    const space=(event:KeyboardEvent)=>{if(event.code!=='Space')return;if(event.type==='keyup'){spaceHeld.current=false;return;}if((event.target as Element).closest('textarea,input,[contenteditable="true"]'))return;event.preventDefault();spaceHeld.current=true;};const blur=()=>{spaceHeld.current=false;gestureCleanup.current?.();};window.addEventListener('keydown',space,true);window.addEventListener('keyup',space,true);window.addEventListener('blur',blur);
    // Touch browsers can drop the first delayed mouse click after a drag.
    // Resolve intentional taps inside the panel on pointerup instead.
    const controls=panel.current;
    let tap:{id:number;x:number;y:number;button:HTMLButtonElement}|null=null;
    const press=(e:PointerEvent)=>{
      const button=(e.target as Element).closest('button');
      if(e.pointerType==='touch'&&button&&!button.disabled)tap={id:e.pointerId,x:e.clientX,y:e.clientY,button};
    };
    const release=(e:PointerEvent)=>{
      if(!tap||tap.id!==e.pointerId)return;
      const start=tap;tap=null;
      if(e.type==='pointerup'&&Math.hypot(start.x-e.clientX,start.y-e.clientY)<10)start.button.click();
    };
    const preventClick=(event:TouchEvent)=>{if(tap&&event.cancelable)event.preventDefault();};
    controls?.addEventListener('pointerdown',press);
    controls?.addEventListener('pointerup',release);
    controls?.addEventListener('pointercancel',release);
    controls?.addEventListener('touchstart',preventClick,{passive:false});
    const checkpoint=()=>{if(changed.current)void commit();};
    const hidden=()=>{if(document.visibilityState==='hidden')checkpoint();};
    window.addEventListener('never-map-pause',checkpoint);document.addEventListener('visibilitychange',hidden);
    const warn=(event:BeforeUnloadEvent)=>{if(changed.current||busy.current){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',warn);
    return()=>{
      controls?.removeEventListener('pointerdown',press);
      controls?.removeEventListener('pointerup',release);
      controls?.removeEventListener('pointercancel',release);
      controls?.removeEventListener('touchstart',preventClick);
      if(canvas&&canvas.dataset.nmEditingTable===source.id){
        delete canvas.dataset.nmEditingTable;
        canvas.__nmRedrawTables?.();
      }
      mounted.current=false;window.removeEventListener('never-map-pause',checkpoint);document.removeEventListener('visibilitychange',hidden);gestureCleanup.current?.();unsubscribe();window.removeEventListener('nm-dock-positioned',clearDock);window.removeEventListener('resize',toggle);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('wheel',wheel,true);window.removeEventListener('keydown',space,true);window.removeEventListener('keyup',space,true);window.removeEventListener('blur',blur);window.removeEventListener('beforeunload',warn);if(timer.current)clearTimeout(timer.current);};
  },[]);

  const style=table.styles[selected.r+':'+selected.c]||{};
  const bold=style.bold??(table.header&&selected.r===0);
  const merged=table.merges.some((m:any)=>m.r>=selected.r&&m.r<=selected.endR&&m.c>=selected.c&&m.c<=selected.endC);
  const multiple=selected.r!==selected.endR||selected.c!==selected.endC;
  const sum=(a:number[],end:number)=>a.slice(0,end).reduce((x,y)=>x+y,0);
  const x=sum(table.columnWidths,selected.c),y=sum(layout.heights,selected.r);
  const right=sum(table.columnWidths,selected.endC+1),bottom=sum(layout.heights,selected.endR+1);
  const {sx,sy}=position;
  const ox=24/sx,oy=24/sy;
  // Leave a clear tap target in the middle of small cells. Keep the + buttons
  // at screen size, but stagger opposite buttons if the row is very short.
  const midX=(x+right)/2,midY=(y+bottom)/2;
  const stagger=(bottom-y)*sy<36?Math.min(15/sx,(right-x)*.18):0;
  const colHit=Math.min(12/sx,Math.min(...table.columnWidths)*.42);
  const rowHit=Math.min(12/sy,Math.min(...layout.heights)*.42);
  const additions=[
    {side:'top',label:'向上插入行',left:y?midX-stagger:midX,top:y===0?-oy:Math.min(y,midY-27/sy)},
    {side:'bottom',label:'向下插入行',left:bottom<layout.height?midX+stagger:midX,top:bottom===layout.height?bottom+oy:Math.max(bottom,midY+27/sy)},
    {side:'left',label:'向左插入列',left:x===0?-ox:Math.min(x,midX-27/sx),top:midY},
    {side:'right',label:'向右插入列',left:right===layout.width?right+ox:Math.max(right,midX+27/sx),top:midY}
  ];
  const canvas=document.querySelector('.excalidraw canvas');
  const filter=canvas?getComputedStyle(canvas).filter:undefined;
  const copy=async()=>{try{await navigator.clipboard.writeText(toTSV(model.current));onStatus('表格已复制');}catch{setMessage('复制失败，请检查剪贴板权限');}};
  return <>
    {createPortal(<section ref={panel} className="nm-table-panel" aria-label="表格编辑栏" data-open={showTools}
      onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')setShowTools(false);}}>
      <div className="nm-table-head">
        <button className="nm-table-toggle" aria-expanded={showTools} aria-label={showTools?'收起表格设置':'表格设置'} onClick={()=>setShowTools(!showTools)}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/></svg>
          表格 <span aria-hidden="true">{showTools?'⌃':'⌄'}</span>
        </button>
        <button className="nm-table-done" aria-label="完成编辑" onClick={()=>void finish()}>完成</button>
      </div>
      {showTools&&<>
        <nav>{([['format','样式'],['grid','行列'],['size','尺寸']] as const).map(([id,name])=>
          <button key={id} aria-pressed={page===id} onClick={()=>setPage(id)}>{name}</button>)}</nav>
        {page==='format'&&<>
          <div className="nm-table-trio">{['左对齐','居中','右对齐'].map((title,i)=>{
            const align=['left','center','right'][i],dx=i*4;
            return <button key={align} title={title} aria-label={title} aria-pressed={(style.align||'left')===align} onClick={()=>format({align})}>
              <svg width="19" height="19" viewBox="0 0 24 24" strokeWidth="1.8" strokeLinecap="round" stroke="currentColor">
                <path d={'M3 5h18M'+(3+dx)+' 10h10M3 15h18M'+(3+dx)+' 20h10'}/>
              </svg>
            </button>;
          })}</div>
          <div className="nm-table-pair">
            <button aria-pressed={bold} onClick={()=>format({bold:!bold})}><strong>粗体</strong></button>
            <button aria-label="单元格高亮" aria-pressed={!!style.fill} onClick={()=>format({fill:style.fill?'':'#fff1ad'})}>高亮</button>
            <button aria-label="首行为表头" aria-pressed={table.header} onClick={()=>update({...table,header:!table.header})}>首行表头</button>
            <button onClick={copy}>复制表格</button>
          </div>
        </>}
        {page==='grid'&&<div className="nm-table-pair">
          <button aria-label="添加行" onClick={()=>insert('bottom')}>下方加行</button>
          <button aria-label="添加列" onClick={()=>insert('right')}>右侧加列</button>
          <button disabled={table.cells.length<=1} onClick={()=>remove('row')}>删除行</button>
          <button disabled={table.cells[0].length<=1} onClick={()=>remove('column')}>删除列</button>
          <button disabled={!multiple} onClick={()=>update(mergeSelection(table,selected))}>合并单元格</button>
          <button disabled={!merged} onClick={()=>update(mergeSelection(table,selected,true))}>取消合并</button>
        </div>}
        {page==='size'&&<div className="nm-table-fields">
          <label>选中列宽<Dimension min={40} value={table.columnWidths[selected.c]} onChange={v=>dimension('column',v)}/></label>
          <label>选中行高<Dimension min={32} value={layout.heights[selected.r]} onChange={v=>dimension('row',v)}/></label>
          <label>表格字号<Dimension min={12} max={28} value={table.fontSize} onChange={v=>update({...model.current,fontSize:v})}/></label>
        </div>}
      </>}
      {message&&<p role="status">{message}</p>}
    </section>,document.body)}
    {createPortal(<div className="nm-table-inline" ref={root} onPointerDownCapture={correctTouchTarget} data-resizing={resizing} style={{left:position.left,top:position.top,width:layout.width,height:layout.height,
      transform:`rotate(${position.angle}rad) scale(${sx},${sy})`}} onKeyDown={e=>e.stopPropagation()}>
      <div className="nm-table-cells" style={{filter}}>
      {layout.cells.map((cell:any)=>{const style=table.styles[`${cell.r}:${cell.c}`]||{},inRange=cell.r<=selected.endR&&cell.r+cell.rows-1>=selected.r&&cell.c<=selected.endC&&cell.c+cell.columns-1>=selected.c;return <textarea key={`${cell.r}:${cell.c}`} data-table-cell data-row={cell.r} data-column={cell.c} className={inRange?'selected':''} aria-label={`第 ${cell.r+1} 行第 ${cell.c+1} 列`} value={table.cells[cell.r][cell.c]} style={{left:cell.x,top:cell.y,width:cell.width,height:cell.height,fontSize:table.fontSize,fontWeight:(style.bold??(table.header&&cell.r===0))?700:400,textAlign:style.align||'left',background:style.fill || (table.header&&cell.r===0?'#eeeafd':'white')}} onPointerDown={e=>choose(e,cell.r,cell.c)} onFocus={()=>{if(!dragging.current){setAnchor([cell.r,cell.c]);setEnd([cell.r,cell.c]);}}} onChange={e=>modifyCell(cell.r,cell.c,e.target.value)} onPaste={e=>paste(e,cell.r,cell.c)} onKeyDown={e=>key(e,cell.r,cell.c)}/>;})}
      </div>
      {dividers.map(({axis,index,start,offset,length})=>{
        const col=axis==='column';
        return <div key={axis+index+':'+start} title={col?'拖动调整列宽':'拖动调整行高'}
          data-divider={axis} data-index={index} className={col?'nm-table-col-resize':'nm-table-row-resize'}
          style={col?{left:offset,top:start,width:colHit,height:length}:{top:offset,left:start,height:rowHit,width:length}}
          onPointerDown={e=>resize(e,col?'column':'row',index)}/>;
      })}
      {['nw','n','ne','w','e','sw','s','se'].map(edge=>{
        const corner=edge.length===2,horizontal=edge==='n'||edge==='s';
        const left=edge.includes('w')?0:edge.includes('e')?layout.width:layout.width/2;
        const top=edge.includes('n')?0:edge.includes('s')?layout.height:layout.height/2;
        return <div key={edge} className="nm-table-edge" data-edge={edge} title="拖动调整表格大小"
          style={{left,top,cursor:edge+'-resize',width:corner?22/sx:horizontal?layout.width:colHit,
            height:corner?22/sy:horizontal?rowHit:layout.height,zIndex:corner?6:5}}
          onPointerDown={e=>resize(e,'table',0,edge)}>
          <span style={{width:(horizontal?18:corner?10:6)/sx,height:(horizontal?6:corner?10:18)/sy}}/>
        </div>;
      })}
      {!resizing&&additions.map(({side,label,left,top})=>
        <button key={side} type="button" className="nm-table-add" data-insert={side} title={label} aria-label={label}
          style={{left,top,transform:`translate(-50%,-50%) scale(${1/sx},${1/sy})`}}
          onPointerDown={()=>{pressedAdd.current=side;}}
          onClick={e=>{if(!e.detail||pressedAdd.current===side)insert(side);pressedAdd.current='';}}>
          <svg width="15" height="15" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M8 3v10M3 8h10"/></svg>
        </button>)}
    </div>,document.body)}
  </>;
}

function compact(){return matchMedia('(max-width: 960px), (max-height: 510px)').matches;}
function Dimension({value,onChange,min,max=800}:{value:number;onChange:(n:number)=>void;min:number;max?:number}){
  const [draft,setDraft]=useState(String(value));
  useEffect(()=>setDraft(String(value)),[value]);
  return <input type="number" min={min} max={max} value={draft} onChange={e=>setDraft(e.target.value)}
    onBlur={()=>{if(!draft||!Number.isFinite(Number(draft)))setDraft(String(value));else{
      const next=Math.min(max,Math.max(min,Number(draft)));onChange(next);setDraft(String(next));
    }}}
    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape')setDraft(String(value));}}/>;
}
