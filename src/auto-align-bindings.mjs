// Excalidraw's selection usually contains the shape, not its bound label.
// Mirror native dragging: frame contents move along with the frame, then
// every bound label follows its owner. Use IDs to avoid double translation.
export function alignedSelection(elements, selected) {
  const picked = elements.filter(e => !e.isDeleted && selected[e.id]);
  if (!picked.length || (picked.length===1 && picked[0].customData?.nmLink)) return null;
  const ids = new Set(picked.map(e=>e.id));
  const frames = new Set(picked.filter(e=>e.type==='frame'||e.type==='magicframe').map(e=>e.id));
  if (frames.size) {
    for (const e of elements) if(!e.isDeleted && e.frameId && frames.has(e.frameId)) ids.add(e.id);
  }
  for (const e of elements) {
    if(!e.isDeleted && e.type==='text' && e.containerId && ids.has(e.containerId)) ids.add(e.id);
  }
  return {picked,ids};
}

export function translateAligned(elements,ids,dx,dy,update) {
  return elements.map(e=>!e.isDeleted && ids.has(e.id) ? update(e,{x:e.x+dx,y:e.y+dy}) : e);
}
