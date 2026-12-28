// Cars: the ones of the town, the parked ones, and those of players.
export class Traffic {
  constructor(city) { Object.assign(this, {city, cars: new Map(), moving: []}); }
  async init() {}
  update() {}
  dispose() {}
}
