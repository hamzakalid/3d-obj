// The body of a car on its four springs: dives when it brakes, sits back when it pulls away, leans out of bends and nods over kerbs. Pure numbers.
const FAST = 8.8, SOFT = .36, BAR = 1.9, MIDDLE = .38; // radians a second that it swings with; how soon that dies away; what the bar between left and right adds against leaning; height of the weight as a share of the car's

export class Springs {
  constructor({front, base, wide, long, high}) {
    const track = wide * .4; this.legs = [[track, front], [-track, front], [track, front - base], [-track, front - base]];
    Object.assign(this, {k: FAST * FAST / 4, d: 2 * SOFT * FAST / 4, nods: long * long / 12, leans: (wide * wide + high * high) / 9, rises: high * MIDDLE, y: 0, nose: 0, lean: 0, up: 0, tips: 0, rolls: 0, feet: null});
  }

  /**
   * feet: heights of the ground under the wheels, front left, front right, rear left, rear right; pull: metres a second, a second, ahead; push: the same to the left;
   * shown: {y, slope, tilt} of the plane that the car is drawn on. Fills sway {pitch, roll, up}: what the body does on top of that.
   */
  step(dt, feet, pull, push, shown, sway) {
    const {legs, k, d} = this, last = this.feet ?? feet;
    if (!this.feet) { this.y = shown.y; this.nose = shown.slope; this.lean = shown.tilt; }
    const parts = Math.max(1, Math.ceil(dt / .012)), s = dt / parts, a = Math.max(-11, Math.min(11, pull)), b = Math.max(-10, Math.min(10, push));
    for (let n = 1; n <= parts; n++) {
      let lift = 0, nod = 0, roll = 0;
      legs.forEach(([x, z], i) => {
        const rate = Math.max(-3, Math.min(3, (feet[i] - last[i]) / (dt || 1))), ground = last[i] + (feet[i] - last[i]) * n / parts, f = k * (ground - this.y - this.nose * z - this.lean * x) + d * (rate - this.up - this.tips * z - this.rolls * x), side = k * (BAR - 1) * (ground - this.y - this.nose * z - this.lean * x);
        lift += f; nod += f * z; roll += (f + side) * x;
      });
      this.up += lift * s; this.tips += (nod + a * this.rises) / this.nods * s; this.rolls += (roll + b * this.rises) / this.leans * s;
      this.y += this.up * s; this.nose += this.tips * s; this.lean += this.rolls * s;
    }
    this.feet = [...feet];
    if (Math.abs(this.y - shown.y) > .6) { this.feet = null; Object.assign(this, {up: 0, tips: 0, rolls: 0}); Object.assign(sway, {pitch: 0, roll: 0, up: 0}); return sway; } // was put somewhere else
    sway.pitch = Math.max(-.09, Math.min(.09, shown.slope - this.nose)); sway.roll = Math.max(-.11, Math.min(.11, this.lean - shown.tilt)); sway.up = Math.max(-.09, Math.min(.09, this.y - shown.y));
    return sway;
  }
}
