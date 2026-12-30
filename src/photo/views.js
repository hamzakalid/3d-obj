// The sides that a head is scanned from, and which of them a picture shows. No DOM in here.

/** The sides a head is looked at from. yaw: degrees towards the right of the picture, which is the left of whoever is on it; pitch: upwards. */
export const VIEWS = [
  {id: 'front', name: 'Front', yaw: 0, pitch: 0}, {id: 'left', name: 'Half left', yaw: 32, pitch: 0}, {id: 'far-left', name: 'Left', yaw: 62, pitch: 0},
  {id: 'right', name: 'Half right', yaw: -32, pitch: 0}, {id: 'far-right', name: 'Right', yaw: -62, pitch: 0}, {id: 'up', name: 'Chin up', yaw: 0, pitch: 20}];

/** The view that a head turned by [yaw, pitch] degrees is good for, or null between them. */
export function viewAt([yaw, pitch]) {
  const a = Math.abs(yaw), side = yaw > 0 ? 'left' : 'right';
  if (a < 12 && Math.abs(pitch) < 13) return 'front';
  if (a < 15 && pitch >= 13 && pitch < 38) return 'up';
  if (Math.abs(pitch) > 24) return null;
  return a >= 20 && a < 46 ? side : a >= 50 && a < 84 ? `far-${side}` : null;
}
export const offBy = (view, [yaw, pitch]) => Math.hypot(yaw - view.yaw, pitch - view.pitch);
export const nearestView = turn => VIEWS.reduce((a, b) => (offBy(b, turn) < offBy(a, turn) ? b : a));
