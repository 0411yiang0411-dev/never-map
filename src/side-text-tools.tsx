import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {CaptureUpdateAction,newElementWith} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import type {ExcalidrawTextElement} from '@excalidraw/excalidraw/element/types';
import {readHTML,sourceModel,writeNote,noteStyle,type NoteStyle} from './rich-notes';
import {escapeHTML,modelHTML,noteFont,richEditorFrame} from './rich-layout.mjs';
import {formatSelection} from './selection-format.mjs';
import {TextPanel} from './text-panel';
import './side-text-tools.css';
import {placeContentCaret,placeTextareaCaret} from './text-caret';
import {fitNativeEditor,keepEditorVisible} from './text-fit';

type Native = {source:ExcalidrawTextElement; box:HTMLTextAreaElement};
type Session = {source:any; anchor:any; blocks:any[]; start:number; end:number; point?:{x:number;y:number}; initialCommand?:string};

// Keep plain text editable as native Excalidraw text, including bound labels.
// Dispatching input lets its own editor recompute wrapping and container size.
function changeNative(api:ExcalidrawImperativeAPI, {source,box}:Native, patch:Partial<NoteStyle>) {
  if(!box.isConnected || api.getAppState().editingTextElement?.id!==source.id)return;
  const elements=api.getSceneElementsIncludingDeleted();
  const current=elements.find(e=>e.id===source.id);
  if(!current || current.type!=='text'||current.isDeleted||current.locked)return;
  const {color,fontFamily,fontSize,textAlign}=patch;
  const next=newElementWith(current,{
    ...(color?{strokeColor:color}:{}),
    ...(fontSize?{fontSize}:{}),
    ...(textAlign?{textAlign}:{}),
    ...(fontFamily?{fontFamily,lineHeight:(fontFamily===6?1.35:fontFamily===7?1.15:1.25) as ExcalidrawTextElement['lineHeight']}:{}),
  });
  const {selectionStart,selectionEnd,selectionDirection}=box;
  const app=api.getAppState();
  api.updateScene({
    elements:elements.map(e=>e.id===source.id?next:e),
    appState:{editingTextElement:next,
      currentItemStrokeColor:color??app.currentItemStrokeColor,
      currentItemFontSize:fontSize??app.currentItemFontSize,
      currentItemFontFamily:fontFamily??app.currentItemFontFamily,
      currentItemTextAlign:textAlign??app.currentItemTextAlign,
    },
    captureUpdate:CaptureUpdateAction.IMMEDIATELY,
  });
  const measure=()=>{if(box.isConnected)box.dispatchEvent(new Event('input'));};
  measure();
  box.setSelectionRange(selectionStart,selectionEnd,selectionDirection);
  if(fontFamily && box.value && document.fonts && !document.fonts.check(box.style.font,box.value)){
    void document.fonts.load(box.style.font,box.value).then(measure).catch(()=>{});
  }
}

export function SideTextTools({api,selection,onStatus}:{api:ExcalidrawImperativeAPI|null;selection:{id:string;version:number}|null;onStatus:(s:string)=>void}) {
  const [native,setNative]=useState<Native|null>(null);
  const [session,setSession]=useState<Session|null>(null);
  const selected=useRef(selection);selected.current=selection;
  useLayoutEffect(()=>{
    if(!api)return;
    let previous:Native|null=null;
    const find=()=>{
      const editing=api.getAppState().editingTextElement;
      if(!editing && !previous)return;
      const box=editing && document.querySelector<HTMLTextAreaElement>('textarea.excalidraw-wysiwyg');
      const source=editing && api.getSceneElements().find(e=>e.id===editing.id);
      if(box && source?.type==='text'){
        if(previous?.box===box && previous.source===source)return;
        previous={source,box};
      }else previous=null;
      setNative(previous);
    };
    find();
    const dispose=api.onChange(find);
    // Android can attach the textarea a frame after the scene starts editing.
    // Only watch the native editor host, never every mutation of the document.
    const host=document.querySelector('.excalidraw-textEditorContainer');
    const observer=new MutationObserver(find);
    if(host)observer.observe(host,{childList:true});
    return()=>{dispose();observer.disconnect();};
  },[api]);

  const nativeBox = native?.box;
  useLayoutEffect(()=>{
    if (!api || !nativeBox) return;
    // Cover unrelated elements under a temporary extra line, respecting
    // the canvas or the bound shape's fill and the editor's theme filter.
    const editing=api.getAppState().editingTextElement;
    const id=editing?.type==='text' && editing.containerId;
    const fill=id && api.getSceneElements().find(e=>e.id===id)?.backgroundColor;
    const paper=fill && fill!=='transparent' ? fill : api.getAppState().viewBackgroundColor;
    nativeBox.style.setProperty('--nm-edit-paper',paper);
    const cleanup = fitNativeEditor(nativeBox);
    const viewport = keepEditorVisible(api, nativeBox);
    return () => { cleanup(); viewport(); nativeBox.style.removeProperty('--nm-edit-paper'); };
  },[api,nativeBox]);

  function start(command:string){
    if(!api || !native || !native.box.isConnected)return;
    const {box,source}=native;
    const text=box.value,from=box.selectionStart,to=box.selectionEnd;
    const deferred=from===to && ['highlight','bold','underline','todo'].includes(command);
    const blocks=deferred?text.split('\n').map(line=>({type:'paragraph',runs:[{text:line}]})):formatSelection(text,from,to,command);
    box.blur();
    const live=api.getSceneElements().find(e=>e.id===source.id);
    // Excalidraw discards an empty textarea on blur. A fresh rich note should
    // use the same position while never resurrecting an existing deleted note.
    if(!live && text.trim())return;
    setSession({source:live,anchor:source,blocks,start:from,end:to,initialCommand:deferred?command:undefined});
  }

  useEffect(()=>{
    if(!api || session)return;
    let frame=0;
    const double=(event:MouseEvent)=>{
      if(!(event.target instanceof Element)||!event.target.matches('.excalidraw canvas'))return;
      const app=api.getAppState(),x=event.clientX,y=event.clientY;
      const source=selected.current && api.getSceneElements().find(e=>e.id===selected.current?.id);
      if(source?.customData?.richNote && !source.locked && !app.viewModeEnabled){
        const dx=(x-app.offsetLeft)/app.zoom.value-app.scrollX-source.x-source.width/2;
        const dy=(y-app.offsetTop)/app.zoom.value-app.scrollY-source.y-source.height/2;
        const sin=Math.sin(source.angle),cos=Math.cos(source.angle);
        if(Math.abs(dx*cos+dy*sin)<=source.width/2 && Math.abs(dy*cos-dx*sin)<=source.height/2){
          event.preventDefault();event.stopPropagation();
          setSession({source,anchor:source,blocks:sourceModel(source),start:0,end:0,point:{x,y}});
          return;
        }
      }
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{
        const textarea=document.querySelector<HTMLTextAreaElement>('textarea.excalidraw-wysiwyg');
        if(textarea)placeTextareaCaret(textarea,x,y);
      });});
    };
    document.addEventListener('dblclick',double,true);
    return()=>{document.removeEventListener('dblclick',double,true);cancelAnimationFrame(frame);};
  },[api,session]);

  if(!api)return null;
  if(session)return <InlineText api={api} session={session} onDone={()=>setSession(null)} onStatus={onStatus}/>;
  if(!native || !native.box.isConnected)return null;
  return <TextPanel key={native.source.id} style={noteStyle(native.source)} change={patch=>changeNative(api,native,patch)}
    command={start} finish={()=>native.box.blur()}/>;
}

function InlineText({api,session,onDone,onStatus}:{api:ExcalidrawImperativeAPI;session:Session;onDone:()=>void;onStatus:(s:string)=>void}){
  const element=useRef<HTMLDivElement>(null),range=useRef<Range|null>(null);
  const source=useRef<any>(session.source);
  const changed=useRef(false),busy=useRef(false),again=useRef(false);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [placement,setPlacement]=useState({left:0,top:0,zoom:1,angle:0});
  const [frame]=useState(()=>richEditorFrame(session.anchor,session.anchor.containerId?
    api.getSceneElements().find(e=>e.id===session.anchor.containerId):null));
  const width=frame.width;
  const note=session.anchor.customData?.richNote;
  const inline=!note || !!note.inline;
  const coveredId=useRef('');
  const mask=()=>{
    const canvas=document.querySelector<HTMLCanvasElement & {__nmRedrawTables?:()=>void}>('.excalidraw canvas.static');
    const image=source.current;
    if(!canvas || !element.current || !image?.customData?.richNote || canvas.dataset.nmEditingNote===image.id)return;
    coveredId.current=canvas.dataset.nmEditingNote=image.id;
    canvas.__nmRedrawTables?.();
  };
  const [style,setStyle]=useState(()=>noteStyle(session.anchor));
  const latestStyle=useRef(style);
  const [active,setActive]=useState<string[]>([]);
  function remember(){const s=window.getSelection();if(s?.rangeCount && element.current?.contains(s.anchorNode))range.current=s.getRangeAt(0).cloneRange();}
  function restore(){element.current!.focus();if(range.current){const s=window.getSelection()!;s.removeAllRanges();s.addRange(range.current);}}
  function queue(){changed.current=true;if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>void commit(),300);}
  async function commit(){
    if(busy.current){again.current=true;return;}
    if(!changed.current)return;
    busy.current=true;changed.current=false;
    try {
      const blocks=readHTML(element.current!.innerHTML);
      if(blocks.flatMap(b=>b.runs || []).reduce((n,r)=>n+r.text.length,0)>3000)throw new Error('文字过长，请拆分为多段');
      const appearance=latestStyle.current;
      source.current=await writeNote(api,source.current,blocks,width,appearance.fontSize,inline,appearance,frame);
      mask();
      onStatus('文字格式已更新 · 约 5 秒同步云端');
    }catch(error){changed.current=true;onStatus((error as Error).message);}
    finally{busy.current=false;if(again.current){again.current=false;queue();}}
  }
  function change(patch:Partial<NoteStyle>){
    latestStyle.current={...latestStyle.current,...patch};
    setStyle(latestStyle.current);
    if(source.current||element.current?.innerText.trim())queue();
  }
  function selectionChanged(){
    const selection=window.getSelection();
    if(!selection?.rangeCount||!element.current?.contains(selection.anchorNode))return;
    remember();
    const selected=['bold','underline'].filter(name=>document.queryCommandState(name));
    if(document.queryCommandState('insertOrderedList'))selected.push('number');
    if(document.queryCommandState('insertUnorderedList'))selected.push('bullet');
    if(document.queryCommandValue('hiliteColor')==='rgb(255, 229, 143)')selected.push('highlight');
    setActive(previous=>previous.join()===selected.join()?previous:selected);
  }
  function format(command:string){
    restore();
    const before=element.current?.innerHTML;
    if(command==='todo') {
      const selected=window.getSelection()!.toString();document.execCommand('insertHTML',false,`<div data-todo="true"><input type="checkbox" contenteditable="false"> <span>${escapeHTML(selected || '待办事项')}</span></div>`);
    } else {
      if(command==='rule'){const s=window.getSelection();if(s?.rangeCount){const r=s.getRangeAt(0).cloneRange();r.collapse(false);s.removeAllRanges();s.addRange(r);}}
      document.execCommand(({highlight:'hiliteColor',bold:'bold',underline:'underline',rule:'insertHorizontalRule',bullet:'insertUnorderedList',number:'insertOrderedList'} as any)[command],false,command==='highlight'?(document.queryCommandValue('hiliteColor')==='rgb(255, 229, 143)'?'transparent':'#ffe58f'):undefined);
    }
    // With a collapsed caret, toggling bold changes typing state only. Do not
    // convert an untouched native label to an image before the first keystroke.
    selectionChanged();
    if(element.current?.innerHTML!==before)queue();
  }
  async function finish(){if(timer.current)clearTimeout(timer.current);while(busy.current)await new Promise(resolve=>setTimeout(resolve,25));await commit();if(!changed.current)onDone();}
  useLayoutEffect(()=>{
    mask();
    element.current!.innerHTML=modelHTML(session.blocks);element.current!.focus({preventScroll:true});
    const viewport=keepEditorVisible(api,element.current!);
    let offset=0,startNode:Node|null=null,endNode:Node|null=null,startAt=0,endAt=0;
    for(const block of [...element.current!.children]){
      const textRoot=block.querySelector('input[type=checkbox]')?block.querySelector('span') || block:block;
      const walker=document.createTreeWalker(textRoot,NodeFilter.SHOW_TEXT);
      while(walker.nextNode()){const n=walker.currentNode,len=n.textContent?.length || 0;if(!startNode && session.start<=offset+len){startNode=n;startAt=Math.max(0,session.start-offset);}if(!endNode && session.end<=offset+len){endNode=n;endAt=Math.max(0,session.end-offset);}offset+=len;}
      offset++;
    }
    if(startNode && endNode){const r=document.createRange();r.setStart(startNode,startAt);r.setEnd(endNode,endAt);range.current=r;restore();}
    if(session.initialCommand)format(session.initialCommand);
    else if(!session.point)queue();
    selectionChanged();document.addEventListener('selectionchange',selectionChanged);
    const locate=()=>{const app=api.getAppState(),s=source.current?.type==='image'?source.current:frame;const next={left:((s?.x ?? -app.scrollX+180)+app.scrollX)*app.zoom.value+app.offsetLeft,top:((s?.y ?? -app.scrollY+100)+app.scrollY)*app.zoom.value+app.offsetTop,zoom:app.zoom.value,angle:s?.angle || 0};setPlacement(prev=>prev.left===next.left&&prev.top===next.top&&prev.zoom===next.zoom&&prev.angle===next.angle?prev:next);};
    locate();
    const caretFrame=session.point?requestAnimationFrame(()=>{
      if(!element.current)return;
      const point=session.point!;
      range.current=placeContentCaret(element.current,point.x,point.y);
      if(!range.current){const r=document.createRange();r.selectNodeContents(element.current);r.collapse(false);range.current=r;restore();}
    }):0;
    const dispose=api.onChange(locate);
    const outside=(event:PointerEvent)=>{const target=event.target as Element;if(element.current?.contains(target) || target.closest('.nm-format,.nm-dock-grip'))return;void finish();};
    document.addEventListener('pointerdown',outside,true);
    const warn=(event:BeforeUnloadEvent)=>{if(changed.current || busy.current){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',warn);
    return()=>{
      viewport();
      const canvas=document.querySelector<HTMLCanvasElement & {__nmRedrawTables?:()=>void}>('.excalidraw canvas.static');
      if(canvas && coveredId.current && canvas.dataset.nmEditingNote===coveredId.current){
        delete canvas.dataset.nmEditingNote;
        canvas.__nmRedrawTables?.();
      }
      cancelAnimationFrame(caretFrame);dispose();document.removeEventListener('selectionchange',selectionChanged);document.removeEventListener('pointerdown',outside,true);window.removeEventListener('beforeunload',warn);if(timer.current)clearTimeout(timer.current);};
  },[]);
  const minHeight=note?.minHeight ?? (note ? session.anchor.height : undefined);
  const pivotY=(source.current?.height ?? session.anchor.height ?? 0) / 2;
  const root=document.querySelector('.excalidraw');
  const themeFilter=root && getComputedStyle(root).getPropertyValue('--theme-filter').trim();
  return <>
    <TextPanel style={style} active={active} change={change} command={format} finish={()=>void finish()}/>
    {createPortal(<div ref={element} className="inline-rich-editor" role="textbox" aria-label="画布文字编辑" aria-multiline="true" contentEditable suppressContentEditableWarning
    style={{left:placement.left,top:placement.top,width,minHeight,padding:inline?0:12,fontFamily:noteFont(style.fontFamily),textAlign:style.textAlign,fontSize:style.fontSize,color:style.color,background:api.getAppState().viewBackgroundColor,filter:themeFilter || undefined,transform:`scale(${placement.zoom}) translate(${width/2}px,${pivotY}px) rotate(${placement.angle}rad) translate(${-width/2}px,${-pivotY}px)`}}
    onMouseUp={remember} onKeyUp={remember} onInput={()=>{remember();queue();}} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing)){e.preventDefault();void finish();}}}
    onPointerDown={e=>e.stopPropagation()} onClick={e=>{const target=e.target as HTMLInputElement;if(target.matches('input[type=checkbox]')){target.toggleAttribute('checked',target.checked);queue();}}}
    onPaste={e=>{e.preventDefault();restore();document.execCommand('insertHTML',false,modelHTML(readHTML(escapeHTML(e.clipboardData.getData('text/plain')).replace(/\n/g,'<br>'))));queue();}}/>,document.body)}
  </>;
}
