// The player's own person, with the code that others need to see them as they are.
import {packLink} from '../../app/character.js';
import {Body} from './body.js';

export class Me extends Body {
  constructor(city, repertoire) { super(city.library, repertoire); Object.assign(this, {city, code: null, spec: null, busy: 0}); }

  /** state: {text, seed, choices, spec} as app/reader.js makes them. The last one asked for wins. Resolves to true when that is who stands there now. */
  async wear(state) {
    const turn = ++this.busy;
    this.city.tell('dressing', true);
    try {
      const code = `p-${await packLink(state)}`, done = await this.dress(state.spec);
      if (turn !== this.busy || done === false) return false;
      Object.assign(this, {code: code.length <= 2400 ? code : null, spec: state.spec, state});
      this.city.tell('me', this);
      return true;
    } finally { if (turn === this.busy) this.city.tell('dressing', false); }
  }
}
