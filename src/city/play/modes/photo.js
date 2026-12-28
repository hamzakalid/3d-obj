// Taking a picture: whatever the player does goes on, and the camera moves freely around them.
import {holdGesture} from '../gestures.js';

const HEAD = 1.5, TAKE = {en: 'Take a picture', ar: 'التقط صورة'}, REST = {x: 0, y: 0, look: [0, 0], run: false, jump: false, horn: false, hand: false, gas: 0, brake: 0, zoom: 0};
/** What can be set, from where to where. far, high: metres; lens: millimetres as on a camera; up: radians. */
export const LIMITS = {far: [.7, 14], high: [.15, 2.2], lens: [18, 100], up: [-.5, 1.35]};
const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v)), soft = (k, dt) => 1 - Math.exp(-k * dt), angleOf = lens => Math.atan(12 / lens) * 360 / Math.PI;

export class Photo {
  constructor(play, {under}) {
    const {view, city, at, body} = play, height = body?.human?.figure?.height ?? 1.72;
    Object.assign(this, {play, under, still: true, reaches: false, out: {verb: TAKE}, before: city.clock.fixed, kept: null});
    this.now = {around: view.around + (under.photoFrom ?? 0), up: Math.max(.02, Math.min(.3, view.up)), far: 3, high: height * .72, lens: 35, face: false, gesture: null, hour: null};
    this.seen = {...this.now, x: at.x, y: at.y, z: at.z, free: 3};
  }
  get at() { return this.under.at ?? this.play.walker.at; }
  get heading() { return this.under.heading ?? this.play.walker.heading; }
  tell() { return this.under.tell?.() ?? {}; }

  set(more) {
    const {now, play} = this;
    for (const [name, v] of Object.entries(more)) if (name in now) now[name] = LIMITS[name] ? clamp(Number(v) || LIMITS[name][0], LIMITS[name]) : v;
    if ('hour' in more) play.city.clock.fixed = now.hour ?? this.before;
    if ('gesture' in more) { this.kept?.(); this.kept = now.gesture ? holdGesture(play, now.gesture) : null; if (!this.kept) now.gesture = null; }
  }

  press(name) {
    if (name === 'act' || name === 'jump') { this.play.photo.take(); return true; }
    if (name === 'photo' || name === 'back out' || name === 'menu') { this.play.photo.close(); return true; }
    const n = /^gesture(\d)$/.exec(name)?.[1]; if (n) { this.set({gesture: this.play.gestures[n - 1]?.id ?? null}); return true; }
    return false;
  }

  update(dt, keys) {
    const {play, under, now, seen} = this, {view, city: {solids}} = play;
    now.around -= keys.look[0]; now.up = clamp(now.up + keys.look[1], LIMITS.up);
    now.around -= keys.x * dt * .9; now.far = clamp(now.far * (1 - keys.y * dt * .8), LIMITS.far);
    if (keys.zoom) now.lens = clamp(now.lens * (1 - keys.zoom * .08), LIMITS.lens);
    if ('face' in under) under.face = now.face ? seen.around + Math.PI : null;
    play.toCamera = now.face;
    view.around = now.around; // the person looks where the camera looks, and walks on that way afterwards
    under.update(dt, REST);
    view.veil(false);
    this.kept?.hold(dt);
    if (now.hour !== null) play.city.clock.fixed = now.hour;

    const {at} = this, k = soft(9, dt); for (const name of ['around', 'up', 'far', 'high', 'lens']) seen[name] += (now[name] - seen[name]) * k;
    for (const name of ['x', 'y', 'z']) seen[name] += (at[name] - seen[name]) * soft(12, dt);
    const to = {x: seen.x, y: seen.y + seen.high, z: seen.z}, flat = Math.cos(seen.up), way = {x: -Math.sin(seen.around) * flat, y: Math.sin(seen.up), z: -Math.cos(seen.around) * flat}, end = f => ({x: to.x + way.x * f, y: to.y + way.y * f, z: to.z + way.z * f});
    const eye = {x: seen.x, y: seen.y + Math.max(seen.high, Math.min(HEAD, .9)), z: seen.z}, last = end(seen.far), least = Math.max(play.city.plan.sea, -9) + .25;
    const free = Math.max(.45, Math.min(solids.ray(eye, last, .15), view.crowns.ray(eye, last)) * seen.far - .18);
    seen.free = free < seen.free ? free : seen.free + (free - seen.free) * soft(4, dt);
    const from = end(Math.min(seen.free, seen.far)); from.y = Math.max(from.y, least);
    view.set(from, to, angleOf(seen.lens));
  }

  leave() { const {city: {clock}, view} = this.play; this.kept?.(); clock.fixed = this.before; if ('face' in this.under) this.under.face = null; this.play.toCamera = false; view.idle = -3; view.up = Math.min(.3, Math.max(.05, this.now.up)); }
}
