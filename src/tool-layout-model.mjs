export const TOOL_STORAGE='never-map-tool-layout-v1';
export const TOOLS=[
  {id:'freedraw',label:'画笔',group:'手写',key:'P'},
  {id:'eraser',label:'橡皮',group:'手写',key:'E'},
  {id:'text',label:'文字',group:'笔记',key:'T'},
  {id:'lasso',label:'套索',group:'笔记'},
  {id:'table',label:'表格',group:'笔记'},
  {id:'rectangle',label:'矩形',group:'图形',key:'R'},
  {id:'diamond',label:'菱形',group:'图形',key:'D'},
  {id:'ellipse',label:'椭圆',group:'图形',key:'O'},
  {id:'arrow',label:'箭头',group:'连接',key:'A'},
  {id:'line',label:'线条',group:'连接',key:'L'},
  {id:'image',label:'图片',group:'素材',key:'9'}
];
const ids=TOOLS.map(tool=>tool.id);
const known=value=>Array.isArray(value)?value.filter(id=>ids.includes(id)):[];

const presets={
  pen:['freedraw','eraser','lasso'],
  computer:['text','table','rectangle','arrow']
};
export const layoutKey=mode=>'never-map-tool-layout-v2-'+mode;
export function defaultTools(mode){
  const visible=presets[mode]||presets.computer;
  const hidden=ids.filter(id=>!visible.includes(id));
  return {order:[...visible,...hidden],hidden};
}
// The full catalog remains accessible in both modes. Only the shortcuts change.
export function toolLayout(value){
  const order=Array.from(new Set([...known(value?.order),...ids]));
  const hidden=new Set(known(value?.hidden));
  return {order,hidden:order.filter(id=>hidden.has(id))};
}

function parse(value){
  try{
    const parsed=JSON.parse(value);
    return known(parsed?.order).length&&Array.isArray(parsed.hidden)?toolLayout(parsed):null;
  }catch{return null;}
}
export function readModeLayout(storage,mode){
  try{
    const existing=parse(storage.getItem(layoutKey(mode)));
    if(existing)return existing;
    const legacy=parse(storage.getItem(TOOL_STORAGE));
    // A v1 reset saved the entire default order. Only user customizations
    // should override the compact presets when migrating a browser.
    if(legacy&&(legacy.hidden.length||legacy.order.some((id,i)=>id!==ids[i]))){
      // Keep the old order and manual exclusions, but do not migrate the
      // entire flat toolbar into both modes. The original v1 key is preserved.
      const defaults=defaultTools(mode);
      return toolLayout({order:legacy.order,hidden:[...defaults.hidden,...legacy.hidden]});
    }
  }catch{/* Storage can be disabled on embedded webviews. */}
  return defaultTools(mode);
}
export function moveTool(layout,id,offset){
  const from=layout.order.indexOf(id),to=from+offset;
  if(from<0||!Number.isInteger(to)||to<0||to>=layout.order.length||from===to)return layout;
  const order=layout.order.slice();
  order.splice(from,1);
  order.splice(to,0,id);
  return toolLayout({...layout,order});
}
export function toggleTool(layout,id){
  if(!ids.includes(id))return layout;
  const hidden=layout.hidden.includes(id)?layout.hidden.filter(item=>item!==id):[...layout.hidden,id];
  return toolLayout({...layout,hidden});
}
