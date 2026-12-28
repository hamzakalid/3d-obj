// Morning run: along the promenade and out to the end of the long pier, from ring to ring, against one's own best time.
import {along, far, lengthOf} from '../../plan/flat.js';

const STEP = 34, WIDE = 2.3, GOAL = 118; // metres between two rings, how near counts, seconds to beat at first
export const MOUTH = 11.5; // metres before the plan's pier: on the promenade, where its deck and railing have not begun

/** The way: from where the sea walk comes down to the promenade, east, then out over the water. The last ring on land lies right before the pier, so that nobody cuts the corner into its railing. */
export function course(plan) {
  const {promenade} = plan.walks.coast, {from, to} = plan.piers.find(p => p.id === 'pier'), out = t => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], mouth = out(-MOUTH / far(from, to));
  const walk = promenade.slice(nearest(promenade, [plan.spawn[0], promenade[0][1]]), nearest(promenade, mouth) + 1); if (walk.at(-1)[0] > mouth[0] - 6) walk.pop();
  return [...rings([...walk, mouth]), ...rings([mouth, out(.94)]).slice(1)];
}
const rings = line => { const long = lengthOf(line), n = Math.round(long / STEP); return Array.from({length: n + 1}, (_, i) => along(line, long * i / n).at); };
const nearest = (line, p) => line.reduce((best, q, i) => (far(q, p) < far(line[best], p) ? i : best), 0);

export class Run {
  static id = 'run';
  static title = {en: 'Morning run', ar: 'جري الصباح'};
  static about = {en: 'Along the promenade to the end of the pier.', ar: 'على الممشى حتى نهاية الرصيف.'};
  static starts(plan) { return [course(plan)[0]]; }

  constructor(tasks) {
    Object.assign(this, {tasks, ready: true, rings: course(tasks.play.city.plan).slice(1).map((at, i, all) => ({at, r: i === all.length - 1 ? 1.7 : 1.35, strength: 0})), done: 0, over: null, time: 0, goal: tasks.best.run ?? GOAL, away: false});
    this.of = this.rings.length; this.turn();
  }
  turn() {
    const {rings, done} = this, last = done === rings.length - 1;
    this.at = rings[done].at; rings[done].strength = 1; if (rings[done + 1]) rings[done + 1].strength = .4;
    this.step = last ? {en: 'To the end of the pier!', ar: 'إلى نهاية الرصيف!'} : {en: 'Run from ring to ring', ar: 'اركض من حلقة إلى حلقة'};
  }
  get marks() { return this.rings.slice(this.done, this.done + 2); }
  get left() { return Math.max(0, this.goal - this.time); }

  update(dt) {
    const {tasks: {play: {at, state}}, rings} = this, [x, z] = this.at;
    this.time += dt;
    if (state === 'walk' && Math.hypot(at.x - x, at.z - z) < WIDE) {
      this.done++;
      if (this.done === rings.length) { this.tasks.finish(this.time <= this.goal, this.time, this.time <= this.goal ? {en: 'There! What a view.', ar: 'وصلت! يا له من منظر.'} : {en: 'There! A little faster next time.', ar: 'وصلت! أسرع قليلا في المرة القادمة.'}); return; }
      this.turn();
    }
    if (this.time > this.goal * 2.5) this.tasks.finish(false, this.time, {en: 'Enough for today', ar: 'يكفي لهذا اليوم'});
  }
}
