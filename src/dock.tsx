import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {CaptureUpdateAction} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import {ToolIcon,useToolLayout} from './tool-layout';
import {TOOLS} from './tool-layout-model.mjs';
import './dock.css';
import {useDockPosition} from './dock-position';
import {StylePanel} from './style-panel';
import {railLayout} from './rail-layout.mjs';
import {useDockPanels} from './dock-panels';

const icons:Record<string,string>={
  pins:'M9 3h6m-5 0v7l-4 4v2h12v-2l-4-4V3M12 16v5',
  todos:'M4 4h16v16H4zM8 12l3 3 5-6',
  book:'M4 3h14a2 2 0 0 1 2 2v16H5a2 2 0 0 1-2-2V4ZM8 3v18m4-13h5m-5 4h3',
  selection:'M4 3l16 9-7 1-3 7zM14 14l6 6',
  computer:'M3 4h18v12H3zM9 20h6m-3-4v4',
  drag:'M8 12V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6q0 7-7 7-4 0-6-3l-4-6a1.7 1.7 0 0 1 3-1l2 2z',
  menu:'M4 6h16M4 12h16M4 18h16', chevron:'m6 14 6-6 6 6',
  tools:'M4 4h6v6H4zm0 10h6v6H4zM14 4h6v6h-6zm0 13h6m-3-3v6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  fit:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M8 9h8v6H8z',
  focus:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M9 12h6',
  library:'M4 4h3v16H4zm6 0h3v16h-3zm5 2 3-1 4 14-3 1z',
  lock:'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  check:'m5 12 5 5L20 6',frame:'M6 3v18M18 3v18M3 6h18M3 18h18',
  embeddable:'M8 7l-5 5 5 5m8-10 5 5-5 5m-3-12-2 14',
  laser:'M5 20 16 9M14 4V2m6 8h2m-4-4 3-3M4 13c-4 6 2 11 8 5',
  mermaid:'M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4m-6 4v-4h12v4',
  finger:'M4 10a8 8 0 0 1 16 0M8 10a4 4 0 0 1 8 0v7M12 10v10M4 14v2M8 14v5m12-5v2',
  style:'M12 3a9 9 0 1 0 0 18c2 0 1-2 1-3a2 2 0 0 1 2-2h2c6 0 5-13-5-13ZM6 12h.5M10 8h.5m4.5 0h.5m2 4h.5'
};
function Glyph({id}:{id:string}){
  if(!icons[id])return <ToolIcon name={id==='pen'?'freedraw':id}/>;
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[id]}/></svg>;
}
const modes={
  computer:['电脑','选择、文字、表格和图形'],
  pen:['画笔','手写、橡皮和套索'],
  drag:['拖拽','移动画布、查找和定位']
};
type Mode=keyof typeof modes;
const standard=['selection','freedraw','eraser','text','rectangle','diamond','ellipse','line','arrow','frame','embeddable','laser'] as const;
function nativeTool(id:string):id is typeof standard[number]{return standard.some(name=>name===id);}
type Panel='mode'|'tools'|'pen'|'inspector'|null;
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
const groups=[
  ['笔记','text','table'],
  ['手写','freedraw','eraser','lasso'],
  ['图形','rectangle','diamond','ellipse','arrow','line'],
  ['素材','image','library','frame','embeddable'],
  ['演示','laser','mermaid'],
];
const labels:Record<string,string>={
  ...Object.fromEntries(TOOLS.map(t=>[t.id,t.label])),
  selection:'选择',library:'素材库',frame:'画框',laser:'激光笔',mermaid:'Mermaid',embeddable:'网页',
  fit:'查看全图',search:'查找画布内容',focus:'专注书写'
};
const title=(id:string)=>id==='fit'?'定位全部内容':id==='table'?'插入表格':id==='lasso'?'套索选择':labels[id];
const defaultTool={computer:'selection',pen:'freedraw',drag:'hand'} as const;
const noUndo=CaptureUpdateAction.NEVER;
type Props={
  api:Editor;book:string|null;hideBook:()=>void;connected:boolean;cloudOpen:boolean;state:string;name:string;locked:boolean;align:ReactNode;cloud:ReactNode;
  focus:boolean;touchEdit:boolean;onBoard:()=>void;onFit:()=>void;onSearch:()=>void;onTodos:()=>void;onPins:()=>void;onInsert:(kind:string)=>void;onTouch:()=>void;onFocus:()=>void;
};
export function Dock({api,book,hideBook,connected,cloudOpen,state,name,locked,align,cloud,focus,touchEdit,onBoard,onFit,onSearch,onTodos,onPins,onInsert,onTouch,onFocus}:Props){
  const [mode,setMode]=useState<Mode>('computer');
  const [panel,setPanel]=useState<Panel>(null);
  const [active,setActive]=useState('selection');
  const [fixed,setFixed]=useState(false);
  const [[width,height],resizeTo]=useState([innerWidth,innerHeight]);
  const [library,setLibrary]=useState(false);
  const fileAtPress=useRef(false);
  const [file,setFile]=useState(false);
  const [color,setColor]=useState('#1e1e1e');
  const root=useRef<HTMLDivElement>(null);
  const {handle,vertical}=useDockPosition(root,()=>{
    close();
    if(book)hideBook();
    if(library)api.toggleSidebar({name:'default',force:false});
    document.querySelector<HTMLDialogElement>('.nm-tool-dialog[open]')?.close();
  });
  const {layout,customize,dialog}=useToolLayout(mode==='pen'?'pen':'computer',activate);
  useDockPanels(root,panel,file,cloudOpen,!!dialog);
  const mobile=()=>!!document.querySelector('.excalidraw--mobile');
  const setMenu=(openMenu:'canvas'|'shape'|null)=>api.updateScene({appState:{openMenu},captureUpdate:noUndo});
  function close(){
    setPanel(null);
    if(api.getAppState().openMenu)setMenu(null);
  }
  function toggle(next:Panel){
    if(api.getAppState().openMenu)setMenu(null);
    setPanel(panel===next?null:next);
  }
  function inspect(){
    toggle('inspector');
  }
  function choose(next:Mode){
    close();
    setMode(next);
    api.setActiveTool({type:defaultTool[next]});
    focusCanvas();
  }
  function focusCanvas(){
    document.querySelector<HTMLElement>('.canvas .excalidraw')?.focus({preventScroll:true});
  }
  function activate(id:string){
    if(id===active&&hasStyle&&!panel){toggle(id==='freedraw'?'pen':'inspector');return;}
    close();
    if(id==='fit'){onFit();return;}
    if(id==='library'){
      const side=api.getAppState().openSidebar;
      api.toggleSidebar({name:'default',tab:'library',force:!(side?.name==='default'&&(side.tab??'library')==='library')});return;
    }
    if(id==='mermaid'){api.updateScene({appState:{openDialog:{name:'ttd',tab:'mermaid'}},captureUpdate:noUndo});return;}
    if(id==='table'||id==='lasso'){
      document.querySelector<HTMLButtonElement>('.nm-'+id+'-tool')?.click();
      if(id==='lasso')focusCanvas();
      return;
    }
    if(id==='image'){
      api.setActiveTool({type:'image',insertOnCanvasDirectly:mobile()||matchMedia('(pointer:coarse)').matches});return;
    }
    if(id===active&&hasStyle)return;
    if(nativeTool(id)){
      api.setActiveTool({type:id});
      focusCanvas();
    }
  }
  useLayoutEffect(()=>{
    // Listen for keyboard shortcuts and for Excalidraw's automatic return to selection.
    // Avoid a React state update for every point of an ink stroke.
    let prev='',prevColor='',prevMenu='',sidebar=false,prevLock:boolean|undefined;
    const changed=()=>{
      const a=api.getAppState(),tool=a.activeTool;
      if(sidebar!==!!a.openSidebar){sidebar=!!a.openSidebar;setLibrary(sidebar);}
      const id=tool.type==='custom'?tool.customType:tool.type;
      if(id!==prev){
        prev=id;setActive(id);setPanel(null);
        setMode(current=>id==='hand'?'drag':id==='freedraw'||id==='eraser'?'pen':
          (id==='selection'||id==='lasso')&&current==='pen'?'pen':'computer');
      }
      if(prevLock!==tool.locked){prevLock=tool.locked;setFixed(tool.locked);}
      if(prevColor!==a.currentItemStrokeColor){prevColor=a.currentItemStrokeColor;setColor(prevColor);}
      if(prevMenu!==(a.openMenu||'')){prevMenu=a.openMenu||'';setFile(prevMenu==='canvas');}
    };
    changed();return api.onChange(changed);
  },[api]);
  useEffect(()=>{
    const open=()=>inspect();
    window.addEventListener('nm-close-tools',close);
    const dismiss=()=>{if(panel==='inspector')setPanel(null);};
    window.addEventListener('nm-dismiss-properties',dismiss);
    const more=()=>{close();customize();};
    window.addEventListener('nm-dock-inspector',open);
    window.addEventListener('nm-customize-tools',more);
    return()=>{window.removeEventListener('nm-close-tools',close);window.removeEventListener('nm-dismiss-properties',dismiss);window.removeEventListener('nm-dock-inspector',open);window.removeEventListener('nm-customize-tools',more);};
  },[api,panel,customize]);
  useEffect(()=>{
    if(!panel&&!file)return;
    const outside=(e:PointerEvent)=>{
      if(!(e.target instanceof Element)||root.current?.contains(e.target))return;
      if(panel==='inspector'&&e.target.closest('.nm-quick [data-command=params],.nm-quick [data-command=style]'))return;
      if(e.target.closest('.excalidraw .dropdown-menu,.excalidraw .popover,.excalidraw .color-picker-popover,.excalidraw .Dialog'))return;
      close();
    };
    const esc=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!document.querySelector('dialog[open],.color-picker-popover')){
        e.stopImmediatePropagation();e.preventDefault();close();focusCanvas();
      }
    };
    window.addEventListener('pointerdown',outside,true);
    window.addEventListener('keydown',esc,true);
    return()=>{window.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',esc,true);};
  },[api,panel,file]);
  useLayoutEffect(()=>{
    const resize=()=>resizeTo([innerWidth,innerHeight]);
    window.addEventListener('resize',resize);
    return()=>window.removeEventListener('resize',resize);
  },[]);
  useEffect(()=>{
    if(panel!=='inspector')return;
    const selection=Object.keys(api.getAppState().selectedElementIds).sort().join();
    return api.onChange((_,app)=>{
      if(app.editingTextElement||app.selectionElement||Object.keys(app.selectedElementIds).sort().join()!==selection)setPanel(null);
    });
  },[api,panel]);
  const ids=focus?['freedraw','eraser']:mode==='drag'?['fit']:['selection',...layout.order.filter(id=>!layout.hidden.includes(id))];
  if(!focus&&!ids.includes(active)&&labels[active]&&mode!=='drag')ids.splice(1,0,active);
  const hasStyle=['rectangle','diamond','ellipse','arrow','line','text','freedraw'].includes(active);
  const {visible,hit,columns,rows}=railLayout(height,ids,active,hasStyle,focus,vertical,width,connected);

  const toolButton=(id:string,inPanel=false)=>
    <button key={id} type="button" data-dock-tool={inPanel?undefined:id} data-catalog={inPanel?id:undefined}
      title={title(id)} aria-label={title(id)} aria-pressed={id===active||undefined}
      onClick={()=>activate(id)}><Glyph id={id}/>{inPanel&&<span>{labels[id]}</span>}</button>;
  const focusButton=<button type="button" aria-label="专注书写" title={focus?'退出专注':'专注书写'} aria-pressed={focus}
    onClick={()=>{if(!focus)choose('pen');else close();onFocus();}}><Glyph id="focus"/></button>;
  return <>
    <div ref={root} className="nm-notebook" data-columns={columns} data-rows={rows} data-book={book??''}
      style={{'--hit':hit+'px'} as React.CSSProperties} data-state={state} data-mode={mode} data-focus={focus}
      data-file={file} data-panel={panel||''} data-tool={active} data-expanded={!!panel||file||!!book||!!dialog||library||cloudOpen} role="group" aria-label="画布工具栏">
      <div className="nm-strip" onClickCapture={e=>{
        const target=e.target as Element;
        if(book&&!target.closest('.nm-open,.nm-find,.nm-todos,.nm-pins'))hideBook();
        if(dialog||library){
          if(dialog)document.querySelector<HTMLDialogElement>('.nm-tool-dialog[open]')?.close();
          if(library)api.toggleSidebar({name:'default',force:false});
          if(target.closest('.nm-all')){e.preventDefault();e.stopPropagation();}
        }
      }}>
        {handle}
        {!focus&&<>
          <button disabled={locked} className="nm-open" aria-expanded={book==='画布'} title={name+' · 画布、查找和待办'} aria-label="画布与笔记" onClick={()=>{close();onBoard();}}><Glyph id="book"/><b>{name}</b></button>
          <button className="nm-find" aria-expanded={book==='查找'} title="查找 (Ctrl / ⌘ K)" aria-label="查找" onClick={()=>{close();onSearch();}}><Glyph id="search"/></button>
          <button className="nm-todos" aria-expanded={book==='待办'} title="待办" aria-label="待办" onClick={()=>{close();onTodos();}}><Glyph id="todos"/></button>
          <button className="nm-pins" aria-expanded={book==='图钉'} disabled={locked} title="图钉 · 添加、查找和定位" aria-label="图钉" onClick={()=>{close();onPins();}}><Glyph id="pins"/></button>
          <i/>
          <button className="nm-mode-switch" aria-haspopup="true" aria-expanded={panel==='mode'} aria-label={'切换模式，当前为'+modes[mode][0]} title={modes[mode][0]+' · 切换模式'} onClick={()=>toggle('mode')}>
            <Glyph id={mode}/><b>{modes[mode][0]}</b><Glyph id="chevron"/>
          </button>
        </>}
        <div className="nm-shortcuts" role="group" aria-label="常用工具">{visible.map((id:string)=>toolButton(id))}</div>
        {hasStyle&&<button className="nm-ink" aria-label={active==='freedraw'?'手写笔设置':'工具样式'} title={active==='freedraw'?'手写笔设置':'工具样式'} aria-expanded={panel==='pen'||panel==='inspector'}
          onClick={()=>active==='freedraw'?toggle('pen'):inspect()}><span style={{backgroundColor:color}}/><Glyph id="chevron"/></button>}
        {focus&&focusButton}
        {!focus&&<>
          <button title="全部工具" className="nm-all" aria-label="全部工具" aria-expanded={panel==='tools'||!!dialog||library} onClick={()=>toggle('tools')}><Glyph id="tools"/></button>
          <i/>
          <div className="nm-cloud-tools" onClickCapture={()=>close()}>{cloud}</div>
          <button className="nm-file-button" title="文件与设置" aria-label="文件与设置" aria-expanded={file} onPointerDown={()=>{fileAtPress.current=file;}} onClick={e=>{
            const wasOpen=e.detail?fileAtPress.current:file;
            fileAtPress.current=false;setPanel(null);setMenu(wasOpen?null:'canvas');
          }}><Glyph id="menu"/></button>
        </>}
      </div>
      {panel==='mode'&&<div className="nm-fly nm-mode-picker" role="group" aria-label="操作模式">
        {(Object.keys(modes) as Mode[]).map(m=><button key={m} data-mode-choice={m} aria-pressed={mode===m} onClick={()=>choose(m)}>
          <Glyph id={m}/><span><strong>{modes[m][0]}</strong><small>{modes[m][1]}</small></span>{mode===m&&<Glyph id="check"/>}
        </button>)}
        <div className="nm-touch"><button aria-label="手指编辑" aria-pressed={touchEdit} onClick={onTouch}><Glyph id="finger"/>手指编辑<span>{touchEdit?'开':'关'}</span></button></div>
      </div>}
      <div hidden={panel!=='tools'} className="nm-fly nm-catalog" role="group" aria-label="工具分类">
        <div className="nm-catalog-head"><strong>全部工具</strong>{mode!=='drag'&&<button className="nm-tool-customize" aria-label="自定义工具栏" onClick={()=>{close();customize();}}><Glyph id="customize"/>自定义{modes[mode][0]}工具栏</button>}</div>
        <div className="nm-insert-section" role="group" aria-label="快捷插入">
          <small>快捷插入</small>
          <div className="nm-insert-row">
            {templates.map(([type,label,desc])=>
              <button type="button" key={type} data-insert-kind={type} aria-label={label} title={desc} disabled={locked}
                onClick={()=>{close();onInsert(type);}}>
                {type==='task'?<Glyph id="todos"/>:<Preview type={type}/>}<span>{label}</span>
              </button>)}
          </div>
        </div>
        {groups.map(([group,...entries])=><div key={group} className="nm-family"><small>{group}</small><div>{entries.map(id=>toolButton(id,true))}</div></div>)}
        <div className="nm-settings">
          {align}<button aria-label="连续绘制" title="连续绘制 (Q)" aria-pressed={fixed} onClick={()=>document.querySelector<HTMLInputElement>('.excalidraw [data-testid="toolbar-lock"]')?.click()}><Glyph id="lock"/></button>
          {focusButton}
          {mode!=='drag'&&toolButton('fit',true)}
        </div>
      </div>
      {panel==='inspector'&&<StylePanel api={api} close={close}/>}
      {panel==='pen'&&active==='freedraw'&&<div className="nm-fly" id="nm-dock-pen"/>}
    </div>
    {dialog}
  </>;
}
