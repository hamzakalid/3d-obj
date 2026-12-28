// Pictures of the city: opens and closes the mode for taking them (modes/photo.js), and draws one larger than the screen shows it.
import {Photo, LIMITS} from './modes/photo.js';

const MOST = 4096, PIXELS = 8.4e6; // the longer side, and all together

export class Photos {
  constructor(play) { Object.assign(this, {play, limits: LIMITS, wanted: null, large: false}); play.city.on('drawn', () => this.read()); }

  get active() { return this.play.mode instanceof Photo; }
  /** What is set now, or null when no picture is being taken. */
  get now() { return this.active ? this.play.mode.now : null; }
  set(more) { if (this.active) this.play.mode.set(more); }

  /** The mode that goes on below comes back when the picture is taken. */
  open() { const {play} = this; if (this.active || !play.mode || play.state === 'choose') return false; play.lay('photo', new Photo(play, {under: play.mode})); return true; }
  close() { if (this.active) this.play.unlay(); }

  /** A picture of what the camera sees now: a PNG without the interface, up to twice as fine as the screen. */
  take() {
    if (!this.wanted) { let done, failed; const picture = new Promise((yes, no) => { done = yes; failed = no; }); this.wanted = {picture, done, failed, hidden: this.play.tasks?.marker?.group}; }
    return this.wanted.picture;
  }

  /** Before a frame is made: larger for the picture that is wanted, back again after it. */
  prepare() {
    const {city} = this.play, {renderer, canvas, world, level} = city;
    if (this.large) { this.large = false; world?.picture?.scene.setResolutionScale(level.scale); city.fit(); }
    if (!this.wanted || this.wanted.ready) return;
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), ratio = Math.min(Math.max(2, renderer.getPixelRatio()), MOST / Math.max(w, h), Math.sqrt(PIXELS / w / h));
    this.wanted.ready = this.large = true;
    if (this.wanted.hidden) this.wanted.hidden.visible = false;
    world?.picture?.scene.setResolutionScale(1);
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  }

  /** Right after drawing: later the pixels are gone. */
  read() {
    const {wanted, play} = this; if (!wanted?.ready) return;
    this.wanted = null;
    if (wanted.hidden) wanted.hidden.visible = true;
    const place = play.placeHere(26), hour = play.city.clock.hour, name = `anytown-${place?.id ?? 'city'}-${String(Math.floor(hour)).padStart(2, '0')}${String(Math.floor(hour % 1 * 60)).padStart(2, '0')}.png`;
    play.city.canvas.toBlob(blob => {
      if (!blob) { wanted.failed(new Error('The picture could not be read')); return; }
      play.city.tell('shot', {blob, place, name}); wanted.done(blob);
    }, 'image/png');
  }
}
