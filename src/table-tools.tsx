import React,{useEffect,useRef,useState} from 'react';
import {frameBox,tableDelta,tableSpot} from './table-navigation.mjs';
import {CaptureUpdateAction,convertToExcalidrawElements} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import {dockSpace} from './dock-space';
import {normalizeTable,parseTSV,tableSVG,tableMeasure} from './table-model.mjs';
import './table-tools.css';
import {InlineTable} from './inline-table';

export function clipboardTable(html:string,text:string) {
  if(html && /<table[\s>]/i.test(html)) {
    const node=new DOMParser().parseFromString(html,'text/html').querySelector('table');
    if(node){
      const matrix:string[][]=[],merges:any[]=[];const rows=[...node.rows];
      if(rows.length>100)throw new Error('表格最多支持 100 行，请拆分后粘贴');
      for(let r=0;r<rows.length;r++) {
        matrix[r] ||= [];let c=0;
        for(const cell of [...rows[r].cells]) {
          for(const br of [...cell.querySelectorAll('br')])br.replaceWith(document.createTextNode('\n'));
          while(matrix[r][c]!==undefined)c++;
          const rs=Math.max(1,cell.rowSpan),cs=Math.max(1,cell.colSpan);
          if(rs*cs>1)merges.push({r,c,rows:rs,columns:cs});
          if(r+rs>100||c+cs>30)throw new Error('表格最多支持 100 行、30 列');
          for(let dr=0;dr<rs;dr++){matrix[r+dr] ||= [];for(let dc=0;dc<cs;dc++)matrix[r+dr][c+dc]=dr===0&&dc===0?(cell.textContent||'').trim():'';}
          c+=cs;
        }
      }
      const plain=parseTSV(text);
      const same=plain && plain.cells.length===matrix.length && plain.cells[0].length===Math.max(...matrix.map(row=>row.length));
      return normalizeTable({cells:same?plain.cells:matrix,merges,header:!!rows[0]?.querySelector('th')});
    }
  }
  return parseTSV(text);
}
function insertionRoom(){
  const {left,top,right,bottom}=dockSpace();
  return {x:(left+right)/2,y:(top+bottom)/2+(bottom-top<510?22:0),width:right-left-64,height:bottom-top-108};
}

export async function writeTable(api:ExcalidrawImperativeAPI,source:any,model:any,select=true,frame?:{x:number;y:number;sx:number;sy:number;angle:number;normalScale?:number},autoPlace=false) {
  const table=normalizeTable(model);
  const rendered=tableSVG(table,tableMeasure());
  const bytes=new TextEncoder().encode(rendered.svg);if(bytes.byteLength>1900000)throw new Error('表格过大，请拆分后保存');
  const fileId=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
  const dataURL=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result as string);reader.onerror=reject;reader.readAsDataURL(new Blob([rendered.svg],{type:'image/svg+xml'}));});
  const elements=api.getSceneElementsIncludingDeleted();const live=source && elements.find(e=>e.id===source.id&&!e.isDeleted);
  if(source&&(!live||live.version!==source.version||live.versionNonce!==source.versionNonce))throw new Error('表格已被更新，请重新打开，避免覆盖其他修改');
  const app=api.getAppState();
  const stored={...table,layoutWidth:rendered.width,layoutHeight:rendered.height,normalScale:frame?.normalScale||1};
  const prior:any=live?.customData?.richTable;
  const sx=live?live.width/(prior.layoutWidth || prior.columnWidths?.reduce((a:number,b:number)=>a+b,0) || prior.cells[0].length*prior.columnWidth):1;
  const sy=live?live.height/(prior.layoutHeight || tableSVG(prior).height):1;
  const center=autoPlace?insertionRoom():{x:window.innerWidth/2,y:window.innerHeight/2};
  const origin={x:(center.x-app.offsetLeft)/app.zoom.value-app.scrollX-rendered.width/2,
    y:(center.y-app.offsetTop)/app.zoom.value-app.scrollY-Math.min(rendered.height/2,250)};
  const point=autoPlace?tableSpot({...origin,width:rendered.width,height:rendered.height},elements,38/app.zoom.value):origin;
  const [fresh]=convertToExcalidrawElements([{type:'image',...point,width:rendered.width,height:rendered.height,
    fileId,status:'saved',scale:[1,1],customData:{richTable:stored}} as any]);
  const image:any=live?{...live,fileId,width:rendered.width*sx,height:rendered.height*sy,...(frame?frameBox(frame,rendered):{}),customData:{...live.customData,richTable:stored},version:live.version+1,versionNonce:Math.floor(Math.random()*2147483647),updated:Date.now()}:fresh;
  api.addFiles([{id:fileId as any,mimeType:'image/svg+xml',dataURL:dataURL as any,created:Date.now()}]);
  api.updateScene({elements:live?elements.map(e=>e.id===live.id?image:e):[...elements,image],...(select?{appState:{selectedElementIds:{[image.id]:true}}}:{}),captureUpdate:CaptureUpdateAction.IMMEDIATELY});
  if(select)api.setActiveTool({type:'selection'});
  return image;
}

const handled=new WeakSet<ClipboardEvent>();
function pastedTable(event:ClipboardEvent|null,text='',html='') {
  if(event){
    if(handled.has(event))return 'handled' as const;
    const target=event.target instanceof Element?event.target:null;
    const native=target?.matches('textarea.excalidraw-wysiwyg');
    if(target?.closest('.nm-table-editor,.nm-table-inline,.canvas-name-modal,.inline-rich-editor') || (!native && target?.closest('input,textarea,[contenteditable=true]')) || document.querySelector('.nm-table-editor,.nm-table-inline,.inline-rich-editor'))return null;
    text=event.clipboardData?.getData('text/plain') || text;html=event.clipboardData?.getData('text/html') || html;
  }
  const table=clipboardTable(html,text);
  if(table && event){handled.add(event);event.preventDefault();event.stopImmediatePropagation();if(event.target instanceof HTMLTextAreaElement && event.target.matches('.excalidraw-wysiwyg'))event.target.blur();}
  return table;
}
export async function handleTablePaste(api:ExcalidrawImperativeAPI|null,event:ClipboardEvent|null,text:string,onStatus:(s:string)=>void) {
  if(!api)return true;
  try {const table=pastedTable(event,text);if(table==='handled')return false;if(!table)return true;await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));await writeTable(api,null,table);onStatus('已将粘贴内容转换为可编辑表格');return false;}
  catch(error){onStatus((error as Error).message);return false;}
}

export function TableTools({api,selection,onStatus}:{api:ExcalidrawImperativeAPI|null;selection:{id:string;version:number}|null;onStatus:(s:string)=>void}) {
  const creating=useRef(false);
  const [editing,setEditing]=useState<{source:any;table:any;at?:{x:number;y:number}}|null>(null);
  function edit(source:any,table:any,at?:{x:number;y:number}){
    api?.updateScene({appState:{selectedElementIds:{}},captureUpdate:CaptureUpdateAction.NEVER});
    setEditing({source,table,at});
  }
  useEffect(()=>{
    if(!api)return;
    const paste=(event:ClipboardEvent)=>{
      try {
        const table=pastedTable(event);if(!table||table==='handled')return;
        void new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())).then(()=>writeTable(api,null,table)).then(()=>onStatus('已将粘贴内容转换为可编辑表格')).catch(error=>onStatus(error.message));
      }catch(error){event.preventDefault();event.stopImmediatePropagation();onStatus((error as Error).message);}
    };
    const double=(event:MouseEvent)=>{
      if(!(event.target instanceof Element)||event.target.tagName!=='CANVAS')return;
      const app=api.getAppState(),x=(event.clientX-app.offsetLeft)/app.zoom.value-app.scrollX,y=(event.clientY-app.offsetTop)/app.zoom.value-app.scrollY;
      const candidate:any=[...api.getSceneElements()].reverse().find(e=>{
        if(e.type!=='image'||!e.customData?.richTable||e.locked)return false;
        const point=tableDelta(x-e.x-e.width/2,y-e.y-e.height/2,e.angle);
        return Math.abs(point.x)<=e.width/2&&Math.abs(point.y)<=e.height/2;
      });
      if(!candidate)return;event.preventDefault();event.stopPropagation();edit(candidate,normalizeTable(candidate.customData.richTable),{x:event.clientX,y:event.clientY});
    };
    document.addEventListener('paste',paste,true);document.addEventListener('dblclick',double,true);
    return()=>{document.removeEventListener('paste',paste,true);document.removeEventListener('dblclick',double,true);};
  },[api,onStatus]);
  return <>
    <button className="nm-table-tool" aria-label="插入表格" title="插入表格" disabled={!api} onClick={async()=>{
      if(!api||creating.current)return;
      if(editing){document.querySelector<HTMLButtonElement>('.nm-table-done')?.click();return;}
      creating.current=true;
      try{
        const table=normalizeTable({cells:Array.from({length:4},()=>Array(3).fill('')),header:true});
        const created=await writeTable(api,null,table,true,undefined,true);
        const view=api.getAppState();
        const room=insertionRoom(),x=room.x-view.offsetLeft,y=room.y-view.offsetTop;
        const moved=Math.abs((created.x+created.width/2+view.scrollX)*view.zoom.value-x)>1||
          Math.abs((created.y+created.height/2+view.scrollY)*view.zoom.value-y)>1;
        if(moved||created.width*view.zoom.value>room.width||created.height*view.zoom.value>room.height){
          const zoom=Math.max(.1,Math.min(view.zoom.value,room.width/created.width,room.height/created.height));
          api.updateScene({appState:{zoom:{value:zoom as any},
            scrollX:x/zoom-created.x-created.width/2,
            scrollY:y/zoom-created.y-created.height/2
          },captureUpdate:CaptureUpdateAction.NEVER});
        }
        edit(created,table);
      }catch(error){onStatus((error as Error).message);}
      finally{creating.current=false;}
    }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/></svg></button>
    {editing && api && <InlineTable key={editing.source.id} initial={editing.table} at={editing.at} source={editing.source} api={api} onClose={()=>setEditing(null)} onStatus={onStatus}/>}
  </>;
}
