// The telescopes on the Sky Tower and at the end of the Long Pier: what is far away comes near, in a round picture.
const LOOK = {en: 'Look through the telescope', ar: 'انظر عبر المنظار'}, DONE = {en: 'Step back', ar: 'ارجع'}, NAME = {en: '', ar: ''};
const REST = {x: 0, y: 0, look: [0, 0], run: false, jump: false, horn: false, hand: false, gas: 0, brake: 0, zoom: 0};
const FIELD = [4, 26], ASIDE = 1.3, UP = [-.4, .95], TURN = .8; // degrees one sees, and how far it turns: to each side, up and down; radians a second with keys
const ROUND = 'radial-gradient(circle at center, #000 45vmin, transparent 46vmin)';
const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v)), soft = (k, dt) => 1 - Math.exp(-k * dt);

/** Laid over walking, like the camera for pictures: one goes on standing there. */
class Look {
  constructor(play, {lens, heading}) { Object.assign(this, {play, lens, heading, under: play.mode, still: true, reaches: false, out: {verb: DONE}, around: heading, up: .04, field: 16, seen: {around: heading, up: .04, field: 26}}); }
  get at() { return this.under.at ?? this.play.walker.at; }
  tell() { return this.under.tell?.() ?? {}; }

  open() { const {play} = this, {style} = play.city.canvas; play.lay('telescope', this); style.maskImage = ROUND; document.body.style.backgroundColor = '#0b0f10'; }
  leave() { const {play} = this; play.city.canvas.style.maskImage = document.body.style.backgroundColor = ''; play.view.around = this.heading; play.view.cut(); }
  press(name) { const {play} = this; if (['act', 'jump', 'back out'].includes(name)) { if (play.under) play.unlay(); else play.go('walk'); } return true; } // a picture taken in between has ended the layer

  update(dt, keys) {
    const {play, under, seen, lens: [x, y, z]} = this, slow = this.field / 50;
    this.around = clamp(this.around - (keys.look[0] + keys.x * dt * TURN) * slow, [this.heading - ASIDE, this.heading + ASIDE]);
    this.up = clamp(this.up + (keys.look[1] - keys.y * dt * TURN) * slow, UP);
    if (keys.zoom) this.field = clamp(this.field * (1 + keys.zoom * .1), FIELD);
    under.update(dt, REST);
    for (const name of ['around', 'up', 'field']) seen[name] += (this[name] - seen[name]) * soft(9, dt);
    const flat = Math.cos(seen.up); play.view.set({x, y, z}, {x: x + Math.sin(seen.around) * flat, y: y - Math.sin(seen.up), z: z + Math.cos(seen.around) * flat}, seen.field);
  }
}

export class Telescopes {
  constructor({city, list}) {
    const all = list.flatMap(({site, made}) => made.scopes.map((scope, i) => ({id: `telescope-${site.id}-${i}`, at: scope.at, reach: 1.7, verb: LOOK, name: NAME, act: () => this.use(scope)})));
    this.play = city.play; this.give = at => all.filter(o => Math.abs(o.at[1] - at.y) < 1); this.play?.providers.add(this.give);
  }
  use(scope) { const {play} = this, {at: [x, y, z], heading} = scope; if (play.state !== 'walk') return; play.walker.put(x, z, heading, y + .3); new Look(play, scope).open(); }
  dispose() { this.play?.providers.delete(this.give); }
}
