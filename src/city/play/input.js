// What the player's hands say, from keys, mouse, touch or a gamepad, in one form.
import {Events} from '../core/events.js';

/** Keys by their place on the keyboard, so that they lie under the same fingers with every layout. */
export const KEYS = {
  KeyW: 'ahead', ArrowUp: 'ahead', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'jump', KeyE: 'act', KeyF: 'act', KeyH: 'horn', KeyQ: 'gestures', Enter: 'chat', KeyT: 'chat', KeyM: 'map', KeyP: 'photo', KeyC: 'view', KeyN: 'side', KeyZ: 'sneak', KeyG: 'places', KeyB: 'boss', Escape: 'menu',
  KeyJ: 'hit', KeyK: 'guard', KeyL: 'kick', KeyV: 'roll', KeyX: 'pistol', KeyR: 'reload', // play/fight-player.js
  ...Object.fromEntries(Array.from({length: 9}, (_, i) => [`Digit${i + 1}`, `gesture${i + 1}`]))
};
const PAD = {0: 'jump', 1: 'back out', 2: 'act', 3: 'gestures', 4: 'view', 5: 'horn', 8: 'map', 9: 'menu', 10: 'run', 12: 'side', 13: 'sneak'};
const TAP = 230; // milliseconds: Shift held no longer than that changes the pace for good
const TURN = .0023, SWIPE = .0062, PINCH = .03; // radians for each pixel of the mouse, of a finger; zoom for each pixel between two fingers
const DEAD = .14, FULL = .96, THUMB = .15; // shares of the way of a stick that count for nothing and for everything; the same for the stick on the screen
const GLIDE = 7, FLING = 90, LEAST = .25; // how soon the view stands after a finger that was still moving has let go; milliseconds that count for how fast it was; radians a second below which it stands at once
/** A stick as the hand means it: round, so that no direction is nearer than another, still in the middle, fine near it. bend: 1 as far as pushed, more is finer. */
export function stick(x = 0, y = 0, {still = DEAD, bend = 1} = {}) { const far = Math.hypot(x, y); if (!(far > still)) return [0, 0]; const k = Math.min(1, (far - still) / (FULL - still)) ** bend / far; return [x * k, y * k]; }

export class Input extends Events {
  /** Tells 'press' with the name of what was pressed. */
  constructor(canvas) {
    super();
    Object.assign(this, {canvas, held: new Set(), down: new Map(), glide: [0, 0], tapped: new Set(), touch: new Map(), turn: [0, 0], zoom: 0, active: false, kind: 'keys', stick: null, buttons: [], sensitivity: 1, invert: false, since: 0, away: new AbortController()});
    const {signal} = this.away, on = (target, name, fn, options = {}) => target.addEventListener(name, fn, {signal, ...options});
    const keep = id => { try { canvas.setPointerCapture?.(id); } catch { /* it has been lifted already */ } };
    const typing = e => e.target.closest?.('input, textarea, select, [contenteditable]');
    on(window, 'keydown', e => {
      const name = KEYS[e.code];
      if (!name || typing(e) || e.ctrlKey || e.metaKey || e.altKey || !this.active) return;
      if (name === 'jump' && e.target.closest?.('button, a, summary')) return; // space presses the button that has the focus
      if (name === 'chat' && e.code === 'Enter' && e.target.closest?.('button, a, summary')) return;
      e.preventDefault();
      this.kind = 'keys';
      if (e.repeat) return;
      const again = [...this.down.values()].includes(name); this.down.set(e.code, name);
      this.held.add(name); this.tapped.add(name); if (!again) this.tell('press', name); // W and the arrow together are one press
      if (name === 'run') this.since = performance.now();
    });
    on(window, 'keyup', e => { if (e.code.startsWith('Meta')) { this.letGo(); return; } /* while it is held nobody hears of other keys that are let go */ const name = KEYS[e.code]; if (!name) return; this.down.delete(e.code); if ([...this.down.values()].includes(name)) return; this.held.delete(name); if (name === 'run' && this.active && performance.now() - this.since < TAP) this.tell('press', 'pace'); });
    on(window, 'blur', () => this.release());
    on(document, 'visibilitychange', () => document.hidden && this.release());
    // The mouse turns the view: held fast by the page where that is allowed, by dragging where it is not.
    on(canvas, 'pointerdown', e => {
      if (!this.active) return;
      canvas.focus({preventScroll: true});
      if (e.pointerType === 'mouse') { this.kind = 'keys'; if (document.pointerLockElement === canvas) return; /* held already: there is nothing to capture, and trying throws */ if (e.button === 0) this.lock(); this.drag = e.pointerId; keep(e.pointerId); return; }
      this.kind = 'touch'; e.preventDefault();
      keep(e.pointerId);
      const box = canvas.getBoundingClientRect(), left = e.clientX - box.left < box.width * .42 && ![...this.touch.values()].some(t => t.stick);
      if (!left) this.glide = [0, 0];
      this.touch.set(e.pointerId, {stick: left, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, at: performance.now(), way: 0, trace: []});
      this.follow();
    });
    on(canvas, 'pointermove', e => {
      if (e.pointerType === 'mouse') { if (this.active && (document.pointerLockElement === canvas || this.drag === e.pointerId)) { if (this.fresh) { this.fresh = false; return; } /* the first one after the mouse was caught can be as wide as the window */ this.turn[0] += e.movementX * TURN; this.turn[1] += e.movementY * TURN; } return; }
      const t = this.touch.get(e.pointerId); if (!t) return;
      const other = !t.stick && [...this.touch.values()].find(o => o !== t && !o.stick);
      if (other) { const apart = (x, y) => Math.hypot(x - other.x, y - other.y); this.zoom += (apart(t.x, t.y) - apart(e.clientX, e.clientY)) * PINCH; } // two fingers: nearer or farther
      else if (!t.stick) { const dx = (e.clientX - t.x) * SWIPE, dy = (e.clientY - t.y) * SWIPE; this.turn[0] += dx; this.turn[1] += dy; t.trace.push([performance.now(), dx, dy]); if (t.trace.length > 12) t.trace.shift(); }
      t.way += Math.hypot(e.clientX - t.x, e.clientY - t.y); t.x = e.clientX; t.y = e.clientY;
      if (t.stick) this.follow();
    });
    const up = e => {
      if (this.drag === e.pointerId) this.drag = null;
      const t = this.touch.get(e.pointerId); if (!t) return;
      this.touch.delete(e.pointerId);
      if (!t.stick && t.way >= 8) { const now = performance.now(), last = t.trace.filter(([at]) => now - at < FLING), long = Math.max(16, now - (last[0]?.[0] ?? now)) / 1000; this.glide = last.length > 1 ? [1, 2].map(i => last.reduce((sum, m) => sum + m[i], 0) / long * .6) : [0, 0]; }
      if (!t.stick && t.way < 8 && performance.now() - t.at < 280) this.tell('tap', {x: e.clientX, y: e.clientY});
      this.follow();
    };
    on(canvas, 'pointerup', up); on(canvas, 'pointercancel', up);
    on(canvas, 'wheel', e => { if (this.active) { e.preventDefault(); this.zoom += Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 60); } }, {passive: false});
    on(canvas, 'contextmenu', e => e.preventDefault());
    on(document, 'pointerlockchange', () => { const now = document.pointerLockElement === canvas; if (this.locked && !now) this.tell('unlocked'); this.locked = this.fresh = now; });
  }

  /** Browsers refuse the mouse for a second after Escape: only who is refused twice in a row has to drag instead. */
  lock() {
    if (this.free || this.locked || !this.canvas.requestPointerLock) return;
    const no = () => { this.refused = (this.refused ?? 0) + 1; this.free = this.refused > 1; };
    const done = () => { this.refused = 0; };
    // As the hand moves it, without the acceleration that is meant for finding buttons. Not every system can do that.
    try { Promise.resolve(this.canvas.requestPointerLock({unadjustedMovement: true})).then(done, error => (error?.name === 'NotSupportedError' ? Promise.resolve(this.canvas.requestPointerLock()).then(done, no) : no())); } catch { no(); }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  /** Whether keys and mouse belong to the game now, or to a panel over it. */
  set(active) { this.active = active; if (!active) { this.release(); this.unlock(); } }
  release() { this.letGo(); this.touch.clear(); this.drag = null; this.glide = [0, 0]; this.turn = [0, 0]; this.follow(); }
  letGo() { this.held.clear(); this.down.clear(); }

  /** Buttons on the screen: hold('run', true), press('jump'). */
  hold(name, on) { if (on) { this.held.add(name); this.tapped.add(name); } else this.held.delete(name); }
  press(name) { this.tell('press', name); }

  /** The stick under the thumb, for whoever draws it: {x0, y0, x, y} in pixels of the page, or null. */
  follow() {
    const t = [...this.touch.values()].find(o => o.stick), most = 56;
    if (!t) { this.stick = null; return; }
    let dx = t.x - t.x0, dy = t.y - t.y0; const far = Math.hypot(dx, dy);
    if (far > most) { t.x0 += dx * (1 - most / far); t.y0 += dy * (1 - most / far); dx *= most / far; dy *= most / far; } // the stick comes along
    this.stick = {x0: t.x0, y0: t.y0, x: t.x0 + dx, y: t.y0 + dy, way: stick(dx / most, dy / most, {still: THUMB})};
  }

  pad() {
    const pad = navigator.getGamepads?.().find(p => p?.connected && p.mapping === 'standard'); if (!pad) return null;
    pad.buttons.forEach((b, i) => { const was = this.buttons[i]; if (b.pressed && !was && PAD[i]) { this.kind = 'pad'; if (this.active) this.tell('press', PAD[i]); else if (i === 1 || i === 9) this.tell('press', 'close'); } this.buttons[i] = b.pressed; });
    const [lx, ly] = stick(pad.axes[0], pad.axes[1]), [rx, ry] = stick(pad.axes[2], pad.axes[3], {bend: 1.8}); if (lx || ly || rx || ry) this.kind = 'pad';
    return {lx, ly, rx, ry, gas: pad.buttons[7]?.value ?? 0, brake: pad.buttons[6]?.value ?? 0, hand: pad.buttons[0]?.pressed, run: pad.buttons[10]?.pressed || pad.buttons[1]?.pressed, horn: pad.buttons[5]?.pressed};
  }

  /** Once a frame: {x, y: -1..1 (right, ahead), look: [around, up] radians, run, jump, horn, hand, gas, brake, zoom}. */
  read(dt) {
    const {tapped} = this, has = n => (this.held.has(n) || tapped.has(n) ? 1 : 0), pad = this.pad(), flip = this.invert ? -1 : 1;
    let x = has('right') - has('left'), y = has('ahead') - has('back');
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    let run = Boolean(has('run')), gas = has('ahead'), brake = has('back');
    if (this.stick) { [x, y] = this.stick.way; y = -y; run ||= Math.hypot(x, y) > .92; gas = Math.max(0, y); brake = Math.max(0, -y); }
    if (pad) { if (pad.lx || pad.ly) { x = pad.lx; y = -pad.ly; } run ||= pad.run; gas = Math.max(gas, pad.gas); brake = Math.max(brake, pad.brake); this.turn[0] += pad.rx * dt * 3.1; this.turn[1] += pad.ry * dt * 1.9; }
    if (this.glide[0] || this.glide[1]) { const k = Math.exp(-GLIDE * dt), far = (1 - k) / GLIDE; this.turn[0] += this.glide[0] * far; this.turn[1] += this.glide[1] * far; this.glide = Math.hypot(...this.glide) * k < LEAST ? [0, 0] : this.glide.map(v => v * k); }
    const look = this.active ? [this.turn[0] * this.sensitivity, this.turn[1] * this.sensitivity * flip] : [0, 0], {zoom} = this;
    this.turn = [0, 0]; this.zoom = 0; this.tapped = new Set(); // pressed and let go between two pictures still counts
    if (!this.active) return {x: 0, y: 0, look, run: false, jump: false, horn: false, hand: false, gas: 0, brake: 0, zoom: 0};
    return {x, y, look, run, jump: Boolean(has('jump')), horn: Boolean(has('horn') || pad?.horn), hand: Boolean(has('jump') || pad?.hand), gas, brake, zoom};
  }

  dispose() { this.away.abort(); this.unlock(); }
}
