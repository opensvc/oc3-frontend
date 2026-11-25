/** Where a menu opens from its button: on its left or right edge, below or above it. */
export interface MenuPlacement {
  x: "left" | "right";
  y: "below" | "above";
}

/**
 * The box a menu must stay in: the window, cut by the ancestors of the button
 * that clip or scroll their content. A menu crossing the edge of a panel that
 * scrolls would widen or lengthen it, and show a scroll bar.
 */
export function clipBox(from: Element): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const box = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  for (let e = from.parentElement; e !== null; e = e.parentElement) {
    const style = getComputedStyle(e);
    if (/(auto|scroll|hidden|clip)/.test(style.overflowX + style.overflowY)) {
      const r = e.getBoundingClientRect();
      box.left = Math.max(box.left, r.left);
      box.top = Math.max(box.top, r.top);
      box.right = Math.min(box.right, r.right);
      box.bottom = Math.min(box.bottom, r.bottom);
    }
  }
  return box;
}

/**
 * Where a menu of that size opens from a button at `anchor`, in `box`: below
 * and from its left edge by default; from its right edge when it would cross
 * the right of the box, above when it would cross the bottom and the room
 * above is larger.
 */
export function menuPlacement(
  anchor: { left: number; right: number; top: number; bottom: number },
  size: { width: number; height: number },
  box: { left: number; top: number; right: number; bottom: number },
): MenuPlacement {
  const x =
    anchor.left + size.width > box.right && anchor.right - size.width >= box.left
      ? "right"
      : "left";
  const below = box.bottom - anchor.bottom;
  const above = anchor.top - box.top;
  const y = size.height > below && above > below ? "above" : "below";
  return { x, y };
}
