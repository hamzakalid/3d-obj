// When the feet of a person touch the ground, read from the clock that moves their legs (people/mover.js): it is 0 when the left foot comes down.
/** When the right foot comes down: half a turn later. */
const RIGHT = .5;
const passed = (from, to, mark) => { const d = (to - from + 1) % 1; return d < .5 && (mark - from + 1) % 1 < d; };

export class Feet {
  constructor() { this.clock = null; this.state = null; }
  /** Call after the mover has moved. -> null | {what: 'left' | 'right' | 'jump' | 'land', hard: 0..1} */
  read(mover) {
    const {clock, state} = this, now = mover.clock, pace = Math.abs(mover.speed), turning = Math.abs(mover.turn) > 1;
    this.clock = now; this.state = mover.state;
    if (state === null) return null;
    if (state !== 'air' && mover.state === 'air') return mover.up > 1 ? {what: 'jump', hard: .5} : null;
    if (state === 'air' && mover.state !== 'air') return {what: 'land', hard: 1};
    if (mover.state !== 'move' || pace < .25 && !turning) return null;
    const what = passed(clock, now, 0) ? 'left' : passed(clock, now, RIGHT) ? 'right' : null;
    return what && {what, hard: Math.min(1, .3 + pace * .14)};
  }
}
