// Where to begin: whoever is new here gets one small thing to do at a time, with the way there, until they have done them all or want no more.
const OFF = 'aimsoff', GAP = {first: 9, next: 14}, DONE = 3.5; // seconds before the first one, between two, and that the tick is seen
const nearest = (list, {x, z}) => { let best = null, least = Infinity; for (const p of list) { const far = Math.hypot(p[0] - x, p[1] - z); if (far < least) { least = far; best = p; } } return best; };
const task = id => play => play.tasks?.list.find(t => t.id === id)?.at ?? null;

/** id: also what is remembered; words: names of the title and of the sentence; where(play, city) -> [x, z] of the nearest place for it, or null while that is not possible; done(event, what). */
export const AIMS = [
  {id: 'aimsit', words: ['aimSit', 'aimSitHow'], where: ({at}, {seats}) => nearest(seats.near(at.x, at.z, 60).filter(s => !s.by && s.kind !== 'lounger').map(s => [s.at[0], s.at[2]]), at), done: (event, what) => event === 'state' && what.state === 'sit'},
  {id: 'aimdrive', words: ['aimDrive', 'aimDriveHow'], where: ({at}, {traffic}) => (traffic?.ready ? nearest([...traffic.cars.values()].filter(c => c.parked && !c.driver).map(c => [c.x, c.z]), at) : null), done: (event, what) => event === 'state' && what.state === 'drive'},
  {id: 'aimwheel', words: ['aimWheel', 'aimWheelHow'], where: (play, {plan, world}) => (world?.sights ? plan.places.find(p => p.id === 'wheel').at : null), done: (event, what) => event === 'state' && what.state === 'wheel'},
  {id: 'aimcoffee', words: ['aimCoffee', 'aimCoffeeHow'], where: task('coffee'), done: (event, what) => event === 'task' && what?.id === 'coffee'},
  {id: 'aimcards', words: ['aimCards', 'aimCardsHow'], where: task('postcards'), done: (event, what) => event === 'task' && what?.id === 'postcards'}
];

export class Aims {
  /** tell(): what is shown has changed. */
  constructor(city, settings, tell) {
    Object.assign(this, {city, settings, tell, now: null, wait: GAP.first, look: 0});
    this.stops = ['state', 'task'].map(name => city.on(name, what => this.hear(name, what)));
  }
  /** They are for walking: somebody who drives has something to do. */
  get shown() { const {now, city: {play}} = this; return now && (now.done || play.state === 'walk') ? now : null; }
  has(id) { return this.settings.hints.includes(id); }
  keep(id) { if (!this.has(id)) this.settings.set({hints: [...this.settings.hints, id]}); }

  /** Done is done, even when it was not asked for yet. */
  hear(event, what) {
    for (const aim of AIMS) if (aim.done(event, what) && !this.has(aim.id)) { this.keep(aim.id); if (this.now?.id === aim.id) { Object.assign(this.now, {done: true, at: null}); this.left = DONE; this.tell(); } }
  }
  /** No more of these. */
  stop() { this.keep(OFF); this.now = null; this.tell(); }

  /** free: whether anything else goes on that one should not be kept from. */
  update(dt, free) {
    if (this.now?.done) { if ((this.left -= dt) < 0) { this.now = null; this.wait = GAP.next; this.tell(); } return; }
    if (!free || this.has(OFF)) return;
    if (!this.now && (this.wait -= dt) > 0) return;
    if ((this.look -= dt) > 0) return;
    this.look = 1; // cars drive off and seats are taken: the nearest one may be another by now
    const {city} = this, aim = AIMS.find(a => !this.has(a.id) && a.where(city.play, city)); if (!aim) { if (this.now) { this.now = null; this.tell(); } return; }
    const at = aim.where(city.play, city);
    if (this.now?.id === aim.id) { this.now.at = at; return; }
    this.now = {id: aim.id, title: aim.words[0], text: aim.words[1], at, done: false}; this.tell();
  }
  dispose() { this.stops.forEach(f => f()); }
}
