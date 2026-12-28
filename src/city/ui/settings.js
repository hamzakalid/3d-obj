// What this computer remembers of a player: who they are and how they like the game. Storage may be full, forbidden or hold nonsense; the game goes on.
import {findCode} from '../../app/character.js';
import {recall, retain} from '../../app/storage.js';
import {Events} from '../core/events.js';
import {NAME, plainText} from '../net/wire.js';
import {LANGS} from './words.js';

const KEY = 'anytown';
export const QUALITIES = ['auto', 'low', 'middle', 'high'], WEATHER = {fair: 0, drizzle: .35, rain: .85}; // how much it rains
const START = {lang: null, name: '', code: null, level: 'auto', hour: null, weather: 'fair', look: 1, invert: false, calm: false, deaf: false, hints: [], mark: null};
const between = (v, low, high, other) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : other);

/** Only what is known and in range gets through. */
export function checkSettings(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}, mark = Array.isArray(r.mark) && r.mark.length === 2 ? r.mark.map(v => between(v, -900, 900, null)) : null;
  return {
    lang: typeof r.lang === 'string' && Object.hasOwn(LANGS, r.lang) ? r.lang : START.lang,
    name: plainText(r.name, NAME),
    code: typeof r.code === 'string' && r.code.length <= 8000 && findCode(r.code) ? r.code : null,
    level: QUALITIES.includes(r.level) ? r.level : START.level,
    hour: between(r.hour, 0, 23.75, null),
    weather: typeof r.weather === 'string' && Object.hasOwn(WEATHER, r.weather) ? r.weather : START.weather,
    look: between(r.look, .3, 2.5, START.look),
    invert: r.invert === true, calm: r.calm === true, deaf: r.deaf === true,
    hints: (Array.isArray(r.hints) ? r.hints : []).filter(h => typeof h === 'string' && /^[a-z]{1,12}$/.test(h)).slice(0, 40),
    mark: mark && !mark.includes(null) ? mark : null
  };
}

/** Tells 'change' with what was changed. */
export class Settings extends Events {
  constructor({read = () => recall(KEY), keep = text => retain(KEY, text)} = {}) {
    super();
    this.keep = keep;
    let raw = null;
    try { raw = JSON.parse(read() ?? 'null'); } catch { /* something else wrote it */ }
    Object.assign(this, checkSettings(raw));
  }
  get all() { return Object.fromEntries(Object.keys(START).map(k => [k, this[k]])); }
  set(patch) {
    Object.assign(this, checkSettings({...this.all, ...patch}));
    this.keep(JSON.stringify(this.all));
    this.tell('change', patch);
  }
}
