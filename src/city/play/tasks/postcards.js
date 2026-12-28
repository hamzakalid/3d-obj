// Postcards: a picture of five of the places, in any order.
const OF = 5, NEAR = 34, WIDE = .5; // pictures, metres from the place, radians between the middle of the picture and what is to be seen
const FROM = 'fountain'; // where it begins

export class Postcards {
  static id = 'postcards';
  static anywhere = true;
  static title = {en: 'Postcards', ar: 'بطاقات بريدية'};
  static about = {en: 'Take a picture at five places of the town.', ar: 'التقط صورة في خمسة أماكن من المدينة.'};
  static starts(plan) { const {at, look} = plan.places.find(p => p.id === FROM), d = Math.hypot(at[0] - look[0], at[1] - look[1]); return [[at[0] + (at[1] - look[1]) / d * 4, at[1] - (at[0] - look[0]) / d * 4]]; }

  constructor(tasks) {
    const {city} = tasks.play;
    Object.assign(this, {tasks, ready: true, of: OF, done: 0, over: null, time: 0, left: null, cards: [], spots: city.plan.places.map(place => ({place, mark: {at: place.at, r: 1.2, strength: 1}})), missed: 0});
    this.off = city.on('shot', shot => this.look(shot));
    this.next();
  }
  /** The nearest place that is not on a card yet. */
  next() {
    const {x, z} = this.tasks.play.at, open = this.spots.filter(s => !this.cards.some(c => c.place === s.place)), far = ({place: {at}}) => Math.hypot(at[0] - x, at[1] - z);
    this.spot = open.reduce((a, b) => (far(b) < far(a) - (a === this.spot ? 25 : 0) ? b : a), open.find(s => s === this.spot) ?? open[0]);
    const {name, arabic, at} = this.spot.place, here = far(this.spot) < NEAR; this.at = at;
    this.step = this.missed > 0 ? {en: `Point the camera at the place: ${name}`, ar: `وجّه الكاميرا نحو المكان: ${arabic}`} : here ? {en: `Take a picture here: ${name}`, ar: `التقط صورة هنا: ${arabic}`} : {en: `Next: ${name}`, ar: `التالي: ${arabic}`};
  }
  get marks() { return [this.spot.mark]; }

  /** Whether the picture shows one of the places that are still missing. */
  look({blob}) {
    if (this.over) return;
    const {play} = this.tasks, {camera} = play.city, {at} = play, e = camera.matrixWorld.elements, ahead = Math.atan2(-e[8], -e[10]);
    const spot = this.spots.find(({place}) => {
      if (this.cards.some(c => c.place === place) || Math.hypot(place.at[0] - at.x, place.at[1] - at.z) > NEAR) return false;
      const d = Math.atan2(place.look[0] - camera.position.x, place.look[1] - camera.position.z) - ahead; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < WIDE;
    });
    if (!spot) { this.missed = this.spots.some(({place}) => !this.cards.some(c => c.place === place) && Math.hypot(place.at[0] - at.x, place.at[1] - at.z) < NEAR) ? 5 : 0; return; }
    this.cards.push({place: spot.place, blob}); this.done = this.cards.length; this.missed = 0;
    if (this.done === OF) { this.tasks.finish(true, this.time, {en: 'Five fine postcards!', ar: 'خمس بطاقات جميلة!'}); this.over.cards = this.cards; }
  }
  update(dt) { this.time += dt; this.missed -= dt; this.next(); }
  end() { this.off(); }
}
