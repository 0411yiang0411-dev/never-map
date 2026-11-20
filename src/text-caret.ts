// Resolve the browser's actual rendered glyph position, including wrapping,
// alignment, zoom and rotation, rather than estimating character widths.
export function placeContentCaret(editor:HTMLElement,x:number,y:number){
  const doc=document as Document & {caretPositionFromPoint?:(x:number,y:number)=>{offsetNode:Node;offset:number}|null;caretRangeFromPoint?:(x:number,y:number)=>Range|null};
  const position=doc.caretPositionFromPoint?.(x,y);
  let range:Range|null=null;
  if(position&&editor.contains(position.offsetNode)){range=document.createRange();range.setStart(position.offsetNode,position.offset);range.collapse(true);}
  if(!range){const found=doc.caretRangeFromPoint?.(x,y);if(found&&editor.contains(found.startContainer)){range=found.cloneRange();range.collapse(true);}}
  if(!range)return null;
  const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(range);return range;
}

export function placeTextareaCaret(textarea:HTMLTextAreaElement,x:number,y:number){
  const mirror=document.createElement('div'),computed=getComputedStyle(textarea);
  for(const property of computed)mirror.style.setProperty(property,computed.getPropertyValue(property));
  mirror.style.pointerEvents='auto';mirror.style.opacity='0';mirror.style.visibility='visible';
  mirror.setAttribute('aria-hidden','true');mirror.textContent=textarea.value+'\u200b';
  textarea.parentElement!.appendChild(mirror);
  try{
    mirror.scrollTop=textarea.scrollTop;mirror.scrollLeft=textarea.scrollLeft;
    const bounds=mirror.getBoundingClientRect();
    const range=placeContentCaret(mirror,Math.max(bounds.left+.5,Math.min(bounds.right-.5,x)),Math.max(bounds.top+.5,Math.min(bounds.bottom-.5,y)));
    let offset=x<bounds.left||y<bounds.top?0:textarea.value.length;
    if(range){const prefix=document.createRange();prefix.selectNodeContents(mirror);prefix.setEnd(range.startContainer,range.startOffset);offset=Math.min(textarea.value.length,prefix.toString().length);}
    textarea.focus({preventScroll:true});textarea.setSelectionRange(offset,offset);
  }finally{mirror.remove();}
}
