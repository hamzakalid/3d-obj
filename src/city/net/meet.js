// Brings the line to the others into the game: opens it, and puts names, chat and people where they belong.
import {Party} from './party.js';

export class Meet extends Party {
  constructor(city) { super({clock: city.clock, server: city.server}); this.city = city; }
  /** Looks for others in the background: that can take a minute, and nobody waits for it. */
  init() { this.open().catch(error => console.warn('city: nobody to meet', error)); }
  update() {}
  dispose() { this.close(); }
}
