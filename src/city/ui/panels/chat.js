// What people say: the last lines fade away over the picture, and come back while one writes. Words of others are only ever put in as plain text.
import {plainText, SAY} from '../../net/wire.js';
import {h, icon} from '../parts.js';
import {t} from '../words.js';

const KEEP = 60, SEEN = 9000; // lines, milliseconds

export class Chat {
  constructor(ui) {
    Object.assign(this, {ui, city: ui.city, all: [], open: false});
    this.build();
  }
  build() {
    const old = this.node;
    this.lines = h('ul.lines', {role: 'log', 'aria-label': t('chat')});
    this.box = h('input', {type: 'text', dir: 'auto', maxLength: SAY * 2, autocomplete: 'off', enterKeyHint: 'send', placeholder: t('say'), 'aria-label': t('say'), onkeydown: e => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); this.send(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); }
    }});
    this.field = h('div.field.say', {hidden: true}, this.box, h('button.button', {type: 'button', onclick: () => this.send()}, icon('chat'), t('send')));
    this.readers = h('p.readers', {id: 'readers', hidden: true}, t('sayWho')); this.box.setAttribute('aria-describedby', 'readers');
    this.node = h('div.chat', this.lines, this.field, this.readers);
    old?.replaceWith(this.node); this.sync();
  }
  /** who: {id, name} or null for oneself. */
  add(who, text) { this.push({id: who?.id ?? null, name: who?.name ?? this.city.play.name, text: plainText(text, SAY)}); }
  /** Who came and went, and other things the game says in between. */
  note(text) { this.push({text}); }
  push(line) {
    this.all.push({...line, at: performance.now()});
    if (this.all.length > KEEP) this.all.shift();
    this.sync();
  }
  sync() {
    clearTimeout(this.timer);
    const now = performance.now(), muted = this.city.party?.muted, shown = this.all.filter(l => !(l.id && muted?.has(l.id)) && (this.open || now - l.at < SEEN)).slice(this.open ? -30 : -4);
    this.lines.replaceChildren(...shown.map(l => (l.name ? h('li', h('b', {dir: 'auto'}, l.name), ' ', h('span', {dir: 'auto'}, l.text)) : h('li.note', l.text))));
    this.lines.scrollTop = 1e6;
    if (!this.open && shown.length) this.timer = setTimeout(() => this.sync(), Math.max(50, shown[0].at + SEEN - now));
  }
  start() {
    this.open = true; this.node.classList.add('open'); this.field.hidden = this.readers.hidden = false; this.sync(); this.box.focus();
    this.away = e => { if (!this.node.contains(e.target)) this.close(); };
    setTimeout(() => this.open && addEventListener('pointerdown', this.away, true));
  }
  send() {
    const text = plainText(this.box.value, SAY); this.box.value = '';
    if (text) { this.city.play.say(text); this.add(null, text); if (!this.city.party?.players.length && !this.told) { this.told = true; this.note(t('quietNow')); } }
    this.close();
  }
  close() {
    if (!this.open) return;
    this.open = false; this.node.classList.remove('open'); this.field.hidden = this.readers.hidden = true; removeEventListener('pointerdown', this.away, true); this.sync();
    this.ui.closed();
  }
}
