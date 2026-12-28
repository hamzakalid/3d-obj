// Five goals on the hill pitch, against the clock.
import {homesOf} from '../balls.js';

const OF = 5, GOAL = 150; // goals, seconds to beat at first
const STEPS = [{en: 'Run with the ball and kick it into a goal', ar: 'اركض بالكرة وسدّدها في أحد المرميين'}, {en: 'Goal! The ball comes back to the middle', ar: 'هدف! ستعود الكرة إلى الوسط'}];

export class Goals {
  static id = 'goals';
  static near = 24; // metres from the ring: whoever is on the pitch has arrived
  static title = {en: 'Five goals', ar: 'خمسة أهداف'};
  static about = {en: 'Score five goals on the Hill Pitch.', ar: 'سجّل خمسة أهداف على ملعب التل.'};
  static none = {en: 'The ball is not there yet. Try again in a moment.', ar: 'الكرة ليست هنا بعد. حاول بعد قليل.'};
  static starts(plan) { return homesOf(plan).filter(h => h.id === 'pitch').map(({x, z}) => [x, z + 6]); }

  constructor(tasks, from) {
    const {play} = tasks, b = play.balls?.of('pitch');
    Object.assign(this, {tasks, b, ready: Boolean(b), of: OF, done: 0, over: null, time: 0, goal: tasks.best.goals ?? GOAL, step: STEPS[0], marks: [], cheer: 0, at: from});
    if (!b) return;
    play.balls.rest(b); play.balls.touch(b); // it may lie anywhere
    this.off = play.city.on('goal', ({mine}) => { if (mine && !this.over) this.score(); });
  }
  get left() { return Math.max(0, this.goal - this.time); }
  /** The ball does not go home by itself meanwhile. */
  keeps(b) { return b === this.b && !this.over && b.soaked < 1; }

  score() {
    this.done++; this.cheer = 2.4; this.step = STEPS[1];
    if (this.done === OF) this.tasks.finish(true, this.time, {en: 'Five goals! What a game.', ar: 'خمسة أهداف! يا لها من مباراة.'});
  }
  update(dt) {
    const {tasks, b: {ball, home}} = this;
    this.time += dt; this.at = [ball.at.x, ball.at.z]; if (this.cheer > 0 && (this.cheer -= dt) <= 0) this.step = STEPS[0];
    if (Math.hypot(ball.at.x - home.x, ball.at.z - home.z) > 34 && ball.still) { tasks.play.balls.rest(this.b); tasks.play.balls.touch(this.b); } // over the fence
    if (!this.left) tasks.finish(false, this.time, {en: `${this.done} of ${OF}. Once more?`, ar: `${this.done} من ${OF}. مرة أخرى؟`});
  }
  end() { this.off?.(); }
}
