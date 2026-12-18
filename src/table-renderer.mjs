// Pinned to Excalidraw 0.18.0, like scripts/stable-pen-renderer.mjs.
// DOM annotations and inline editors own the visible copy on the canvas.
// Keep all elements in the scene and in the normal export path.
export function patchTableRenderer(code){
  const normal=/\b(_renderStaticScene)\s*=\s*\(\s*(\{\s*canvas,\s*rc,\s*elementsMap,\s*allElementsMap,\s*visibleElements,\s*scale,\s*appState,\s*renderConfig\s*\})\s*\)\s*=>\s*\{/;
  const packed=/([\w$]+)=\((\{canvas:([\w$]+),rc:[\w$]+,elementsMap:[\w$]+,allElementsMap:[\w$]+,visibleElements:([\w$]+),scale:[\w$]+,appState:[\w$]+,renderConfig:([\w$]+)\})\)=>\{(?=if\([\w$]+===null\)return;let\{renderGrid:)/;
  const hit=code.match(normal)||code.match(packed);
  if(!hit)return null;
  const [,fn,args,canvas='canvas',visible='visibleElements',config='renderConfig']=hit;
  return code.replace(hit[0],()=>`${fn}=__nmRenderInput=>{
    let ${args}=__nmRenderInput;
    if(${canvas} && !${config}.isExporting && ${canvas}.classList?.contains('static')){
      ${canvas}.__nmRedrawTables=()=>${fn}(__nmRenderInput);
      const {nmEditingTable,nmEditingNote}=${canvas}.dataset;
      const __nmHide=el=>el.type==='text'&&el.customData?.nmPin||
        nmEditingTable&&el.id===nmEditingTable&&el.customData?.richTable||
        nmEditingNote&&el.id===nmEditingNote&&el.customData?.richNote;
      if(${visible}.some(__nmHide))${visible}=${visible}.filter(el=>!__nmHide(el));
    }
  `);
}

export function tableRenderer(){
  let count=0;
  const patch=(code,id)=>{
    if(!id.replaceAll('\\','/').includes('@excalidraw/excalidraw/dist/')||!id.endsWith('.js'))return null;
    const result=patchTableRenderer(code);
    return result?{code:result,map:null}:null;
  };
  return {
    name:'never-map-table-renderer',enforce:'pre',
    config(){return {optimizeDeps:{rolldownOptions:{plugins:[{name:'never-map-table-dev',transform:patch}]}}};},
    buildStart(){count=0;},
    transform(code,id){const result=patch(code,id);if(result)count++;return result;},
    generateBundle(){if(count!==1)throw new Error('Expected one pinned Excalidraw static table renderer. Review the dependency before deploying.');}
  };
}
