import {patchNodeDrag} from './auto-align-bindings.mjs';

// Excalidraw 0.18 uses every vertex of a polyline as a handle. An automatic
// path still needs every vertex for painting, binding and positioning text.
// Restrict the editor's controls, not the underlying geometry. Both the dev
// and the minified variants are checked against the installed dependency.
export function patchEndpointEditor(code){
  const core=code.includes('static getPointIndexUnderCursor(');
  const ui=code.includes('maybeCacheVisibleGaps(')&&code.includes('.getEditorMidPoints(');
  if(!core&&!ui)return null;
  const dev=code.includes('isElbowArrow(');
  const swap=(debug,prod,fn)=>{
    const token=dev?debug:prod;
    if(code.split(token).length!==2)throw new Error('Unexpected Excalidraw connector hook: '+token);
    code=code.replace(token,()=>fn(token));
  };
  if(core){
    // Skip the internal indices, including coincident points near a port.
    swap('while (--idx > -1) {\n      const p = pointHandles[idx];',
      'for(;--s>-1;){let d=a[s];',s=>s.replace('{',dev?
        '{if(element.customData?.nmLink && idx!==0 && idx!==pointHandles.length-1) continue;':
        '{if(t.customData?.nmLink&&s!==0&&s!==a.length-1)continue;'));
    swap('"getEditorMidPoints", (element, elementsMap, appState) => {',
      '"getEditorMidPoints",(t,n,r)=>{',s=>s+'if('+(dev?'element':'t')+'.customData?.nmLink)return [];');
    swap('if (!element) {\n    return null;\n  }\n  const clickedPointIndex =',
      'if(!a)return null;let s=K.getPointIndexUnderCursor',s=>s.replace(')',dev?' || element.customData?.nmLink)':'||a.customData?.nmLink)'));
    // Advanced point editing, including Alt-hover and marquee selection.
    swap('isElbowArrow(element) && index !== 0 && index !== element.points.length - 1',
      'X(d)&&E!==0&&E!==d.points.length-1',s=>s.replace(dev?'isElbowArrow(element)':'X(d)',dev?'(isElbowArrow(element)||element.customData?.nmLink)':'(X(d)||d.customData?.nmLink)'));
    swap('isElbowArrow(element) && !linearElementEditor.pointerDownState.lastClickedIsEndPoint',
      'X(l)&&!a.pointerDownState.lastClickedIsEndPoint',s=>s.replace(dev?'isElbowArrow(element)':'X(l)',dev?'(isElbowArrow(element)||element.customData?.nmLink)':'(X(l)||l.customData?.nmLink)'));
    swap('event.altKey && appState.editingLinearElement)', 't.altKey&&s.editingLinearElement)',
      s=>s.slice(0,-1)+'&&!'+(dev?'element':'p')+'.customData?.nmLink)');
    swap('if (!element) {\n      return appState.editingLinearElement;',
      'if(!c)return a.editingLinearElement;',s=>s.replace(')','||'+(dev?'element':'c')+'.customData?.nmLink)'));
    // Single selection has no bounding rectangle, rotation or resize areas.
    swap('const element = elements[0];\n  if (isElbowArrow(element)) {\n    return false;',
      'let n=e[0];return X(n)?!1:ae(n)?n.points.length>2:!0',
      s=>s.replace(dev?'isElbowArrow(element)':'X(n)',dev?'isElbowArrow(element)||element?.customData?.nmLink':'X(n)||n?.customData?.nmLink'));
    swap('if (!appState.selectedElementIds[element.id]) {\n    return false;\n  }\n  const { rotation:',
      'if(!n.selectedElementIds[e.id])return!1;let{rotation:',s=>s.replace(')','||'+(dev?'element':'e')+'.customData?.nmLink)'));
  }
  if(ui){
    swap('isElbowArrow(element) && idx !== 0 && idx !== points.length - 1',
      'ee(t)&&s!==0&&s!==n.length-1',s=>s.replace(dev?'isElbowArrow(element)':'ee(t)',dev?'(isElbowArrow(element)||element.customData?.nmLink)':'(ee(t)||t.customData?.nmLink)'));
    // Native point dragging has already handled either end at this point.
    // Leave click selection, double-click labels and group dragging intact.
    swap('if (selectedElements.every((element) => element.locked)) {\n          return;',
      'if(p.every(b=>b.locked))return;let u=p.find',s=>s.replace('(',dev?'(selectedElements.length===1 && selectedElements[0].customData?.nmLink || ':'(p.length===1&&p[0].customData?.nmLink||'));
  }
  return code;
}

export function endpointRenderer(){
  let count=0;
  const patch=(code,id)=>{
    if(!id.replaceAll('\\','/').includes('@excalidraw/excalidraw/dist/')||!id.endsWith('.js'))return null;
    const patched=patchEndpointEditor(code);
    if(!patched)return null;
    const guarded=patchNodeDrag(patched);
    if(!guarded)throw new Error('Missing Excalidraw drag guard');
    return {code:guarded,map:null};
  };
  return {
    name:'never-map-endpoint-editor',enforce:'pre',
    config(){return {optimizeDeps:{rolldownOptions:{plugins:[{name:'never-map-endpoint-dev',transform:patch}]}}};},
    buildStart(){count=0;},
    transform(code,id){const result=patch(code,id);if(result)count++;return result;},
    generateBundle(){if(count!==2)throw new Error('Expected Excalidraw linear editor and interaction renderer');}
  };
}
