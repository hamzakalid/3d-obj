// How the picture is drawn on this device: by which part of the browser, and how fine. Kept in the browser, like the
// colours of the room, and not in a person: a link shows the same person on a phone and on a large screen.
import {recall, retain} from './storage.js';

const KEY = 'picture';

/** What was chosen here before: {engine: 'auto' or 'webgl', fine: true or false}. */
export function chosenPicture() {
  let kept = {};
  try { kept = JSON.parse(recall(KEY) ?? '{}') ?? {}; } catch { /* as if nothing had been chosen */ }
  return {engine: kept.engine === 'webgl' ? 'webgl' : 'auto', fine: kept.fine === true};
}

export class Picture extends EventTarget {
  /** offered: 'webgpu' or 'webgl', the best this browser can draw with; held: whether the page's address asks for WebGL. */
  constructor(offered, {held = false} = {}) {
    super();
    Object.assign(this, chosenPicture(), {offered, held, stage: null});
  }

  /** Whether WebGL is to draw although the browser might offer more. */
  get plain() { return this.offered !== 'webgpu' || this.held || this.engine === 'webgl'; }

  /** 'webgpu' or 'webgl': what draws now. */
  get drawing() { return this.stage?.webgpu ? 'webgpu' : 'webgl'; }

  /** 'webgpu' or 'webgl': what will draw once the page has loaded again. */
  get wanted() { return this.plain ? 'webgl' : 'webgpu'; }

  /** A fine picture from now on, or the usual one. */
  refine(fine) {
    this.fine = Boolean(fine);
    this.stage?.refine(this.fine);
    this.keep();
  }

  /** 'webgpu' or 'webgl' for the next time the page loads; nothing changes before. */
  draw(engine) {
    this.engine = engine === 'webgl' ? 'webgl' : 'auto';
    this.keep();
  }

  /** After the graphics card gave up: the usual picture from the next start on. True if a fine one was being drawn. */
  spare() {
    const was = this.fine;
    this.fine = false;
    if (was) this.keep();
    return was;
  }

  keep() {
    retain(KEY, JSON.stringify({engine: this.engine, fine: this.fine}));
    this.dispatchEvent(new Event('change'));
  }
}
