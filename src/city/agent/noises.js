// What is to be heard of the boss and is in none of the game's sound files: shots, blows, coins. Made on the spot at the mixing desk of sound/.
import {heard} from '../sound/desk.js';

const REACH = {shot: 220, punch: 30, coins: 22, swing: 12, block: 26, fall: 30, click: 10, load: 12};
let crack = null;
export function noise(sound, kind, at) {
  const {desk, ear} = sound ?? {}; if (desk?.context.state !== 'running') return;
  const {context: c} = desk, {gain, pan, dull} = heard({x: at.x, y: (at.y ?? 0) + 1.3, z: at.z}, ear, {near: kind === 'shot' ? 9 : 3, reach: REACH[kind]}); if (gain < .01) return;
  const t = c.currentTime + .004, out = c.createGain(), side = c.createStereoPanner(), low = c.createBiquadFilter(); out.gain.value = gain; side.pan.value = pan; low.frequency.value = Math.min(dull, c.sampleRate * .45); out.connect(low).connect(side).connect(desk.near);
  if (desk.hall && kind === 'shot') out.connect(desk.hall);
  const tone = (from, to, long, loud, type = 'sine', later = 0) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(from, t + later); o.frequency.exponentialRampToValueAtTime(to, t + later + long); g.gain.setValueAtTime(0, t + later); g.gain.linearRampToValueAtTime(loud, t + later + .003); g.gain.exponentialRampToValueAtTime(.001, t + later + long); o.connect(g).connect(out); o.start(t + later); o.stop(t + later + long + .02); return o; };
  const hiss = (long, loud, high) => {
    if (!crack || crack.sampleRate !== c.sampleRate) { crack = c.createBuffer(1, c.sampleRate >> 1, c.sampleRate); const d = crack.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = crack; f.type = 'lowpass'; f.frequency.setValueAtTime(high, t); f.frequency.exponentialRampToValueAtTime(300, t + long); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(.001, t + long); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + long);
  };
  let last;
  if (kind === 'shot') { hiss(.32, .9, 9000); last = tone(150, 38, .22, .8); } else if (kind === 'punch') { hiss(.07, .35, 1800); last = tone(120, 45, .13, .7); } else if (kind === 'swing') { hiss(.16, .1, 2600); last = tone(210, 120, .14, .02); } else if (kind === 'block') { hiss(.05, .28, 2600); last = tone(210, 120, .08, .35, 'triangle'); } else if (kind === 'fall') { hiss(.2, .42, 700); last = tone(85, 34, .22, .85); } else if (kind === 'click') { hiss(.02, .25, 7000); last = tone(1700, 1200, .03, .1, 'square'); }
  else if (kind === 'load') { hiss(.05, .3, 6000); tone(900, 500, .05, .12, 'square', .02); tone(1300, 700, .05, .14, 'square', .62); last = tone(700, 420, .07, .16, 'square', 1.05); } else { tone(2350, 2300, .16, .16); tone(3120, 3080, .2, .13, 'sine', .07); last = tone(2780, 2740, .3, .12, 'sine', .15); }
  last.onended = () => { setTimeout(() => { out.disconnect(); side.disconnect(); }, 600); };
}
