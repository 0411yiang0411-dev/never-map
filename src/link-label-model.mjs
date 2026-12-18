// Also injected into the pinned Excalidraw renderer. Keep this pure and
// self-contained: static drawing, hit testing, exports and the inline editor
// must agree on both the clear area and the centre of the label.
export function labelMetrics(points, size=16, smooth=false, probe=null) {
  const path = [];
  if (smooth && points.length>2 && points.length<256) {
    // Rough's rounded path is a Catmull-Rom spline through the input points.
    for(let i=0;i<points.length-1;i++) {
      const a=points[i-1]||points[i], b=points[i], c=points[i+1], d=points[i+2]||c;
      for(let step=0;step<12;step++){
        const t=step/12, t2=t*t, t3=t2*t;
        const p=[];
        for(let k=0;k<2;k++){
          p.push(b[k]+.5*((-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t2+(-a[k]+3*b[k]-3*c[k]+d[k])*t3));
        }
        path.push(p);
      }
    }
    path.push(points[points.length-1]);
  } else {
    for(const point of points)path.push(point);
  }
  let length=0, distance=Infinity;
  const ends=[0];
  for(let i=1;i<path.length;i++) {
    const [x,y]=path[i-1],dx=path[i][0]-x,dy=path[i][1]-y;
    const segment=Math.hypot(dx,dy);
    length+=segment;
    ends.push(length);
    if(probe && segment){
      const t=Math.max(0,Math.min(1,((probe[0]-x)*dx+(probe[1]-y)*dy)/(segment*segment)));
      distance=Math.min(distance,Math.hypot(probe[0]-x-t*dx,probe[1]-y-t*dy));
    }
  }
  let [x,y]=path[0]||[0,0];
  for(let i=1;i<path.length;i++) {
    if(ends[i]<length/2 || ends[i]===ends[i-1])continue;
    const t=(length/2-ends[i-1])/(ends[i]-ends[i-1]);
    x=path[i-1][0]+(path[i][0]-path[i-1][0])*t;
    y=path[i-1][1]+(path[i][1]-path[i-1][1])*t;
    break;
  }
  const width=Math.round(Math.max(size*4,Math.min(size*18,320,length*.58)));
  return {x,y,length,width,distance};
}

export function linkAnchor(link, size, pointer) {
  const {x,y,angle,points}=link;
  let cx=x,cy=y;
  if(angle) {
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const [px,py] of points){
      left=Math.min(left,px);right=Math.max(right,px);
      top=Math.min(top,py);bottom=Math.max(bottom,py);
    }
    cx+=(left+right)/2;cy+=(top+bottom)/2;
  }
  const cos=Math.cos(angle||0),sin=Math.sin(angle||0);
  const global=points.map(([px,py])=>[
    cx+(x+px-cx)*cos-(y+py-cy)*sin,
    cy+(x+px-cx)*sin+(y+py-cy)*cos,
  ]);
  return labelMetrics(global,size,!!link.roundness&&!link.elbowed,pointer);
}
