// IDs are the scene's native IDs. An orphan or a corrupt cycle must never
// prevent the remaining branches from being found and repaired.
function forest(elements){
  const rows=new Map(),children=new Map();
  for(const el of elements){
    const d=el.customData?.nmPin;
    if(el.type!=='text'||el.isDeleted||!el.id||!d||typeof d!=='object'||rows.has(el.id))continue;
    rows.set(el.id,{element:el,id:el.id,name:String(d.name||'未命名图钉').slice(0,64),
      color:String(d.color||''),icon:String(d.icon||'pin'),parentId:d.parentId||null});
  }
  const checked=new Set();
  for(const row of rows.values()){
    let node=row;
    const trail=new Set();
    while(node&&!checked.has(node.id)){
      trail.add(node.id);
      if(!rows.has(node.parentId)||trail.has(node.parentId)){node.parentId=null;break;}
      node=rows.get(node.parentId);
    }
    for(const id of trail)checked.add(id);
  }
  for(const row of rows.values()){
    if(!children.has(row.parentId))children.set(row.parentId,[]);
    children.get(row.parentId).push(row);
  }
  return {rows,children};
}

export function pinRows(elements,query='',collapsed=[]){
  const {rows,children}=forest(elements);
  const keys=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const folded=new Set(collapsed),keep=new Set();
  for(const row of rows.values()){
    row.matched=keys.every(k=>row.name.toLocaleLowerCase().includes(k));
    if(!row.matched)continue;
    for(let n=row;n&&!keep.has(n.id);n=rows.get(n.parentId))keep.add(n.id);
  }
  const pending=(children.get(null)||[]).map(node=>({node,path:[],depth:0})).reverse();
  const result=[];
  while(pending.length){
    const {node,path,depth}=pending.pop();
    if(!keep.has(node.id))continue;
    const branch=children.get(node.id)||[];
    // Bound the rendered breadcrumb cost even for hostile imported scenes.
    const chain=path.length>=48?['…',...path.slice(-46),node.name]:[...path,node.name];
    result.push({...node,depth,path:chain,hasChildren:!!branch.length});
    if(keys.length||!folded.has(node.id))
      for(let i=branch.length-1;i>=0;i--)pending.push({node:branch[i],path:chain,depth:depth+1});
  }
  return result;
}

export function allowedParents(elements,id){
  const exclude=new Set([id]);
  return pinRows(elements).filter(row=>{
    if(exclude.has(row.parentId))exclude.add(row.id);
    return !exclude.has(row.id);
  });
}

export function reparentChildren(elements,id){
  const {rows,children}=forest(elements);
  const row=rows.get(id);
  return row?(children.get(id)||[]).map(child=>({element:child.element,parentId:row.parentId})):[];
}
