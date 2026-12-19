// Also injected into the native drag step. Never move a free text element,
// an arrow label, or a manually aligned axis to the center of a box.
export function captionOrigin(e,parents){
  if(e.type!=='text'||!e.containerId||e.isDeleted||e.customData?.nmLinkLabel)return e;
  const box=parents.get(e.containerId);
  if(!box||box.type!=='rectangle'||box.isDeleted||!box.customData?.mapNode||
      !box.boundElements?.some(r=>r.id===e.id&&r.type==='text'))return e;
  const x=e.textAlign==='center'?box.x+(box.width-e.width)/2:e.x;
  const y=e.verticalAlign==='middle'?box.y+(box.height-e.height)/2:e.y;
  if(!Number.isFinite(x+y)||Math.abs(x-e.x)<.01&&Math.abs(y-e.y)<.01)return e;
  return {...e,x,y};
}

// A map saved by an older client can be missing one half of a binding.
// Repair only an unambiguous, explicitly recorded relationship. Never infer
// ownership by proximity, and don't take a label away from another box.
export function repairMapCaptions(elements){
  const nodes=new Map(),labels=new Map(),owners=new Map(),byParent=new Map();
  const add=(map,key,value)=>map.set(key,map.has(key)?null:value);
  for(let i=0;i<elements.length;i++){
    const e=elements[i];
    if(e.isDeleted)continue;
    if(e.type==='rectangle'&&e.customData?.mapNode)nodes.set(e.id,{i,box:e});
    if(e.type==='text'&&!e.customData?.nmLinkLabel&&!e.customData?.nmPin){
      labels.set(e.id,{i,el:e});
      if(e.containerId)add(byParent,e.containerId,e.id);
    }
    for(const ref of e.boundElements||[])if(ref.type==='text')add(owners,ref.id,e.id);
  }
  if(!nodes.size)return elements;
  let result;
  const parents=new Map();
  for(const [id,{i,box}] of nodes){
    const refs=box.boundElements||[],named=refs.filter(ref=>ref.type==='text');
    if(named.length>1)continue;
    const textId=named.length?named[0].id:byParent.get(id);
    const label=labels.get(textId);
    if(!label||byParent.has(id)&&byParent.get(id)!==textId||
       owners.has(textId)&&owners.get(textId)!==id)continue;
    const {el}=label;
    if(el.containerId&&el.containerId!==id)continue;
    let parent=box;
    if(!named.length){
      parent={...box,boundElements:[...refs,{id:textId,type:'text'}]};
      result??=elements.slice();
      result[i]=parent;
    }
    parents.set(id,parent);
    const next=captionOrigin(el.containerId?el:{...el,containerId:id},parents);
    if(next!==el){
      result??=elements.slice();
      result[label.i]=next;
    }
  }
  return result||elements;
}
