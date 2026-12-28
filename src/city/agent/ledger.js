// What the boss has, what he remembers and what he did. Everything here was really seen to happen in the game or was really said: his own claims do not count.
// Plain numbers and words, so that it can be kept, sent and tested without a city.
import {Events} from '../core/events.js';
import {plainText} from '../net/wire.js';

export const VERSION = 1;
const KEEP = {crimes: 160, thoughts: 60, deeds: 90, calls: 60, deals: 24, memory: 40}, LONG = {thought: 420, memory: 180, call: 600, deal: 180};
/** What can be counted for a deal, and what somebody can be paid with. */
export const TASKS = ['kill', 'rob', 'car', 'steal', 'money'], REWARDS = ['money', 'gun', 'ammo', 'car', 'wife', 'other'];
const CRIMES = ['kill', 'rob', 'car', 'shop'], FULL = 12;

const whole = (v, low, high, other = low) => (Number.isFinite(v) ? Math.round(Math.min(high, Math.max(low, v))) : other);
const both = (v, most = 90) => { if (typeof v === 'string') v = {en: v, ar: v}; const en = plainText(v?.en, most), ar = plainText(v?.ar, most); return en || ar ? {en: en || ar, ar: ar || en} : null; };
const list = (v, most, check) => (Array.isArray(v) ? v : []).slice(-most).map(o => (o && typeof o === 'object' ? check(o) : null)).filter(Boolean);
const key = v => plainText(typeof v === 'number' ? String(v) : v, 24);

function checkDeal(o) {
  const {task = {}, reward = {}} = o, text = plainText(o.text, LONG.deal); if (!TASKS.includes(task?.kind) || !REWARDS.includes(reward?.kind)) return null;
  return {id: key(o.id), t: whole(o.t, 0, 1e14), task: {kind: task.kind, n: whole(task.n, 1, 100000, 1)}, from: whole(o.from, 0, 1e9), reward: {kind: reward.kind, n: whole(reward.n, 1, 100000, 1), text: plainText(reward.text, 60)}, text, state: ['open', 'done', 'off'].includes(o.state) ? o.state : 'open', ...(o.end && {end: whole(o.end, 0, 1e14)})};
}
/** What was kept may be old, damaged or written by somebody else: only what makes sense gets through. */
export function checkLedger(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}, has = r.has ?? {}, sum = r.sum ?? {};
  return {
    v: VERSION, born: whole(r.born, 0, 1e14, 0), next: whole(r.next, 1, 1e12, 1),
    has: {money: whole(has.money, 0, 1e9), guns: whole(has.guns, 0, 99), ammo: whole(has.ammo, 0, 9999), wife: Boolean(has.wife), cars: list(has.cars?.map?.(id => ({id})), 12, o => key(o.id) || null)},
    sum: Object.fromEntries(['kill', 'rob', 'car', 'shop', 'money'].map(k => [k, whole(sum[k], 0, 1e9)])),
    crimes: list(r.crimes, KEEP.crimes, o => (CRIMES.includes(o.k) ? {id: key(o.id), t: whole(o.t, 0, 1e14), k: o.k, who: both(o.who), what: both(o.what), how: key(o.how) || 'fists', worth: whole(o.worth, 0, 1e6), at: both(o.at), x: whole(o.x, -900, 900, 0), z: whole(o.z, -900, 900, 0)} : null)),
    thoughts: list(r.thoughts, KEEP.thoughts, o => { const x = plainText(o.x, LONG.thought); return x ? {id: key(o.id), t: whole(o.t, 0, 1e14), x, by: o.by === 'mind' ? 'mind' : 'instinct'} : null; }),
    deeds: list(r.deeds, KEEP.deeds, o => { const x = both(o.x, 160); return x ? {id: key(o.id), t: whole(o.t, 0, 1e14), x, ok: o.ok !== false} : null; }),
    calls: list(r.calls, KEEP.calls, o => { const x = plainText(o.x, LONG.call); return x ? {id: key(o.id), t: whole(o.t, 0, 1e14), from: o.from === 'admin' ? 'admin' : 'boss', x} : null; }),
    deals: list(r.deals, KEEP.deals, checkDeal),
    memory: list(r.memory, KEEP.memory, o => { const x = plainText(o.x, LONG.memory); return x ? {id: key(o.id), t: whole(o.t, 0, 1e14), x} : null; }),
    heard: list(r.heard?.map?.(id => ({id})), 60, o => key(o.id) || null) // orders of the admin that were followed already
  };
}

/** Tells 'change' with what changed: 'crime', 'thought', 'deed', 'call', 'deal', 'memory', 'has'. */
export class Ledger extends Events {
  constructor(raw = null, {now = () => Date.now()} = {}) { super(); this.now = now; this.data = checkLedger(raw); this.data.born ||= now(); }
  get has() { return this.data.has; }
  get sum() { return this.data.sum; }
  get thefts() { const {rob, car, shop} = this.sum; return rob + car + shop; }

  add(where, entry, most = KEEP[where]) {
    const list = this.data[where], own = {id: `${this.data.next++}`, t: this.now(), ...entry};
    list.push(own); if (list.length > most) list.splice(0, list.length - most);
    return own;
  }

  /** k: 'kill' | 'rob' | 'car' | 'shop'; who: {en, ar} of the victim; what: what was taken; worth: coins; how: 'fists' | 'gun' | 'car'. */
  crime({k, who = null, what = null, worth = 0, how = 'fists', at = null, x = 0, z = 0}) {
    const {sum, has} = this.data; sum[k]++;
    if (worth && k !== 'car') { has.money += Math.round(worth); sum.money += Math.round(worth); }
    const own = this.add('crimes', {k, who, what, worth: Math.round(worth), how, at, x: Math.round(x), z: Math.round(z)});
    this.tell('change', 'crime');
    return own;
  }
  thought(x, by = 'instinct') { x = plainText(x, LONG.thought); if (x && x !== this.data.thoughts.at(-1)?.x) { this.add('thoughts', {x, by}); this.tell('change', 'thought'); } }
  deed(x, ok = true) { const own = both(x, 160); if (own) { this.add('deeds', {x: own, ok}); this.tell('change', 'deed'); } }
  call(from, x) { x = plainText(x, LONG.call); if (!x) return null; const own = this.add('calls', {from, x}); this.tell('change', 'call'); return own; }

  /** He keeps what matters; the oldest goes when his head is full, and nothing is kept twice. */
  remember(x) {
    x = plainText(x, LONG.memory); const {memory} = this.data; if (!x || memory.some(m => m.x.toLowerCase() === x.toLowerCase())) return;
    this.add('memory', {x}); this.tell('change', 'memory');
  }
  forget(id) { const {memory} = this.data, i = memory.findIndex(m => m.id === String(id)); if (i < 0) return false; memory.splice(i, 1); this.tell('change', 'memory'); return true; }

  // ---- deals

  count(kind) { return kind === 'steal' ? this.thefts : this.sum[kind] ?? 0; }
  /** Of a deal: how much of it is done, up to all of it. */
  progress({task, from, state}) { return state === 'done' ? task.n : Math.max(0, Math.min(task.n, this.count(task.kind) - from)); }
  deal({task, reward, text}) {
    const {deals} = this.data, own = checkDeal({id: `${this.data.next}`, t: this.now(), task, reward, text, from: this.count(task?.kind)}); if (!own) return null;
    if (deals.filter(d => d.state === 'open').length >= FULL || deals.some(d => d.state === 'open' && d.task.kind === own.task.kind && d.task.n === own.task.n && d.reward.kind === own.reward.kind && d.reward.n === own.reward.n)) return null; // that one we have
    this.data.next++; deals.push(own); if (deals.length > KEEP.deals) deals.splice(deals.findIndex(d => d.state !== 'open'), 1);
    this.tell('change', 'deal');
    return own;
  }
  drop(id) { const d = this.data.deals.find(d => d.id === String(id) && d.state === 'open'); if (!d) return false; Object.assign(d, {state: 'off', end: this.now()}); this.tell('change', 'deal'); return true; }
  /** The deals that have just been fulfilled; each is paid once. */
  settle() {
    const done = this.data.deals.filter(d => d.state === 'open' && this.progress(d) >= d.task.n);
    for (const d of done) { Object.assign(d, {state: 'done', end: this.now()}); this.give(d.reward.kind, d.reward.n); }
    if (done.length) this.tell('change', 'deal');
    return done;
  }
  /** From the admin, or for a deal. */
  give(kind, n = 1) {
    const {has} = this.data;
    if (kind === 'money') has.money += whole(n, 1, 100000, 1); else if (kind === 'gun') { has.guns += whole(n, 1, 20, 1); has.ammo += 24 * whole(n, 1, 20, 1); } else if (kind === 'ammo') has.ammo += whole(n, 1, 500, 24); else if (kind === 'wife') has.wife = true; else return;
    has.guns = Math.min(99, has.guns); has.ammo = Math.min(9999, has.ammo);
    this.tell('change', 'has');
  }
  /** A car that is his by right. */
  own(id) { const {has} = this.data; if (!has.cars.includes(id)) has.cars.push(id); if (has.cars.length > 12) has.cars.shift(); this.tell('change', 'has'); }
  shot() { const {has} = this.data; if (!has.guns || !has.ammo) return false; has.ammo--; this.tell('change', 'has'); return true; }
  spend(n) { const {has} = this.data; if (n > has.money) return false; has.money -= n; this.tell('change', 'has'); return true; }

  /** Whether an order of the admin is new. */
  hears(id) { const {heard} = this.data; id = key(id); if (!id || heard.includes(id)) return false; heard.push(id); if (heard.length > 60) heard.shift(); return true; }
  /** A new life: only what the admin ordered already is known. */
  reset() { const {heard} = this.data; this.data = {...checkLedger(null), born: this.now(), heard}; for (const what of ['has', 'crime', 'thought', 'deed', 'call', 'deal', 'memory']) this.tell('change', what); }
}
