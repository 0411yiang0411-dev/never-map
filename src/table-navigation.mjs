// Screen-space navigation shared by wheel, drag panning and edge selection.
export function wheelPixels(event,pageHeight){
  const unit=event.deltaMode===1?16:event.deltaMode===2?pageHeight:1;
  let x=event.deltaX*unit,y=event.deltaY*unit;
  if(event.shiftKey&&!x){x=y;y=0;}
  return {x,y};
}
export function edgeVelocity(point,viewport){
  const axis=(value,min,max)=>{
    const band=Math.min(48,(max-min)/4);
    if(value<min+band)return -720*Math.min(1,(min+band-value)/band);
    if(value>max-band)return 720*Math.min(1,(value-max+band)/band);
    return 0;
  };
  return {x:axis(point.x,viewport.left,viewport.right),y:axis(point.y,viewport.top,viewport.bottom)};
}
export function tableCellAt(point,position,layout){
  const dx=point.x-position.left,dy=point.y-position.top;
  const cos=Math.cos(position.angle),sin=Math.sin(position.angle);
  const x=Math.max(0,Math.min(layout.width-0.001,(dx*cos+dy*sin)/position.sx));
  const y=Math.max(0,Math.min(layout.height-0.001,(-dx*sin+dy*cos)/position.sy));
  return layout.cells.find(cell=>x>=cell.x&&x<cell.x+cell.width&&y>=cell.y&&y<cell.y+cell.height);
}

// Keep a rotated table's local top-left fixed during content reflow. Excalidraw
// stores an axis-aligned box with a centre rotation, the HTML editor uses an origin.
export function tableFrame(source,layout){
  const meta=source.customData.richTable;
  const angle=source.angle||0,cos=Math.cos(angle),sin=Math.sin(angle);
  const {width,height}=source;
  return {
    x:source.x+(width*(1-cos)+height*sin)/2,
    y:source.y+(height*(1-cos)-width*sin)/2,
    sx:width/(meta.layoutWidth||layout.width),
    sy:height/(meta.layoutHeight||layout.height),angle
  };
}
export function frameBox(frame,layout){
  const width=layout.width*frame.sx,height=layout.height*frame.sy;
  const cos=Math.cos(frame.angle),sin=Math.sin(frame.angle);
  return {
    x:frame.x-(width*(1-cos)+height*sin)/2,
    y:frame.y-(height*(1-cos)-width*sin)/2,
    width,height
  };
}
export function tableDelta(dx,dy,angle){
  const cos=Math.cos(angle),sin=Math.sin(angle);
  return {x:dx*cos+dy*sin,y:dy*cos-dx*sin};
}
export function resizeFrame(frame,layout,edge,dx,dy){
  const delta=tableDelta(dx,dy,frame.angle);
  const w=frame.sx*layout.width,h=frame.sy*layout.height;
  const clamp=(v,base,min)=>Math.min(Math.max(32000,base),Math.max(Math.min(min,base),v));
  const width=clamp(w+(edge.includes('w')?-delta.x:edge.includes('e')?delta.x:0),w,48);
  const height=clamp(h+(edge.includes('n')?-delta.y:edge.includes('s')?delta.y:0),h,36);
  const anchor=tableDelta(edge.includes('w')?w-width:0,edge.includes('n')?h-height:0,-frame.angle);
  return {...frame,x:frame.x+anchor.x,y:frame.y+anchor.y,sx:width/layout.width,sy:height/layout.height};
}

// Only draw interactive dividers where the gridline actually exists. Do not
// put invisible resize targets across a merged cell's text.
export function tableDividers(layout){
  const sections=new Map();
  for(const cell of layout.cells){
    const col=cell.c+cell.columns-1,row=cell.r+cell.rows-1;
    if(col<layout.table.columnWidths.length-1)add('column',col,cell.x+cell.width,cell.y,cell.height);
    if(row<layout.heights.length-1)add('row',row,cell.y+cell.height,cell.x,cell.width);
  }
  function add(axis,index,offset,start,length){
    const key=axis+index;
    let list=sections.get(key);
    if(!list)sections.set(key,list=[]);
    const prev=list[list.length-1];
    if(prev&&Math.abs(prev.start+prev.length-start)<.01)prev.length+=length;
    else list.push({axis,index,offset,start,length});
  }
  return [...sections.values()].flat();
}

// Search adjacent gaps before falling back to an outside edge of the drawing.
// This is used only for new blank tables. Edits and clipboard placement stay put.
export function tableSpot(rect,elements,padding=36){
  const {width,height}=rect;
  const obstacles=[];
  let farRight=rect.x;
  for(const el of elements){
    if(el.isDeleted)continue;
    const cosine=Math.abs(Math.cos(el.angle||0)),sine=Math.abs(Math.sin(el.angle||0));
    const cx=el.x+el.width/2,cy=el.y+el.height/2;
    const w=(Math.abs(el.width)*cosine+Math.abs(el.height)*sine)/2+padding;
    const h=(Math.abs(el.height)*cosine+Math.abs(el.width)*sine)/2+padding;
    if(!Number.isFinite(cx+cy+w+h))continue;
    obstacles.push({left:cx-w-width,right:cx+w,top:cy-h-height,bottom:cy+h});
    farRight=Math.max(farRight,cx+w);
  }
  const queue=[],seen=new Set();
  function offer(x,y){
    const key=x+':'+y;
    if(seen.has(key))return;
    seen.add(key);
    queue.push({x,y,distance:(rect.x-x)**2+(rect.y-y)**2});
  }
  offer(rect.x,rect.y);
  for(let i=0;queue.length&&i<48;i++){
    queue.sort((a,b)=>a.distance-b.distance);
    const {x,y}=queue.shift();
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const box of obstacles){
      if(x<=box.left||x>=box.right||y<=box.top||y>=box.bottom)continue;
      left=Math.min(left,box.left);right=Math.max(right,box.right);
      top=Math.min(top,box.top);bottom=Math.max(bottom,box.bottom);
    }
    if(left===Infinity)return {x,y};
    offer(x,bottom);offer(x,top);offer(right,y);offer(left,y);
  }
  return {x:farRight,y:rect.y};
}
