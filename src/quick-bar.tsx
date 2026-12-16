import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {CaptureUpdateAction,getCommonBounds,newElementWith} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import {quickSelection,runQuickAction} from './quick-actions.mjs';
import {primaryActions,placeQuickBar} from './quick-layout.mjs';
import './quick-bar.css';

const commands:Record<string,[string,string]>={
  edit:['编辑','M14 5l5 5M4 21l5-1L21 8a2 2 0 0 0 0-3l-2-2a2 2 0 0 0-3 0L5 15Z'],
  style:['样式','M12 3a9 9 0 1 0 0 18c1.7 0 2-1.5 1-2.7s-.5-3 1.4-3H17a5 5 0 0 0 5-5C22 6 17 3 12 3Zm-5 9h.5M10 8h.5m4.5 0h.5m2 3h.5'],
  duplicate:['复制','M9 9h11v12H9zM15 6V3H3v12h3'],
  delete:['删除','M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7'],
  more:['更多','M4 12h1m6 0h1m6 0h1'],
  return:['返回','m14 5-7 7 7 7'],
  front:['置顶','M4 4h16M5 14l7-7 7 7M12 7v14'],
  back:['置底','M4 20h16M5 10l7 7 7-7M12 3v14'],
  lock:['锁定','M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3'],
  unlock:['解锁','M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0M12 14v3'],
  group:['组合','M3 3h11v11H3zM10 14v7h11V10h-7'],
  ungroup:['拆组','M2 2h8v8H2zM14 14h8v8h-8zM14 3h7v7M3 14v7h7'],
  branch:['分支','M4 12h6q2 0 2-2V6h8m-8 4v8h8'],
  align:['对齐','M3 3v18M7 6h14v4H7zM7 14h9v4H7z'],
  left:['左对齐','M3 3v18M7 6h14v4H7zM7 14h9v4H7z'],
  center:['水平居中','M12 2v4m0 4v4m0 4v4M3 6h18v4H3zM7 14h10v4H7z'],
  right:['右对齐','M21 3v18M3 6h14v4H3zM8 14h9v4H8z'],
  top:['顶部对齐','M3 3h18M6 7h4v14H6zM14 7h4v9h-4z'],
  middle:['垂直居中','M2 12h4m4 0h4m4 0h4M6 3h4v18H6zM14 7h4v10h-4z'],
  bottom:['底端对齐','M3 21h18M6 3h4v14H6zM14 8h4v9h-4z'],
  params:['详细','M3 7h5m6 0h7M3 17h10m6 0h2M8 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0m5 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0'],
  extra:['其他','M5 5h4v4H5zM15 5h4v4h-4zM5 15h4v4H5zM15 15h4v4h-4z']
};
const ink=[['黑','#1e1e1e'],['红','#e03131'],['绿','#2f9e44'],['蓝','#1971c2'],['紫','#6741d9']];
const fill=[['无','transparent'],['淡紫','#e6e3ff'],['薄荷','#cff1e7'],['杏黄','#ffedd0'],['粉色','#ffe1e8']];
const alignment=['left','center','right','top','middle','bottom'];
const desktopPanel='.excalidraw .selected-shape-actions .panelColumn';
const never=CaptureUpdateAction.NEVER;
type Selection={id:string;buttons:string[];count:number;branch:boolean;mobile:boolean;fill:boolean;photo:boolean};
type Menu='main'|'more'|'align'|'palette';
const mobile=()=>!!document.querySelector('.excalidraw .App-bottom-bar .App-toolbar-content');
export function QuickBar({api}:{api:Editor}){
  const [state,setState]=useState<Selection|null>(null);
  const [menu,setMenu]=useState<Menu>('main');
  const [background,setBackground]=useState(false);
  const [details,setDetails]=useState(false);
  const holder=useRef<HTMLDivElement>(null);
  const previous=useRef('');
  const savedContext=useRef<ReturnType<Editor['getAppState']>['contextMenu']>(null);
  const [extras,setExtras]=useState(false);
  const showingExtras=useRef(false);
  const alignPending=useRef(false);
  const anchor=useRef<number[]>([]);
  const neighbours=useRef<number[][]>([]);
  const position=()=>{
    const bar=holder.current;
    if(!bar||anchor.current.length!==4)return;
    const a=api.getAppState();
    const room={left:a.offsetLeft+8,right:a.offsetLeft+a.width-8,top:a.offsetTop+8,bottom:a.offsetTop+a.height-8};
    const rect=(selector:string)=>document.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
    const top=rect('.excalidraw .App-toolbar.Island');
    if(top?.width)room.top=Math.max(room.top,top.bottom+7);
    const dock=document.querySelector<HTMLElement>('.nm-notebook');
    const obstacles=neighbours.current.slice();
    if(dock){
      const b=dock.getBoundingClientRect(),side=dock.dataset.dockSide;
      if(side==='left')room.left=Math.max(room.left,b.right+6);
      else if(side==='right')room.right=Math.min(room.right,b.left-6);
      else if(side==='floating')obstacles.push([b.left-6,b.top-6,b.right+6,b.bottom+6]);
      else if(b.width)room.bottom=Math.min(room.bottom,b.top-7);
    }
    for(const sel of ['.excalidraw .App-toolbar-content','.nm-sync-status[data-alert=true]']){
      const r=rect(sel);
      if(r?.width&&r.top>room.top)room.bottom=Math.min(room.bottom,r.top-7);
    }
    const inspector=rect('.excalidraw .selected-shape-actions .App-menu__left');
    if(inspector?.width)room.left=Math.max(room.left,inspector.right+8);
    const maxWidth=Math.max(40,room.right-room.left)+'px';
    if(bar.style.maxWidth!==maxWidth)bar.style.maxWidth=maxWidth;
    const pos=placeQuickBar(anchor.current,room,bar.offsetWidth,bar.offsetHeight,obstacles);
    bar.hidden=false;
    if(!pos){bar.style.visibility='hidden';return;}
    bar.style.visibility='visible';
    bar.style.transform='translate3d('+pos.x+'px,'+pos.y+'px,0)';
    bar.dataset.side=pos.side;
  };
  useEffect(()=>{
    let frame=0,dead=false;
    // In finger-pan mode the canvas does not see pointerdown. Forward only a
    // stationary single-touch tap to the library's selection hit-test, never a
    // drag, pen, pinch, inline edit, or a click on the surrounding UI.
    let tap:{id:number;x:number;y:number;target:HTMLCanvasElement}|null=null;
    const cancel=()=>{tap=null;};
    function down(e:PointerEvent){
      tap=e.pointerType==='touch'&&e.isPrimary&&document.documentElement.dataset.nmTouch!=='edit'&&
        e.target instanceof HTMLCanvasElement&&e.target.closest('.excalidraw')&&api.getAppState().activeTool.type==='selection'
        ?{id:e.pointerId,x:e.clientX,y:e.clientY,target:e.target}:null;
    }
    function move(e:PointerEvent){
      if(tap&&(tap.id!==e.pointerId||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6))cancel();
    }
    function tapEnd(e:PointerEvent){
      move(e);if(!tap)return;
      const source=tap.target;cancel();
      const a=api.getAppState();
      if(!source.isConnected||a.activeTool.type!=='selection'||a.editingTextElement||a.editingLinearElement||
        a.openDialog||a.viewModeEnabled||a.openMenu||a.contextMenu||
        document.querySelector('.excalidraw-wysiwyg,.nm-table-inline,.inline-rich-editor,.nm-cloud-panel,dialog[open]'))return;
      flushSync(()=>{source.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,
        view:window,clientX:e.clientX,clientY:e.clientY,button:2}));});
      const native=api.getAppState().contextMenu;
      if(!native)return;
      const hit=native.items.some((item:any)=>item.name==='duplicateSelection');
      if(hit){savedContext.current=native;setDetails(false);setMenu('main');}
      if(hit)api.updateScene({appState:{contextMenu:null},captureUpdate:never});
      else api.updateScene({appState:{contextMenu:null,selectedGroupIds:{},selectedElementIds:{},selectedLinearElement:null},captureUpdate:never});
    }
    window.addEventListener('pointerdown',down,true);window.addEventListener('pointermove',move,true);
    window.addEventListener('pointerup',tapEnd,true);window.addEventListener('pointercancel',cancel,true);
    function refresh(){
      frame=0;
      if(dead)return;
      const app=api.getAppState();
      const menu=app.contextMenu;
      if(!menu)showingExtras.current=false;
      // Allow native hit testing (including rotated, locked and grouped shapes).
      // Save uncommon commands, then replace the tall popover with our single row.
      const elementMenu=menu?.items.some((item:any)=>item.name==='duplicateSelection');
      if(menu&&elementMenu&&!showingExtras.current){
        savedContext.current=menu;
        api.updateScene({appState:{contextMenu:null},captureUpdate:never});
        setExtras(true);setMenu('main');setDetails(false);
        if(app.activeTool.type!=='selection')api.setActiveTool({type:'selection'});
      }
      const suppressed=app.activeTool.type!=='selection'||app.viewModeEnabled||app.openDialog||
        app.editingTextElement||app.editingLinearElement||app.croppingElementId||app.selectedElementsAreBeingDragged||
        app.resizingElement||app.isRotating||app.multiElement||app.newElement||app.selectionElement;
      if(suppressed||!Object.keys(app.selectedElementIds).length){
        if(previous.current){
          previous.current='';setState(null);setMenu('main');setDetails(false);setExtras(false);savedContext.current=null;
        }
        return;
      }
      const scene=api.getSceneElements();
      const {roots,locked}=quickSelection(scene,app);
      if(!roots.length){setState(null);previous.current='';return;}
      const grouped=Object.values(app.selectedGroupIds||{}).some(Boolean);
      const compact=mobile();
      const id=roots.map((e:{id:string})=>e.id).join(',')+':'+locked+':'+grouped+':'+compact;
      const bounds=getCommonBounds(roots,new Map(scene.map(e=>[e.id,e])));
      anchor.current=bounds.map((v,i)=>(v+(i%2?app.scrollY:app.scrollX))*app.zoom.value+(i%2?app.offsetTop:app.offsetLeft));
      // Keep the row clear of nearby labels, especially the top child of a
      // small mind map. Limit work in large handwritten scenes.
      const [x1,y1,x2,y2]=anchor.current;
      neighbours.current=[];
      if(scene.length<=1200){
        for(const el of scene){
          if(el.type!=='text'||app.selectedElementIds[el.id]||el.containerId&&app.selectedElementIds[el.containerId])continue;
          const x=(el.x+app.scrollX)*app.zoom.value+app.offsetLeft;
          const y=(el.y+app.scrollY)*app.zoom.value+app.offsetTop;
          if(y<y1-180||y>y2+155||x>x2+400)continue;
          neighbours.current.push([x-14,y-19,x+el.width*app.zoom.value+14,y+el.height*app.zoom.value+19]);
        }
      }
      if(id!==previous.current){
        previous.current=id;
        setMenu('main');setDetails(false);
        if(!elementMenu){savedContext.current=null;setExtras(false);}
        const canFill=roots.every((e:{type:string})=>['rectangle','ellipse','diamond'].includes(e.type));
        const photo=roots.some((e:{type:string})=>e.type==='image');
        setState({id,fill:canFill,photo,buttons:primaryActions(roots,locked,grouped),count:roots.length,mobile:compact,
          branch:roots.length===1&&roots[0].type==='rectangle'&&!roots[0].angle&&!roots[0].customData?.mapNode});
      }else position();
    }
    const request=()=>{if(!frame)frame=requestAnimationFrame(refresh);};
    const remove=api.onChange((_elements,app)=>{
      if(previous.current||app.contextMenu||app.activeTool.type==='selection'&&Object.keys(app.selectedElementIds).length)request();
    });
    const escape=(event:KeyboardEvent)=>{
      if(event.key!=='Escape'||!holder.current||!holder.current.getClientRects().length)return;
      if(holder.current.dataset.menu!=='main'||document.documentElement.dataset.nmQuick==='details'){
        event.preventDefault();event.stopImmediatePropagation();
        setDetails(false);setMenu('main');
        document.querySelector<HTMLElement>('.canvas .excalidraw')?.focus({preventScroll:true});
      }
    };
    window.addEventListener('resize',request);
    window.addEventListener('nm-dock-positioned',request);
    window.addEventListener('keydown',escape,true);
    refresh();
    return()=>{
      window.removeEventListener('pointerdown',down,true);window.removeEventListener('pointermove',move,true);
      window.removeEventListener('pointerup',tapEnd,true);window.removeEventListener('pointercancel',cancel,true);
      dead=true;cancelAnimationFrame(frame);remove();window.removeEventListener('nm-dock-positioned',request);window.removeEventListener('resize',request);window.removeEventListener('keydown',escape,true);};
  },[api]);
  useLayoutEffect(()=>{
    const root=document.documentElement;
    if(state){
      root.dataset.nmQuick=details?'details':'bar';position();
      const resize=new ResizeObserver(position);
      if(holder.current)resize.observe(holder.current);
      return()=>{delete root.dataset.nmQuick;resize.disconnect();};
    }
  },[state,menu,details,extras]);
  if(!state)return null;
  function align(key:string){
    // Reuse the editor's own group-aware alignment and undo action. On small
    // screens its controls only mount inside the mobile style sheet.
    const sheet=mobile()&&api.getAppState().openMenu!=='shape';
    if(alignPending.current)return;
    alignPending.current=true;
    try{
      if(sheet)flushSync(()=>api.updateScene({appState:{openMenu:'shape'},captureUpdate:never}));
      const title=commands[key][0];
      const node=document.querySelector<HTMLButtonElement>(desktopPanel+' button[aria-label="'+title+'"],.App-mobile-menu .panelColumn button[aria-label="'+title+'"]');
      if(!node||node.disabled)api.setToast({message:'请选择两个可独立移动的元素'});
      else node.click();
    }finally{
      if(sheet)api.updateScene({appState:{openMenu:null},captureUpdate:never});
      alignPending.current=false;
      setMenu('main');
    }
  }
  function paint(color:string){
    if(!state)return;
    const app=api.getAppState();
    const {roots,locked}=quickSelection(api.getSceneElements(),app);
    if(locked||!roots.length)return;
    const ids=new Set(roots.map((el:{id:string})=>el.id));
    const field=background?'backgroundColor':'strokeColor';
    const elements=api.getSceneElementsIncludingDeleted().map(el=>{
      if(el.isDeleted||!ids.has(el.id)||el.type==='image'||el.locked)return el;
      return newElementWith(el,{[field]:color});
    });
    api.updateScene({elements,captureUpdate:CaptureUpdateAction.IMMEDIATELY});
    setMenu('main');
  }
  function activate(key:string){
    if(key==='return'){setMenu('main');return;}
    if(key==='more'||key==='align'){setDetails(false);setMenu(key);return;}
    if(key==='style'&&!state?.photo&&!details){
      setBackground(!!state?.fill);setMenu('palette');return;
    }
    if(key==='style'||key==='params'){
      setMenu('main');
      if(mobile())api.updateScene({appState:{openMenu:'shape'},captureUpdate:never});
      else setDetails(d=>!d);
      return;
    }
    if(alignment.includes(key)){align(key);return;}
    setMenu('main');setDetails(false);
    if(key==='branch'){window.dispatchEvent(new Event('nm-branch'));return;}
    if(key==='extra'&&savedContext.current){
      showingExtras.current=true;
      api.updateScene({appState:{contextMenu:savedContext.current},captureUpdate:never});
      return;
    }
    runQuickAction(api,key);
  }
  const items=menu==='main'?state.buttons:menu==='palette'?['return','colors','params']:menu==='align'?['return',...alignment]:
    ['return','front','back','lock',...state.count>1?['delete']:[],...state.branch?['branch']:[],...extras?['extra']:[]];
  return <div ref={holder} role="group" aria-label="元素快捷编辑" className="nm-quick" data-menu={menu} data-mobile={state.mobile}>
    {items.map(key=>{
      if(key==='colors')return <div className="nm-swatches" key={key}>
        {state.fill?<button type="button" className="nm-color-mode" aria-label="切换底色和描边" title="切换底色和描边" onClick={()=>setBackground(v=>!v)}>{background?'底色':'描边'} ⇄</button>:<small>颜色</small>}
        {(background?fill:ink).map(([label,color])=>
          <button type="button" className="nm-swatch" key={color} title={label} aria-label={(background?'底色':'颜色')+label} onClick={()=>paint(color)}>
            <span style={{backgroundColor:color}} data-empty={color==='transparent'}/>
          </button>)}
      </div>;
      const [name,path]=commands[key];
      return <button key={key} type="button" data-command={key} aria-label={name} title={key==='duplicate'?'在画布上复制一份':name}
        aria-pressed={key==='style'?details:undefined}
        onMouseDown={e=>e.preventDefault()} onClick={()=>activate(key)}>
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={key==='more'?3:1.7} strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
        {key!=='return'&&<span>{name}</span>}
      </button>;
    })}
  </div>;
}
