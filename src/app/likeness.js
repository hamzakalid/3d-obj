// Small pictures of the person on the stage, for the rail, the film strip and My people. They are taken again
// a moment after something changed, and never while somebody is still changing things.
const CALM = 450; // milliseconds without a change

export class Likeness extends EventTarget {
  constructor(app) {
    super();
    this.app = app;
    this.pictures = {bust: null, body: null, frames: []}; // canvases
    this.timer = 0;
    this.job = null;
    app.viewer.addEventListener('shown', () => this.soon());
    app.viewer.addEventListener('busy', ({detail}) => { if (detail) this.stop(); });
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

  /** key: what the pictures show; the same person in the same light needs no new ones. */
  async take() {
    const {store, portraits, viewer} = this.app, {spec, scene} = store.state, {signal} = this.job = new AbortController();
    const key = JSON.stringify([spec, scene]), k = Math.min(2, devicePixelRatio || 1);
    if (key === this.key || !portraits) return;
    const one = async view => {
      for await (const bitmap of portraits.frames(viewer.human, {count: 1, ...(view === 'bust' ? {width: 120 * k, height: 120 * k} : {width: 160 * k, height: 200 * k}), view, signal})) return canvasOf(bitmap);
    };
    this.show({bust: await one('bust')});
    this.show({body: await one('body')});
    const last = this.pictures.frames, frames = [];
    for await (const bitmap of portraits.frames(viewer.human, {count: 6, width: Math.round(56 * k), height: Math.round(84 * k), view: 'body', signal})) {
      frames.push(canvasOf(bitmap));
      this.show({frames: [...frames, ...last.slice(frames.length)]}); // the old ones stay until theirs is there
    }
    signal.throwIfAborted();
    this.key = key;
  }

  show(pictures) {
    Object.assign(this.pictures, pictures);
    this.dispatchEvent(new Event('change'));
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
