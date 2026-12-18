// The grip is a real cell. Fit whole rows of buttons without a scroll strip.
// Only shortcuts overflow to the catalog, never an active tool or the selector.
export function railLayout(height,ids,active,styled,focus,vertical=true,width=innerSize(),connected=true){
  const size=vertical?height:width;
  const compact=!focus&&size<(vertical?622:580);
  const available=size-(vertical?(compact?85:94):(compact?32:52));
  const tracks=compact?2:1;
  const fixed=focus?2:9+Number(connected);
  const need=fixed+Number(styled);
  const target=focus?need+ids.length:fixed+6;
  const minimum=need+Math.min(ids.length,2);
  const capacity=Math.floor(available/Math.ceil(minimum/tracks));
  const ideal=Math.floor(available/Math.ceil(target/tracks));
  const hit=Math.max(21,Math.min(42,capacity-2,Math.max(ideal-2,compact?32:35)));
  const limit=Math.max(2,Math.floor(available/(hit+2))*tracks-need);
  const visible=ids.slice(0,limit);
  if(ids.includes(active)&&!visible.includes(active))visible[visible.length-1]=active;
  return {visible,columns:vertical?tracks:1,rows:vertical?1:tracks,hit};
}
function innerSize(){return typeof window==='undefined'?1024:window.innerWidth}
