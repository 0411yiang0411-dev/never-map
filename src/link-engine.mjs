import {linkBoxes, linkEnds, portPoint, isConnector} from './link-ports.mjs';
import {routeLink} from './link-route.mjs';

const close=(a,b)=>Math.abs(a-b)<.005;
const samePoints=(a,b)=>a.length===b.length&&a.every(([x,y],i)=>close(x,b[i][0])&&close(y,b[i][1]));
const center=(box,free)=>box?{x:box.x+box.width/2,y:box.y+box.height/2}:free;

// Auto ports follow the relative placement of the two nodes. A manually
// chosen port is sticky even when the destination crosses to the other side.
function autoPorts(a,b,from,to){
  const dx=to.x-from.x,dy=to.y-from.y;
  const roomX=Math.abs(dx)-((a?.width||0)+(b?.width||0))/2;
  const roomY=Math.abs(dy)-((a?.height||0)+(b?.height||0))/2;
  const horizontal=roomX>=12&&roomY<12||!(roomY>=12&&roomX<12)&&Math.abs(dx)>=Math.abs(dy);
  return horizontal?(dx>=0?['e','w']:['w','e']):(dy>=0?['s','n']:['n','s']);
}

export function isSmartCandidate(e){
  return isConnector(e)&&!e.elbowed&&(!!e.customData?.nmLink||!!e.startBinding||!!e.endBinding);
}

function anchor(e,key,boxes,drops){
  const native=e[key+'Binding']?.elementId;
  const previous=e.customData?.nmLink?.[key];
  const hit=drops?.[key];
  if(hit?.id&&boxes.has(hit.id))return {id:hit.id,side:hit.side};
  // Native arrow IDs are remapped by duplicate/paste. Prefer the new ID.
  // Lines without arrowheads have no native binding until converted to arrows.
  if(hit===null&&(previous||drops.start===undefined||drops.end===undefined))return null;
  if(native&&boxes.has(native))return {id:native,...previous?.side?{side:previous.side}:{}};
  return previous&&boxes.has(previous.id)?previous:null;
}

function binding(old,port,boxes){
  if(!port)return old&&!boxes.has(old.elementId)?old:null;
  if(old?.elementId===port.id&&!old.focus&&old.gap===4&&!old.fixedPoint)return old;
  return {elementId:port.id,focus:0,gap:4,fixedPoint:null};
}

// Return only changed entries. The caller applies version bumps once and
// commits the routes, reverse references and labels as one scene update.
export function linkChanges(elements,{mode='smooth',force=false,only,drops=new Map(),moved}={}){
  const changes=new Map(),byId=new Map(elements.map(e=>[e.id,e]));
  const boxes=linkBoxes(elements),index=new Map(boxes.map(b=>[b.id,b]));
  function reverse(id,line,add){
    const e=byId.get(id);
    if(!e||e.isDeleted)return;
    const refs=changes.get(id)?.boundElements||e.boundElements||[];
    if(refs.some(r=>r.id===line.id)===add)return;
    changes.set(id,{boundElements:add?[...refs,{type:'arrow',id:line.id}]:refs.filter(r=>r.id!==line.id)});
  }
  for(const e of elements){
    if(only&&!only.has(e.id)||!isConnector(e)||e.elbowed)continue;
    const drop=drops.get(e.id),old=e.customData?.nmLink;
    if(!drop&&!isSmartCandidate(e))continue;
    const start=anchor(e,'start',index,drop),end=anchor(e,'end',index,drop);
    if(!start&&!end&&!old&&(!drop||!e.startBinding&&!e.endBinding))continue;
    if(!drop&&moved&&!moved.has(start?.id)&&!moved.has(end?.id)&&
      ![...moved.values()].some(r=>r&&r.x+r.width+32>=e.x-e.width&&r.x-32<=e.x+e.width&&
        r.y+r.height+32>=e.y-e.height&&r.y-32<=e.y+e.height))continue;
    const patch={};
    if(e.type==='arrow'){
      const sb=binding(e.startBinding,start,index),eb=binding(e.endBinding,end,index);
      if(sb!==e.startBinding)patch.startBinding=sb;
      if(eb!==e.endBinding)patch.endBinding=eb;
      const targets=new Set([sb?.elementId,eb?.elementId]);
      for(const id of [e.startBinding?.elementId,e.endBinding?.elementId,old?.start?.id,old?.end?.id]){
        if(id&&!targets.has(id))reverse(id,e,false);
      }
      for(const id of targets)if(id)reverse(id,e,true);
    }
    const style=!force&&old?.mode||mode;
    // Moving the last attached end to empty canvas must not turn generated
    // bends back into manually editable vertices.
    const freeRoute=old&&(drop||(!old.start&&!old.end));
    const info=start||end||freeRoute?{start,end,mode:style}:null;
    if(JSON.stringify(old)!==JSON.stringify(info)){
      patch.customData={...e.customData};
      if(info)patch.customData.nmLink=info;
      else delete patch.customData.nmLink;
    }
    if(info){
      const a=index.get(start?.id),b=index.get(end?.id),free=linkEnds(e);
      const [s,t]=autoPorts(a,b,center(a,free.start),center(b,free.end));
      const from=a?portPoint(a,start.side||s):free.start;
      const to=b?portPoint(b,end.side||t):free.end;
      const path=routeLink(from,to,boxes,style),[x,y]=path[0];
      const points=path.map(([u,v])=>[u-x,v-y]);
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      const width=Math.max(...xs)-Math.min(...xs),height=Math.max(...ys)-Math.min(...ys);
      if(width+height>.01&&(!close(e.x,x)||!close(e.y,y)||!close(e.width,width)||
          !close(e.height,height)||e.angle||!samePoints(points,e.points))){
        Object.assign(patch,{x,y,width,height,points,angle:0,lastCommittedPoint:null});
      }
      if(!!e.roundness!==(style==='smooth'))patch.roundness=style==='smooth'?{type:2}:null;
      if(e.roughness!==0)patch.roughness=0;
    }
    if(Object.keys(patch).length)changes.set(e.id,patch);
  }
  return changes;
}
