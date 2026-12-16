const viewKey='never-map:board-library:view:v1';

export function readBoardView(storage){
  try{return (storage??localStorage).getItem(viewKey)==='list'?'list':'gallery';}
  catch{return 'gallery';}
}

export function saveBoardView(view,storage){
  try{(storage??localStorage).setItem(viewKey,view);return true;}
  catch{return false;}
}

// Only the space remaining after the parent controls, filters and alerts is
// available. Compute whole rows, then reserve the pager only if it is needed.
// Keep the first board of the current page in view on rotation or mode change.
export function boardPage(width,height,count,anchor,view){
  const list=view==='list';
  const columns=list?1:width>=870?4:width>=618?3:width>=307?2:1;
  const gap=list?2:width<440?8:10;
  const ideal=list?56:width<440?158:170;
  const fit=space=>Math.max(1,Math.floor((space+gap)/(ideal+gap)));
  const pager=count>(!list&&height<130?1:fit(height)*columns)?(height<120?34:42):0;
  const inline=pager>0&&height<76;
  const available=Math.max(1,inline?height:height-pager);
  // Very short landscape displays use a side-by-side thumbnail with actions.
  const compact=!list&&available<130;
  const cols=compact?1:columns;
  const rows=compact?1:fit(available);
  const size=rows*cols;
  const pages=Math.max(1,Math.ceil(count/size));
  const page=Math.max(0,Math.min(pages-1,Math.floor(anchor/size)));
  const start=page*size;
  const rowHeight=Math.max(1,Math.min(list?72:compact?118:264,Math.floor((available-(rows-1)*gap)/rows)));
  return {cols,gap,pager,inline,size,pages,page,start,end:Math.min(count,start+size),rowHeight,compact};
}
