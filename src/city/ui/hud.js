// What stays on the screen in the city: next to nothing. What one can do here, the small map, who is around, and for a while the keys.
import {w} from '../agent/words.js';
import {Aims} from './aims.js';
import {Labels} from './labels.js';
import {Mini} from './mini.js';
import {streetAt} from './map-view.js';
import {h, icon, iconButton, plate} from './parts.js';
import {said, spanText, t} from './words.js';

const HINTS = [
  [['walk', ['W', 'A', 'S', 'D'], 'toWalk'], ['look', ['mouse'], 'toLook'], ['run', ['shift'], 'toRun'], ['jump', ['space'], 'jump']],
  [['hit', ['J', 'L'], 'toHit'], ['arm', ['X'], 'toArm']],
  [['map', ['M'], 'toMap'], ['wave', ['1'], 'toWave'], ['gesture', ['Q'], 'gestures'], ['talk', ['Enter'], 'toTalk']]
];
const STAY = 45; // seconds after which hints that nobody follows go away by themselves

export class Hud {
  constructor(ui) {
    const {city} = ui;
    Object.assign(this, {ui, city, mini: new Mini(city, ui.paper), labels: new Labels(city), aims: new Aims(city, ui.settings, () => this.task()), wait: 0, streetFor: 0, hinted: 0});
    this.build();
    this.stops = [
      city.on('offer', () => this.offer()), city.on('state', () => { this.offer(); this.hands(); this.task(); }), city.on('task', () => this.task()), city.on('took', () => this.used('act')),
      city.on('gesture', () => this.used('wave')), city.on('said', () => this.used('talk')), city.on('found', place => this.arrive(place, performance.now() - this.started > 9000)) // the first one is where everybody begins
    ];
  }

  build() {
    const {ui, city} = this, old = this.node;
    this.mini.canvas.setAttribute('aria-hidden', 'true');
    this.round = h('button.round', {type: 'button', 'aria-label': t('map'), title: `${t('map')} (M)`, onclick: () => ui.open('map')}, this.mini.canvas);
    this.where = h('p.where'); this.count = h('span'); this.who = h('button.chip', {type: 'button', 'aria-label': t('whoHere'), onclick: () => ui.open('who')}, icon('people'), this.count);
    this.tools = h('div.tools', iconButton(t('menu'), 'menu', () => ui.open('menu'), {title: `${t('menu')} (Esc)`}), iconButton(t('chat'), 'chat', () => ui.open('chat')), ...(city.boss?.panel ? [iconButton(w('open'), 'crown', () => ui.open('boss'), {title: `${w('open')} (B)`, 'data-boss': ''})] : []), iconButton(t('gestures'), 'wave', () => ui.open('gestures')), iconButton(t('photo'), 'photo', () => ui.photo()));
    this.verb = h('span'); this.object = h('span.object'); this.offerButton = h('button.offer', {type: 'button', hidden: true, onclick: () => city.play?.input.press('act')}, h('kbd', {'aria-hidden': 'true'}, 'E'), icon('act'), h('span', this.verb, ' ', this.object));
    this.offerSaid = h('p.sr', {role: 'status'});
    this.taskBox = h('div.task', {hidden: true, role: 'status'});
    this.sign = h('div.sign', {role: 'status'});
    this.speedNumber = h('b'); this.speed = h('p.speed', {hidden: true, 'aria-label': t('speed')}, this.speedNumber, h('span', t('kmh')));
    this.hints = h('ul.hints', {hidden: true});
    this.node = h('div.hud', {hidden: old?.hidden ?? true}, this.labels.node, this.tools, h('div.corner', this.round, this.who, this.where), this.taskBox, this.sign, this.hints, this.speed, this.offerButton, this.offerSaid);
    old?.replaceWith(this.node);
    this.people(); this.offer(); this.task(); this.hint(); this.hands(); this.last = null;
  }

  show(on) { this.node.hidden = !on; this.labels.hidden = !on; if (on) this.started ??= performance.now(); }
  /** Everything but the names goes away, for a photo. */
  bare(on) { this.node.classList.toggle('bare', on); this.labels.hidden = on; }

  /** What one can do where one stands, or how one gets up again. */
  offer() {
    const {play} = this.city, o = play?.offer, out = !o && play?.mode?.out, now = o ?? out ?? null, on = Boolean(now) && play.state !== 'choose' && play.state !== 'photo';
    this.offerButton.hidden = !on;
    if (!on) { this.offerSaid.textContent = ''; return; }
    const verb = said(now.verb) || t('act'), name = said(now.name);
    this.verb.textContent = verb; this.object.textContent = name && name !== verb ? name : '';
    this.offerButton.classList.toggle('quiet', Boolean(out));
    if (o) this.offerSaid.textContent = `${verb} ${name}`;
  }

  /** What belongs to walking, sitting or driving. */
  hands() { this.node.dataset.state = this.city.play?.state ?? ''; this.ui.touch?.sync(); this.speed.hidden = !['drive', 'ride'].includes(this.city.play?.state) || !this.city.play?.mode?.car; }

  people() {
    const n = this.city.party?.players.length ?? 0;
    this.count.textContent = n ? t('others', n) : t('alone');
    this.who.classList.toggle('none', !n);
  }

  /** The blue sign of a place, when one comes there. */
  arrive(place, fresh = false) {
    clearTimeout(this.signFor);
    this.sign.replaceChildren(...[fresh && h('p', t('youFound')), plate({en: place.name, ar: place.arabic})].filter(Boolean));
    this.sign.classList.add('on');
    this.signFor = setTimeout(() => this.sign.classList.remove('on'), 4200);
  }

  /** What the ring on the maps stands for: the next place of a task, or of a suggestion. */
  get goal() { const {task} = this.city.play ?? {}; return task ? task.over ? null : task.at ?? null : this.aims.shown?.at ?? null; }

  task() {
    const task = this.city.play?.task ?? null, aim = task ? null : this.aims.shown; this.taskBox.hidden = !task && !aim; this.taskBox.classList.toggle('aim', Boolean(aim)); if (this.taskBox.hidden) return;
    this.left = h('span.left', {'aria-live': 'off'}); // it changes all the time
    if (aim) { this.taskBox.replaceChildren(h('div', h('b', t(aim.done ? 'won' : aim.title)), h('p', t(aim.done ? aim.title : aim.text))), this.left, ...(aim.done ? [] : [iconButton(t('stopAims'), 'close', () => this.aims.stop())])); return; }
    const {title, step, done, of, over} = task;
    this.taskBox.replaceChildren(...[h('div', h('b', {dir: 'auto'}, over ? (over.won ? t(over.record ? 'record' : 'won') : t('notWon')) : said(title)), h('p', {dir: 'auto'}, over ? [said(step), over.time !== undefined && over.won ? ` ${spanText(over.time)}` : ''] : said(step))),
      of > 1 && !over && h('span.sum', `${done}/${of}`), this.left, !over && iconButton(t('stop'), 'close', () => this.city.play.tasks?.quit())].filter(Boolean));
  }

  /** The keys that somebody new needs. Each goes when it was used, and never comes back. */
  hint() {
    const {settings} = this.ui, touch = this.ui.fingers, group = HINTS[this.hinted];
    if (touch) { this.hints.replaceChildren(...(settings.hints.includes('touch') ? [] : [h('li', {'data-hint': 'touch'}, h('span', t('touchWalk')))])); this.hints.hidden = !this.hints.childElementCount; return; }
    const left = (group ?? []).filter(([id]) => !settings.hints.includes(id));
    if (group && !left.length) { this.hinted++; this.hintFrom = performance.now(); this.hint(); return; }
    const words = k => (['mouse', 'shift', 'space'].includes(k) ? t(k) : k);
    this.hints.replaceChildren(...left.map(([id, keys, does]) => h('li', {'data-hint': id}, h('span.keys', keys.map(k => h('kbd', words(k)))), h('span', t(does)))));
    this.hints.hidden = !left.length;
  }
  used(id) {
    const {settings} = this.ui; if (settings.hints.includes(id)) return;
    settings.set({hints: [...settings.hints, id]});
    const li = this.hints.querySelector(`[data-hint='${id}']`); if (!li) return;
    li.classList.add('used');
    setTimeout(() => this.hint(), 500);
  }
  watch(keys, play) {
    const {hints} = this.ui.settings;
    this.hintFrom ??= performance.now();
    if (this.ui.fingers) { if (play.input.stick && !hints.includes('touch')) { this.stuck = (this.stuck ?? 0) + 1; if (this.stuck > 20) this.used('touch'); } return; }
    if (this.hints.hidden) return;
    if (keys && (Math.abs(keys.x) > .3 || Math.abs(keys.y) > .3)) this.used('walk');
    if (keys && Math.hypot(...keys.look) > .004) { this.turned = (this.turned ?? 0) + Math.hypot(...keys.look); if (this.turned > .6) this.used('look'); }
    if (keys?.run && play.walker.pace > 2) this.used('run');
    if (!play.walker.standing && play.state === 'walk') this.used('jump');
    if (play.fight?.bout.now) this.used('hit'); if (play.fight?.armed) this.used('arm');
    if (performance.now() - this.hintFrom > STAY * 1000) { this.hintFrom = performance.now(); for (const [id] of HINTS[this.hinted] ?? []) this.used(id); }
  }

  update(dt) {
    const {city, ui, node} = this, {play} = city; if (node.hidden || !play) return;
    this.labels.update(innerWidth, innerHeight);
    this.watch(play.keys, play);
    this.aims.update(dt, !play.task && !ui.panel && play.state === 'walk');
    const out = play.mode?.out?.verb; if (out !== this.outWas) { this.outWas = out; this.offer(); } // nobody tells when one has sat down for good
    if (!this.speed.hidden) { const v = Math.round(Math.abs(play.mode?.car?.speed ?? 0) * 3.6); if (v !== this.fast) { this.fast = v; this.speedNumber.textContent = v; } }
    if ((this.wait -= dt) > 0) return;
    this.wait = 1 / 14;
    const {at} = play, marks = [], {mark} = ui.settings, {task} = play;
    for (const m of city.traffic?.moving ?? []) if (Math.abs(m.x - at.x) < 170 && Math.abs(m.z - at.z) < 170) marks.push({x: m.x, z: m.z, turn: Math.atan2(m.dx, m.dz), kind: 'car'});
    for (const one of ui.others()) marks.push({x: one.x, z: one.z, kind: 'other'});
    const {goal} = this; if (goal) marks.push({x: goal[0], z: goal[1], kind: 'task'});
    if (mark) { if (Math.hypot(mark[0] - at.x, mark[1] - at.z) < 5) ui.settings.set({mark: null}); else marks.push({x: mark[0], z: mark[1], kind: 'mark'}); }
    if (!node.classList.contains('bare')) this.mini.draw(marks, ui.night);
    if (this.left) { const timed = task && !task.over && Number.isFinite(task.left), text = timed ? spanText(task.left) : goal ? t('away', Math.round(Math.hypot(goal[0] - at.x, goal[1] - at.z) / 5) * 5) : ''; if (this.left.textContent !== text) { this.left.textContent = text; this.left.classList.toggle('way', !timed); } }
    this.place(at);
  }

  /** The street or place one is in, said for a moment when it changes. */
  place(at) {
    if ((this.streetFor = (this.streetFor + 1) % 7)) return;
    const {places, streets} = this.city.plan, name = places.find(p => Math.hypot(p.at[0] - at.x, p.at[1] - at.z) < 26) ?? streetAt(streets, at.x, at.z);
    if (!name || name.name === this.last) return;
    this.last = name.name;
    this.where.textContent = said(name);
    this.where.classList.remove('on'); void this.where.offsetWidth; this.where.classList.add('on');
  }

  dispose() { this.stops.forEach(f => f()); this.aims.dispose(); this.labels.dispose(); this.node.remove(); }
}
