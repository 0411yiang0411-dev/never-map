// Compact row outside the selection. The top resize/rotate handles need more
// space than the bottom handles. Keep one row even in narrow split-screen views.
export function placeQuickBar(bounds, room, w, h, nearby=[]){
  const [x1,y1,x2,y2]=bounds;
  const {left,right,top,bottom}=room;
  if(x1>=right||x2<left||y1>=bottom||y2<top||bottom-top<h||right-left<40)return null;
  const center=(Math.max(x1,left)+Math.min(x2,right))/2;
  const width=Math.min(w,right-left);
  const x=Math.round(Math.max(left,Math.min(center-width/2,right-width)));
  const above=y1-33-h,below=y2+17;
  const labels=nearby.filter(([l,,r])=>l<x+width&&r>x);
  function clear(y,step) {
    for(let distance=0;distance<=68;distance+=4){
      const next=y+step*distance;
      if(next<top||next+h>bottom)break;
      if(!labels.some(([,t,,b])=>t<next+h&&b>next))return Math.round(next);
    }
  }
  const up=clear(above,-1);
  if(up!=null)return {x,y:up,side:'top'};
  const down=clear(below,1);
  if(down!=null)return {x,y:down,side:'bottom'};
  if(above>=top)return {x,y:Math.round(above),side:'top'};
  if(below+h<=bottom)return {x,y:Math.round(below),side:'bottom'};
  // A very large selection can fill the screen. Dock on the farthest edge.
  return {x,y:Math.round((y1+y2)/2>(top+bottom)/2?top:bottom-h),side:'edge'};
}
export function primaryActions(roots,locked,grouped){
  if(locked)return ['unlock'];
  if(roots.length>1)return [grouped?'ungroup':'group',...grouped?[]:['align'],'style','duplicate','more'];
  const el=roots[0];
  if(!el)return [];
  if((el.type==='arrow'||el.type==='line')&&!el.customData?.neverMapPen)return ['label','style','duplicate','delete','more'];
  const editable=['rectangle','ellipse','diamond','text','arrow'].includes(el.type)||el.customData?.richTable||el.customData?.richNote;
  return [...(editable?['edit']:[]),'style','duplicate','delete','more'];
}
