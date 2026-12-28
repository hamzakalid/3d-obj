// The menu and its pages.
import {shell} from '../../core/shell.js';
import {choice, h, icon, iconButton, slider, tick} from '../parts.js';
import {WEATHER} from '../settings.js';
import {clockText, CONTROLS, LANGS, lang, PAD, rtl, t, TOUCH} from '../words.js';
import {creditsPage} from './credits.js';
import {sheet} from './sheet.js';

export const SOURCE = ''; // where the source code can be read; empty: no such line in the menu

export function menuPanel(ui, {page = null} = {}) {
  const {city, settings} = ui, frame = sheet({title: t('menu'), kind: 'menu'}), {node, body, heading} = frame, back = iconButton(t('backTo'), 'back', () => show(null)); heading.before(back);
  const entry = (shape, words, job, key) => h('button.entry', {type: 'button', onclick: job}, icon(shape), h('span', words), key && !ui.fingers && h('kbd', {'aria-hidden': 'true'}, key));
  const PAGES = {
    settings: () => {
      const {level} = settings, names = {low: t('low'), middle: t('middle'), high: t('high')}, note = h('p.small.soft', level === 'auto' ? t('autoNow', names[city.level?.id] ?? '…') : t('qualityLater'));
      const hours = slider(t('hour'), {min: 0, max: 23.75, step: .25, value: settings.hour ?? Math.round(city.clock.hour * 4) / 4, show: clockText}, hour => settings.set({hour})); hours.hidden = settings.hour === null;
      const {sound} = city, volume = sound && 'volume' in sound ? (sound.muted ? 0 : sound.volume) : null;
      return [
        h('div', choice(t('quality'), [['auto', t('auto')], ['low', names.low], ['middle', names.middle], ['high', names.high]], level, id => { settings.set({level: id}); note.textContent = id === 'auto' ? t('autoNow', names[city.level?.id] ?? '…') : t('qualityLater'); }), note),
        h('div', choice(t('time'), [['runs', t('clockRuns')], ['stays', t('clockStays')]], settings.hour === null ? 'runs' : 'stays', id => { settings.set({hour: id === 'runs' ? null : Math.round(city.clock.hour * 4) / 4}); hours.hidden = id === 'runs'; }), hours),
        city.world?.weather && choice(t('weather'), Object.keys(WEATHER).map(id => [id, t(id)]), settings.weather, weather => settings.set({weather})),
        volume !== null && slider(t('volume'), {min: 0, max: 1, step: .05, value: volume, show: v => (v ? `${Math.round(v * 100)}%` : t('off'))}, v => { sound.muted = v === 0; if (v) sound.volume = v; }),
        slider(t('turn'), {min: .3, max: 2.5, step: .1, value: settings.look, show: v => `${v.toFixed(1)}×`}, look => settings.set({look})),
        tick(t('invert'), settings.invert, invert => settings.set({invert})), tick(t('calm'), settings.calm, calm => settings.set({calm})), tick(t('deaf'), settings.deaf, deaf => settings.set({deaf})),
        choice(t('language'), Object.entries(LANGS).map(([id, name]) => [id, h('span', {lang: id}, name)]), lang(), id => ui.speak(id))
      ];
    },
    controls: () => {
      const local = rtl() ? 2 : 1, keyNames = {Mouse: t('mouse'), Space: t('space')}, keys = list => list.map((k, i) => [i > 0 && list[0] === '1' && ' – ', h('kbd', keyNames[k] ?? k)]);
      const table = rows => h('dl.keys-list', rows.map(([list, ...words]) => h('div', h('dt', keys(list)), h('dd', words[local - 1]))));
      const parts = [...Object.entries(CONTROLS).map(([id, rows]) => [h('h3', t(id)), table(rows)])], fingers = [h('h3', t('onTouch')), h('dl.keys-list', TOUCH.map(r => h('div', h('dt', r[local - 1]), h('dd', r[local + 1]))))];
      return [...(ui.fingers ? [fingers, ...parts] : [...parts, fingers]), h('h3', t('withPad')), h('dl.keys-list', PAD.map(r => h('div', h('dt', h('kbd', r[0])), h('dd', r[local]))))];
    },
    credits: () => creditsPage()
  };
  const front = () => [
    h('button.button.enamel', {type: 'button', onclick: frame.close}, t('goOn')),
    h('div.entries',
      entry('person', t('change'), () => { frame.close(); ui.change(); }), entry('map', t('map'), () => ui.open('map'), 'M'), entry('photo', t('photo'), () => { frame.close(); ui.photo(); }, 'P'), entry('wave', t('gestures'), () => ui.open('gestures'), 'Q'),
      entry('people', t('whoHere'), () => ui.open('who')), !shell && entry('link', t('invite'), () => ui.open('invite')), // the app has no address to pass on
      entry('sliders', t('settings'), () => show('settings')), entry('keys', t('controls'), () => show('controls')),
      city.play.free && entry('here', t('stuck'), () => { frame.close(); city.play.free(); }), entry('thanks', t('credits'), () => show('credits')),
      SOURCE && h('a.entry', {href: SOURCE, target: '_blank', rel: 'noopener'}, icon('link'), h('span', t('source'))))
  ];
  function show(name) {
    heading.textContent = t(name ?? 'menu');
    back.hidden = !name;
    body.replaceChildren(...(name ? PAGES[name]() : front()).flat(Infinity).filter(Boolean));
    body.scrollTop = 0;
    (name ? back : body.querySelector('button')).focus({preventScroll: true});
  }
  show(page);
  return {node, ready: () => (page ? back : body.querySelector('button')).focus({preventScroll: true})};
}
