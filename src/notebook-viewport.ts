import {CaptureUpdateAction, getCommonBounds} from '@excalidraw/excalidraw';
import type {ExcalidrawElement} from '@excalidraw/excalidraw/element/types';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';

const pending = new WeakMap<ExcalidrawImperativeAPI, number>();

/** Fit only the requested content, leaving room for the controls that remain after the dialog closes. */
export function frameNotebook(
  api: ExcalidrawImperativeAPI,
  elements: readonly ExcalidrawElement[],
  selected: boolean,
  maxZoom: number,
): void {
  const previous = pending.get(api);
  if (previous !== undefined) cancelAnimationFrame(previous);
  // Excalidraw mounts its selection inspector in the same React update as our dialog dismissal.
  pending.set(api, requestAnimationFrame(() => {
    pending.delete(api);
    const state = api.getAppState();
    const {offsetLeft, offsetTop, width, height} = state;
    if (width <= 0 || height <= 0) return;
    const scene = new Map(api.getSceneElements().map(el => [el.id, el]));
    const targets = elements.flatMap(el => {
      const current = scene.get(el.id);
      return current && !current.isDeleted ? [current] : [];
    });
    if (!targets.length) return;

    let left = offsetLeft, top = offsetTop, right = left + width, bottom = top + height;
    // Wrappers such as App-bottom-bar span the entire mobile viewport. Only their
    // visible tool islands occupy screen space.
    const boxes = (selector: string) => Array.from(document.querySelectorAll(selector))
      .filter(node => getComputedStyle(node).visibility !== 'hidden')
      .map(node => node.getBoundingClientRect())
      .filter(b => b.width && b.height && b.right > offsetLeft && b.left < offsetLeft + width &&
        b.bottom > offsetTop && b.top < offsetTop + height);
    for (const b of boxes('.excalidraw .App-toolbar.Island, .excalidraw .HintViewer'))
      top = Math.max(top,b.bottom);
    for (const b of boxes('.excalidraw .App-bottom-bar .App-toolbar, .excalidraw .App-menu_bottom, .nm-notebook[data-dock-side=bottom], .nm-tip, .nm-sync-status'))
      bottom = Math.min(bottom,b.top);
    for (const b of boxes('.nm-notebook[data-dock-side=left]')) left=Math.max(left,b.right);
    for (const b of boxes('.nm-notebook[data-dock-side=right]')) right=Math.min(right,b.left);
    if (selected) {
      for (const b of boxes('.excalidraw .App-menu__left'))
        if (b.right < right && b.bottom > top && b.top < bottom) left = Math.max(left,b.right);
    }
    for (const b of boxes('.excalidraw .sidebar'))
      if (b.left > left && b.bottom > top && b.top < bottom) right = Math.min(right,b.left);

    const pad = Math.min(22, Math.max(9, Math.min(width,height) * .026));
    const active = selected && targets.find(e => e.customData?.mapNode && state.selectedElementIds[e.id]);
    function view(items: readonly ExcalidrawElement[]) {
      const [x1,y1,x2,y2] = getCommonBounds(items, scene);
      const w = Math.max(1,x2-x1), h = Math.max(1,y2-y1);
      const middleX = (x1+x2)/2;
      let cx = (left+right)/2;
      let fit = Math.min(maxZoom, (right-left-2*pad)/w, (bottom-top-2*pad)/h);
      if (active) {
        // The branch button needs an 18px gap, its 40px hit area and a 10px outer margin.
        const end = active.x+active.width;
        fit = Math.min(fit, (right-left-pad-68)/Math.max(1,end-x1));
        cx = Math.min(cx, right-68-(end-middleX)*fit);
      }
      const zoom = Math.max(.1, Math.floor(fit*100)/100);
      const scrollX = (cx-offsetLeft)/zoom-middleX;
      const scrollY = ((top+bottom)/2-offsetTop)/zoom-(y1+y2)/2;
      return {scrollX,scrollY,zoom};
    }
    let frame = view(targets);
    const parent = active && targets.find(e => e.id !== active.id && e.customData?.mapNode);
    if (parent) {
      const family = [...targets];
      for (const ref of parent.boundElements || []) {
        const arrow = scene.get(ref.id);
        if (arrow?.type !== 'arrow' || arrow.startBinding?.elementId !== parent.id || !arrow.endBinding) continue;
        const child = scene.get(arrow.endBinding.elementId);
        if (child?.customData?.mapNode) family.push(child);
      }
      // Preserve nearby siblings without shrinking a large tree to a thumbnail.
      const wider = view(family);
      if (wider.zoom >= Math.max(.42,frame.zoom*.65)) frame = wider;
    }
    const {zoom,scrollX,scrollY} = frame;
    if (![zoom,scrollX,scrollY].every(Number.isFinite)) return;
    api.updateScene({
      appState: {scrollX,scrollY,zoom:{value:zoom as typeof state.zoom.value}},
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }));
}
