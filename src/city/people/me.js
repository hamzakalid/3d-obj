// The player's own person, with the code that others need to see them as they are.
import {bool, interleavedGradientNoise, screenCoordinate, uniform} from 'three/tsl';
import {packLink} from '../../app/character.js';
import {Body} from './body.js';

export class Me extends Body {
  constructor(city, repertoire) { super(city.library, repertoire); Object.assign(this, {city, code: null, spec: null, busy: 0, clear: uniform(1), floor: (x, z, reach) => city.solids.floor(x, z, reach)}); }

  /** state: {text, seed, choices, spec} as app/reader.js makes them. The last one asked for wins. Resolves to true when that is who stands there now. */
  async wear(state) {
    const turn = ++this.busy;
    this.city.tell('dressing', true);
    try {
      // Others need the looks only; the words somebody wrote stay with them.
      const code = `p-${await packLink({text: '', seed: state.seed, choices: {}, spec: {...state.spec, animation: undefined}})}`, done = await this.dress(state.spec);
      if (turn !== this.busy || done === false) return false;
      if (this.city.level?.id !== 'low') this.thin();
      Object.assign(this, {code: code.length <= 2400 ? code : null, spec: state.spec, state});
      this.city.tell('me', this);
      return true;
    } finally { if (turn === this.busy) this.city.tell('dressing', false); }
  }

  /** Whoever stands right before the camera (a wall behind them) becomes see-through, grain by grain: `clear` says how much is left. Their shadow stays. */
  thin() {
    const grain = this.clear.greaterThan(interleavedGradientNoise(screenCoordinate.xy));
    this.human.group.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) if (m && !m.userData.thin) { m.userData.thin = true; m.maskShadowNode ??= m.maskNode ?? bool(true); m.maskNode = m.maskNode ? m.maskNode.and(grain) : grain; m.needsUpdate = true; } });
  }
}
