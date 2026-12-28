// Fingers, mouse and wheel on the canvas, told to the stage as turning, tilting, shifting and zooming.
const LEAST = 5; // pixels a press may wander and still be a click
const TWICE = 400, NEAR = 24; // milliseconds and pixels between the two clicks of a double click

export class Gestures {
  /** to: {press(), drag(dx, dy), shift(dx, dy), zoom(factor, x, y), drop(), whole()}, all in pixels of the canvas. */
  constructor(canvas, to) {
    this.canvas = canvas;
    this.to = to;
    this.down = new Map(); // pointer -> where it is
    this.dragged = false; // whether the last press moved
    this.last = null; // the click before, while a second one may follow
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => this.press(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(name, e => this.lift(e));
    canvas.addEventListener('wheel', e => this.wheel(e), {passive: false});
    canvas.addEventListener('click', e => this.click(e));
    canvas.addEventListener('contextmenu', e => { if (this.dragged) e.preventDefault(); });
  }

  press(e) {
    if (!this.down.size) {
      this.dragged = false;
      this.way = 0;
    }
    if (this.down.size === 2) return;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.down.set(e.pointerId, {x: e.clientX, y: e.clientY, shifts: e.button === 2 || e.button === 1 || e.shiftKey});
    if (this.down.size === 2) this.dragged = true;
    this.to.press();
  }

  move(e) {
    const at = this.down.get(e.pointerId);
    if (!at) return;
    const dx = e.clientX - at.x, dy = e.clientY - at.y;
    if (this.down.size === 2) {
      const other = [...this.down].find(([id]) => id !== e.pointerId)[1], {left, top} = this.canvas.getBoundingClientRect();
      const before = Math.hypot(at.x - other.x, at.y - other.y), after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      this.to.shift(dx / 2, dy / 2);
      if (before > 8 && after > 8) this.to.zoom(before / after, (e.clientX + other.x) / 2 - left, (e.clientY + other.y) / 2 - top);
    } else {
      this.way += Math.hypot(dx, dy);
      if (!this.dragged && this.way < LEAST) { at.x = e.clientX; at.y = e.clientY; return; }
      this.dragged = true;
      if (at.shifts) this.to.shift(dx, dy);
      else this.to.drag(dx, dy);
    }
    at.x = e.clientX;
    at.y = e.clientY;
  }

  lift(e) {
    if (this.down.delete(e.pointerId) && !this.down.size) this.to.drop();
  }

  /** Not every phone tells of a double tap, so the clicks are counted here. */
  click({clientX: x, clientY: y, timeStamp: time}) {
    const {last} = this, twice = last && time - last.time < TWICE && Math.hypot(x - last.x, y - last.y) < NEAR;
    this.last = this.dragged || twice ? null : {x, y, time};
    if (twice && !this.dragged) this.to.whole();
  }

  wheel(e) {
    e.preventDefault();
    const {left, top} = this.canvas.getBoundingClientRect(), lines = [1, 18, 400][e.deltaMode] ?? 1;
    // A pinch on a trackpad comes as a wheel with ctrl held down, in much smaller steps.
    const by = Math.max(-240, Math.min(240, e.deltaY * lines)) * (e.ctrlKey ? .012 : .0016);
    this.to.zoom(Math.exp(by), e.clientX - left, e.clientY - top);
  }
}
