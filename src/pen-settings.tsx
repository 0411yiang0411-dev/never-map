import {useLayoutEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {CaptureUpdateAction} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import {activePreset,penPresets,pressureGeometry} from './pen-pressure.mjs';
import './pen-settings.css';

type Settings={enabled:boolean;finger:boolean;width:number;sensitivity:number;minimum:number};
const inkColors=[
  {label:'墨色',value:'#1e1e1e'}, {label:'红色',value:'#e03131'},
  {label:'绿色',value:'#2f9e44'}, {label:'蓝色',value:'#1971c2'}
];
const sample=Array.from({length:33},(_,i)=>[i*2,Math.sin(i*Math.PI/16)*-5]);
const pressures=sample.map((_,i)=>.05+.92*Math.sin(i*Math.PI/32)**2);

export function PenSettings({api,settings,onChange}:{api:ExcalidrawImperativeAPI|null;settings:Settings;onChange:(value:Settings)=>void}){
  const [target,setTarget]=useState<Element|null>(null);
  const [page,setPage]=useState('笔触');
  const [mouse,setMouse]=useState(1);
  const [dark,setDark]=useState(false);
  const [color,setColor]=useState(inkColors[0].value),[opacity,setOpacity]=useState(100);
  useLayoutEffect(()=>{
    if(!api){setTarget(null);return;}
    let prevWidth=0,writing=false,theme='',stroke='',alpha=-1,panel:Element|null=null;
    const findPanel=()=>{
      const next=writing?document.getElementById('nm-dock-pen'):null;
      if(next!==panel){if(next)setPage('笔触');panel=next;setTarget(next);}
    };
    // The dock may appear after tool selection and is unmounted on dismissal.
    // No DOM observer is active while using another tool.
    const observer=new MutationObserver(()=>{
      if(!panel?.isConnected||panel.id!=='nm-dock-pen')findPanel();
    });
    const update=()=>{
      const app=api.getAppState(),next=app.activeTool.type==='freedraw';
      if(writing!==next){
        writing=next;
        observer.disconnect();
        if(writing){
          const root=document.querySelector('.nm-notebook')?.parentElement||document.body;
          observer.observe(root,{childList:true,subtree:true,attributeFilter:['id']});
        }
        findPanel();
      }
      if(!writing)return;
      if(prevWidth!==app.currentItemStrokeWidth){prevWidth=app.currentItemStrokeWidth;setMouse(prevWidth);}
      if(stroke!==app.currentItemStrokeColor){stroke=app.currentItemStrokeColor;setColor(stroke);}
      if(alpha!==app.currentItemOpacity){alpha=app.currentItemOpacity;setOpacity(alpha);}
      if(theme!==app.theme){theme=app.theme;setDark(theme==='dark');}
    };
    update();
    const unsubscribe=api.onChange(update);
    return()=>{unsubscribe();observer.disconnect();};
  },[api]);
  if(!api||!target)return null;
  const chooseColor=(value:string)=>{
    api.updateScene({appState:{currentItemStrokeColor:value},captureUpdate:CaptureUpdateAction.NEVER});
    setColor(value);
  };
  const change=(patch:Partial<Settings>)=>onChange({...settings,...patch});
  const preset=activePreset(settings),theme=dark?' dark':'';
  const controls=<section className={'nm-pen-settings'+theme} aria-label="触控笔压感设置" id="nm-pen-controls">
    <div className="nm-pen-heading">
      <strong>画笔设置</strong>
      <svg viewBox="-14 -18 92 36" className="nm-pen-ink" width="82" height="36" aria-hidden="true">
        <path fill={color} opacity={opacity/100} d={pressureGeometry(sample,pressures,settings).path}/>
      </svg>
    </div>
    <div className="nm-pen-tabs" role="group" aria-label="画笔设置分组">
      {['笔触','压感','输入'].map(t=><button type="button" key={t} aria-pressed={page===t} onClick={()=>setPage(t)}>{t}</button>)}
    </div>
    {page==='笔触'&&<>
    <div className="nm-pen-presets"  role="group" aria-label="笔型预设">
      {penPresets.map(item=><button key={item.label} type="button" aria-pressed={preset===item} onClick={()=>change(item.settings)}>{item.label}</button>)}
    </div>
    <div className="nm-pen-colors" role="group" aria-label="常用笔色">
      {inkColors.map(({label,value})=><button key={value} type="button" title={label} aria-label={label} aria-pressed={value===color.toLowerCase()} onClick={()=>chooseColor(value)}>
        <span className="nm-pen-ink" style={{backgroundColor:value}}/>
      </button>)}
      <label className="nm-spectrum"><input type="color" aria-label="自定义笔色" value={/^#[0-9a-f]{6}$/i.test(color)?color:'#1e1e1e'} onChange={e=>chooseColor(e.target.value)}/></label>
    </div>
    <label htmlFor="nm-pen-width">笔画粗细 <output>{settings.width} px</output></label>
    <input id="nm-pen-width" aria-label="笔画粗细" type="range" min="0.5" max="24" step="0.5" value={settings.width} onChange={e=>change({width:Number(e.target.value)})}/>
    <label htmlFor="nm-pen-alpha">不透明度 <output>{opacity}%</output></label>
    <input id="nm-pen-alpha" aria-label="笔迹不透明度" type="range" min="1" max="100" value={opacity}
      onChange={e=>api.updateScene({appState:{currentItemOpacity:Number(e.target.value)},captureUpdate:CaptureUpdateAction.NEVER})}/>
    </>}
    {page==='压感'&&<>
    <label className="nm-pen-toggle">启用压感<input type="checkbox" checked={settings.enabled} onChange={e=>change({enabled:e.target.checked})}/></label>
    {settings.enabled&&<>
      <label htmlFor="nm-pen-sensitivity">压感灵敏度 <output>{settings.sensitivity.toFixed(2)}</output></label>
      <input id="nm-pen-sensitivity" aria-label="压感灵敏度" type="range" min="0.25" max="3" step="0.05" value={settings.sensitivity} onChange={e=>change({sensitivity:Number(e.target.value)})}/>
      <label htmlFor="nm-pen-minimum">最细比例 <output>{Math.round(settings.minimum*100)}%</output></label>
      <input id="nm-pen-minimum" aria-label="最细比例" type="range" min="0.05" max="1" step="0.05" value={settings.minimum} onChange={e=>change({minimum:Number(e.target.value)})}/>
    </>}
    </>}
    {page==='输入'&&<>
    <label className="nm-pen-toggle">手指书写<input type="checkbox" checked={settings.finger} onChange={e=>change({finger:e.target.checked})}/></label>
    <small>{settings.finger?'单指写字，双指移动或缩放':'单指移动，双指缩放'}</small>
    <label htmlFor="nm-mouse-width">鼠标画笔粗细 <output>{mouse} px</output></label>
    <input id="nm-mouse-width" type="range" min="1" max="12" value={mouse}
      onChange={e=>api.updateScene({appState:{currentItemStrokeWidth:Number(e.target.value)},captureUpdate:CaptureUpdateAction.NEVER})}/>
    </>}
  </section>;
  return createPortal(controls,target);
}
