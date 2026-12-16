import {availableRoom} from './dock-space-model.mjs';

// Screen coordinates, independent of canvas zoom. Keep overlays and focus
// targets on the roomier side of an undocked toolbar.
export function dockSpace(){
  const dock=document.querySelector<HTMLElement>('.nm-notebook');
  const area=availableRoom(innerWidth,innerHeight,dock?.dataset.dockSide,dock?.getBoundingClientRect());
  return area as {left:number;top:number;right:number;bottom:number};
}
