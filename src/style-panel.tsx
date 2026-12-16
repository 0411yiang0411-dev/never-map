import {useLayoutEffect,useState} from 'react';
import {flushSync} from 'react-dom';
import {newElementWith,CaptureUpdateAction,FONT_FAMILY} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI as Editor} from '@excalidraw/excalidraw/types';
import {quickSelection} from './quick-actions.mjs';
import {ToolIcon} from './tool-layout';
import './style-panel.css';

// Only reuse the editor's commands. The UI stays in the same small sheet on
// touch and desktop. Font metrics, container layout and undo stay native.
function nativeSetting(api:Editor,group:string,index:number){
  const sheet=!!document.querySelector('.excalidraw--mobile');
  const menu=(openMenu:'shape'|null)=>api.updateScene({appState:{openMenu},captureUpdate:CaptureUpdateAction.NEVER});
  try{
    if(sheet)flushSync(()=>menu('shape'));
    const fields=document.querySelectorAll<HTMLElement>('.excalidraw .panelColumn fieldset');
    const field=Array.from(fields).find(f=>f.querySelector('legend')?.textContent?.trim()===group);
    const node=field?.querySelectorAll<HTMLElement>('input[type=radio],button')[index];
    if(node&&!node.matches(':disabled'))node.click();
    else api.setToast({message:'此选区暂不支持该设置'});
  }finally{if(sheet)menu(null);}
}
const swatches=['#1e1e1e','#e03131','#2f9e44','#1971c2','#6741d9'];
const fills=['transparent','#e6e3ff','#cff1e7','#ffedd0','#ffe1e8'];
export function StylePanel({api,close}:{api:Editor;close:()=>void}){
  const [tab,setTab]=useState('外观');
  const [,refresh]=useState(0);
  useLayoutEffect(()=>api.onChange(()=>refresh(i=>i+1)),[api]);
  const app=api.getAppState();
  const scene=api.getSceneElements();
  const {roots,locked}=quickSelection(scene,app);
  const selection=app.activeTool.type==='selection';
  if(selection&&(!roots.length||locked))return null;
  const types:string[]=selection?roots.map((e:{type:string})=>e.type):[app.activeTool.type];
  const el=selection?roots[0]:null;
  const label=selection?scene.find(e=>e.type==='text'&&(app.selectedElementIds[e.id]||e.containerId&&app.selectedElementIds[e.containerId])):undefined;
  const text=types.includes('text')||!!label;
  const font=label?.type==='text'?label:null;
  const arrow=roots.find((e:{type:string})=>e.type==='arrow');
  const endpoints=[['无',null],['箭头','arrow'],['三角','triangle'],['圆点','dot'],['短线','bar'],['菱形','diamond'],['空心圆','circle_outline'],['空心三角','triangle_outline'],['空心菱形','diamond_outline']] as const;
  const endpoint=(end:boolean)=>{
    const title=end?'终点':'起点';
    const current=arrow?(end?arrow.endArrowhead:arrow.startArrowhead):(end?app.currentItemEndArrowhead:app.currentItemStartArrowhead);
    return <label className="nm-property"><span>{title}</span><select aria-label={title} value={current??''} onChange={e=>{
      const value=endpoints.find(pair=>(pair[1]??'')===e.target.value)?.[1]??null;
      if(selection){
        const elements=api.getSceneElementsIncludingDeleted().map(el=>{
          if(el.type!=='arrow'||el.isDeleted||el.locked||!app.selectedElementIds[el.id])return el;
          return newElementWith(el,{startArrowhead:end?el.startArrowhead:value,endArrowhead:end?value:el.endArrowhead});
        });
        api.updateScene({elements,captureUpdate:CaptureUpdateAction.IMMEDIATELY});
      }else api.updateScene({appState:{currentItemStartArrowhead:end?app.currentItemStartArrowhead:value,currentItemEndArrowhead:end?value:app.currentItemEndArrowhead},captureUpdate:CaptureUpdateAction.NEVER});
    }}>{endpoints.map(([label,v])=><option key={label} value={v??''}>{label}</option>)}</select></label>;
  };
  const lines=types.some(t=>['arrow','rectangle','diamond','ellipse','line','freedraw'].includes(t));
  const canFill=types.some(t=>['rectangle','diamond','ellipse','line','freedraw'].includes(t));
  const geom=types.some(t=>['rectangle','diamond','ellipse','arrow','line'].includes(t));
  const tabs=['外观',...(lines?['线条']:[]),...(types.includes('arrow')?['端点']:[]),...(text?['文字']:[]),...(selection?['图层']:[])];
  const choose=(name:string,key:string,options:string[],selected:number)=> <div className="nm-property">
    <span>{name}</span><div>{options.map((label,i)=><button type="button" key={label} aria-label={name+label} aria-pressed={selected===i}
      onClick={()=>nativeSetting(api,key,i)}>{label}</button>)}</div></div>;
  function paint(key:'opacity'|'strokeColor'|'backgroundColor',value:string|number){
    if(!selection){
      const field=key==='opacity'?{currentItemOpacity:Number(value)}:key==='strokeColor'?{currentItemStrokeColor:String(value)}:{currentItemBackgroundColor:String(value)};
      const {currentItemOpacity,currentItemStrokeColor,currentItemBackgroundColor}=app;
      api.updateScene({appState:{currentItemOpacity,currentItemStrokeColor,currentItemBackgroundColor,...field},captureUpdate:CaptureUpdateAction.NEVER});
      return;
    }
    const ids=new Set(roots.map((e:{id:string})=>e.id));
    const elements=api.getSceneElementsIncludingDeleted().map(e=>{
      if(!ids.has(e.id)||e.locked||e.isDeleted||e.type==='image'&&key!=='opacity')return e;
      return newElementWith(e,{[key]:value});
    });
    api.updateScene({elements,captureUpdate:CaptureUpdateAction.IMMEDIATELY});
  }
  const colors=(label:string,fill=false)=>{
    const field=fill?'backgroundColor':'strokeColor';
    const color=el?.[field]??(fill?app.currentItemBackgroundColor:app.currentItemStrokeColor);
    return <div className="nm-property"><span>{label}</span><div className="nm-style-colors">
      {(fill?fills:swatches).map(v=><button key={v} aria-label={label+(v==='transparent'?'透明':v)} aria-pressed={v===color} onClick={()=>paint(field,v)}>
        <i style={{backgroundColor:v}} data-empty={v==='transparent'}/></button>)}
      <label className="nm-spectrum"><input type="color" aria-label={'自定义'+label} value={/^#[\da-f]{6}$/i.test(color)?color:'#ffffff'} onChange={e=>paint(field,e.target.value)}/></label>
    </div></div>;
  };
  const alpha=el?.opacity??app.currentItemOpacity;
  return <section className="nm-fly nm-properties" aria-label="样式设置">
    <div className="nm-property-head"><strong>{selection?'选区样式':'工具样式'}</strong><button type="button" onClick={close} aria-label="关闭样式"><ToolIcon name="close"/></button></div>
    {tabs.length>1&&<div className="nm-style-tabs">{tabs.map(t=><button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>}
    {tab==='外观'&&<>
      {types.some(t=>t!=='image')&&colors(text&&!lines?'文字颜色':'描边')}
      {canFill&&colors('背景',true)}
      <label className="nm-property"><span>不透明度 <output>{alpha}%</output></span>
        <input type="range" min="0" max="100" value={alpha} aria-label="不透明度" onChange={e=>paint('opacity',Number(e.target.value))}/></label>
    </>}
    {tab==='线条'&&<div className="nm-lines">
      {choose('粗细','描边宽度',['细','中','粗'],[1,2,4].indexOf(el?.strokeWidth??app.currentItemStrokeWidth))}
      {geom&&choose('边框','边框样式',['实线','虚线','点线'],['solid','dashed','dotted'].indexOf(el?.strokeStyle??app.currentItemStrokeStyle))}
      {geom&&choose('风格','线条风格',['平滑','手绘','草图'],el?.roughness??app.currentItemRoughness)}
      {types.some(t=>t==='rectangle'||t==='diamond'||t==='line')&&choose('边角','边角',['直角','圆角'],el?Number(!!el.roundness):Number(app.currentItemRoundness==='round'))}
      {canFill&&(el?.backgroundColor??app.currentItemBackgroundColor)!=='transparent'&&choose('填充','填充',['斜线','网格','纯色'],['hachure','cross-hatch','solid'].indexOf(el?.fillStyle??app.currentItemFillStyle))}
      {types.every(t=>t==='arrow')&&choose('箭头','Arrow type',['直线','曲线','折线'],el?el.elbowed?2:el.roundness?1:0:['sharp','round','elbow'].indexOf(app.currentItemArrowType))}
    </div>}
    {tab==='端点'&&<>{endpoint(false)}{endpoint(true)}</>}
    {tab==='文字'&&<>
      {choose('字体','字体',['手写','常规','等宽'],([FONT_FAMILY.Excalifont,FONT_FAMILY.Nunito,FONT_FAMILY['Comic Shanns']] as number[]).indexOf(font?.fontFamily??app.currentItemFontFamily))}
      {choose('大小','字体大小',['小','中','大','特大'],[16,20,28,36].indexOf(font?.fontSize??app.currentItemFontSize))}
      {choose('对齐','文本对齐',['靠左','居中','靠右'],['left','center','right'].indexOf(font?.textAlign??app.currentItemTextAlign))}
    </>}
    {tab==='图层'&&choose('排列顺序','图层',['置底','下移','上移','置顶'],-1)}
  </section>;
}
