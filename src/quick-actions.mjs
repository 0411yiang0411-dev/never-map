import { flushSync } from 'react-dom';

// Keep Excalidraw in charge of undo history, bindings, frame children, files,
// and fractional indices. Its public API exposes no executeAction in 0.18.
export function quickActionShortcut(action, darwin) {
  const command = darwin ? { metaKey: true } : { ctrlKey: true };
  const edge = darwin ? { altKey: true } : { shiftKey: true };
  switch (action) {
    case 'edit': return { key: 'Enter', code: 'Enter' };
    case 'delete': return { key: 'Delete', code: 'Delete' };
    case 'duplicate': return { key: 'd', code: 'KeyD', ...command };
    case 'group': return { key: 'g', code: 'KeyG', ...command };
    case 'ungroup': return { key: 'G', code: 'KeyG', ...command, shiftKey: true };
    case 'front': return { key: ']', code: 'BracketRight', ...command, ...edge };
    case 'back': return { key: '[', code: 'BracketLeft', ...command, ...edge };
    case 'lock':
    case 'unlock': return { key: 'L', code: 'KeyL', ...command, shiftKey: true };
    default: return null;
  }
}

export function quickSelection(elements, app) {
  const ids = app.selectedElementIds;
  const selected = elements.filter(e => !e.isDeleted && ids[e.id]);
  const roots = selected.filter(e => e.type !== 'text' || !e.containerId || !ids[e.containerId]);
  const locked = elements.some(e => !e.isDeleted && e.locked && (ids[e.id] ||
    (e.type === 'text' && ids[e.containerId]) || (e.frameId && ids[e.frameId])));
  return { roots, locked };
}

function editEmbedded(root, app, target, elements) {
  const canvas = root.querySelector('canvas.interactive');
  if (!canvas || !target.customData?.richTable && !target.customData?.richNote) return false;
  const x = target.x + target.width / 2;
  const y = target.y + target.height / 2;
  // The existing inline table editor uses the topmost table at the click.
  // A command must never accidentally open an overlapping, unselected table.
  const table = [...elements].reverse().find(e => !e.isDeleted && e.type === 'image' &&
    e.customData?.richTable && x >= e.x && x <= e.x + e.width && y >= e.y && y <= e.y + e.height);
  if (table && table.id !== target.id) return false;
  const event = new MouseEvent('dblclick', {
    bubbles: true, cancelable: true, view: window, detail: 2,
    clientX: (x + app.scrollX) * app.zoom.value + app.offsetLeft,
    clientY: (y + app.scrollY) * app.zoom.value + app.offsetTop,
  });
  // Existing document capture listeners open the inline editors. If a listener
  // is not ready, don't let the event fall through to native image cropping.
  const preventCrop = e => { if (e === event) e.stopPropagation(); };
  canvas.addEventListener('dblclick', preventCrop, true);
  try { canvas.dispatchEvent(event); }
  finally { canvas.removeEventListener('dblclick', preventCrop, true); }
  return event.defaultPrevented;
}

/**
 * @param {import('@excalidraw/excalidraw/types').ExcalidrawImperativeAPI} api
 * @param {string} action
 * @returns {void}
 */
export function runQuickAction(api, action) {
  const app = api.getAppState();
  const root = document.querySelector('.canvas .excalidraw');
  if (!root || app.viewModeEnabled || app.openDialog || app.editingTextElement ||
      app.editingLinearElement || app.croppingElementId || app.selectedElementsAreBeingDragged ||
      app.resizingElement || app.newElement || app.multiElement ||
      document.documentElement.dataset.nmInking === 'true' ||
      document.querySelector('dialog[open],.canvas-name-modal,.nm-cloud-panel,.inline-rich-editor,.nm-table-inline,textarea.excalidraw-wysiwyg')) return;
  const elements = api.getSceneElements();
  const { roots, locked } = quickSelection(elements, app);
  const notice = message => { api.setToast({ message, duration: 2200 }); };
  // Ctrl+Shift+L without a selection would unlock the entire scene.
  if (!roots.length) return;
  if (locked && action !== 'unlock') {
    if (action !== 'lock') notice('请先解锁选中的元素');
    return;
  }
  if (action === 'unlock' && !locked || action === 'group' && roots.length < 2 ||
      action === 'ungroup' && !Object.values(app.selectedGroupIds || {}).some(Boolean)) return;
  if (action === 'edit') {
    if (roots.length !== 1) return;
    const target = roots[0];
    if (target.type === 'image') {
      if (!editEmbedded(root, app, target, elements)) notice('请双击要编辑的表格或笔记');
      return;
    }
    if (!['text','rectangle','diamond','ellipse','arrow'].includes(target.type)) return;
    // A lasso includes both a shape and its label. Enter requires a single
    // selected root. Normalize the selection without changing the drawing or
    // leaving the original tap's user activation (needed by soft keyboards).
    if (elements.some(e => e.id !== target.id && app.selectedElementIds[e.id])) {
      flushSync(() => api.updateScene({
        appState: { selectedElementIds: { [target.id]: true } }, captureUpdate: 'NEVER',
      }));
    }
  }
  const shortcut = quickActionShortcut(action, /Mac|iPod|iPhone|iPad/.test(navigator.platform));
  if (!shortcut) return;
  root.focus({ preventScroll: true });
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...shortcut });
  root.dispatchEvent(event);
  if (!event.defaultPrevented) notice('当前选区无法执行此操作');
}
