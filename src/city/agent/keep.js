// Where the boss is kept between visits, and the wire between him and an admin's page in another window of the same browser.
import {Events} from '../core/events.js';
import {recall, retain} from '../../app/storage.js';
import {checkLedger} from './ledger.js';

const KEY = 'anytown-boss', LATER = 'anytown-boss-orders', LIVE = 6000;
const parsed = text => { try { return JSON.parse(text); } catch { return null; } };
export const load = () => { const text = recall(KEY); return text ? parsed(text) : null; };
export const save = data => retain(KEY, JSON.stringify(data));
/** Orders that were given while he was not there: taken once. */
export function missed() { const list = parsed(recall(LATER) ?? '[]'); retain(LATER, '[]'); return Array.isArray(list) ? list.slice(-20) : []; }
export const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 23);
const channel = () => { try { return new BroadcastChannel(KEY); } catch { return null; } };

/** The end of the wire in the game. boss: {now, data, order(o)}. */
export class Host {
  constructor(boss) {
    Object.assign(this, {boss, line: channel(), heard: -Infinity, fresh: true, wait: 0}); if (!this.line) return;
    this.line.onmessage = ({data}) => { if (data?.to !== 'boss') return; this.heard = performance.now(); if (data.hello) this.fresh = true; if (data.order && typeof data.order === 'object') boss.order(data.order); };
  }
  update(dt) {
    if (!this.line || (this.wait -= dt) > 0 || performance.now() - this.heard > LIVE * 2) return; this.wait = this.fresh ? .3 : .6;
    this.line.postMessage({to: 'desk', now: this.boss.now, ...(this.fresh && {data: this.boss.data})}); this.fresh = false;
  }
  close() { this.line?.postMessage({to: 'desk', gone: true}); this.line?.close(); }
}

/** The boss as seen from a page without the city: the same {now, data, order(o), on('change')} as the real one. */
export class Desk extends Events {
  constructor() {
    super(); this.data = checkLedger(load()); this.now = null; this.seen = -Infinity; this.line = channel(); if (this.line) this.line.onmessage = ({data}) => this.hear(data);
    const hello = () => this.line?.postMessage({to: 'boss', hello: !this.alive}); hello();
    this.beat = setInterval(() => { hello(); if (this.was !== this.alive) { this.was = this.alive; this.tell('change'); } }, 2000);
  }
  get alive() { return performance.now() - this.seen < LIVE; }
  hear(data) {
    if (data?.to !== 'desk') return; if (data.gone) { this.seen = -Infinity; this.tell('change'); return; }
    this.seen = performance.now(); if (data.now) this.now = data.now; if (data.data) this.data = checkLedger(data.data); this.was = true; this.tell('change');
  }
  order(o) {
    o = {id: newId(), ...o}; if (this.alive) { this.line.postMessage({to: 'boss', order: o}); return true; }
    if (o.kind === 'wake') return false; // it may carry a password, which is not written down
    const list = parsed(recall(LATER) ?? '[]'); retain(LATER, JSON.stringify([...(Array.isArray(list) ? list : []), o].slice(-20))); return false;
  }
  close() { clearInterval(this.beat); this.line?.close(); }
}
