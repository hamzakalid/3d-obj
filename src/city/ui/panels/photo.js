// The camera: a bar with the few things that matter, and the finished print with a way to keep it.
import {shell, toBase64} from '../../core/shell.js';
import {GESTURES} from '../../play/gestures.js';
import {h, icon, iconButton, slider, tick} from '../parts.js';
import {clockText, said, t} from '../words.js';
import {sheet} from './sheet.js';

const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();

/** The page around this one may save files in its stead, and asks the viewer first. */
let keeper;
const keeping = () => (keeper ??= Promise.race([Promise.resolve(globalThis.claude?.use?.('downloads')).catch(() => null), new Promise(next => setTimeout(next, 1500, null))]));

/** The bar over the picture while the photo mode of PLAY is on. Wheel, keys and fingers change the same things, so it follows them. */
export function photoBar(ui) {
  const {photo} = ui.city.play, [wide, near] = photo.limits.lens;
  const pose = h('select', {'aria-label': t('pose'), onchange: () => photo.set({gesture: pose.value || null})}, h('option', {value: ''}, t('noPose')), GESTURES.map(g => h('option', {value: g.id}, said(g))));
  const lens = slider(t('lens'), {min: wide, max: near, step: 1, value: photo.now.lens, show: v => `${(v / wide).toFixed(1)}×`}, v => photo.set({lens: v})), hour = slider(t('hour'), {min: 0, max: 23.75, step: .25, value: photo.now.hour ?? Math.round(ui.city.clock.hour * 4) / 4, show: clockText}, v => photo.set({hour: v})), face = tick(t('face'), false, on => photo.set({face: on})), {settings} = ui, rain = ui.city.world?.weather && tick(t('rain'), settings.weather !== 'fair', on => settings.set({weather: on ? 'rain' : 'fair'}));
  const node = h('div.photo-bar', {role: 'group', 'aria-label': t('photo')}, h('div.photo-set', lens, hour), h('button.shutter', {type: 'button', 'aria-label': t('shoot'), title: t('shoot'), onclick: () => photo.take()}, h('i')),
    h('div.photo-set', h('label.pose', h('span', t('pose')), h('span.field', pose)), h('div.ticks', face, rain)), iconButton(t('close'), 'close', () => photo.close()));
  return {node, update() {
    const {now} = photo; if (!now) return;
    lens.put(now.lens); if (now.hour !== null) hour.put(now.hour);
    if (pose !== document.activeElement && pose.value !== (now.gesture ?? '')) pose.value = now.gesture ?? '';
    face.querySelector('input').checked = Boolean(now.face);
  }};
}

/** shot: {blob, place, name} */
export function printPanel(ui, {blob, place, name}) {
  const url = URL.createObjectURL(blob), at = place && said({en: place.name, ar: place.arabic}), {node, body, close} = sheet({title: at ? t('photoOf', at) : t('yourPhoto'), kind: 'print'}), told = h('p.small', {role: 'status'});
  const save = h('button.button.enamel', {type: 'button', onclick: async () => {
    const filename = name ?? 'anytown.png';
    if (shell) { told.textContent = t(shell.save(filename, await toBase64(blob)) ? 'savedGallery' : 'savedNowhere'); return; }
    const own = await keeping();
    if (own) {
      try { await own.save({filename, data: blob}); told.textContent = t('savedPhoto'); } catch (error) { console.warn(error); told.textContent = t(error?.code === 'declined' ? 'saveNot' : 'savePress'); }
      return;
    }
    h('a', {href: url, download: filename}).click();
    told.textContent = t(framed ? 'savePress' : 'savedPhoto'); // a page around this one may stop a download without a word
  }}, t('savePhoto'));
  body.append(h('img', {src: url, alt: at ? t('photoOf', at) : t('yourPhoto')}), h('div.row', save, h('button.button', {type: 'button', onclick: close}, t('again2'))), told);
  return {node, ready: () => save.focus({preventScroll: true}), gone: () => setTimeout(() => URL.revokeObjectURL(url), 60000)};
}
