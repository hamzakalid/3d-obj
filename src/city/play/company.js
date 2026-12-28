// What one does with others: wave to somebody near by who answers, wave back, dance along.
import {gestureOf} from './gestures.js';

const WAVE = {en: 'Wave', ar: 'لوّح'}, BACK = {en: 'Wave back', ar: 'ردّ التحية'}, ALONG = {en: 'Dance along', ar: 'ارقص معه'}, SOMEBODY = {en: '', ar: ''};
const wrap = d => Math.atan2(Math.sin(d), Math.cos(d)), clamp = (v, m) => Math.min(m, Math.max(-m, v)), DANCES = new Set(['dance', 'groove', 'charleston', 'disco', 'moonwalk']);

export class Company {
  constructor(play) {
    Object.assign(this, {play, met: new Map(), waved: new Map()}); // met: passers-by who stand still for a moment; waved: players who waved at us, and when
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
    const {play} = this; if (!play.gesture(i)) return;
    play.doing.t = t; this.inTime(1); play.regard(person, 1.2);
  }
  /** Everybody's clock is the same, so the same dance is danced in time, also where pictures come slowly. share: how much of the difference is made up now. */
  inTime(share) {
    const {doing, body, city: {clock}} = this.play; if (!DANCES.has(doing?.i)) return;
    const {clip} = gestureOf(doing.i), {mover} = body, layer = mover.layers.find(l => l.id === clip && l.goal), long = mover.clip(clip)?.duration; if (!layer || !long) return;
    const off = (clock.time - doing.t - layer.time) % long; layer.time = Math.max(0, layer.time + (off > long / 2 ? off - long : off < -long / 2 ? off + long : off) * share);
  }

  /** A passer-by stops, looks and waves back. */
  meet(p) { p.stop = true; this.met.set(p.id, {p, time: 0, answered: false}); }

  update(dt) {
    const {play: {at}, met} = this;
    this.inTime(1 - Math.exp(-3 * dt));
    for (const [id, m] of met) {
      const {p} = m, {shown} = p; m.time += dt;
      if (!shown || m.time > 3.4 || p.fresh) { p.stop = false; if (shown) shown.look = 0; met.delete(id); continue; }
      const to = clamp(wrap(Math.atan2(at.x - shown.x, at.z - shown.z) - shown.heading), 1.15), goal = m.time > .35 && m.time < 2.7 ? to : 0;
      shown.look = (shown.look ?? 0) + (goal - (shown.look ?? 0)) * (1 - Math.exp(-6 * dt));
      if (!m.answered && m.time > .7) { m.answered = true; shown.mover.gesture('wave'); }
    }
  }
}
