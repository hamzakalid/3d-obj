// What lies over the picture: choosing a person, how far the town is, the small things one needs while walking, and the windows of map, chat, photo and menu.
import './css/base.css';
import './css/first.css';
import './css/hud.css';
import './css/panels.css';
import {w} from '../agent/words.js';
import {Draft} from './draft.js';
import {First} from './first.js';
import {Hud} from './hud.js';
import {MapPaper} from './map-paint.js';
import {Chat} from './panels/chat.js';
import {mapPanel} from './panels/map.js';
import {invitePanel} from './panels/invite.js';
import {menuPanel} from './panels/menu.js';
import {photoBar, printPanel} from './panels/photo.js';
import {gesturePanel, whoPanel} from './panels/small.js';
import {closeButton, h} from './parts.js';
import {PadKeys} from './pad.js';
import {Settings, WEATHER} from './settings.js';
import {Touch} from './touch.js';
import {WHO} from './who.js';
import {guessLang, lang, setLang, t} from './words.js';

const root = document.documentElement, coarse = matchMedia('(pointer: coarse)');
const NEEDED = new Set(['play', 'people', 'world']); // without these there is no game
const LOST = {traffic: 'brokenTraffic', sound: 'brokenSound', party: 'brokenParty'};
const PANELS = {map: mapPanel, places: ui => mapPanel(ui, {list: true}), menu: menuPanel, gestures: gesturePanel, who: whoPanel, invite: invitePanel, print: printPanel, boss: ui => ui.city.boss.panel(ui)};

export class Ui {
  constructor(city) { Object.assign(this, {city, settings: city.settings ?? new Settings(), ready: false, frames: 0, first: null, panel: null, waiting: null, later: [], stops: [], away: new AbortController()}); }

  init() {
    const {city, settings} = this, {signal} = this.away, on = (name, fn) => this.stops.push(city.on(name, fn));
    this.say(settings.lang ?? guessLang());
    this.fingers = coarse.matches; root.dataset.hands = this.fingers ? 'touch' : 'keys';
    this.hourly(true); this.apply({calm: settings.calm});
    this.paper = new MapPaper(city.plan);
    this.alarm = h('div.alarms', {role: 'alert'}); this.veil = h('div.veil', {hidden: true, role: 'status'});
    this.pad = new PadKeys(this); this.chat = new Chat(this); this.touch = new Touch(this); this.hud = new Hud(this); this.over = h('div.over', this.hud.node, this.touch.node, this.chat.node, this.alarm, this.veil);
    this.chat.node.hidden = true;
    document.body.append(this.over);
    // Who one was the last time stands there again.
    const {code} = settings, i = WHO.findIndex(w => w.code === code), asked = city.asked?.who;
    this.draft = new Draft(city, this.paper); this.over.before(this.draft.node);
    this.begin({who: asked ? {text: asked, seed: 3} : i >= 0 ? {i} : code ? {code} : {i: Math.floor(Math.random() * WHO.length)}, brief: Boolean(code)});
    document.querySelector('.waiting')?.remove();

    on('loading', what => { this.step = what ?? 'life'; this.first?.progress(this.step); });
    on('awake', name => this.awake(name));
    on('broken', ({name}) => (NEEDED.has(name) && !city.parts.some(p => p.name === name && p.awake) ? this.blocked('noTown', 'noTownHelp', true) : this.tell(t(LOST[name] ?? 'brokenPart'))));
    on('dead', () => this.blocked('noGraphics', 'noGraphicsHelp')); on('lost', () => this.blocked('lost', 'lostHelp', true));
    on('dressing', () => this.first?.progress());
    on('key', name => (name === 'close' ? this.panel ? this.panel.node.close() : this.chat.close() : name === 'photo' ? this.photo() : PANELS[name] || name === 'chat' ? this.open(name) : null));
    on('state', ({state, before}) => this.state(state, before));
    on('shot', shot => this.open('print', shot));
    on('travel', going => { clearTimeout(this.veilFor); if (going) { this.veil.textContent = t('travelling'); this.veil.hidden = false; this.veil.classList.remove('going'); } else { this.veil.classList.add('going'); this.veilFor = setTimeout(() => { this.veil.hidden = true; }, 500); } });
    this.stops.push(settings.on('change', patch => this.apply(patch)));

    addEventListener('resize', () => { this.first?.arrange(); const {activeElement: field} = document; if (field?.matches('input, textarea')) requestAnimationFrame(() => field.scrollIntoView({block: 'nearest'})); }, {signal}); // the keyboard of a phone leaves little of the page
    // Fingers or keys: whatever was used last decides which hints and buttons there are.
    addEventListener('pointerdown', e => { this.hand = {pointer: e.pointerType, at: performance.now()}; this.with(e.pointerType === 'touch' ? 'touch' : 'keys'); }, {signal, capture: true});
    addEventListener('keydown', e => { this.hand = {pointer: null, at: performance.now()}; if (!e.target.closest?.('input, textarea')) this.with('keys'); }, {signal, capture: true});
    addEventListener('keyup', e => { if (e.key !== 'Tab' || document.activeElement !== city.canvas) return; city.canvas.classList.add('reached'); setTimeout(() => city.canvas.classList.remove('reached'), 1200); }, {signal});
    // Escape sets the mouse free without telling the page: that asks for the menu.
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) return; const {play} = city; if (play?.input.active && this.inside && !this.panel && play.state !== 'photo' && !document.hidden) this.open('menu'); }, {signal});
  }

  awake(name) {
    const {city} = this, {party} = city;
    if (name === 'play') { this.apply(this.settings.all); this.first?.arrange(); }
    if (name === 'people') this.first?.wear();
    if (name === 'boss' && city.boss.panel) { this.hud.build(); this.stops.push(city.boss.on('ring', text => { if (this.panel?.name !== 'boss') this.tell(`${w('rings')}: ${text}`, {words: w('answer'), job: () => this.open('boss')}); })); }
    if (name === 'world') this.apply({weather: this.settings.weather});
    if (name === 'party' && party) this.apply({deaf: this.settings.deaf});
    if (name === 'party' && party) this.stops.push(
      party.on('join', () => this.hud.people()), party.on('leave', () => this.hud.people()), // shown, or too far away to be shown
      party.on('came', one => { if (this.inside) this.chat.note(t('joined', one.name)); }), party.on('went', one => { if (this.inside) this.chat.note(t('left', one.name)); }),
      party.on('line', () => this.hud.people()), party.on('say', ({who, text}) => this.chat.add(who, text)));
  }

  // The language of the page

  say(id) { setLang(id); root.lang = lang(); root.dir = id === 'ar' ? 'rtl' : 'ltr'; this.city.canvas.setAttribute('aria-label', t('city')); }
  speak(id) {
    this.settings.set({lang: id}); this.say(id);
    this.first?.relang(); this.hud.build(); this.chat.build(); this.touch.sync(true);
    if (this.panel?.name === 'menu') this.open('menu', {page: 'settings'});
  }

  // Before the city

  begin(how) { this.first = new First(this, how); this.over.after(this.first.node); this.first.arrange(); this.first.reveal(); if (how.inside) this.first.focus(); }

  /** Into the city, from the first screen or back from changing. */
  async enter({name, inside, click}) {
    const {city, first} = this, {play} = city, back = this.from;
    this.first = this.from = null; first.leave(); this.draft?.leave(); this.draft = null;
    play.name = name; play.go('walk'); this.inside = true;
    this.hud.show(true); this.chat.node.hidden = false; this.touch.show(this.fingers);
    play.input.set(true); if (click && !this.fingers) play.input.lock();
    city.canvas.focus({preventScroll: true});
    if (inside && back) await play.travel([back.x, back.z], back.heading);
    if (!inside) this.hud.arrive(city.plan.places.find(p => p.id === 'fountain'));
    this.later.splice(0).forEach(text => this.tell(text));
    city.tell('entered', name);
  }
  /** Somebody else, please: back to choosing, in the middle of the game. */
  change() {
    const {city: {play}} = this;
    if (play.state !== 'walk') play.go('walk');
    this.from = {x: play.at.x, z: play.at.z, heading: play.heading}; this.inside = false;
    play.go('choose'); play.input.set(false);
    this.hud.show(false); this.chat.node.hidden = true; this.touch.show(false);
    const {code} = this.settings, i = WHO.findIndex(w => w.code === code);
    this.begin({who: i >= 0 ? {i} : code ? {code} : null, inside: true});
  }

  /** The Back button of a phone, asked by the app: closes what is open and says whether there was anything. */
  back() {
    if (this.panel) this.panel.node.close(); else if (this.chat.open) this.chat.close(); else if (this.inside && this.city.play.state === 'photo') this.photo(); else return false;
    return true;
  }

  // Windows

  open(name, detail) {
    const {city: {play}} = this; if (!this.inside) return;
    play.input.set(false); this.tap(); if (name === 'gestures' || name === 'map') this.hud.used(name === 'map' ? 'map' : 'gesture');
    if (name === 'chat') { this.panel?.node.close(); this.chat.start(); return; }
    this.chat.close();
    if (name === 'boss' && !this.city.boss?.panel) return;
    const panel = PANELS[name](this, detail), before = this.panel; panel.name = name; this.panel = panel;
    panel.node.addEventListener('close', () => { panel.gone?.(); panel.node.remove(); if (this.panel === panel) { this.panel = null; this.closed(); } });
    document.body.append(panel.node); panel.node.showModal(); before?.node.close();
    panel.ready?.();
  }
  /** Back to walking. The mouse can only be caught again out of a click. */
  closed() {
    const {city: {play, canvas}, hand} = this; if (!this.inside || this.panel || this.chat.open) return;
    play.input.set(true); this.tap();
    if (hand?.pointer === 'mouse' && performance.now() - hand.at < 400 && play.state !== 'photo') play.input.lock();
    if (!document.activeElement || document.activeElement === document.body || !document.activeElement.checkVisibility?.()) canvas.focus({preventScroll: true});
  }
  tap() { this.city.sound?.tap?.(); }

  photo() { const {play} = this.city; if (!this.inside) return; if (play.state === 'photo') play.photo?.close(); else play.photo?.open(); }
  state(state, before) {
    const {play} = this.city, {input} = play;
    if (state === 'photo') { this.wasFree = input.free; input.free = true; input.unlock(); this.bar = photoBar(this); this.over.append(this.bar.node); this.hud.bare(true); this.chat.node.hidden = true; this.touch.show(false); }
    if (before === 'photo') { input.free = this.wasFree; this.bar?.node.remove(); this.bar = null; this.hud.bare(false); this.chat.node.hidden = !this.inside; this.touch.show(this.fingers && this.inside); }
  }

  // Others

  /** Everybody else: [{id, name, x, z}]. */
  others() {
    const {party, people} = this.city;
    return [...party?.others.values() ?? []].map(({id, name, state}) => { const p = people?.seen.get(id)?.like?.person; return p ? {id, name, x: p.x, z: p.z} : {id, name, x: state.p[0], z: state.p[2]}; });
  }
  goTo(id) {
    const one = this.others().find(o => o.id === id); if (!one) return null;
    return this.city.play.travel([one.x + 1.3, one.z + 1.1], Math.atan2(-1.3, -1.1));
  }
  /** job: a function that goes somewhere and says when it is there. */
  async travel(job) { try { await job(); } catch (error) { console.error('city: on the way', error); } }

  // When something is wrong

  /** With `call`, {words, job}: it is not wrong, somebody rings, and one can answer. */
  tell(text, call = null) {
    if (!this.inside) { if (!call) this.later.push(text); return; } // nobody needs to know while choosing
    const {alarm} = this, note = h(call ? 'div.alarm.rings' : 'div.alarm', h('span', {dir: 'auto'}, text), call && h('button.button', {type: 'button', onclick: () => { note.remove(); call.job(); }}, call.words), closeButton(() => note.remove()));
    if (alarm.childElementCount > 2) alarm.firstChild.remove();
    alarm.append(note);
    setTimeout(() => note.remove(), 14000);
  }
  /** When there is no way on. */
  blocked(title, text, again = false) {
    if (document.querySelector('.blocked')) return; // the first trouble tells most
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    for (const node of document.body.children) node.inert = true;
    const button = again && h('button.button.enamel', {type: 'button', onclick: () => location.reload()}, t('reload'));
    document.body.append(h('div.blocked', {role: 'alert'}, h('h1', t(title)), h('p', t(text)), button));
    button?.focus?.();
  }

  // What was set

  apply(patch) {
    const {city, settings} = this, {input} = city.play ?? {};
    if ('calm' in patch) root.toggleAttribute('data-calm', settings.calm);
    if ('look' in patch && input) input.sensitivity = settings.look;
    if ('invert' in patch && input) input.invert = settings.invert;
    if ('hour' in patch && (city.asked?.hour ?? null) === null) city.clock.fixed = settings.hour;
    if ('deaf' in patch && city.party) city.party.deaf = settings.deaf;
    if ('weather' in patch) city.world?.weather?.(WEATHER[settings.weather]);
    if ('level' in patch && city.level && !city.asked?.level) { if (settings.level === 'auto') city.chosen = false; else if (city.level.id !== settings.level || !city.chosen) city.setLevel(settings.level, true); }
  }
  with(hands) {
    if (root.dataset.hands === hands) return;
    root.dataset.hands = hands; this.fingers = hands === 'touch';
    this.hud.hint(); if (this.inside && this.city.play?.state !== 'photo') this.touch.show(this.fingers);
  }
  /** Paper by day, dark paper by night. */
  hourly(now = false) {
    if (!now && performance.now() < (this.nextHour ?? 0)) return;
    this.nextHour = performance.now() + 1000;
    const {hour} = this.city.clock, night = hour < 6 || hour > 19.3; if (night === this.night) return;
    this.night = night; root.dataset.hour = night ? 'night' : 'day'; this.draft?.draw();
  }

  update(dt) {
    this.hourly();
    if (!this.ready && this.city.world?.ready && ++this.frames > 2) { this.ready = true; this.first?.progress(); if (this.waiting) this.waiting.enter(); }
    if (this.draft && this.ready && this.city.people?.me?.spec) { this.draft.leave(); this.draft = null; } // somebody stands there now
    this.pad.update(dt); this.touch.update(); this.hud.update(dt); this.panel?.update?.(dt); this.bar?.update();
  }

  dispose() { this.stops.forEach(f => f()); this.away.abort(); this.hud.dispose(); this.panel?.node.remove(); this.over.remove(); this.first?.leave(); this.draft?.node.remove(); }
}
