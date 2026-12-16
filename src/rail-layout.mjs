// Keep the chosen tool and selection visible. Every tool, including any
// shortcut that cannot fit, is also available in the grouped catalog.
export function railLayout(height,ids,active,styled,focus){
  const columns=height<562&&!focus?2:1;
  const available=Math.max(160,height-(columns===2?70:98));
  const fixed=focus?1:8; // library, search, tasks, mode, catalog, cloud, sync, file
  const rows=Math.ceil((fixed+1+5)/columns);
  const hit=Math.max(columns===2?(height<265?22:height<300?26:31):35,Math.min(42,Math.floor(available/rows)-2));
  const limit=Math.max(2,Math.floor(available/(hit+2))*columns-fixed-Number(styled));
  const visible=ids.slice(0,limit);
  if(ids.includes(active)&&!visible.includes(active))visible[visible.length-1]=active;
  return {visible,columns,hit};
}
