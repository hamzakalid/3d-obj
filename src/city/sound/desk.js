// The mixing desk: a sound with a place or without, a hall for narrow streets, and a limiter at the end so that nothing is ever loud.
const GLIDE = .06, OPEN = 19000;

/** One sound that is playing: source -> dull (low-pass) -> loud (gain) -> side (left and right) -> its bus. */
export class Voice {
  constructor(desk, {buffer, loop}, {gain = 1, pan = 0, dull = OPEN, rate = 1, bus = 'near', echo = 0, from = 0, fade = 0} = {}) {
    const {context: c} = desk, now = c.currentTime, source = c.createBufferSource(), low = c.createBiquadFilter(), loud = c.createGain(), side = c.createStereoPanner();
    Object.assign(this, {desk, source, low, loud, side, ended: false, looped: Boolean(loop)});
    source.buffer = buffer; source.playbackRate.value = rate;
    if (loop) Object.assign(source, {loop: true, loopStart: loop[0], loopEnd: loop[1]});
    low.type = 'lowpass'; low.Q.value = .4; low.frequency.value = Math.min(dull, c.sampleRate * .45);
    loud.gain.value = fade ? 0 : gain; if (fade) loud.gain.setTargetAtTime(gain, now, fade / 3);
    side.pan.value = pan;
    source.connect(low).connect(loud).connect(side).connect(desk[bus]);
    if (desk.hall && bus !== 'flat') { this.wet = c.createGain(); this.wet.gain.value = echo; loud.connect(this.wet).connect(desk.hall); }
    source.onended = () => this.end();
    source.start(now, loop ? loop[0] + from * (loop[1] - loop[0]) : from);
    desk.voices.add(this);
  }
  set({gain, pan, dull, rate, echo}, glide = GLIDE) {
    if (this.ended) return;
    const t = this.desk.context.currentTime, to = (param, v) => { if (v !== undefined && Math.abs((param.goal ?? NaN) - v) > Math.abs(v) * .004 || v !== undefined && param.goal === undefined) { param.goal = v; param.setTargetAtTime(v, t, glide); } };
    to(this.loud.gain, gain); to(this.side.pan, pan); to(this.low.frequency, dull && Math.min(dull, this.desk.context.sampleRate * .45)); to(this.source.playbackRate, rate); if (this.wet) to(this.wet.gain, echo);
  }
  stop(fade = .15) {
    if (this.leaving || this.ended) return;
    this.leaving = true;
    const t = this.desk.context.currentTime; this.loud.gain.cancelScheduledValues(t); this.loud.gain.setTargetAtTime(0, t, fade / 4);
    try { this.source.stop(t + fade * 1.3); } catch { this.end(); }
  }
  end() { if (this.ended) return; this.ended = true; this.desk.voices.delete(this); this.source.disconnect(); this.side.disconnect(); this.wet?.disconnect(); }
}

export class Desk {
  /** context: an AudioContext, or an OfflineAudioContext for tests. most: voices at once. hall: false to go without echo. */
  constructor(context, {most = 24, hall = true} = {}) {
    const c = this.context = context, gain = (v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    this.voices = new Set(); this.most = most;
    // Loud moments are pressed down early; what still comes through is rounded off below full scale. (DynamicsCompressor makes everything about 6 dB louder by itself; the sounds of the city are mixed low and take that.)
    this.volume = gain(0, c.destination);
    const ceiling = c.createWaveShaper(), n = 1025; ceiling.curve = Float32Array.from({length: n}, (_, i) => { const x = i / (n - 1) * 2 - 1, a = Math.abs(x); return Math.sign(x) * (a < .5 ? a : .5 + .3 * Math.tanh((a - .5) / .3)); });
    ceiling.connect(this.volume);
    const after = gain(.95, ceiling), press = c.createDynamicsCompressor(); press.threshold.value = -14; press.knee.value = 8; press.ratio.value = 12; press.attack.value = .004; press.release.value = .22; press.connect(after);
    this.near = gain(1, press); this.beds = gain(1, press); this.flat = gain(1, press); // with a place; all around; of the interface
    if (hall) {
      const room = c.createConvolver(), long = Math.floor(c.sampleRate * .9), answer = c.createBuffer(2, long, c.sampleRate); let seed = 7;
      for (let k = 0; k < 2; k++) { const d = answer.getChannelData(k); let low = 0; for (let i = 0; i < long; i++) { seed = seed * 16807 % 2147483647; const t = i / c.sampleRate; low += (seed / 1073741823.5 - 1 - low) * (.55 * Math.exp(-t * 4) + .1); d[i] = low * Math.exp(-t * 7.5) * Math.min(1, Math.max(0, (t - .012) / .02)); } }
      room.buffer = answer; room.connect(gain(.8, press)); this.hall = gain(1, room);
    }
  }
  get full() { return this.voices.size >= this.most; }
  /** Starts a sound; null when there are too many. */
  play(sound, options) { return !sound || this.full ? null : new Voice(this, sound, options); }
  setVolume(v, glide = .08) { this.volume.gain.setTargetAtTime(v, this.context.currentTime, glide); }
  /** A soft note of the interface, made on the spot. */
  note(frequency, {gain = .05, long = .16, at = 0, bend = 1} = {}) {
    const {context: c} = this, t = c.currentTime + at + .005, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(frequency, t); if (bend !== 1) o.frequency.exponentialRampToValueAtTime(frequency * bend, t + long);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .008); g.gain.setTargetAtTime(0, t + .012, long / 3);
    o.connect(g).connect(this.flat); o.start(t); o.stop(t + long * 2.4); o.onended = () => g.disconnect();
  }
  close() { for (const v of [...this.voices]) v.stop(.05); }
}

/** The file with all sounds: uint32 header bytes | JSON {id: [offset, bytes, loop start, loop end]} | mp3 files. -> Map id -> {buffer, loop}. Those that this browser cannot read are left out. */
export async function openSounds(bytes, context) {
  const size = new DataView(bytes).getUint32(0, true), table = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size))), out = new Map();
  for (const [id, [at, long, from, to]] of Object.entries(table)) { // one after the other: twenty decoders at once make a phone stumble
    try { out.set(id, {buffer: await context.decodeAudioData(bytes.slice(4 + size + at, 4 + size + at + long)), loop: to ? [from, to] : null}); } catch { /* this one stays silent */ }
  }
  return out;
}

/** How a sound at `at` reaches the ear: loudness, side and dullness. ear: {x, y, z, heading}; near: metres within which it is at its full strength; reach: where it ends; wall: 0..1 how much stands between. */
export function heard(at, ear, {near = 2, reach = 60, wall = 0} = {}) {
  const dx = at.x - ear.x, dy = (at.y ?? ear.y) - ear.y, dz = at.z - ear.z, d = Math.hypot(dx, dy, dz), end = Math.max(0, 1 - d / reach);
  const right = d > .01 ? (-dx * Math.cos(ear.heading) + dz * Math.sin(ear.heading)) / d : 0, ahead = d > .01 ? (dx * Math.sin(ear.heading) + dz * Math.cos(ear.heading)) / d : 1;
  return {far: d, gain: near / Math.max(near, d) * Math.min(1, end * 2.5) * (1 - .55 * wall) * (1 - .18 * Math.max(0, -ahead)), pan: right * .85 * Math.min(1, d / 2.5), dull: OPEN * Math.exp(-d / 55) * (1 - .8 * wall) * (1 - .3 * Math.max(0, -ahead)) + 250};
}
