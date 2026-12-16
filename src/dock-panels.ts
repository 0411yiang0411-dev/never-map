import {useLayoutEffect,type RefObject} from 'react';

// Native menus and dock sheets use different DOM roots. Place them from the
// visible grip/trigger rather than assuming a fixed top or bottom toolbar.
export function useDockPanels(root:RefObject<HTMLDivElement|null>,panel:string|null,file:boolean,vertical:boolean){
  useLayoutEffect(()=>{
    const dock=root.current;
    if(!dock||(!file&&!panel))return;
    const surface=file?document.querySelector<HTMLElement>('.excalidraw .main-menu-trigger~.dropdown-menu'):
      panel==='inspector'?document.querySelector<HTMLElement>('.excalidraw .selected-shape-actions .App-menu__left'):
      dock.querySelector<HTMLElement>('.nm-fly:not([hidden])');
    if(!surface)return;
    const trigger=dock.querySelector<HTMLElement>(file?'.nm-file-button':panel==='tools'?'.nm-all':panel==='mode'?'.nm-mode-switch':'.nm-ink');
    const update=()=>{
      const edge=dock.dataset.dockSide;
      const rect=dock.getBoundingClientRect();
      const btn=trigger?.getBoundingClientRect()||rect;
      const pad=10,gap=8;
      const ww=document.documentElement.clientWidth,hh=innerHeight;
      const side=edge==='left'||edge==='right';
      const up=rect.top>hh-rect.bottom;
      const bottom=hh-(side||edge==='floating'?64:pad);
      const room=side?bottom-pad:(up?rect.top:bottom-rect.bottom)-pad-gap;
      const width=side?(edge==='left'?ww-rect.right:rect.left)-pad-gap:ww-2*pad;
      surface.style.setProperty('--popup-width',Math.max(120,width)+'px');
      surface.style.setProperty('--popup-height',Math.max(84,room)+'px');
      const w=surface.offsetWidth,h=surface.offsetHeight;
      const x=side?(edge==='left'?rect.right+gap:rect.left-w-gap):
        file?btn.right-w+4:(btn.left+btn.right-w)/2;
      const y=side?(btn.top+btn.bottom-h)/2:up?rect.top-gap-h:rect.bottom+gap;
      surface.style.setProperty('--popup-left',Math.round(Math.max(pad,Math.min(x,ww-pad-w)))+'px');
      surface.style.setProperty('--popup-top',Math.round(Math.max(pad,Math.min(y,bottom-h)))+'px');
    };
    update();
    const observer=new ResizeObserver(update);
    observer.observe(surface);observer.observe(dock);
    window.addEventListener('resize',update);
    window.addEventListener('nm-dock-positioned',update);
    return()=>{observer.disconnect();window.removeEventListener('resize',update);window.removeEventListener('nm-dock-positioned',update);};
  },[root,panel,file,vertical]);
}
