import {useLayoutEffect,type RefObject} from 'react';
import {dockSpace} from './dock-space';
import {placeFlyout,avoidSelection,fitSurface} from './dock-space-model.mjs';

export function useDockPanels(root:RefObject<HTMLDivElement|null>,panel:string|null,file:boolean,cloud:boolean,customize:boolean){
  useLayoutEffect(()=>{
    const dock=root.current;
    if(!dock)return;
    const doc=document.documentElement;
    const update=()=>{
      const room=dockSpace();
      for(const [key,n] of Object.entries({
        'room-top':room.top,'panel-x':room.left,'panel-y':Math.max(14,room.top),
        'room-right':innerWidth-room.right,'room-bottom':innerHeight-room.bottom,
        'room-width':room.right-room.left,'room-height':room.bottom-room.top
      })){
        const value=Math.round(n)+'px';
        if(doc.style.getPropertyValue('--nm-'+key)!==value)doc.style.setProperty('--nm-'+key,value);
      }
      const b=dock.getBoundingClientRect();
      doc.dataset.nmShortRoom=String(room.bottom-room.top<214);
      doc.dataset.nmShortTemplates=String(room.bottom-room.top<420);
      doc.dataset.nmCompactRoom=String(room.bottom-room.top<(innerWidth<540?345:275));
      const overlap=(dock.dataset.dockSide==='bottom'||dock.dataset.dockSide==='floating')&&dock.offsetWidth&&b.bottom>innerHeight-64&&
        (b.left<(document.querySelector('.excalidraw--mobile')?90:238)||b.right>innerWidth-65);
      doc.style.setProperty('--nm-footer-rise',overlap?Math.max(0,innerHeight-b.top-5)+'px':'0px');
    };
    const observer=new ResizeObserver(update);
    observer.observe(dock);
    update();
    window.addEventListener('resize',update);
    window.addEventListener('nm-dock-positioned',update);
    return()=>{observer.disconnect();window.removeEventListener('resize',update);window.removeEventListener('nm-dock-positioned',update);};
  },[root]);

  useLayoutEffect(()=>{
    const dock=root.current;
    if(!dock||(!file&&!panel&&!cloud&&!customize))return;
    const surface=customize?document.querySelector<HTMLElement>('.nm-tool-dialog'):
      cloud?document.querySelector<HTMLElement>('.nm-cloud-panel'):file?document.querySelector<HTMLElement>('.excalidraw .main-menu-trigger~.dropdown-menu'):
      dock.querySelector<HTMLElement>('.nm-fly:not([hidden])');
    if(!surface)return;
    const update=()=>{
      const trigger=dock.querySelector<HTMLElement>('.nm-strip [aria-expanded=true]')||
        document.querySelector<HTMLElement>('.nm-quick [data-command=params],.nm-quick [data-command=style]')||dock;
      const b=trigger.getBoundingClientRect();
      const room=dockSpace();
      const {width,height,scale}=fitSurface(room,surface.offsetWidth,surface.offsetHeight);
      // Keep the invoking button reachable even on a horizontally floating
      // strip in landscape. Only scale after the compact layout has reflowed.
      surface.style.transformOrigin='top left';
      surface.style.transform=scale===1?'none':'scale('+scale+')';
      const pos=placeFlyout(room,b,width,height,dock.dataset.dockSide,innerHeight);
      if(cloud||customize){
        surface.style.inset='auto';
        surface.style.margin='0';
        surface.style.top=Math.round(cloud?room.top:(room.top+room.bottom-height)/2)+'px';
        surface.style.left=Math.round(cloud?room.right-width:(room.left+room.right-width)/2)+'px';
        return;
      }
      if(panel==='inspector'&&dock.dataset.tool==='selection'){
        const bar=document.querySelector<HTMLElement>('.nm-quick[data-menu=main]');
        const selection=bar?.dataset.anchor?.split(',').map(Number);
        if(selection&&selection.length===4){
          const avoid=Array.from(document.querySelectorAll<HTMLElement>('.nm-quick')).map(n=>n.getBoundingClientRect());
          const next=avoidSelection(room,pos,width,height,selection,avoid);
          pos.x=next.x;pos.y=next.y;
        }
      }
      surface.style.setProperty('--popup-top',pos.y+'px');
      surface.style.setProperty('--popup-left',pos.x+'px');
    };
    update();
    const observer=new ResizeObserver(update);
    observer.observe(surface);observer.observe(dock);
    window.addEventListener('resize',update);
    window.addEventListener('nm-dock-positioned',update);
    return()=>{observer.disconnect();window.removeEventListener('resize',update);window.removeEventListener('nm-dock-positioned',update);};
  },[root,panel,file,cloud,customize]);
}
