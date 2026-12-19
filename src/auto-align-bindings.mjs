import {captionOrigin} from './map-captions.mjs';

// The native dragger owns both movement and snapping. These small guards run
// inside its existing gesture, before it commits any coordinates. They must
// not write a second scene in response to onChange.
export function isPress(origin,point,zoom){
  return Math.hypot(point.x-origin.x,point.y-origin.y)*zoom<3;
}
export function stableReference(e){
  if(e.containerId||e.customData?.nmPin||e.customData?.nmLinkLabel)return false;
  if(e.type!=='arrow'&&e.type!=='line')return true;
  // A route is derived from its nodes and cannot be a ruler for those nodes.
  return !(e.startBinding||e.endBinding||e.customData?.nmLink||e.customData?.nmMapLink);
}

// Match only the two relevant chunks in the pinned dev and production bundles.
// A dependency change must fail the build rather than silently lose a guard.
export function patchNodeDrag(code){
  const core=code.includes('static getPointIndexUnderCursor(');
  const app=code.includes('maybeCacheVisibleGaps(')&&code.includes('.getEditorMidPoints(');
  if(!core&&!app)return null;
  const dev=code.includes('isElbowArrow(');
  const replace=(plain,minified,write)=>{
    const token=dev?plain:minified;
    if(code.split(token).length!==2)throw new Error('Unexpected Excalidraw drag hook: '+token);
    code=code.replace(token,()=>write(token));
  };
  if(core){
    replace('!(element.frameId && selectedFrames.includes(element.frameId))',
      '!(i.frameId&&o.includes(i.frameId))',
      s=>s+'&&('+stableReference.toString()+')('+(dev?'element':'i')+')');
    // Derive the origin of a centered caption from the same immutable
    // pointer-down snapshot as the parent. Apply the drag delta exactly once.
    replace('const originalElement = pointerDownState.originalElements.get(element.id) ?? element;',
      'let r=e.originalElements.get(t.id)??t,o=r.x+n.x,i=r.y+n.y;',
      ()=>dev?
        'const originalElement=('+captionOrigin.toString()+')(pointerDownState.originalElements.get(element.id)??element,pointerDownState.originalElements);':
        'let r=('+captionOrigin.toString()+')(e.originalElements.get(t.id)??t,e.originalElements),o=r.x+n.x,i=r.y+n.y;');
  }
  if(app){
    // Point dragging, handles and freehand drawing take separate code paths.
    // Only suppress hand jitter before the first real selection movement.
    replace('const selectedElementsHasAFrame = selectedElements.find(',
      'let u=p.find(b=>ie(b)),h=this.getTopLayerFrameAtSceneCoords(n)',
      s=>{
        const state=dev?'pointerDownState':'t',point=dev?'pointerCoords':'n';
        return 'if(!'+state+'.drag.hasOccurred&&('+isPress.toString()+')('+state+'.origin,'+point+',this.state.zoom.value))return;'+s;
      });
  }
  return code;
}
