import {CaptureUpdateAction,newElementWith,restoreElements} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import type {ExcalidrawElement} from '@excalidraw/excalidraw/element/types';
import {plainTextFrame} from './text-box-model.mjs';
import {resizeRichNote} from './rich-notes';

export async function commitTextBox(api:ExcalidrawImperativeAPI,source:ExcalidrawElement,
  box:{x:number;y:number;width:number;height:number},edge:string){
  if(source.type==='image'&&source.customData?.richNote)return resizeRichNote(api,source,box,edge);
  if(source.type!=='text'||source.containerId||source.locked||source.isDeleted||api.getAppState().viewModeEnabled)return;
  const elements=api.getSceneElementsIncludingDeleted();
  const current=elements.find(e=>e.id===source.id);
  if(current?.type!=='text'||current.isDeleted||current.locked||current.containerId||
     current.version!==source.version||current.versionNonce!==source.versionNonce){
    throw new Error('文字已更改，请重新选择后调整');
  }
  const frame=plainTextFrame(current,box,edge,(text:string,width:number)=>{
    // Excalidraw 0.18 runs its native wrapping pass only inside the binding
    // repair pass. Measure a detached copy and never repair the real scene.
    const [measured]=restoreElements([{
      ...current,frameId:null,boundElements:null,groupIds:[],index:null,
      text,originalText:text,width,autoResize:false
    }],null,{refreshDimensions:true,repairBindings:true});
    if(measured?.type!=='text')throw new Error('无法计算文字尺寸，请重试');
    return measured;
  });
  if(current.x===frame.x&&current.y===frame.y&&current.width===frame.width&&
     current.height===frame.height&&current.text===frame.text)return current;
  const replacement=newElementWith(current,frame);
  api.updateScene({
    elements:elements.map(e=>e===current?replacement:e),
    captureUpdate:CaptureUpdateAction.IMMEDIATELY
  });
  return replacement;
}
