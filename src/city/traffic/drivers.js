// The people behind the wheels of the town's cars: a handful for the cars close by, taken from the passers-by of the crowd.
import {Mover} from '../people/mover.js';

const MOST = 5, REACH = 24;

export class Drivers {
  constructor(city) { Object.assign(this, {city, people: []}); }

  update(dt, cars) {
    const {city: {people, traffic}} = this; if (!people?.crowd || !people.repertoire.clips.get('drive')) return;
    const close = cars.filter(c => c.near && c.far < REACH).sort((a, b) => a.far - b.far).slice(0, MOST);
    while (this.people.length < Math.min(MOST, close.length)) { const one = this.hire(); if (!one) break; }
    for (const one of this.people) if (!close.includes(one.car)) { one.car = null; one.person.hidden = true; }
    for (const car of close) {
      let one = this.people.find(o => o.car === car);
      if (!one) { one = this.people.find(o => !o.car); if (!one) break; one.car = car; }
      traffic.chair(car, 0, one.person.figure, one.person);
      Object.assign(one.person, {hidden: false, look: car.steer * .8});
    }
  }

  hire() {
    const {people} = this.city, {crowd, figures, repertoire} = people, number = (this.next = (this.next ?? 3) + 7) % figures.length, f = figures[number];
    const mover = new Mover(repertoire.need, {sex: f.sex, hip: f.hip}); if (!mover.sit('drive')) return null;
    const person = crowd.spawn(number, mover); if (!person) return null;
    const one = {person, car: null}; this.people.push(one);
    return one;
  }
  dispose() { for (const {person} of this.people) this.city.people?.crowd?.leave(person); }
}
