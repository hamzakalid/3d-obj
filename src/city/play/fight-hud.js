// What a fight puts on the screen, and only while it matters: how much one can still take, the cross and the rounds of the pistol, a few words, the grey when one goes down, and buttons for thumbs.
import {h} from '../../app/dom.js';
import {lang} from '../ui/words.js';
import {ROUNDS} from './fight.js';
import './fight.css';

const WORDS = {out: ['You were knocked out', 'لقد أُغمي عليك'], holy: ['Not here, beside the mosque', 'ليس هنا، بجانب المسجد'], health: ['Health', 'الصحة'], hit: ['Punch', 'لكمة'], kick: ['Kick', 'ركلة'], shoot: ['Shoot', 'أطلق النار'], pistol: ['Pistol', 'مسدس'], loading: ['Reloading', 'إعادة التلقيم'], empty: ['No rounds left', 'نفدت الذخيرة']};
const w = key => WORDS[key][lang() === 'ar' ? 1 : 0];
const SHAPES = {hit: 'M6 11V8.2a1.7 1.7 0 0 1 3.4 0V11M9.4 10V7.4a1.7 1.7 0 0 1 3.4 0V10M12.8 10V7.8a1.7 1.7 0 0 1 3.4 0V11M16.2 11V9.2a1.5 1.5 0 0 1 3 0V13c0 4-2.4 6.5-6.4 6.5S5 17 5 13.4c0-1.7 1-2.6 2.5-2.6h4c1.4 0 1.4 2.4 0 2.4H9.6', kick: 'M8.5 4h5.5v7.2l5 2.3c1.4.6 2 1.6 2 3V18H8.5zM8.5 14.8h3.5M2.5 7h3M1.8 11h3.7M2.5 15h3', pistol: 'M3.5 7.5h16v3.6h-7.2l-1.4 2.4H9.2L8 18.5H4.6l1.4-7.4H3.5z'};
const shape = name => { const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', SHAPES[name]); svg.append(path); return svg; };

export class FightHud {
  constructor(fight) {
    this.fight = fight; this.fill = h('i'); this.bar = h('div.fight-bar', {role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100}, this.fill);
    this.cross = h('div.fight-cross', {'aria-hidden': 'true'}, h('i'), h('i'), h('i'), h('i')); this.rounds = h('p.fight-rounds'); this.word = h('p.fight-word', {role: 'status'}); this.grey = h('div.fight-out'); this.flash = h('div.fight-flash', {'aria-hidden': 'true'});
    const button = (name, act) => { const node = h('button.fight-button', {type: 'button', onpointerdown: e => { e.preventDefault(); node.classList.add('down'); this.fight.press(act); }, onpointerup: () => node.classList.remove('down'), onpointercancel: () => node.classList.remove('down'), onclick: e => { if (e.detail === 0) this.fight.press(act); }, oncontextmenu: e => e.preventDefault()}, shape(name)); return node; };
    this.hit = button('hit', 'hit'); this.kick = button('kick', 'kick'); this.gun = button('pistol', 'pistol'); this.thumbs = h('div.fight-thumbs', this.hit, this.kick, this.gun);
    this.node = h('div.fight', this.grey, this.flash, this.cross, this.bar, this.rounds, this.word, this.thumbs); document.body.append(this.node); this.wait = 0; this.sync();
  }
  sync() { for (const [n, key] of [[this.hit, this.fight.armed ? 'shoot' : 'hit'], [this.kick, 'kick'], [this.gun, 'pistol']]) n.setAttribute('aria-label', w(key)); this.bar.setAttribute('aria-label', w('health')); this.gun.classList.toggle('held', Boolean(this.fight.armed)); }
  say(key, stay = 1.8) { this.word.textContent = w(key); this.word.classList.add('on'); clearTimeout(this.quiet); this.quiet = setTimeout(() => this.word.classList.remove('on'), stay * 1000); }
  hurt(held) { if (held) return; this.flash.classList.remove('on'); void this.flash.offsetWidth; this.flash.classList.add('on'); }
  met() { this.cross.classList.remove('met'); void this.cross.offsetWidth; this.cross.classList.add('met'); }
  out(on) { this.grey.classList.toggle('on', on); if (on) this.say('out', 5.2); }
  update(dt) {
    const {fight, node} = this, {health, pistol, armed, on} = fight, seen = on && !fight.out; this.cross.classList.toggle('on', Boolean(seen && fight.arm)); this.cross.classList.toggle('one', Boolean(fight.sight?.one));
    if ((this.wait -= dt) > 0) return; this.wait = .1;
    const value = Math.round(health.value); if (value !== this.value) { this.value = value; this.fill.style.transform = `scaleX(${value / 100})`; this.bar.setAttribute('aria-valuenow', value); this.bar.classList.toggle('low', value < 35); }
    this.bar.classList.toggle('on', on && (health.matters || Boolean(fight.brawl?.list.size)));
    const text = armed && seen ? pistol.busy > 0 ? w('loading') : pistol.loaded || pistol.spare ? `${pistol.loaded} / ${pistol.spare}` : w('empty') : ''; if (this.rounds.textContent !== text) this.rounds.textContent = text; this.rounds.classList.toggle('low', armed && pistol.loaded < ROUNDS / 4);
    const touch = fight.play.input.kind === 'touch' && on && fight.play.input.active; let near = false; if (touch && !fight.hot && !armed) near = !fight.holy(fight.play.at) && fight.others(4.5).length > 0; this.thumbs.classList.toggle('on', touch && !fight.out && (fight.hot || armed || near));
    node.classList.toggle('photo', fight.play.state === 'photo');
  }
  dispose() { clearTimeout(this.quiet); this.node.remove(); }
}
