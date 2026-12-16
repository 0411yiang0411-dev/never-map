import {useLayoutEffect,type RefObject} from 'react';

export function useDockPanels(root:RefObject<HTMLDivElement|null>,panel:string|null,file:boolean){
  useLayoutEffect(()=>{
    const dock=root.current;
    if(!dock||(!file&&!panel))return;
    const surface=file?document.querySelector<HTMLElement>('.excalidraw .main-menu-trigger~.dropdown-menu'):
      dock.querySelector<HTMLElement>('.nm-fly:not([hidden])');
    if(!surface)return;
    const update=()=>{
      const trigger=dock.querySelector<HTMLElement>('.nm-strip [aria-expanded=true]')||dock;
      const b=trigger.getBoundingClientRect();
      const h=surface.offsetHeight;
      const max=innerHeight-h-10;
      surface.style.setProperty('--popup-top',Math.round(Math.max(8,Math.min(b.top+(b.height-h)/2,max)))+'px');
    };
    update();
    const observer=new ResizeObserver(update);
    observer.observe(surface);observer.observe(dock);
    window.addEventListener('resize',update);
    return()=>{observer.disconnect();window.removeEventListener('resize',update);};
  },[root,panel,file]);
}
