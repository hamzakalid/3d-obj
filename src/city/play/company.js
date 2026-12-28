// What one does with others: wave to somebody near by who answers, wave back, dance along. And now and then a passer-by says hello first.
import {gestureOf} from './gestures.js';

const WAVE = {en: 'Wave', ar: 'لوّح'}, BACK = {en: 'Wave back', ar: 'ردّ التحية'}, ALONG = {en: 'Dance along', ar: 'ارقص معه'}, SOMEBODY = {en: '', ar: ''};
/** What passers-by say, until which hour. The first of each is said most. */
const HELLO = [[4, [{en: 'Good evening!', ar: 'مساء الخير!'}]], [11, [{en: 'Good morning!', ar: 'صباح الخير!'}, {en: 'Lovely morning!', ar: 'صباح جميل!'}]], [17, [{en: 'Hello!', ar: 'السلام عليكم!'}, {en: 'Nice day!', ar: 'نهارك سعيد!'}, {en: 'Hi there!', ar: 'أهلًا!'}]], [24, [{en: 'Good evening!', ar: 'مساء الخير!'}, {en: 'Hello!', ar: 'السلام عليكم!'}]]];
const EVERY = [14, 40], CLOSE = [1.6, 5], WORDS = 3.4, OVER = .24; // seconds between two of them; metres; seconds that words stay; metres from the head to the words
const wrap = d => Math.atan2(Math.sin(d), Math.cos(d)), clamp = (v, m) => Math.min(m, Math.max(-m, v)), DANCES = new Set(['dance', 'groove', 'charleston', 'disco', 'moonwalk']);

/** Everybody's clock is the same, so the same dance is danced in time, also where pictures come slowly. what: {i: which one, t: since when}. */
export function beat(mover, {i, t}, now, share) {
  if (!DANCES.has(i)) return;
  const {clip} = gestureOf(i), layer = mover.layers.find(l => l.id === clip && l.goal), long = mover.clip(clip)?.duration; if (!layer || !long) return;
  const off = (now - t - layer.time) % long; layer.time = Math.max(0, layer.time + (off > long / 2 ? off - long : off < -long / 2 ? off + long : off) * share);
}

export class Company {
  constructor(play) {
    Object.assign(this, {play, met: new Map(), waved: new Map(), words: [], greeted: new Set(), quiet: 8}); // met: passers-by who stand still for a moment; waved: players who waved at us, and when
    play.city.on('they', ({person, gesture}) => { if (gesture === 'wave') this.waved.set(person, play.city.clock.time); });
  }

  offers(at, heading) {
    const {play, play: {city}} = this, {people, party, clock} = city, near = people?.nearest?.(at, 3.6);
    if (!near || play.state !== 'walk' || play.doing) return [];
    const {kind, id, person, at: there} = near, ahead = (there[0] - at.x) * Math.sin(heading) + (there[2] - at.z) * Math.cos(heading);
    if (ahead < .3 || this.met.has(id)) return [];
    const offer = {at: there, reach: 3.6};
    if (kind === 'other') {
      const other = party?.others.get(id), name = {en: other?.name ?? '', ar: other?.name ?? ''}, dance = other?.state?.g;
      if (dance && DANCES.has(dance.i)) return [{...offer, id: `dance-${id}`, verb: ALONG, name, act: () => this.dance(dance, person)}];
      return [{...offer, id: `wave-${id}`, verb: clock.time - (this.waved.get(person) ?? -99) < 8 ? BACK : WAVE, name, act: () => this.wave(person)}];
    }
    const p = people.passers.people.find(p => p.id === id);
    if (!p || p.stop || p.edge?.crossing !== undefined || person.mover.state !== 'move') return []; // nobody stops on the street
    return [{...offer, id: `wave-${id}`, reach: 3, verb: WAVE, name: SOMEBODY, act: () => { this.meet(p); this.wave(person); }}];
  }

  wave(person) { const {play} = this; if (play.gesture('wave')) play.regard(person, 2.2); }

  dance({i, t}, person) {
    const {play} = this; if (!play.gesture(i, {since: t}) && play.wish !== i) return; // a movement that is still on its way begins later, and in time as well
    this.inTime(1); play.regard(person, 1.2);
  }
  /** share: how much of the difference is made up now. */
  inTime(share) {
    const {doing, body, city: {clock}} = this.play; if (doing) beat(body.mover, doing, clock.time, share);
  }

  /** Somebody in the crowd says something: person of people/crowd.js, words {en, ar}. */
  speak(person, words, seconds = WORDS) { this.words = this.words.filter(w => w.person !== person); this.words.push({person, words, id: `words-${this.count = (this.count ?? 0) + 1}`, until: this.play.city.clock.time + seconds}); }
  /** What is said now, in the form of people.labels(). lang: 'en' | 'ar' */
  labels(lang) {
    const {play: {city: {clock, camera: {position: eye}}}} = this, now = clock.time;
    this.words = this.words.filter(({person, until}) => now < until && !person.hidden && person.here !== 0);
    return this.words.map(({id, person: p, words}) => { const at = [p.x, p.y + (p.bench ? 1.32 : 1.72) + OVER, p.z]; return {id, name: null, text: words[lang] ?? words.en, at, far: Math.hypot(at[0] - eye.x, at[1] - eye.y, at[2] - eye.z), seen: true}; });
  }

  /** A passer-by who comes towards the player looks up and greets: one in a while, and nobody twice. */
  greet(dt) {
    if ((this.quiet -= dt) > 0) return;
    this.quiet = .4;
    const {play, play: {at, heading, city: {people, clock, party}}, greeted} = this; if (play.state !== 'walk' || play.doing || play.walker.pace > 2.2) return;
    const p = people?.passers?.people.find(({id, x, y, z, heading: h, doing, over, look, stop, edge, crossing, shown}) => {
      if (doing !== 'walk' || over || look?.keen || stop || crossing !== null || edge?.crossing !== undefined || !shown || shown.hidden || shown.here < 1 || greeted.has(id) || Math.abs(y - at.y) > 1) return false;
      const dx = at.x - x, dz = at.z - z, far = Math.hypot(dx, dz); return far > CLOSE[0] && far < CLOSE[1] && (dx * Math.sin(h) + dz * Math.cos(h)) / far > .8 && -(dx * Math.sin(heading) + dz * Math.cos(heading)) / far > .75;
    });
    if (!p) return;
    const list = HELLO.find(([until]) => clock.hour < until)[1], {time} = clock;
    greeted.add(p.id); this.quiet = EVERY[0] + Math.random() * (EVERY[1] - EVERY[0]) * (party?.players?.length ? 1.5 : 1);
    p.look = {at: people.me, from: time, until: time + 2.6, keen: true};
    if (Math.random() < .55) p.reply = {at: time + .15, what: 'wave'};
    this.speak(p.shown, list[Math.random() < .5 ? 0 : Math.floor(Math.random() * list.length)]);
  }

  /** A passer-by stops, looks and waves back. */
  meet(p) { p.stop = true; this.met.set(p.id, {p, time: 0, answered: false}); }

  update(dt) {
    const {play: {at}, met} = this;
    this.inTime(1 - Math.exp(-3 * dt));
    this.greet(dt);
    for (const [id, m] of met) {
      const {p} = m, {shown} = p; m.time += dt;
      if (!shown || m.time > 3.4 || p.fresh) { p.stop = false; if (shown) shown.look = 0; met.delete(id); continue; }
      const to = clamp(wrap(Math.atan2(at.x - shown.x, at.z - shown.z) - shown.heading), 1.15), goal = m.time > .35 && m.time < 2.7 ? to : 0;
      shown.look = (shown.look ?? 0) + (goal - (shown.look ?? 0)) * (1 - Math.exp(-6 * dt));
      if (!m.answered && m.time > .7) { m.answered = true; shown.mover.gesture('wave'); }
    }
  }
}
