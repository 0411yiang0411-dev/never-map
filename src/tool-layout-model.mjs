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

// Reject foreign IDs and duplicates. New tools appear when the app is updated,
// without replacing the user's existing order or making fixed controls optional.
export function toolLayout(value){
  const order=Array.from(new Set([...known(value?.order),...ids]));
  return {order,hidden:order.filter(id=>known(value?.hidden).includes(id))};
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
