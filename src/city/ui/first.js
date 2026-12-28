// Choosing who one is. The town is built behind it, and whoever is chosen stands in its square.
import {findCode} from '../../app/character.js';
import {noteInArabic} from '../../app/arabic.js';
import {isArabic} from '../../app/dom.js';
import {Kept} from '../../app/kept.js';
import {newSeed} from '../../app/reader.js';
import {NAME, plainText} from '../net/wire.js';
import {faceOf, h, icon, iconButton, newId, plate} from './parts.js';
import {WHO} from './who.js';
import {ALL, LANGS, lang, madeUpName, t} from './words.js';

const MOST = 400; // characters of a description
const STEPS = ['graphics', 'catalogues', 'pictures', 'streets', 'here', 'life']; // as main.js and world.js tell them
const DRAWN = {graphics: 0, catalogues: 0, pictures: 1, streets: 2, here: 3, life: 4}; // how much of the map on the table is coloured in by then

/** What is chosen: {i} number in WHO, {code}, or {text, seed}. */
export class First {
  /** ui: the interface. who: whom to begin with. brief: for somebody who comes back. inside: called from within the city. */
  constructor(ui, {who, brief = false, inside = false}) {
    Object.assign(this, {ui, city: ui.city, who, inside, name: ui.settings.name || madeUpName(), entering: false, shown: inside ? who : null}); // shown: whom one sees now
    this.madeUp = !ui.settings.name; // until somebody types one of their own
    this.sizes = new ResizeObserver(() => this.arrange()); // the person makes room when the panel grows
    this.build(brief);
    this.pick(who);
  }

  build(brief) {
    const {ui, inside} = this, old = this.node, words = this.box?.value ?? this.who?.text ?? '';
    const group = newId('who'), radio = (value, label, face, on) => h('label', {title: label}, h('input.sr', {type: 'radio', name: group, checked: on, 'aria-label': label, onchange: () => { ui.tap(); this.pick(value); }}), h('span.mark', face));
    const kept = new Kept().list.slice(0, 24);
    this.faces = WHO.map((w, i) => { const label = radio({i}, lang() === 'ar' ? w.ar : w.en, faceOf(i), false); label.querySelector('input').dataset.i = i; return label; });
    this.error = h('p.wrong', {role: 'alert', hidden: true});
    this.notes = h('p.notes', {role: 'status', hidden: true});
    const id = newId('words'), nameId = newId('name'), codeId = newId('code');
    this.box = h('input', {id, type: 'text', dir: 'auto', maxLength: MOST, value: words, spellcheck: false, autocomplete: 'off', enterKeyHint: 'go', placeholder: t('hint'),
      oninput: () => this.known(), onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.describe(); } }});
    this.dice = iconButton(t('again'), 'dice', () => this.describe(newSeed()), {hidden: true});
    this.wordsMark = h('div.field.mark', this.box, this.dice, h('button.button', {type: 'button', onclick: () => this.describe()}, t('show')));
    this.code = h('input', {id: codeId, type: 'text', dir: 'ltr', spellcheck: false, autocomplete: 'off', placeholder: 'p-…', oninput: () => this.wrong(null), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); this.bring(); } }});
    this.bringBox = h('div.bring', {hidden: true}, h('div', h('label.label', {htmlFor: codeId}, t('code')), h('div.field.mark', this.code, h('button.button', {type: 'button', onclick: () => this.bring()}, t('use')))), h('p.small.soft', t('codeHelp')));
    const chance = h('button', {type: 'button', title: t('chance'), 'aria-label': t('chance'), onclick: () => { ui.tap(); this.pick({text: '', seed: newSeed()}); }}, h('span.mark', h('span.face.by', icon('dice'), h('small', t('chanceShort')))));
    const link = h('button', {type: 'button', title: t('bring'), 'aria-label': t('bring'), 'aria-expanded': 'false', onclick: () => { const open = this.bringBox.hidden; this.bringBox.hidden = !open; link.setAttribute('aria-expanded', open); if (open) { this.code.focus(); this.bringBox.scrollIntoView({block: 'nearest'}); } }}, h('span.face.by', icon('link'), h('small', t('bringShort'))));
    this.chance = chance;
    this.nameBox = h('input', {id: nameId, type: 'text', dir: 'auto', maxLength: NAME * 2, value: this.name, spellcheck: false, autocomplete: 'nickname', enterKeyHint: 'done', oninput: () => { this.name = this.nameBox.value; this.madeUp = false; }, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.enter(); } }});
    this.button = h('button.button.enamel', {type: 'button', onclick: e => this.enter(e)}, t(inside ? 'done' : 'enter'));
    this.line = h('span'); this.bar = h('i'); this.state = h('div.state', {role: 'status'}, this.line, this.bar);
    this.heading = h('h1', {tabIndex: -1}, t(brief ? 'back' : 'who'));
    const other = Object.keys(LANGS).find(l => l !== lang());
    this.panel = h(`section.panel${brief ? '.brief' : ''}`, {'aria-labelledby': this.heading.id = newId('title')}, !inside && h('p.about', t('about')), this.heading,
      h('div.pick',
        h('div.faces', {role: 'radiogroup', 'aria-label': t('ready')}, this.faces, chance, link), this.bringBox,
        h('div.words', h('label.label', {htmlFor: id}, t('describe')), this.wordsMark, this.notes),
        kept.length > 0 && h('div', h('span.label', t('kept')), h('div.faces.kept', {role: 'radiogroup', 'aria-label': t('kept')}, kept.map(p => { const label = radio({code: p.code}, p.name, p.picture ? h('span.face', h('img', {src: p.picture, alt: ''})) : h('span.face.by', icon('people')), false); label.append(h('small', {dir: 'auto'}, p.name)); return label; })))),
      this.error,
      this.pair = h('div.pair', h('div', h('label.label', {htmlFor: nameId}, t('name')), h('div.field', this.nameBox, iconButton(t('other'), 'dice', () => { this.nameBox.value = this.name = madeUpName(); this.madeUp = true; }))),
        h('div.go', h('button.button.rather', {type: 'button', onclick: () => this.open()}, t('else')), this.button)),
      this.state);
    this.node = h('div.first', h('div.top', plate({en: ALL.town[0], ar: ALL.town[1]}), h('button.button', {type: 'button', lang: other, onclick: () => ui.speak(other)}, LANGS[other])), this.panel);
    if (old) { old.replaceWith(this.node); this.mark(); this.known(); }
    this.sizes.disconnect(); this.sizes.observe(this.panel);
    this.progress();
  }
  /** In another language. */
  relang() { if (this.madeUp) this.name = madeUpName(); this.build(this.panel.classList.contains('brief')); this.arrange(); this.reveal(); }

  /** From "Welcome back" to all the people. */
  open() { this.panel.classList.remove('brief'); this.heading.textContent = t('who'); this.arrange(); this.reveal(); this.panel.querySelector('.faces input:checked, .faces input')?.focus({preventScroll: true}); }

  /** Puts the pencil round what is chosen. */
  mark() {
    const {who} = this;
    for (const input of this.node.querySelectorAll('.faces input')) input.checked = false;
    if (who?.i !== undefined) this.faces[who.i].querySelector('input').checked = true;
    if (who?.code) { const at = [...this.node.querySelectorAll('.faces.kept label')], list = new Kept().list, n = list.findIndex(p => p.code === who.code); if (at[n]) at[n].querySelector('input').checked = true; }
    this.wordsMark.classList.toggle('on', Boolean(who?.text) && who.i === undefined && !who.code);
    this.chance.querySelector('.mark').classList.toggle('on', who?.text === '');
  }
  /** Rolls the row of people, where it is one, to whoever is chosen. */
  reveal() { const at = this.node.querySelector('.faces input:checked')?.closest('label'); if (at) { const row = at.parentElement, a = at.getBoundingClientRect(), b = row.getBoundingClientRect(); row.scrollLeft += a.left + a.width / 2 - b.left - b.width / 2; } }
  known() { const {who} = this; this.dice.hidden = !(who?.text && who.text === this.box.value.trim()); this.box.lang = isArabic(this.box.value) ? 'ar' : ''; }
  /** Says what is wrong, beside the field that it is about. */
  wrong(text, field = null) { this.error.textContent = text ?? ''; this.error.hidden = !text; if (text) { if (field && !field.hidden) field.append(this.error); else this.pair.before(this.error); } }

  describe(seed = newSeed()) {
    const text = plainText(this.box.value, MOST) || this.box.placeholder, packed = findCode(text);
    this.box.value = packed ? '' : text;
    if (matchMedia('(pointer: coarse)').matches) this.box.blur();
    this.pick(packed ? {code: `p-${packed}`} : {text, seed});
  }
  bring() {
    const packed = findCode(this.code.value);
    if (!packed) { this.wrong(t('codeMissing'), this.bringBox); this.code.focus(); return; }
    this.pick({code: `p-${packed}`});
  }

  /** Shows somebody at once as a picture, and as themselves as soon as they are dressed. */
  pick(who) {
    this.who = who; this.wrong(null); this.notes.hidden = true;
    this.mark(); this.known();
    this.ui.draft?.stand(who?.i ?? null);
    if (this.city.people?.reader) this.wear();
  }

  async wear() {
    const {who, city: {people}} = this;
    if (!who || this.shown === who) return;
    this.busy = who; this.progress();
    try {
      let state;
      if (who.text !== undefined) state = people.reader.fresh(who.text, who.seed, null);
      else state = await people.reader.unpack(findCode(who.code ?? WHO[who.i].code)).catch(() => { throw new Error('code'); });
      if (who !== this.who) return;
      const told = who.text ? state.notes.map(n => (isArabic(who.text) && noteInArabic(n.text)) || n.text).slice(0, 2) : [];
      this.notes.textContent = told.join(' '); this.notes.hidden = !told.length;
      if (await people.me.wear(state)) { this.shown = who; this.busy = null; this.progress(); if (this.ui.waiting === this) this.enter(); }
    } catch (error) {
      if (who !== this.who) return;
      this.entering = false; if (this.ui.waiting === this) this.ui.waiting = null; // not in as somebody else
      if (error.message !== 'code') console.error('city: dressing', error);
      this.wrong(t(error.message === 'code' ? 'codeBad' : 'wearBad'), error.message === 'code' ? this.bringBox : null);
      if (this.shown) { this.who = this.shown; this.mark(); this.known(); } else if (who.i === undefined) this.pick({i: 0}); // somebody has to stand there
    } finally { if (this.busy === who) { this.busy = null; this.progress(); } }
  }

  /** How far the town is, and whether somebody is being dressed. */
  progress(step = this.step) {
    this.step = step;
    const {ui} = this, n = STEPS.indexOf(step), built = ui.ready;
    if (n >= 0) ui.draft?.show(DRAWN[step]);
    this.line.textContent = !built && this.entering ? t('soon') : !built ? t(step ?? 'graphics') : this.busy ? t('dressing') : '';
    this.bar.style.setProperty('--part', built ? 1 : Math.max(.04, (n + .4) / (STEPS.length - 1)));
    this.bar.hidden = built;
    this.state.classList.toggle('idle', built && !this.busy);
    this.button.setAttribute('aria-disabled', this.entering && (!built || Boolean(this.busy)));
  }

  /** Where the panel leaves room, for the camera and for the picture on the map. */
  arrange() {
    if (!this.node.isConnected) return;
    const w = innerWidth, hi = innerHeight, box = this.panel.getBoundingClientRect(), below = box.width > w * .75, left = below ? 0 : box.left > w - box.right ? 0 : box.right, right = below ? w : box.left > w - box.right ? box.left : w, top = below ? this.node.firstChild.getBoundingClientRect().bottom + 6 : 44, bottom = below ? box.top - 14 : hi - 24;
    const x = (left + right) / 2, y = (top + bottom) / 2, high = Math.max(.2, (bottom - top) / hi);
    this.city.play && (this.city.play.space = {x: x / w * 2 - 1, y: 1 - y / hi * 2, high});
    const person = hi * high / 1.16;
    this.ui.draft?.place(x, y + person / 2, person);
  }

  enter(event) {
    const {ui, city} = this;
    const name = plainText(this.nameBox.value, NAME) || madeUpName();
    this.name = this.nameBox.value = name;
    if (!ui.ready || this.busy || !city.people?.me?.spec) { this.entering = true; ui.waiting = this; this.progress(); return; }
    ui.waiting = null;
    ui.settings.set({name, code: this.shown?.i !== undefined ? WHO[this.shown.i].code : city.people.me.code ?? ui.settings.code});
    ui.enter({name, inside: this.inside, click: Boolean(event?.isTrusted)});
  }
  focus() { this.heading.focus({preventScroll: true}); }
  leave() { this.sizes.disconnect(); this.node.remove(); }
}
