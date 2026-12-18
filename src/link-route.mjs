// World coordinates throughout. Obstacles are open rectangles, so a segment
// may run along the outer edge of the clearance around a node.
const normals={n:[0,-1],s:[0,1],w:[-1,0],e:[1,0]};
const free=[0,0],turnCost=24;
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const distance=(a,b)=>Math.abs(b[0]-a[0])+Math.abs(b[1]-a[1]);
const project=(a,b,n)=>(b[0]-a[0])*n[0]+(b[1]-a[1])*n[1];
const offset=(a,n,d)=>[a[0]+n[0]*d,a[1]+n[1]*d];
const inside=([x,y],r)=>x>r.l&&x<r.r&&y>r.t&&y<r.b;
const overlaps=(r,l,t,right,bottom)=>r.l<right&&r.r>l&&r.t<bottom&&r.b>t;
const blocked=(a,b,rects)=>{
  const l=Math.min(a[0],b[0]),t=Math.min(a[1],b[1]),r=Math.max(a[0],b[0]),d=Math.max(a[1],b[1]);
  return rects.some(box=>overlaps(box,l,t,r,d));
};

function obstacles(boxes,a,b){
  const result=[];
  for(const box of boxes){
    if(!box)continue;
    const {x,y,width,height}=box;
    if(!(width>0&&height>0&&Number.isFinite(x+width)&&Number.isFinite(y+height)))continue;
    const rect={l:x,t:y,r:x+width,b:y+height};
    // Enclosing frames and overlapping elements that already contain a
    // terminal cannot be exited without crossing them. Keep every other box.
    if(!inside(a,rect)&&!inside(b,rect))result.push(rect);
  }
  return result;
}

function simplify(points){
  const out=[];
  for(const c of points){
    const a=out[out.length-2],b=out[out.length-1];
    if(b&&same(b,c))continue;
    if(a&&((a[0]===b[0]&&b[0]===c[0])||(a[1]===b[1]&&b[1]===c[1]))){
      if((c[0]-b[0])*(b[0]-a[0])+(c[1]-b[1])*(b[1]-a[1])<0)return null;
      out.pop();
    }
    out.push(c);
  }
  return out;
}

// Straight, elbow and shared central spine routes don't need a search.
// Starts on one side and same-column targets use the very same branch axis.
function costOf(path){
  let value=(path.length-2)*turnCost;
  for(let i=1;i<path.length;i++)value+=distance(path[i-1],path[i]);
  return value;
}

function simple(a,p,q,b,rects){
  let best=null,cost=Infinity;
  function tryPath(...via){
    const path=simplify([a,p,...via,q,b]);
    if(!path)return;
    const value=costOf(path);
    if(value>=cost)return;
    let prev=p;
    for(const next of [...via,q]){
      if(blocked(prev,next,rects))return;
      prev=next;
    }
    best=path;cost=value;
  }
  if(p[0]===q[0]||p[1]===q[1])tryPath();
  if(best)return best;
  const x=(p[0]+q[0])/2,y=(p[1]+q[1])/2;
  tryPath([x,p[1]],[x,q[1]]);
  tryPath([p[0],y],[q[0],y]);
  tryPath([p[0],q[1]]);
  tryPath([q[0],p[1]]);
  return best;
}

export function routeLink(start,end,boxes=[],mode='square'){
  const a=[start.x,start.y],b=[end.x,end.y];
  if(same(a,b))return [a,b];
  if(boxes.length>64){
    // For local edits on a large canvas, avoid allocating inflated copies of
    // thousands of distant boxes. Leave room for cubic control overshoot, and
    // retry with the full scene if a long detour would leave this window.
    const d=Math.max(320,Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]));
    const l=Math.min(a[0],b[0]),r=Math.max(a[0],b[0]),t=Math.min(a[1],b[1]),bottom=Math.max(a[1],b[1]);
    const near=boxes.filter(box=>box&&box.x<r+d&&box.y<bottom+d&&box.x+box.width>l-d&&box.y+box.height>t-d);
    if(near.length<boxes.length){
      const path=plan(start,end,a,b,near,mode);
      if(path.every(([x,y])=>x>l-d/2&&x<r+d/2&&y>t-d/2&&y<bottom+d/2))return path;
    }
  }
  return plan(start,end,a,b,boxes,mode);
}

function plan(start,end,a,b,boxes,mode){
  const u=normals[start.side]||free,v=normals[end.side]||free;
  const raw=obstacles(boxes,a,b);
  if((a[0]===b[0]||a[1]===b[1])&&(u===free||project(a,b,u)>0)&&
     (v===free||project(b,a,v)>0)&&!blocked(a,b,raw))return [a,b];
  const smooth=mode==='smooth';
  const facing=u!==free&&u[0]===-v[0]&&u[1]===-v[1];
  const gap=project(a,b,u);
  const preferred=Math.min(smooth?20:12,facing&&gap>0?gap/2:Infinity);
  let best=null,cost=Infinity;
  // Preserve a short, clear normal at both terminals. Relax margins for
  // tightly packed nodes instead of sending the connector through a box.
  for(const pad of new Set([preferred,Math.min(5,preferred),Math.min(1,preferred),Math.min(.125,preferred),0])){
    if(best&&pad<1)break;
    const lead=pad||Math.min(.01,preferred);
    const p=offset(a,u,lead),q=offset(b,v,lead);
    if(blocked(a,p,raw)||blocked(b,q,raw))continue;
    const rects=pad?raw.map(r=>({l:r.l-pad,r:r.r+pad,t:r.t-pad,b:r.b+pad})):raw;
    if(rects.some(r=>inside(p,r)||inside(q,r)))continue;
    const path=simple(a,p,q,b,rects)||search(a,p,q,b,u,v,rects);
    if(!path)continue;
    const pathCost=costOf(path),value=pathCost+(preferred-pad)*3;
    if(value<cost){best={path,pad};cost=value;}
    // An inflated wall may close a narrow but legal passage. Compare
    // smaller clearances only for a substantial detour.
    if(pathCost-(path.length-2)*turnCost<distance(a,b)*1.6+155)break;
  }
  if(best){
    const {path,pad}=best;
    return smooth&&path.length>2?smoothPath(path,raw,facing&&gap>0,pad):path;
  }
  // A terminal can be trapped by overlapping nodes. Keep the user's
  // endpoints and square geometry even if no collision-free route exists.
  const p=offset(a,u,preferred),q=offset(b,v,preferred);
  return simple(a,p,q,b,[])||[a,[a[0],b[1]],b];
}

// Only the closest nodes contribute bends (at most 89 × 89 crossings).
// ALL nodes still obstruct edges, including boxes with no corner in the grid.
function grid(p,q,rects){
  const l=Math.min(p[0],q[0]),r=Math.max(p[0],q[0]),t=Math.min(p[1],q[1]),b=Math.max(p[1],q[1]);
  const xs=new Set([p[0],q[0],(l+r)/2]),ys=new Set([p[1],q[1],(t+b)/2]);
  let candidates=rects;
  if(rects.length>42){
    let west=l,east=r,north=t,south=b;
    const ranked=rects.map(box=>{
      west=Math.min(west,box.l);east=Math.max(east,box.r);
      north=Math.min(north,box.t);south=Math.max(south,box.b);
      const d=Math.max(0,l-box.r,box.l-r)+Math.max(0,t-box.b,box.t-b);
      return {box,d};
    });
    candidates=ranked.sort((a,b)=>a.d-b.d||a.box.l-b.box.l||a.box.t-b.box.t).slice(0,42).map(item=>item.box);
    xs.add(west).add(east);ys.add(north).add(south);
  }
  for(const box of candidates){
    xs.add(box.l).add(box.r);ys.add(box.t).add(box.b);
  }
  if(xs.size===1)xs.add(l-24).add(r+24);
  if(ys.size===1)ys.add(t-24).add(b+24);
  return [[...xs].sort((x,y)=>x-y),[...ys].sort((x,y)=>x-y)];
}

function bound(values,value,upper=false){
  let low=0,high=values.length;
  while(low<high){
    const i=(low+high)>>1;
    if(values[i]<value||(upper&&values[i]===value))low=i+1;
    else high=i;
  }
  return low;
}

// Row ranges mark every open edge of a grid that crosses a box. Transpose
// the axes for vertical moves. Long edges cannot jump over small obstacles.
function barriers(xs,ys,rects,vertical){
  const n=xs.length,result=new Uint8Array(n*ys.length);
  for(const r of rects){
    const left=vertical?r.t:r.l,right=vertical?r.b:r.r;
    const top=vertical?r.l:r.t,bottom=vertical?r.r:r.b;
    if(left>=xs[n-1]||right<=xs[0]||top>=ys[ys.length-1]||bottom<=ys[0])continue;
    const x0=Math.max(0,bound(xs,left,true)-1),x1=Math.min(n-1,bound(xs,right));
    const y1=bound(ys,bottom);
    for(let y=bound(ys,top,true);y<y1;y++)result.fill(1,n*y+x0,n*y+x1);
  }
  return result;
}

function push(heap,node){
  let i=heap.length;
  while(i){
    const parent=(i-1)>>1;
    if(heap[parent].priority<=node.priority)break;
    heap[i]=heap[parent];i=parent;
  }
  heap[i]=node;
}

function pop(heap){
  const head=heap[0],last=heap.pop();
  if(heap.length){
    let i=0;
    while(i*2+1<heap.length){
      let j=i*2+1;
      if(j+1<heap.length&&heap[j+1].priority<heap[j].priority)j++;
      if(heap[j].priority>=last.priority)break;
      heap[i]=heap[j];i=j;
    }
    heap[i]=last;
  }
  return head;
}

// A* state includes the incoming axis, otherwise a short but bend-heavy
// route can discard a much better straight approach to the same crossing.
function search(a,p,q,b,u,v,rects){
  const [xs,ys]=grid(p,q,rects),nx=xs.length,ny=ys.length;
  const horizontal=barriers(xs,ys,rects,false),vertical=barriers(ys,xs,rects,true);
  const index=([x,y])=>ys.indexOf(y)*nx+xs.indexOf(x);
  const origin=index(p),target=index(q),queue=[];
  const cost=new Float64Array(nx*ny*2).fill(Infinity),parent=new Int32Array(cost.length).fill(-1);
  const visit=(cell,axis,from,value)=>{
    const state=cell*2+axis;
    if(cost[state]<=value)return;
    parent[state]=from;cost[state]=value;
    const remaining=Math.abs(xs[cell%nx]-q[0])+Math.abs(ys[Math.floor(cell/nx)]-q[1]);
    push(queue,{state,value,priority:value+remaining});
  };
  for(const axis of [0,1])if(u===free||u[axis])visit(origin,axis,-1,0);
  while(queue.length){
    const {state,value}=pop(queue);
    if(value!==cost[state])continue;
    const cell=state>>1,x=cell%nx,y=Math.floor(cell/nx);
    if(cell===target){
      const path=[b];
      for(let i=state;i>=0;i=parent[i]){
        const k=i>>1;
        path.push([xs[k%nx],ys[Math.floor(k/nx)]]);
      }
      return simplify([...path,a].reverse());
    }
    const advance=(next,axis,sign,length)=>{
      if(next===origin||(cell===origin&&u[axis]===-sign)||(next===target&&v[axis]===sign))return;
      const bend=(state&1)!==axis?turnCost:0;
      const finish=next===target&&v[1-axis]?turnCost:0;
      visit(next,axis,state,value+length+bend+finish);
    };
    if(x+1<nx&&!horizontal[cell])advance(cell+1,0,1,xs[x+1]-xs[x]);
    if(x&&!horizontal[cell-1])advance(cell-1,0,-1,xs[x]-xs[x-1]);
    if(y+1<ny&&!vertical[x*ny+y])advance(cell+nx,1,1,ys[y+1]-ys[y]);
    if(y&&!vertical[x*ny+y-1])advance(cell-nx,1,-1,ys[y]-ys[y-1]);
  }
  return null;
}

// Excalidraw renders round lines as interpolating cubics. The two tangent
// controls can extend outside even a perfectly clear orthogonal segment.
// A cubic stays inside its control hull; test that conservative envelope.
function clearCurve(points,boxes){
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],prev=points[i-2]||a,next=points[i+1]||b;
    const x1=a[0]+(b[0]-prev[0])/6,y1=a[1]+(b[1]-prev[1])/6;
    const x2=b[0]-(next[0]-a[0])/6,y2=b[1]-(next[1]-a[1])/6;
    const l=Math.min(a[0],b[0],x1,x2),r=Math.max(a[0],b[0],x1,x2);
    const t=Math.min(a[1],b[1],y1,y2),d=Math.max(a[1],b[1],y1,y2);
    if(boxes.some(box=>overlaps(box,l,t,r,d)))return false;
  }
  return true;
}

const toward=(a,b,d)=>{
  const k=d/distance(a,b);
  return [a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k];
};

// Limit tangent overshoot on long approaches to small bends. Geometric
// spacing keeps even a very long connector compact and non-reversing.
function straightRun(out,end,step){
  const start=out[out.length-1],length=distance(start,end),tail=[];
  for(let d=step,i=0;i<10&&d*4<length;i++,d*=3){
    out.push(toward(start,end,d));tail.push(toward(end,start,d));
  }
  if(tail.length){
    const a=out[out.length-1],b=tail[tail.length-1],gap=distance(a,b);
    if(gap>4*distance(out[out.length-2],a))out.push(toward(a,b,gap/3),toward(b,a,gap/3));
  }
  out.push(...tail.reverse(),end);
}

function roundBends(path,limit){
  const out=[path[0]];
  let previous=Infinity;
  for(let i=1;i<path.length-1;i++){
    const p=path[i],a=path[i-1],b=path[i+1];
    const radius=Math.min(limit,distance(a,p)*.4,distance(p,b)*.4);
    const before=toward(p,a,radius),after=toward(p,b,radius);
    straightRun(out,before,Math.min(previous,radius));
    out.push([(before[0]+p[0]*2+after[0])/4,(before[1]+p[1]*2+after[1])/4],after);
    previous=radius;
  }
  straightRun(out,path[path.length-1],previous);
  return out;
}

function smoothPath(path,boxes,facing,pad){
  if(facing&&path.length===4){
    const a=path[0],b=path[path.length-1],axis=a[0]===path[1][0]?1:0;
    // Symmetric S with flat tangents at the two attachment points.
    const points=[[0,0],[.12,0],[.27,.08],[.43,.32],[.57,.68],[.73,.92],[.88,1],[1,1]]
      .map(([t,h])=>[a[0]+(b[0]-a[0])*(axis?h:t),a[1]+(b[1]-a[1])*(axis?t:h)]);
    points[0]=a;points[1][1-axis]=a[1-axis];
    points[6][1-axis]=b[1-axis];points[7]=b;
    if(clearCurve(points,boxes))return points;
  }
  for(const limit of [Infinity,Math.max(1,pad),Math.max(.02,pad*.45)]){
    const points=roundBends(path,limit);
    if(clearCurve(points,boxes))return points;
  }
  return roundBends(path,.01);
}
