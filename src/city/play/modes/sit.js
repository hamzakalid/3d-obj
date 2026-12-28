// Sitting: walking to the seat, turning round, sitting down, looking about, and getting up again.
const FRAME = {far: 2.75, high: 1.08, side: .3, fov: 52, swing: 0}, GAP = .46; // metres in front of the seat where one stands
const TURNS = [0, .8, -.8, 1.35, -1.35]; // when a table is in the way one sits down from the side
const SWIVEL = 1.8; // radians a second, sitting
const RACE = 3; // seconds in which somebody else may turn out to have been quicker
const NEAR = .012, BACK = .05, AHEAD = .09, ASIDE = .1; // metres left between somebody and the back and arm rests; how far one moves on a seat for that
const wrap = d => Math.atan2(Math.sin(d), Math.cos(d)), UP = {en: 'Get up', ar: 'انهض'};

export class Sit {
  constructor(play, {seat}) { Object.assign(this, {play, seat, reaches: false, phase: 'go', time: 0, twist: 0, push: 0, focus: null, shift: [0, 0]}); }

  /** Where the seat is now: {x, y (of the ground before it), z, heading, high (of the seat above that)}. */
  spot() { const {at: [x, y, z], heading} = this.seat, [u, w] = this.shift, c = Math.cos(heading), s = Math.sin(heading); this.ground ??= this.play.city.solids.floor(x + s * .5, z + c * .5, y - .1); return {x: x + u * c + w * s, y: this.ground, z: z - u * s + w * c, heading, high: y - this.ground}; }

  /** People are not all as wide and as deep: one sits against the back, not in it, and clear of an arm rest. The hands look for the arm rest once that is done, and only when one looks straight ahead. */
  fit(dt) {
    const {seat: {back, rests}, play: {body: {strider}}} = this, room = strider?.room; if (!room) return;
    const k = Math.min(1, dt * 4), to = [Math.max(-ASIDE, Math.min(ASIDE, rests.reduce((sum, {x}) => sum - Math.sign(x) * Math.max(0, room.wide + NEAR + .024 - Math.abs(x)), 0))), back ? Math.max(-BACK, Math.min(AHEAD, room.behind + NEAR - back)) : 0];
    this.shift = this.shift.map((v, i) => (Math.abs(to[i] - v) < .0005 ? to[i] : v + (to[i] - v) * k));
    const {body} = this.play, there = this.shift.every((v, i) => v === to[i]), ahead = Math.abs(this.twist) < .02;
    if (!ahead) body.seat = null; else if (there && !body.seat) body.seat = {back, rests, shift: this.shift};
  }

  may() { const {seat, play} = this; return Boolean(play.body?.mover && seat && free(play, seat)); }
  get out() { return this.phase === 'sit' ? {verb: UP} : null; }
  get at() { const {body} = this.play; return {x: body.x, y: body.y, z: body.z}; }
  get heading() { return this.play.body.heading; }

  enter() {
    const {play} = this, {walker} = play;
    if (this.seat) this.seat.by = 'me';
    this.since = play.city.clock.time;
    this.here = {...walker.at, heading: walker.heading, speed: Math.max(0, walker.pace)};
    this.focus = {...walker.at};
    this.twist = this.side();
  }
  leave() { const {body} = this.play; if (this.seat?.by === 'me') this.seat.by = null; body.bench = body.seat = null; body.mover.onShift = () => {}; if (body.mover.state === 'sit') body.mover.stand({atOnce: true}); } // whoever travels from a seat stands up, too

  /** By how much one turns away from where the seat looks to find room for the legs. */
  side() {
    const {play: {city: {solids}}} = this, s = this.spot();
    return TURNS.find(t => { const h = s.heading + t, to = {x: s.x + Math.sin(h) * .62, y: s.y + .6, z: s.z + Math.cos(h) * .62}; return solids.ray({x: s.x, y: s.y + .6, z: s.z}, to) === 1 && solids.floor(to.x, to.z, s.y + 1.3) < s.y + .3; }) ?? 0;
  }

  press(name) { if (['act', 'jump', 'back out'].includes(name)) { this.rise(); return true; } return false; }

  update(dt, keys) {
    const {play} = this, {body, view} = play, {mover} = body; if (this.phase === 'sit') this.fit(dt);
    const s = this.spot(); this.time += dt;
    if (this.seat && (this.beaten ||= outdone(play, this.seat.id, this.since))) this.rise();
    if (this.phase === 'go') this.walk(dt, s);
    if (this.phase === 'sit') {
      const goal = this.up !== undefined ? this.turned : this.time > .9 * this.down ? 0 : this.twist; // round to the table, and away from it to get up
      this.twist += Math.max(-SWIVEL * dt, Math.min(SWIVEL * dt, goal - this.twist));
      this.push = Math.hypot(keys.x, keys.y) > .4 ? this.push + dt : 0;
      if (this.push > .12) this.rise();
      if (this.up !== undefined && (this.up -= dt) < 0) { mover.stand(); Object.assign(this, {phase: 'up', time: 0}); }
      mover.go(0, 0);
      body.place(s.x, s.y, s.z, s.heading + this.twist);
    } else if (this.phase === 'up') { mover.go(0, 0); body.place(s.x, s.y, s.z, s.heading + this.twist); if (this.time > 6) this.over(GAP); }
    play.gazeTo(dt, body.heading, this.phase === 'sit');
    const {focus} = this, k = 1 - Math.exp(-5 * dt); focus.x += (body.x - focus.x) * k; focus.y += (body.y - focus.y) * k; focus.z += (body.z - focus.z) * k;
    this.watch(dt, focus);
  }
  watch(dt, focus) { this.play.view.follow(focus, this.play.body.heading, {...FRAME, eyes: this.play.eyes}, dt); }

  /** One step towards a point and round to a direction there. True once one stands there. */
  step(dt, tx, tz, y, h) {
    const {play: {body}, here} = this, {mover} = body, dx = tx - here.x, dz = tz - here.z, far = Math.hypot(dx, dz);
    const close = far < .3, look = close ? h : Math.atan2(dx, dz), off = wrap(look - here.heading), by = Math.max(-5.5 * dt, Math.min(5.5 * dt, off * (1 - Math.exp(-11 * dt)))), want = Math.min(1.25, .35 + far * 2.4) * (close ? 1 : Math.max(.1, 1 - Math.abs(off) * .7));
    here.heading += by; here.speed += (want - here.speed) * (1 - Math.exp(-9 * dt));
    const step = Math.min(far, here.speed * dt); if (far > 1e-4) { here.x += dx / far * step; here.z += dz / far * step; } here.y += (y - here.y) * (1 - Math.exp(-12 * dt));
    mover.go(dt ? step / dt * Math.cos(wrap(Math.atan2(dx, dz) - here.heading)) : 0, dt ? by / dt : 0);
    body.place(here.x, here.y, here.z, here.heading);
    return far < .02 + step && Math.abs(wrap(h - here.heading)) < .06;
  }
  /** The last steps to the seat, and round. */
  walk(dt, s) {
    const {play: {body}} = this, {mover} = body, h = s.heading + this.twist;
    if (!this.step(dt, s.x + Math.sin(h) * GAP, s.z + Math.cos(h) * GAP, s.y, h)) { if (this.time > 6) this.play.go('walk'); return; }
    body.bench = s.high;
    if (!mover.sit()) { body.learn(); if (this.time > 6) this.play.go('walk'); return; }
    Object.assign(this, {phase: 'sit', time: 0, down: (mover.clip('sit-down')?.duration ?? 3) / (mover.sex === 'female' ? 1.7 : 1.25)});
    mover.onShift = far => this.over(far);
    body.place(s.x, s.y, s.z, h);
  }

  rise() {
    if (this.phase === 'go') { this.play.go('walk'); return; }
    if (this.phase !== 'sit' || this.time < this.down * .8 || this.up !== undefined) return;
    this.turned = this.side(); this.up = Math.abs(this.turned) / SWIVEL;
  }

  /** On their feet: here the walker takes over. */
  over(far) {
    const {play} = this, {body, walker} = play, s = this.spot(), h = body.heading, x = s.x + Math.sin(h) * far, z = s.z + Math.cos(h) * far;
    walker.put(x, z, h, s.y + .3);
    body.place(x, s.y, z, h);
    play.go('walk', {aside: {x: x - walker.at.x, z: z - walker.at.z}});
  }

  tell() { const a = {k: 'seat', i: this.seat.id, t: this.since}; return this.phase === 'go' ? {m: 'walk', s: this.here.speed, a: {...a, w: 1}} : {m: 'sit', s: 0, a}; }
}

/** Whether somebody else took the same seat a moment earlier: both were on their way and could not know of each other. Whoever has it for longer keeps it, whatever others say. */
export function outdone({city: {party, clock}}, id, since) {
  if (clock.time - since > RACE) return false;
  for (const [who, {state}] of party?.others ?? []) { const {a} = state ?? {}; if (a?.k === 'seat' && a.i === id && a.t !== undefined && (a.t < since || a.t === since && who < party.me)) return true; }
  return false;
}

/** Whether nobody sits there, as far as we know. */
export function free({city: {party}}, seat) {
  if (seat.by) return false;
  for (const {state} of party?.others?.values() ?? []) if (state?.a?.k === 'seat' && state.a.i === seat.id) return false;
  return true;
}

/** "Sit down" on the nearest free seat that one can walk up to in a straight line. */
export const seats = play => at => {
  const {city: {seats: all, solids}} = play, out = [];
  for (const seat of all.near(at.x, at.z, 1.7)) {
    const {at: [x, y, z], heading} = seat, front = {x: x + Math.sin(heading) * GAP, y: at.y + .95, z: z + Math.cos(heading) * GAP}, ahead = (at.x - x) * Math.sin(heading) + (at.z - z) * Math.cos(heading);
    if (Math.abs(y - .5 - at.y) > .5 || ahead < -.15 || !free(play, seat) || solids.ray({x: at.x, y: at.y + .95, z: at.z}, front) < 1) continue;
    out.push({id: `seat-${seat.id}`, at: [x, z], reach: 1.7, verb: {en: 'Sit down', ar: 'اجلس'}, name: {en: '', ar: ''}, act: () => play.go('sit', {seat})});
  }
  return out;
};
