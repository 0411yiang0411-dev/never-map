// Local, revision-scoped metadata only. IndexedDB can clone Maps without copying
// a second set of points, SVG images or attachments for every baseline.
const stamp = e => [e.version, e.versionNonce, e.index, e.fileId].join(':');
const visible = scene => (scene?.elements || []).filter(e => !e.isDeleted);
const appearance = scene => ({
  viewBackgroundColor: scene?.appState?.viewBackgroundColor || '#ffffff',
  theme: scene?.appState?.theme || 'light',
});

export function sceneSignature(scene) {
  const { viewBackgroundColor, theme } = appearance(scene);
  return JSON.stringify([viewBackgroundColor, theme, visible(scene).map(e => [e.id, stamp(e)])]);
}

function links(element) {
  // Treat shapes and their attached text, arrows, frames and groups as one
  // editing unit. Reject an ambiguous edit instead of breaking a binding.
  const ids = [element.id, element.containerId, element.frameId,
    element.startBinding?.elementId, element.endBinding?.elementId,
    ...(element.boundElements || []).map(b => b.id)];
  return [...ids.filter(Boolean).map(id => 'e:' + id),
    ...(element.groupIds || []).map(id => 'g:' + id)];
}

// Serialize geometry once before the first await. Deep cloning tens of thousands
// of freehand points just to serialize them afterwards blocks the UI thread.
export function prepareUpload(scene, revision) {
  const elements = JSON.stringify(scene.elements);
  const appState = JSON.stringify(appearance(scene));
  const expected = JSON.stringify(revision);
  const images = [];
  for (const id of new Set(visible(scene).filter(e => e.type === 'image').map(e => e.fileId))) {
    const file = scene.files[id];
    if (!id || !file?.dataURL) throw Object.assign(new Error('部分图片未载入，请确认图片后重试'), { status: 400 });
    images.push([id, { ...file }]);
  }
  return {
    images, signature: sceneSignature(scene), base: sceneBaseline(scene),
    // Each dynamic field, including free text and file metadata, is JSON encoded.
    body: files => `{"revision":${expected},"scene":{"elements":${elements},"appState":${appState},"files":${JSON.stringify(files)}}}`,
  };
}

export function sceneBaseline(scene) {
  const elements = visible(scene);
  const rows = new Map(elements.map(e => [e.id, { stamp: stamp(e), links: links(e) }]));
  return rows.size === elements.length ? { ...appearance(scene), rows } : null;
}

// A deleted element and a removed element are equivalent. Never select a winner
// by timestamp or by version alone, since two devices can edit version N to N+1.
export function mergeIndependent(base, local, remote) {
  if (!(base?.rows instanceof Map)) return null;
  const left = new Map(visible(local).map(e => [e.id, e]));
  const right = new Map(visible(remote).map(e => [e.id, e]));
  if (left.size !== visible(local).length || right.size !== visible(remote).length) return null;
  const appState = {};
  const a = appearance(local), b = appearance(remote);
  for (const key of Object.keys(a)) {
    if (a[key] !== b[key] && a[key] !== base[key] && b[key] !== base[key]) return null;
    appState[key] = a[key] !== base[key] ? a[key] : b[key];
  }

  const leftUnits = new Set(), rightUnits = new Set();
  const resolved = [];
  for (const id of new Set([...right.keys(), ...left.keys(), ...base.rows.keys()])) {
    const old = base.rows.get(id), l = left.get(id), r = right.get(id);
    const ls = l && stamp(l), rs = r && stamp(r);
    if (ls !== rs) {
      if (ls !== old?.stamp && rs !== old?.stamp) return null;
      const units = ls !== old?.stamp ? leftUnits : rightUnits;
      const changed = ls !== old?.stamp ? l : r;
      for (const link of old?.links || []) units.add(link);
      if (changed) for (const link of links(changed)) units.add(link);
    }
    const selected = ls !== old?.stamp ? l : r;
    if (selected) resolved.push(selected);
  }
  for (const unit of leftUnits) if (rightUnits.has(unit)) return null;

  // Excalidraw fractional indices define the stack order. Preserve a stable
  // remote-first order if two new objects occupy exactly the same position.
  if (resolved.every(e => typeof e.index === 'string')) {
    resolved.sort((first, second) => first.index < second.index ? -1 : first.index > second.index ? 1 : 0);
  }
  const files = {};
  for (const element of resolved) {
    if (element.type !== 'image') continue;
    const id = element.fileId;
    const l = local.files?.[id], r = remote.files?.[id];
    if (!id || !l && !r || l && r && l.dataURL !== r.dataURL) return null;
    files[id] = r || l;
  }
  return { elements: resolved, appState, files };
}
