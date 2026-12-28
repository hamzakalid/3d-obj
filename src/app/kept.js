// The people somebody pressed Keep for: [{code, name, wide, picture}], the newest first, in this browser only.
// code: 'p-…' (character.js); wide: how wide the letters of the name are; picture: a data URL, or null until there is one.
import {findCode} from './character.js';

const KEY = 'people', MOST = 200;
const short = name => [...name].slice(0, 80).join(''); // never half an emoji

/** `lasting` is false where the browser keeps nothing: then the list holds for this visit. */
export class Kept extends EventTarget {
  constructor() {
    super();
    this.list = [];
    this.lasting = true;
    this.read();
    globalThis.addEventListener?.('storage', e => { if (e.key === KEY || e.key === null) { this.read(); this.tell(); } }); // another tab
  }

  read() {
    let saved;
    try { saved = localStorage.getItem(KEY); } catch { this.lasting = false; }
    try {
      const raw = JSON.parse(saved ?? '[]');
      this.list = (Array.isArray(raw) ? raw : []).filter(p => p && typeof p.name === 'string' && findCode(String(p.code)))
        .slice(0, MOST).map(({code, name, wide, picture}) => ({
          code, name: short(name), wide: Number(wide) || 100, picture: /^data:image\/(webp|png|jpeg);base64,/.test(picture) ? picture : null
        }));
    } catch { this.list = []; } // something else wrote it
  }

  write() {
    // When the browser is full, the oldest people lose their pictures: those can be made again, people cannot.
    this.lasting = false;
    for (let shown = this.list.length; !this.lasting && shown >= 0; shown = shown ? Math.floor(shown * .7) : -1) {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.list.map((p, i) => i < shown ? p : {...p, picture: null})));
        this.lasting = true;
      } catch { /* once more with fewer pictures */ }
    }
    this.tell();
  }

  tell() { this.dispatchEvent(new Event('change')); }
  find(code) { return this.list.find(p => p.code === code); }
  add(person) { this.list = [{...person, name: short(person.name)}, ...this.list.filter(p => p.code !== person.code)].slice(0, MOST); this.write(); }
  change(code, patch) { this.list = this.list.map(p => p.code === code ? {...p, ...patch} : p); this.write(); }
  /** Takes somebody off the wire and returns a way back. */
  remove(code) {
    const at = this.list.findIndex(p => p.code === code), gone = this.list[at];
    if (!gone) return () => {}; // another tab was quicker
    this.list = this.list.toSpliced(at, 1);
    this.write();
    return () => { this.list = this.list.filter(p => p.code !== code).toSpliced(at, 0, gone); this.write(); };
  }
}
