export const isSide = side => side === 'left' || side === 'right';
const unit = value => Math.min(1, Math.max(0, value));

export function readPosition(raw) {
  const fallback = { side: 'bottom', x: .5, y: 1 };
  try {
    const pos = JSON.parse(raw);
    if (!['left', 'right', 'floating'].includes(pos?.side) ||
        !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return fallback;
    return { side: pos.side, x: unit(pos.x), y: unit(pos.y) };
  } catch { return fallback; }
}

// Separate enter and release distances prevent a shape flip on every pixel of
// jitter. The position of the pointer, not the long edge of the toolbar, wins.
export function dockSide(x, width, previous) {
  const edge = Math.min(44, width * .12);
  if (x <= edge || previous === 'left' && x < edge + 36) return 'left';
  if (x >= width - edge || previous === 'right' && x > width - edge - 36) return 'right';
  return 'floating';
}

// Store fractions of the available travel so rotations, tablet split view and
// mode changes can never restore a grip outside the visible area.
/** @param {{x:number,y:number}|null} [pointer] */
export function dockLocation(pos, bounds, size, pointer = null) {
  const dx = Math.max(0, bounds.right - bounds.left - size.width);
  const dy = Math.max(0, bounds.bottom - bounds.top - size.height);
  const x = pos.side === 'left' ? 0 : pos.side === 'right' ? 1 :
    pointer && dx ? unit((pointer.x - bounds.left) / dx) : unit(pos.x);
  // A full-height rail may shrink again when switching to the hand tool.
  // Use the final pointer position instead of a stale intermediate drag frame.
  const y = pointer ? unit((pointer.y - bounds.top) / (dy || Math.max(1, bounds.bottom - bounds.top))) : unit(pos.y);
  return {
    value: { side: pos.side, x, y },
    left: Math.round(bounds.left + dx * x),
    top: Math.round(bounds.top + dy * y),
  };
}
