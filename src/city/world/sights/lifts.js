// Ways up: the lift of the Sky Tower, the stairs of the lighthouse. An offer at the door below, another one above.
const FADE = 420, wait = ms => new Promise(done => setTimeout(done, ms));
const WORDS = {
  tower: {up: {en: 'Go up', ar: 'اصعد'}, down: {en: 'Go down', ar: 'انزل'}, name: {en: 'Lift of the Sky Tower', ar: 'مصعد برج السماء'}},
  lighthouse: {up: {en: 'Climb up', ar: 'اصعد'}, down: {en: 'Climb down', ar: 'انزل'}, name: {en: 'Stairs of the lighthouse', ar: 'درج المنارة'}}
};

export class Lifts {
  constructor(sights) {
    const {city} = sights; this.city = city; this.ends = [];
    for (const s of sights.list) for (const {below, above} of s.made.lifts) this.ends.push(this.end(s.site.id, 'up', below, above), this.end(s.site.id, 'down', above, below));
    this.give = at => this.ends.filter(e => Math.abs(e.at[1] - at.y) < 2.2);
    city.play?.providers.add(this.give);
  }
  /** from, to: {door: [x, y, z] of the door, at: [x, y, z] where one stands before it, heading: away from it}. */
  end(id, way, from, to) { const words = WORDS[id]; return {id: `${id}-${way}`, at: from.door, reach: 2.4, first: true, verb: words[way], name: words.name, act: () => this.go(to)}; }

  /** A short dark moment, and one stands before the other door. */
  async go({at: [x, y, z], heading}) {
    const {city} = this, {play} = city; if (this.going) return;
    this.going = true; city.tell('travel', true); city.tell('sound', {id: 'door', at: [play.at.x, play.at.y + 1, play.at.z]});
    try {
      await wait(FADE);
      play.walker.put(x, z, heading, y + .3); play.view.around = heading; play.view.up = .12; play.view.cut(); city.world.shadows.touch();
      await wait(120);
    } finally { this.going = false; city.tell('travel', false); }
  }
  dispose() { this.city.play?.providers.delete(this.give); }
}
