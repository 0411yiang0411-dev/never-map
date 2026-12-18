// This function is also injected into the pinned editor bundle. Keep it
// self-contained. Never mutate appState or traverse past the selected nodes.
export function mapDeleteIds(elements,selectedElementIds){
  const selected=new Set(Object.keys(selectedElementIds||{}).filter(id=>selectedElementIds[id]));
  if(!selected.size)return selectedElementIds;
  const mapNodes=new Set(),deletedNodes=new Set(),frames=new Set();
  for(const e of elements){
    if(e.isDeleted)continue;
    if(e.customData?.mapNode===true)mapNodes.add(e.id);
    if(selected.has(e.id)&&(e.type==='frame'||e.type==='magicframe'))frames.add(e.id);
  }
  // Native frame deletion releases the frame contents instead of deleting
  // them, even when a child is also present in the selection.
  for(const e of elements){
    if(e.isDeleted||!selected.has(e.id)||frames.has(e.frameId))continue;
    if(e.type!=='line'&&e.type!=='arrow'&&e.type!=='freedraw'&&!e.containerId)deletedNodes.add(e.id);
  }
  if(!deletedNodes.size)return selectedElementIds;
  const links=new Set();
  for(const e of elements){
    if(e.isDeleted||(e.type!=='arrow'&&e.type!=='line')||e.customData?.neverMapPen||frames.has(e.frameId))continue;
    const data=e.customData,info=data?.nmLink;
    // Paste and duplicate remap native bindings before custom metadata.
    const a=e.startBinding?.elementId||info?.start?.id;
    const b=e.endBinding?.elementId||info?.end?.id;
    if(!deletedNodes.has(a)&&!deletedNodes.has(b))continue;
    // Older trees can have an ordinary rectangle as their root. A bare line
    // without map metadata must never be inferred from proximity or overlap.
    if(data?.nmMapLink===true||((e.type==='arrow'||info)&&(mapNodes.has(a)||mapNodes.has(b))))links.add(e.id);
  }
  if(!links.size)return selectedElementIds;
  const ids={...selectedElementIds};
  for(const id of links)ids[id]=true;
  for(const e of elements){
    if(e.isDeleted||e.type!=='text'||frames.has(e.frameId))continue;
    const owner=e.containerId||e.customData?.nmLinkLabel?.linkId;
    if(links.has(owner))ids[e.id]=true;
  }
  return ids;
}

// Only change the state passed to the native deletion helper. Point editing
// and Cut's preceding Copy keep the user selection. Binding cleanup, history
// capture and collaboration tombstones are all handled by the original action.
export function patchMapDelete(code){
  const action=/name:\s*"deleteSelectedElements",\s*label:\s*"labels\.delete"[\s\S]{0,380}?perform:\s*\(\s*([\w$]+),\s*([\w$]+),\s*[\w$]+,\s*([\w$]+)\s*\)\s*=>\s*\{/;
  const found=action.exec(code);
  if(!found)return null;
  const [head,elements,state,app]=found;
  const begin=found.index+head.length;
  const body=code.slice(begin,begin+4500);
  const call=/((?:let|const)\s*\{\s*elements:\s*[\w$]+,\s*appState:\s*[\w$]+\s*\}\s*=\s*[\w$]+\()([\w$]+),\s*([\w$]+),\s*([\w$]+)\s*\)/;
  const match=call.exec(body);
  if(!match||match[2]!==elements||match[3]!==state||match[4]!==app||
     !body.slice(0,match.index).includes('.editingLinearElement'))return null;
  const i=begin+match.index+match[1].length;
  const j=begin+match.index+match[0].length;
  const next='((ids)=>ids==='+state+'.selectedElementIds?'+state+':{...'+state+',selectedElementIds:ids})'+
    '(('+mapDeleteIds.toString()+')('+elements+','+state+'.selectedElementIds))';
  return code.slice(0,i)+elements+','+next+','+app+')'+code.slice(j);
}

export function mapDeleteRenderer(){
  let count=0;
  const patch=(code,id)=>{
    if(!id.replaceAll('\\','/').includes('@excalidraw/excalidraw/dist/')||!id.endsWith('.js'))return null;
    const patched=patchMapDelete(code);
    return patched?{code:patched,map:null}:null;
  };
  return {
    name:'never-map-delete-map-links',enforce:'pre',
    config(){return {optimizeDeps:{rolldownOptions:{plugins:[{name:'never-map-delete-map-links-dev',transform:patch}]}}};},
    buildStart(){count=0;},
    transform(code,id){const result=patch(code,id);if(result)count++;return result;},
    generateBundle(){if(count!==1)throw new Error('Expected exactly one Excalidraw map deletion action. Check the pinned dependency.');}
  };
}
