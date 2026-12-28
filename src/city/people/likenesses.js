// The looks of other players: from the spec of a person to somebody in the crowd, without a pause in the game. All work is done in one worker, one person
// at a time: whoever had the fewest turns, and of these the nearest.
//   const one = likenesses.arrive({number, near: () => metres}); one.person: a figure of the cast at once, plain and without a face of its own;
//   likenesses.dress(one, spec, number): himself or herself as soon as baked; likenesses.leave(one).
import {Mover} from './mover.js';

const PATIENCE = 60000; // milliseconds after which a person who does not get done is given up
const FARTHER = 1.5, MORE = 12; // whoever is so many times, and so many metres, further away gives up the page for somebody near

export class Likenesses {
  constructor(crowd, need, {base, page = 512, skin = 1024, rest = 30000}) {
    Object.assign(this, {crowd, need, base, page, skin, rest, waiting: [], busy: null, next: 1, known: new Map(), bad: new Set(), all: new Set(), took: []});
  }

  /** number: the figure of the cast that stands in. */
  arrive({number, near = () => 0}) {
    const one = {near, spec: null, person: null, key: null, stand: number, done: false, turns: 0}; // done: looks as well as it will; turns: how often the worker has made this one
    this.show(one, number);
    this.all.add(one);
    return one;
  }

  /** The same movements go on in another figure. */
  show(one, number) {
    const {crowd} = this, old = one.person, figure = crowd.figures[number], mover = old?.mover ?? new Mover(this.need, {sex: figure.sex, hip: figure.hip});
    if (old) crowd.leave(old);
    Object.assign(mover, {sex: figure.sex, hip: figure.hip});
    one.person = crowd.spawn(number, mover);
    if (one.person) Object.assign(one.person, {plain: 1}, old && Object.fromEntries(['x', 'y', 'z', 'heading', 'look', 'tilt', 'lift', 'bench', 'hidden', 'here', 'there', 'plain'].map(k => [k, old[k]])));
  }

  /** number: who of the cast is most like this person. */
  dress(one, spec, number = one.stand) {
    Object.assign(one, {spec, stand: number, done: false});
    if (!one.key && one.person?.number !== number) this.show(one, number);
    this.ask(one);
  }
  ask(one) {
    this.waiting = this.waiting.filter(j => j.one !== one);
    this.waiting.push({one, spec: one.spec, key: JSON.stringify(one.spec)});
    this.go();
  }

  go() {
    if (this.busy || !this.waiting.length) return;
    const job = this.busy = this.waiting.sort((a, b) => a.one.turns - b.one.turns || a.one.near() - b.one.near()).shift(), ready = this.known.get(job.key);
    clearTimeout(this.idle);
    if (ready) { this.done(job, ready.number); return; }
    if (this.bad.has(job.key) || !this.room(job.one)) { this.done(job, null); return; }
    if (!this.worker) {
      this.worker = new Worker(new URL('./bake-worker.js', import.meta.url), {type: 'module', name: 'people'});
      this.worker.onerror = e => { console.warn('people worker', e.message); this.give(); };
      this.worker.onmessage = ({data}) => {
        const now = this.busy;
        if (!now || data.id !== now.id) return;
        if (data.error) { console.warn('Could not make a person:', data.error); this.bad.add(now.key); this.done(now, null); return; }
        this.took.push({ms: Math.round(performance.now() - now.from), ...data.steps}); if (this.took.length > 20) this.took.shift();
        let number = null;
        if (this.room(now.one)) try { number = this.crowd.add(data.figure); this.known.set(now.key, {number, users: new Set()}); } catch (error) { console.warn(error.message); this.bad.add(now.key); }
        this.done(now, number);
      };
    }
    Object.assign(job, {id: this.next++, from: performance.now()}); job.one.turns++; // somebody who changes all the time does not keep the others waiting
    this.late = setTimeout(() => this.give(), PATIENCE);
    this.worker.postMessage({id: job.id, spec: job.spec, base: this.base, page: this.page, skin: this.skin});
  }
  /** The worker broke or takes too long: a new one for the next. */
  give() { this.worker?.terminate(); this.worker = null; if (this.busy) { this.bad.add(this.busy.key); this.done(this.busy, null); } }

  /** number: the figure, or null: then it stays with somebody of the cast. */
  done(job, number) {
    this.busy = null;
    clearTimeout(this.late);
    const {one} = job;
    if (!one.gone && one.spec === job.spec) {
      if (number !== null) { this.undress(one); one.key = job.key; this.known.get(job.key).users.add(one); this.show(one, number); }
      else if (one.key) { this.undress(one); this.show(one, one.stand); }
      one.done = true;
    }
    if (this.waiting.length) this.go();
    else this.idle = setTimeout(() => { this.worker?.terminate(); this.worker = null; }, this.rest); // gives its 100 to 200 MB back
  }
  undress(one) { this.known.get(one.key)?.users.delete(one); one.key = null; }

  /** Makes sure of a page for `one`: from figures nobody wears any more, or from somebody much further away. */
  room(one) {
    const {crowd, known} = this;
    if (crowd.freePages.length) return true;
    for (const [key, k] of known) if (!k.users.size) { this.forget(key); return true; }
    const near = one.near() * FARTHER + MORE, last = [...this.all].filter(o => o.key).sort((a, b) => b.near() - a.near())[0];
    if (!last || last.near() < near) return false;
    const {key} = last;
    for (const o of [...known.get(key).users]) { this.undress(o); this.show(o, o.stand); }
    this.forget(key);
    return true;
  }
  forget(key) { this.crowd.remove(this.known.get(key).number); this.known.delete(key); }

  /** Now and then: whoever got no page and has come nearer is asked for again. */
  look() {
    if (this.busy || this.waiting.length) return;
    const next = [...this.all].filter(o => o.done && !o.key && o.spec && !this.bad.has(JSON.stringify(o.spec))).sort((a, b) => a.near() - b.near())[0];
    if (next && this.room(next)) this.ask(next);
  }

  leave(one) {
    one.gone = true;
    this.all.delete(one);
    this.waiting = this.waiting.filter(j => j.one !== one);
    this.undress(one);
    if (one.person) this.crowd.leave(one.person);
  }
  dispose() { [this.idle, this.late].forEach(clearTimeout); this.worker?.terminate(); this.waiting = []; }
}
