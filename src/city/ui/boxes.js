// Boxes on the screen: where the focus of a gamepad goes next, and words over heads that make room for each other.

/** Which box {left, top, right, bottom} lies nearest in a direction: its number, or -1. What is off to the side counts as three times as far. */
export function nearest(from, boxes, [dx, dy]) {
  const mid = b => [(b.left + b.right) / 2, (b.top + b.bottom) / 2], [x, y] = mid(from), gap = (a0, a1, b0, b1) => Math.max(0, b0 - a1, a0 - b1);
  let best = -1, least = Infinity;
  boxes.forEach((b, i) => {
    const [u, v] = mid(b), ahead = (u - x) * dx + (v - y) * dy; if (ahead < 4) return;
    const far = ahead + 3 * (dx ? gap(from.top, from.bottom, b.top, b.bottom) : gap(from.left, from.right, b.left, b.right)) + .2 * Math.abs(dx ? v - y : u - x);
    if (far < least) { least = far; best = i; }
  });
  return best;
}

/** How far up each bubble {x, bottom, w, h} has to go, so that none lies on another. The first ones stay where they are. */
export function stack(boxes, gap = 8) {
  const laid = [];
  return boxes.map(({x, bottom, w, h}) => {
    let up = 0, hit;
    const on = b => Math.abs(b.x - x) < (b.w + w) / 2 && bottom - up > b.top - gap && bottom - up - h < b.bottom + gap;
    while ((hit = laid.find(on))) up = bottom - hit.top + gap;
    laid.push({x, w, bottom: bottom - up, top: bottom - up - h});
    return up;
  });
}
