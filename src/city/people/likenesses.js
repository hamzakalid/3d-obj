// Other players: from a person code to somebody in the crowd, without a pause in the game. All work is done in one worker, one person at a time, the nearest first.
//   const others = new Others(crowd, {base: '/data/', stand: [a woman's, a man's figure number]});
//   const one = others.arrive(spec, {near: () => metres}); one.person: somebody of the cast at once, himself or herself as soon as baked.
//   one.wear(otherSpec); one.leave();
import {Mover} from './mover.js';

export class Others {
  constructor(crowd, need, {base, page = 512, stand, skin = 1024, rest = 30000}) {
    Object.assign(this, {crowd, need, base, page, stand, skin, rest, waiting: [], busy: null, next: 1, known: new Map(), took: []});
  }

  arrive(spec, {near = () => 0} = {}) {
    const one = {spec, near, person: null, key: null, wear: next => this.dress(one, next), leave: () => this.leave(one)};
    this.show(one, this.stand[spec.gender < .5 ? 0 : 1]);
    this.dress(one, spec);
    return one;
  }

  /** The same movements go on in another figure. */
  show(one, number) {
    const {crowd} = this, old = one.person, figure = crowd.figures[number], mover = old?.mover ?? new Mover(this.need, {sex: figure.sex, hip: figure.hip});
    if (old) crowd.leave(old);
    Object.assign(mover, {sex: figure.sex, hip: figure.hip});
    one.person = crowd.spawn(number, mover);
    if (old) for (const k of ['x', 'y', 'z', 'heading', 'look', 'tilt', 'lift', 'hidden']) one.person[k] = old[k];
  }

  dress(one, spec) {
    one.spec = spec;
    this.waiting = this.waiting.filter(j => j.one !== one);
    this.waiting.push({one, spec, key: JSON.stringify(spec)});
    this.go();
  }

  go() {
    if (this.busy || !this.waiting.length) return;
    const job = this.busy = this.waiting.sort((a, b) => a.one.near() - b.one.near()).shift(), ready = this.known.get(job.key);
    clearTimeout(this.idle);
    if (ready) { this.done(job, ready.number); return; }
    if (!this.worker) {
      this.worker = new Worker(new URL('./bake-worker.js', import.meta.url), {type: 'module', name: 'people'});
      this.worker.onerror = e => { console.warn('people worker', e.message); if (this.busy) this.done(this.busy, null); };
      this.worker.onmessage = ({data}) => {
        const now = this.busy;
        if (!now || data.id !== now.id) return;
        if (data.error) { console.warn('Could not make a person:', data.error); this.done(now, null); return; }
        this.took.push({ms: Math.round(performance.now() - now.from), ...data.steps});
        this.room();
        let number = null;
        try { number = this.crowd.add(data.figure); this.known.set(now.key, {number, users: new Set()}); } catch (error) { console.warn(error.message); } // then it stays with somebody of the cast
        this.done(now, number);
      };
    }
    Object.assign(job, {id: this.next++, from: performance.now()});
    this.worker.postMessage({id: job.id, spec: job.spec, base: this.base, page: this.page, skin: this.skin});
  }

  done(job, number) {
    this.busy = null;
    const {one} = job;
    if (number !== null && !one.gone && one.spec === job.spec) {
      this.known.get(one.key)?.users.delete(one);
      one.key = job.key;
      this.known.get(job.key).users.add(one);
      this.show(one, number);
    }
    if (this.waiting.length) this.go();
    else this.idle = setTimeout(() => { this.worker?.terminate(); this.worker = null; }, this.rest); // gives its 100 to 200 MB back
  }

  /** Lets go of figures nobody wears when there is no page left. */
  room() {
    if (this.crowd.freePages.length) return;
    for (const [key, k] of this.known) if (!k.users.size) { this.crowd.remove(k.number); this.known.delete(key); if (this.crowd.freePages.length) return; }
  }

  leave(one) {
    one.gone = true;
    this.waiting = this.waiting.filter(j => j.one !== one);
    this.known.get(one.key)?.users.delete(one);
    this.crowd.leave(one.person);
  }
  dispose() { clearTimeout(this.idle); this.worker?.terminate(); this.waiting = []; }
}
