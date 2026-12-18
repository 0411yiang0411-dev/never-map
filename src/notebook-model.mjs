// Plain drawing elements keep every template editable, portable and undoable.
const ink = '#32344a';
const colors = ['#e6e3ff', '#cff1e7', '#ffedd0', '#ffe1e8'];
const rect = (id,x,y,width,height,label,fill,customData={})=>({
  id,type:'rectangle',x,y,width,height,strokeColor:fill,backgroundColor:fill,
  strokeWidth:1,fillStyle:'solid',roughness:0,roundness:{type:3},customData,
  label:{text:label,fontFamily:2,fontSize:18,strokeColor:ink,textAlign:'center',verticalAlign:'middle'}
});
const text = (x,y,content,fontSize=18,strokeColor=ink)=>({
  type:'text',x,y,text:content,fontFamily:2,fontSize,strokeColor,roughness:0
});
function edge(a,b){
  const x=a.x+a.width+6,y=a.y+a.height/2,dx=b.x-x-6,dy=b.y+b.height/2-y;
  return {type:'arrow',customData:{nmMapLink:true},x,y,points:[[0,0],[dx,dy]],width:Math.abs(dx),height:Math.abs(dy),
    start:{id:a.id},end:{id:b.id},strokeColor:'#7971c6',roughness:0,strokeWidth:2,
    startArrowhead:null,endArrowhead:'arrow'};
}
export function branch(source,all,id) {
  const x=source.x+source.width+136,center=source.y+source.height/2-32;
  let y=center;
  // Search alternately above and below, staying nearest to the parent.
  for(let i=0;i<80;i++){
    y=center+(i%2?1:-1)*Math.ceil(i/2)*112;
    if(!all.some(e=>!e.isDeleted&&e.type!=='arrow'&&e.x<x+220&&e.x+e.width>x-16&&e.y<y+80&&e.y+e.height>y-16))break;
  }
  const child=rect(id,x,y,200,64,'新分支',colors[1],{mapNode:true});
  return [child,edge(source,child)];
}
export function template(kind,x,y,uid,day) {
  if(kind==='map'){
    const center=rect(uid(),x-260,y-42,184,84,'中心主题',colors[0],{mapNode:true});
    const items=['目标','行动','资源'].map((name,i)=>rect(uid(),x+60,y-32+112*(i-1),200,64,name,colors[i+1],{mapNode:true}));
    return [center,...items,...items.map(item=>edge(center,item))];
  }
  if(kind==='plan'){
    const left=x-269,top=y-173;
    const titles=['确定今天的重点','安排下一步行动','回顾完成情况'];
    return [text(left,top,day+'   /   今日计划',24),
      ...titles.map((s,i)=>rect(uid(),left,top+64+92*i,310,72,'☐  '+s,colors[i],{task:true})),
      rect(uid(),left+330,top+64,208,256,'随手记',colors[3])];
  }
  if(kind==='task')return [rect(uid(),x-155,y-36,310,72,'☐  新待办',colors[1],{task:true})];
  const left=x-230,top=y-252,group=uid();
  const line=(dy,c='#bbbed1')=>({type:'line',x:left,y:top+dy,width:460,height:0,points:[[0,0],[460,0]],roughness:0,strokeWidth:1,strokeColor:c,groupIds:[group]});
  if(kind==='journal'){
    return [text(left,top,day+'   /   手帐',24),line(46,'#8882ce'),
      ...['今天的心情','值得记住的事','明天的期待'].flatMap((s,i)=>[
        text(left,top+65+150*i,s,17,'#645cab'),line(130+150*i),line(173+150*i)])];
  }
  return [text(left,top,day+'   /   笔记',24),line(48,'#8882ce'),...Array.from({length:11},(_,i)=>line(90+41*i))];
}
// The editable label may be entirely replaced by an IME or paste. A task
// belongs to its parent card even when the checkbox character was removed.
export function taskInfo(label,parent){
  const value=label.originalText||label.text||'';
  const card=parent?.customData?.task&&!parent.isDeleted?parent.customData:null;
  const marked=/^[☐☑]/.test(value);
  if(!card&&!marked)return null;
  const done=card?.taskDone??value.startsWith('☑');
  return {label:(marked?value.slice(1):value).trim()||'未命名待办',done};
}
export function searchRows(elements){
  const parents=new Map(elements.filter(e=>e.customData?.task&&!e.isDeleted).map(e=>[e.id,e]));
  const rows=[];
  for(const e of elements){
    if(e.isDeleted||e.customData?.nmPin)continue;
    const add=(type,value,block=-1,done=false)=>{
      const label=String(value||'').replace(/\s+/g,' ').trim();
      if(label)rows.push({id:e.id,target:e.containerId||e.id,type,label,block,done});
    };
    if(e.type==='text'){
      const value=e.originalText||e.text||'';
      const task=taskInfo(e,parents.get(e.containerId));
      if(task)add('待办',task.label,-1,task.done);
      else add('文字',value);
    }
    if(e.type==='frame')add('画框',e.name);
    const data=e.customData;
    if(Array.isArray(data?.richTable?.cells))add('表格',data.richTable.cells.flat().join(' '));
    if(Array.isArray(data?.richNote?.blocks))data.richNote.blocks.forEach((b,i)=>{
      if(Array.isArray(b?.runs))add(b.type==='todo'?'待办':'笔记',b.runs.map(r=>r.text).join(''),i,!!b.checked);
    });
  }
  return rows;
}
export function matchRows(rows,query,tasksOnly) {
  const words=query.toLocaleLowerCase().trim().split(/\s+/);
  return rows.filter(row=>(!tasksOnly||row.type==='待办')&&words.every(w=>row.label.toLocaleLowerCase().includes(w)));
}
export function freeCenter(elements,x,y,w,h){
  const occupied=elements.filter(e=>!e.isDeleted);
  for(let i=0;i<32;i++){
    const cx=x+(w+60)*i;
    if(!occupied.some(e=>e.x<cx+w/2&&e.x+e.width>cx-w/2&&e.y<y+h/2&&e.y+e.height>y-h/2))return [cx,y];
  }
  return [occupied.reduce((right,e)=>Math.max(right,e.x+e.width),x)+60+w/2,y];
}
