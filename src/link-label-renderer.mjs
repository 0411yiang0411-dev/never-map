import {labelMetrics} from './link-label-model.mjs';

// Excalidraw 0.18 centres a label on the middle vertex and measures only
// horizontal span. Override these two operations only for our tagged labels,
// so native masking, selection, canvas and SVG export use identical bounds.
export function patchLinkLabels(code){
  const position=/"getBoundTextElementPosition",\s*\(([\w$]+),\s*([\w$]+),\s*[\w$]+\)\s*=>\s*\{\s*(?:const|let)\s+([\w$]+)\s*=\s*[\w$]+\.getPointsGlobalCoordinates\([^;]+;/;
  const width=/\(([\w$]+),\s*([\w$]+)\)\s*=>\s*\{\s*(?:const|let)\s*\{\s*width(?:\s*:\s*[\w$]+)?\s*\}\s*=\s*\1;\s*if\s*\([\w$]+\(\1\)\)\s*\{(?=\s*(?:let|const)\s+[\w$]+\s*=\s*\(\2\?\.fontSize\s*\?\?)/;
  if(!position.test(code)||!width.test(code))return null;
  return code.replace(position,(found,link,text,points)=>found+`
    if(${text}?.customData?.nmLinkLabel && ${points}.length>1){
      const __nmCenter=(${labelMetrics.toString()})(${points},${text}.fontSize,!!${link}.roundness&&!${link}.elbowed);
      return {x:__nmCenter.x-${text}.width/2,y:__nmCenter.y-${text}.height/2};
    }
  `).replace(width,(found,link,text)=>found+`
    if(${text}?.customData?.nmLinkLabel && ${link}.points?.length>1){
      return (${labelMetrics.toString()})(${link}.points,${text}.fontSize,!!${link}.roundness&&!${link}.elbowed).width;
    }
  `);
}

export function linkLabelRenderer(){
  let count=0;
  const patch=(code,id)=>{
    if(!id.replaceAll('\\','/').includes('@excalidraw/excalidraw/dist/')||!id.endsWith('.js'))return null;
    const patched=patchLinkLabels(code);
    return patched?{code:patched,map:null}:null;
  };
  return {
    name:'never-map-link-labels',enforce:'pre',
    config(){return {optimizeDeps:{rolldownOptions:{plugins:[{name:'never-map-link-label-dev',transform:patch}]}}};},
    buildStart(){count=0;},
    transform(code,id){const result=patch(code,id);if(result)count++;return result;},
    generateBundle(){if(count!==1)throw new Error('Expected exactly one Excalidraw connector label renderer. Check the pinned dependency.');}
  };
}
