// Small pictures of the person on the stage, for the rail, the film strip and the contact sheet. They are taken again
// a moment after something changed, and never while somebody is still changing things.
const CALM = 450; // milliseconds without a change

/** What a picture shows: the same person on the same paper in the same light needs no new one. */
export const keyOf = ({spec, scene}) => JSON.stringify([spec, scene]);

/** 'change' comes with every new picture, which is in its `detail`; 'complete' once all of them show the same person. */
export class Likeness extends EventTarget {
  constructor(app) {
    super();
    this.app = app;
    this.pictures = {bust: null, body: null, frames: []}; // canvases
    this.timer = 0;
    this.job = null;
    app.viewer.addEventListener('shown', () => this.soon());
    app.store.addEventListener('change', () => this.stop()); // whoever is on the stage is not the one that is meant any more
  }

  stop() {
    clearTimeout(this.timer);
    this.job?.abort();
    this.job = null;
  }

  soon() {
    this.stop();
    this.timer = setTimeout(() => this.take().catch(error => { if (error.name !== 'AbortError') console.warn(error); }), CALM);
  }

  /** Whether all of the pictures show whoever is on the stage. */
  get complete() { return this.key === keyOf(this.app.store.state); }

  async take() {
    const {store, portraits, viewer} = this.app, {signal} = this.job = new AbortController(), key = keyOf(store.state), k = Math.min(2, devicePixelRatio || 1);
    if (this.complete) return void this.dispatchEvent(new Event('complete'));
    this.key = null; // from now on they show two people
    const show = pictures => {
      signal.throwIfAborted();
      Object.assign(this.pictures, pictures);
      this.dispatchEvent(new CustomEvent('change', {detail: pictures}));
    };
    const one = async (view, width, height) => {
      for await (const bitmap of portraits.frames(viewer.human, {count: 1, width: width * k, height: height * k, view, signal})) return canvasOf(bitmap);
    };
    show({bust: await one('bust', 120, 120)});
    show({body: await one('body', 160, 200)});
    const last = this.pictures.frames, frames = [];
    for await (const bitmap of portraits.frames(viewer.human, {count: 6, width: Math.round(56 * k), height: Math.round(84 * k), view: 'body', signal})) {
      frames.push(canvasOf(bitmap));
      show({frames: [...frames, ...last.slice(frames.length)]}); // the old ones stay until theirs is there
    }
    this.key = key;
    this.dispatchEvent(new Event('complete'));
  }
}

export function canvasOf(bitmap) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, {width: bitmap.width, height: bitmap.height});
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return canvas;
}

/** A picture may be on show in several places. */
export function copyOf(canvas) {
  const copy = canvas.cloneNode();
  copy.getContext('2d').drawImage(canvas, 0, 0);
  return copy;
}
