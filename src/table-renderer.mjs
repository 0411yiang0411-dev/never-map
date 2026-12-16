// Pinned to Excalidraw 0.18.0, like scripts/stable-pen-renderer.mjs.
// Keep the scene, image cache and export path untouched. The HTML editor is the
// only copy of this table that should be visible while it owns the static canvas.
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
      const __nmEditing=${canvas}.dataset.nmEditingTable;
      if(__nmEditing)${visible}=${visible}.filter(el=>el.id!==__nmEditing||!el.customData?.richTable);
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
