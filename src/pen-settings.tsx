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
  const [dark,setDark]=useState(false);
  const [color,setColor]=useState(inkColors[0].value),[opacity,setOpacity]=useState(100);
  useLayoutEffect(()=>{
    if(!api){setTarget(null);return;}
    let writing=false,theme='',stroke='',alpha=-1,panel:Element|null=null;
    const findPanel=()=>{
      const next=writing?document.getElementById('nm-dock-pen'):null;
      if(next!==panel){panel=next;setTarget(next);}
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
      <strong>触控笔与手指</strong>
      <svg viewBox="-14 -18 92 36" className="nm-pen-ink" width="82" height="36" aria-hidden="true">
        <path fill={color} opacity={opacity/100} d={pressureGeometry(sample,pressures,settings).path}/>
      </svg>
    </div>
    <div className="nm-pen-presets" role="group" aria-label="笔型预设">
      {penPresets.map(item=><button key={item.label} type="button" aria-pressed={preset===item} onClick={()=>change(item.settings)}>{item.label}</button>)}
    </div>
    <div className="nm-pen-colors" role="group" aria-label="常用笔色">
      {inkColors.map(({label,value})=><button key={value} type="button" title={label} aria-label={label} aria-pressed={value===color.toLowerCase()} onClick={()=>chooseColor(value)}>
        <span className="nm-pen-ink" style={{backgroundColor:value}}/>
      </button>)}
    </div>
    <label htmlFor="nm-pen-width">笔画粗细 <output>{settings.width} px</output></label>
    <input id="nm-pen-width" aria-label="笔画粗细" type="range" min="0.5" max="24" step="0.5" value={settings.width} onChange={e=>change({width:Number(e.target.value)})}/>
    <label className="nm-pen-toggle">手指书写<input type="checkbox" checked={settings.finger} onChange={e=>change({finger:e.target.checked})}/></label>
    <small>{settings.finger?'单指写字，双指移动或缩放':'单指移动，双指缩放'}</small>
    <label className="nm-pen-toggle">启用压感<input type="checkbox" checked={settings.enabled} onChange={e=>change({enabled:e.target.checked})}/></label>
    {settings.enabled&&<>
      <label htmlFor="nm-pen-sensitivity">压感灵敏度 <output>{settings.sensitivity.toFixed(2)}</output></label>
      <input id="nm-pen-sensitivity" aria-label="压感灵敏度" type="range" min="0.25" max="3" step="0.05" value={settings.sensitivity} onChange={e=>change({sensitivity:Number(e.target.value)})}/>
      <label htmlFor="nm-pen-minimum">最细比例 <output>{Math.round(settings.minimum*100)}%</output></label>
      <input id="nm-pen-minimum" aria-label="最细比例" type="range" min="0.05" max="1" step="0.05" value={settings.minimum} onChange={e=>change({minimum:Number(e.target.value)})}/>
    </>}
    <button className="nm-pen-more" type="button" onClick={()=>window.dispatchEvent(new Event('nm-dock-inspector'))}>
      更多颜色与鼠标设置
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6"/></svg>
    </button>
  </section>;
  return createPortal(controls,target);
}
