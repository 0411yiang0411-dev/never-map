// Older alignment snaps sometimes moved only the node. Recover the position
// of its bound caption without changing its content, font, or alignment flags.
export function repairMapCaptions(elements){
  const nodes=new Map();
  for(const e of elements){
    if(e.type==='rectangle'&&e.customData?.mapNode&&!e.isDeleted)nodes.set(e.id,e);
  }
  if(!nodes.size)return elements;
  let result;
  for(let i=0;i<elements.length;i++){
    const e=elements[i];
    if(e.type!=='text'||!e.containerId||e.isDeleted||e.customData?.nmLinkLabel)continue;
    const box=nodes.get(e.containerId);
    if(!box||!box.boundElements?.some(r=>r.id===e.id&&r.type==='text'))continue;
    const x=e.textAlign==='center'?box.x+(box.width-e.width)/2:e.x;
    const y=e.verticalAlign==='middle'?box.y+(box.height-e.height)/2:e.y;
    if(!Number.isFinite(x+y)||Math.abs(x-e.x)<.01&&Math.abs(y-e.y)<.01)continue;
    result??=elements.slice();
    result[i]={...e,x,y};
  }
  return result||elements;
}
