import {CaptureUpdateAction} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import {dockSpace} from './dock-space';
import {textRoom} from './side-text-tools.position.mjs';

// The native editor caps its width and height at the edge of the viewport.
// Its height is based on the canvas lines *before* that extra wrapping. Use
// the actual browser layout, even for Chinese IME input and late web fonts.
export function fitNativeEditor(box:HTMLTextAreaElement) {
  const fit=()=>{
    if(!box.isConnected)return;
    const {style}=box;
    // Excalidraw translates the scaled textarea around its old centre.
    // Height corrections must leave the first line at the same canvas point.
    const scale=style.transform.match(/scale\([^)]+\)/)?.[0] || 'scale(1)';
    const rotate=style.transform.match(/rotate\([^)]+\)/)?.[0] || 'rotate(0deg)';
    const x=parseFloat(style.width)/2||0, y=parseFloat(style.height)/2||0;
    style.setProperty('--nm-edit-transform',`${scale} translate(${x}px,${y}px) ${rotate} translate(${-x}px,${-y}px)`);
    box.dataset.nmFit='';
    style.removeProperty('--nm-edit-height');
    // Preserve auto-width text unless the viewport really clipped a line.
    delete box.dataset.nmWrap;
    if (style.whiteSpace==='pre' && box.scrollWidth>box.clientWidth+1)box.dataset.nmWrap='';
    const needed=box.scrollHeight;
    box.toggleAttribute('data-nm-expanded',needed>box.clientHeight);
    if(box.hasAttribute('data-nm-expanded'))style.setProperty('--nm-edit-height',`${needed+1}px`);
    box.scrollTop=0;
    box.scrollLeft=0;
    observer.takeRecords();
  };
  const observer=new MutationObserver(fit);
  observer.observe(box,{attributes:true,attributeFilter:['style']});
  box.addEventListener('input',fit);
  document.fonts?.addEventListener('loadingdone',fit);
  fit();
  return ()=>{
    observer.disconnect();
    box.removeEventListener('input',fit);
    document.fonts?.removeEventListener('loadingdone',fit);
    delete box.dataset.nmFit;
    delete box.dataset.nmExpanded;
    delete box.dataset.nmWrap;
    box.style.removeProperty('--nm-edit-height');
    box.style.removeProperty('--nm-edit-transform');
  };
}

// For notes taller than the display, follow the active line, not the last
// line. Only build a measurement mirror in that case.
function activeLine(box:HTMLElement){
  if(!(box instanceof HTMLTextAreaElement)){
    const sel=window.getSelection();
    if(!sel?.rangeCount||!box.contains(sel.focusNode))return;
    const range=sel.getRangeAt(0).cloneRange();
    range.collapse(false);
    return range.getClientRects()[0];
  }
  const mirror=document.createElement('div'),style=getComputedStyle(box);
  for(const property of style)mirror.style.setProperty(property,style.getPropertyValue(property));
  mirror.style.visibility='hidden';
  mirror.style.pointerEvents='none';
  mirror.setAttribute('aria-hidden','true');
  const offset=box.selectionDirection==='backward'?box.selectionStart:box.selectionEnd;
  const caret=document.createElement('span');
  caret.textContent='\u200b';
  mirror.textContent=box.value.slice(0,offset);
  mirror.appendChild(caret);
  mirror.appendChild(document.createTextNode(box.value.slice(offset)));
  box.parentElement!.appendChild(mirror);
  try{return caret.getBoundingClientRect();}
  finally{mirror.remove();}
}

export function keepEditorVisible(api:ExcalidrawImperativeAPI, box:HTMLElement) {
  const viewport=window.visualViewport;
  let frame=0;
  const reveal=()=>{
    if(!box.isConnected)return;
    const room=textRoom(dockSpace(),viewport);
    const rect=box.getBoundingClientRect();
    if(rect.right<=room.right && rect.left>=room.left && rect.top>=room.top && rect.bottom<=room.bottom)return;
    const wide=rect.width>room.right-room.left, tall=rect.height>room.bottom-room.top;
    const line=(wide||tall)?activeLine(box):undefined;
    const x=wide?line:rect, y=tall?line:rect;
    const dx=x?Math.max(0,room.left-x.left)-Math.max(0,x.right-room.right):0;
    const dy=y?Math.max(0,room.top-y.top)-Math.max(0,y.bottom-room.bottom):0;
    if(Math.abs(dx)<1 && Math.abs(dy)<1)return;
    const {scrollX,scrollY,zoom}=api.getAppState();
    api.updateScene({appState:{scrollX:scrollX+dx/zoom.value,scrollY:scrollY+dy/zoom.value},
      captureUpdate:CaptureUpdateAction.NEVER});
    window.dispatchEvent(new Event('nm-dock-positioned'));
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(reveal);};
  // Give the double-click its original screen coordinates before panning.
  frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(schedule);});
  box.addEventListener('input',schedule);
  box.addEventListener('keyup',schedule);
  viewport?.addEventListener('resize',schedule);
  return ()=>{
    cancelAnimationFrame(frame);
    box.removeEventListener('input',schedule);
    box.removeEventListener('keyup',schedule);
    viewport?.removeEventListener('resize',schedule);
  };
}
