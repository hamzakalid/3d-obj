// Something to do in the town: small friendly tasks, one at a time. Each begins at a place where a faint ring lies on the ground.
import {recall, remember} from '../memory.js';
import {Coffee} from './coffee.js';
import {Markers} from './marker.js';
import {Postcards} from './postcards.js';
import {Run} from './run.js';

const KINDS = [Coffee, Postcards, Run], AFTER = 6; // seconds that the end is shown
const START = {en: 'Start', ar: 'ابدأ'};

export class Tasks {
  constructor(play) { Object.assign(this, {play, now: null, shown: null, marker: null, best: {...recall().best}, rings: null, told: '', lingering: new Set()}); }

  /** Where tasks begin: [{kind, at}]. */
  get starts() {
    const {plan} = this.play.city;
    return this.rings ??= KINDS.flatMap(kind => kind.starts(plan).map(at => ({kind, at, r: .85, strength: .8})));
  }
  /** For a list in the interface: what there is to do, where the nearest place to begin is, and the best time here. */
  get list() {
    const {at} = this.play;
    return KINDS.map(kind => { const {at: from} = this.starts.filter(s => s.kind === kind).reduce((a, b) => (Math.hypot(a.at[0] - at.x, a.at[1] - at.z) < Math.hypot(b.at[0] - at.x, b.at[1] - at.z) ? a : b)); return {id: kind.id, title: kind.title, about: kind.about, at: from, best: this.best[kind.id] ?? null}; });
  }

  offers(at) {
    if (this.now) return this.now.over ? [] : this.now.offers?.(at) ?? [];
    return this.starts.filter(s => Math.hypot(s.at[0] - at.x, s.at[1] - at.z) < 1.6).map(({kind, at: from}) => ({id: `task-${kind.id}`, at: from, reach: 1.6, first: true, verb: START, name: kind.title, act: () => this.start(kind.id, from)}));
  }

  /** from: where it begins, the nearest such place when left out. */
  start(id, from = this.list.find(t => t.id === id)?.at) {
    const Kind = KINDS.find(k => k.id === id); if (!Kind || !from) return false;
    this.quit(); for (const t of this.lingering) t.clear();
    const task = new Kind(this, from);
    if (!task.ready) return false;
    this.now = task; this.shown = {id, title: Kind.title, step: task.step, at: task.at, left: null, done: 0, of: task.of, over: null};
    this.tell();
    return true;
  }
  quit() { if (!this.now) return; this.now.end?.(); this.now = this.shown = null; this.told = ''; this.play.city.tell('task', null); }

  /** The interface hears of it when something changes; the seconds that are left it reads itself. */
  tell() {
    const {now, shown} = this; Object.assign(shown, {step: now.step, at: now.at, left: now.over ? null : now.left, done: now.done, of: now.of, over: now.over});
    const key = `${shown.id} ${shown.step.en} ${shown.done} ${Boolean(shown.over)}`; if (key === this.told) return;
    this.told = key; this.play.city.tell('task', shown);
  }

  /** time: seconds it took, for the best one here. */
  finish(won, time, step) {
    const {now} = this, {id} = now.constructor, before = this.best[id] ?? null, record = won && (before === null || time < before);
    if (record) { this.best[id] = Math.round(time * 10) / 10; remember({best: this.best}); }
    Object.assign(now, {over: {won, time, best: this.best[id] ?? null, record}, step, at: null, rest: AFTER});
  }

  update(dt) {
    const {play, now} = this, {city} = play;
    if (now) {
      if (now.over) { if ((now.rest -= dt) < 0) this.quit(); else now.after?.(dt); } else now.update(dt);
      if (this.now) this.tell();
    }
    for (const t of this.lingering) t.linger(dt);
    if (play.state === 'choose' || !city.world?.ready) return;
    this.marker ??= new Markers(city.scene, (x, z) => city.solids.floor(x, z, city.plan.ground(x, z) + .25), city.world.light?.night);
    this.marker.update(dt, now ? (now.over ? [] : now.marks) : this.starts, play.at);
  }
  dispose() { this.quit(); for (const t of this.lingering) t.clear(); this.marker?.dispose(); }
}
