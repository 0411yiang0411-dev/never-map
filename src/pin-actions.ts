import {CaptureUpdateAction,convertToExcalidrawElements,newElementWith} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import type {ExcalidrawElement} from '@excalidraw/excalidraw/element/types';
import {allowedParents,reparentChildren} from './pin-model.mjs';
import {dockSpace} from './dock-space';

export const pinColors=[
  ['紫色','#6553cd'],['蓝色','#266bc5'],['青色','#087f79'],['绿色','#438338'],
  ['橙色','#ca6619'],['红色','#cf414c'],['玫红','#b44183'],['石墨','#46506a']
];
export const pinSymbols=[
  ['pin','图钉','M9 3h6m-5 0v7l-4 4v2h12v-2l-4-4V3M12 16v5','⚑'],
  ['star','重点','m12 3 3 6 6.5 1-4.7 4.6 1.1 6.4-5.9-3-5.9 3 1.1-6.4L2.5 10 9 9Z','★'],
  ['task','待办','M5 4h14q1 0 1 1v14q0 1-1 1H5q-1 0-1-1V5q0-1 1-1Zm3 8 3 3 5-6','☑'],
  ['calendar','日程','M4 5h16v15H4ZM8 3v4m8-4v4M4 10h16m-12 4h1m3 0h1m3 0h1','▦'],
  ['work','工作','M3 7h18v13H3ZM8 7V4h8v3M3 11l9 3 9-3m-9 2v3','▣'],
  ['bulb','灵感','M9 17c0-3-4-3-4-8a7 7 0 1 1 14 0c0 5-4 5-4 8ZM10 21h4M12 17v-6m-2-2 2 2 2-2','✦'],
  ['book','笔记','M4 5q4-3 8 0 4-3 8 0v15q-4-3-8 0-4-3-8 0ZM12 5v15','▤'],
  ['heart','心愿','M12 21 4 13C-2 5 7 0 12 7 17 0 26 5 20 13Z','♥']
];
export type PinData={name:string;icon:string;color:string;parentId:string|null};
export type PinDraft=PinData&{id?:string;x:number;y:number;version?:number};
export type PinRow=PinData&{id:string;depth:number;path:string[];element:ExcalidrawElement;hasChildren:boolean;matched:boolean};
export const colorOf=(color:string)=>/^#[0-9a-f]{6}$/i.test(color)?color:pinColors[0][1];
export const symbolOf=(icon:string)=>pinSymbols.find(s=>s[0]===icon)||pinSymbols[0];
export function savePin(api:Editor,d:PinDraft,remove=false){
  const elements=api.getSceneElementsIncludingDeleted();
  const old=elements.find(e=>e.id===d.id&&!e.isDeleted&&e.type==='text'&&e.customData?.nmPin);
  if(d.id&&(!old||old.versionNonce!==d.version))throw Error('图钉已变化，请返回列表重新打开');
  let next:readonly ExcalidrawElement[];
  if(remove&&old){
    // Move only direct children. One undo restores the parent and all links.
    const links=new Map<string,string|null>();
    for(const change of reparentChildren(elements,old.id))links.set(change.element.id,change.parentId);
    next=elements.map(el=>el===old?newElementWith(el,{isDeleted:true}):
      links.has(el.id)?newElementWith(el,{customData:{...el.customData,nmPin:{...el.customData!.nmPin,parentId:links.get(el.id)}}}):el);
  }else{
    if(!d.name.trim()||!Number.isFinite(d.x)||!Number.isFinite(d.y))throw Error('请填写图钉名称');
    if(d.parentId&&!allowedParents(elements,d.id||'').some((p:PinRow)=>p.id===d.parentId))throw Error('请选择有效的上级图钉');
    const symbol=symbolOf(d.icon);
    const nmPin={name:d.name.trim().slice(0,64),color:colorOf(d.color),icon:symbol[0],parentId:d.parentId};
    // A portable, locked text fallback keeps backups, PNG and other clients useful.
    // No image files or per-marker network calls. The element ID is the node ID.
    const text=symbol[3]+'  '+nmPin.name;
    const [fresh]=convertToExcalidrawElements([{type:'text',x:d.x,y:d.y,text,fontFamily:2,fontSize:18,
      strokeColor:nmPin.color,roughness:0,locked:true,customData:{nmPin}}]);
    if(fresh.type!=='text')throw Error('无法生成图钉');
    if(old&&old.type==='text'){
      const replacement=newElementWith(old,{x:d.x,y:d.y,text,originalText:text,width:fresh.width,height:fresh.height,
        strokeColor:nmPin.color,locked:true,customData:{...old.customData,nmPin}});
      next=elements.map(el=>el===old?replacement:el);
    }else next=[...elements,{...fresh,locked:true,customData:{nmPin},index:null} as unknown as ExcalidrawElement];
  }
  api.updateScene({elements:next,appState:{selectedElementIds:{}},captureUpdate:CaptureUpdateAction.IMMEDIATELY});
}

export function jumpToPin(api:Editor,el:ExcalidrawElement){
  const a=api.getAppState(),room=dockSpace();
  const z=a.zoom.value;
  const x=(room.left+room.right)/2,y=(room.top+room.bottom)/2+16;
  api.updateScene({appState:{selectedElementIds:{},zoom:{value:z as typeof a.zoom.value},
    scrollX:(x-a.offsetLeft)/z-el.x,scrollY:(y-a.offsetTop)/z-el.y},captureUpdate:CaptureUpdateAction.NEVER});
}
