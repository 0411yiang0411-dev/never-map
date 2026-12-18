import {fitRichFrame} from './rich-layout.mjs';

// Keep the editable text separate from the wrapped rendering. Reflowing a
// previous rendering would permanently convert soft wraps to hard breaks.
export function plainTextFrame(source,box,edge,measure){
  if(![box.x,box.y,box.width,box.height].every(Number.isFinite)||box.width<=0||box.height<=0){
    throw new Error('文字框尺寸无效，请重新拖动');
  }
  const originalText=source.originalText||source.text;
  const draw=(requested,minHeight)=>{
    const width=Math.max(source.fontSize,requested);
    const measured=measure(originalText,width);
    return {width,height:Math.max(minHeight,measured.height),text:measured.text};
  };
  // Native text does not have the bitmap size restriction of rich notes.
  const {x,y,layout}=fitRichFrame(box,edge,source.angle,draw,Number.MAX_SAFE_INTEGER/4);
  return {x,y,width:layout.width,height:layout.height,text:layout.text,originalText,autoResize:false};
}
