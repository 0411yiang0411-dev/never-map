// Coordinates use CSS pixels, including the visual viewport offset on Android.
export function textRoom(room, viewport) {
  if (!viewport) return room;
  const left = Math.max(room.left, viewport.offsetLeft + 8);
  const top = Math.max(room.top, viewport.offsetTop + 8);
  const right = Math.min(room.right, viewport.offsetLeft + viewport.width - 8);
  const bottom = Math.min(room.bottom, viewport.offsetTop + viewport.height - 8);
  return { left, top, right, bottom };
}

// Prefer the dock side, then below the line, then the opposite edge. If a
// large note fills the viewport, pick the corner obscuring the least text.
export function textPanelPosition(room, editor, width, height, onRight = false) {
  const { left, top } = room;
  const endX = Math.max(left, room.right - width);
  const endY = Math.max(top, room.bottom - height);
  const near = onRight ? endX : left;
  const far = onRight ? left : endX;
  if (!editor) return { x: near, y: top, overlap: 0 };
  const gap = 10;
  const below = Math.max(top, Math.min(endY, editor.bottom + gap));
  const candidates = [[near, top], [near, below], [far, top], [far, below]];
  let best = { x: near, y: top, overlap: Infinity };
  for (const [x, y] of candidates) {
    const dx = Math.min(x + width, editor.right + gap) - Math.max(x, editor.left - gap);
    const dy = Math.min(y + height, editor.bottom + gap) - Math.max(y, editor.top - gap);
    const overlap = Math.max(0, dx) * Math.max(0, dy);
    if (overlap < best.overlap) best = { x, y, overlap };
    if (!overlap) break;
  }
  return best;
}
