import {routedScene} from './smart-links';
import {frameNotebook} from './notebook-viewport';
import { CaptureUpdateAction, convertToExcalidrawElements, newElementWith } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI as Editor } from '@excalidraw/excalidraw/types';
import { branch, template, freeCenter, taskInfo } from './notebook-model.mjs';
import { writeNote } from './rich-notes';

export function selectedNode(api:Editor){
  const picked=api.getAppState().selectedElementIds;
  const selection=api.getSceneElements().filter(e=>picked[e.id]&&!e.isDeleted);
  if(selection.length!==1)return;
  const node=selection[0];
  if(node.type==='rectangle'&&!node.locked&&node.angle===0)return node;
}
const uid=()=>crypto.randomUUID();
export function insertPage(api:Editor,kind:string) {
  const app=api.getAppState(), existing=api.getSceneElementsIncludingDeleted();
  const active=selectedNode(api);
  let next:any[]=[],previous=existing;
  if(kind==='branch'){
    if(!active)throw new Error('请先选中一个未旋转的矩形节点');
    const [child,arrow]=branch(active,existing,uid());
    // Only the connector reference is appended to the real node. Never rebuild
    // or replace its existing label, style, bindings, links or grouping.
    const skeleton={type:'rectangle',id:active.id,x:active.x,y:active.y,width:active.width,height:active.height};
    const converted=convertToExcalidrawElements([skeleton,child,arrow] as any,{regenerateIds:false});
    const link=converted.find(e=>e.type==='arrow');
    if(!link||link.type!=='arrow'||link.startBinding?.elementId!==active.id||!link.endBinding)throw new Error('分支连接失败，请重新选择节点');
    previous=existing.map(e=>e.id===active.id?newElementWith(e,{boundElements:[...(e.boundElements||[]),{id:link.id,type:'arrow'}]}):e);
    next=converted.filter(e=>e.id!==active.id);
  } else {
    const [x,y]=freeCenter(existing,app.width/2/app.zoom.value-app.scrollX,app.height/2/app.zoom.value-app.scrollY,kind==='task'?320:560,kind==='task'?90:540);
    const day=new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'short'}).format(new Date());
    next=convertToExcalidrawElements(template(kind,x,y,uid,day) as any,{regenerateIds:false});
  }
  // The converter indexes a standalone scene. Appending these keys unchanged
  // would reorder existing notes when Excalidraw normalizes fractional indices.
  next=next.map(e=>({...e,index:null}));
  const first=next.find(e=>e.type==='rectangle');
  api.setActiveTool({type:'selection'});
  const all=[...previous,...next];
  const elements=kind==='map'||kind==='branch'?routedScene(all,{only:new Set(next.map(e=>e.id))}):all;
  api.updateScene({elements,appState:{selectedElementIds:first&&['branch','map','task'].includes(kind)?{[first.id]:true}:{}},captureUpdate:CaptureUpdateAction.IMMEDIATELY});
  frameNotebook(api,kind==='branch'?[active!,...next]:next,!!first&&['branch','map','task'].includes(kind),1);
}
export async function checkTask(api:Editor,row:{id:string;block:number;done:boolean}){
  const all=api.getSceneElementsIncludingDeleted(),e=all.find(e=>e.id===row.id&&!e.isDeleted);
  if(!e||e.locked)throw new Error('待办已删除或锁定');
  const note:any=e.customData?.richNote;
  if(row.block>=0){
    const b=note?.blocks?.[row.block];
    if(b?.type!=='todo'||!!b.checked!==row.done)throw new Error('待办已更新，请重新打开');
    const blocks=note.blocks.map((v:any,i:number)=>i===row.block?{...v,checked:!b.checked}:v);
    await writeNote(api,e,blocks,note.width,note.fontSize,note.inline);
  }else if(e.type==='text'){
    const parent=all.find(el=>el.id===e.containerId&&el.customData?.task&&!el.isDeleted);
    const info=taskInfo(e,parent);
    if(!info||info.done!==row.done||parent?.locked)throw new Error('待办已更新或锁定，请重新打开');
    const change=(text:string)=>text.replace(/^[☐☑]/,row.done?'☐':'☑');
    const updated=newElementWith(e,{text:change(e.text),originalText:change(e.originalText||e.text)});
    api.updateScene({elements:all.map(el=>el.id===e.id?updated:parent&&el.id===parent.id?
      newElementWith(el,{customData:{...el.customData,taskDone:!row.done}}):el),captureUpdate:CaptureUpdateAction.IMMEDIATELY});
  }else throw new Error('待办已更新，请重新打开');
}
