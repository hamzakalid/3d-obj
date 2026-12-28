// The large map: drag it, zoom it, see where everybody is, go back to places one has found, and put a pencil mark somewhere to walk to.
import {MapView} from '../map-view.js';
import {h, icon, iconButton} from '../parts.js';
import {said, spanText, t} from '../words.js';
import {sheet} from './sheet.js';

const NAME = 110; // pixels that the name of a place needs beside its ring

export function mapPanel(ui, {list = false} = {}) {
  const {city, paper, settings} = ui, {play, plan} = city, {node, body, close} = sheet({title: t('map'), kind: 'mapsheet', keys: ['KeyM', 'KeyG']});
  const canvas = h('canvas', {tabIndex: 0, role: 'application', 'aria-label': t('mapHelp')}), pins = h('div.pins'), field = h('div.map-field', canvas, pins), at = play.at, found = () => play.found ?? new Set(plan.places.map(p => p.id));
  const view = new MapView({x: at.x, z: at.z, scale: 1}), pointers = new Map();
  let wanted = true, moved = 0, selected = null;
  const ask = () => { wanted = true; };

  const button = (key, shape, job) => iconButton(t(key), shape, () => { job(); ask(); });
  const drop = h('button.button', {type: 'button', onclick: () => { settings.set({mark: null}); ask(); canvas.focus(); }}, icon('close'), t('dropMark'));
  field.append(h('div.map-tools', drop, button('closer', 'plus', () => view.zoom(1.5)), button('further', 'minus', () => view.zoom(1 / 1.5)), button('showMe', 'here', () => view.look(play.at.x, play.at.z, Math.max(view.scale, 1.4)))));

  // What stands on the map as buttons, so that keys and screen readers find it too.
  const pin = (kind, label, job, ...inner) => { const p = h(`button.pin.${kind}`, {type: 'button', onclick: job}, ...inner, label && h('span', {dir: 'auto'}, label)); pins.append(p); return p; };
  const places = plan.places.map(p => ({x: p.at[0], z: p.at[1], place: p, node: pin('place', said(p), () => choose(p), h('i'))}));
  const me = pin('me', '', () => view.look(play.at.x, play.at.z), h('i')); me.setAttribute('aria-label', t('you'));
  const mark = h('i.pin.cross', {'aria-hidden': 'true'}); pins.append(mark);
  const goal = h('i.pin.goal', {'aria-hidden': 'true'}); pins.append(goal);
  const others = new Map();

  const go = job => { close(); ui.travel(job); };
  const visit = p => go(() => (play.visit ? play.visit(p.id) : play.travel(p.at, Math.atan2(p.look[0] - p.at[0], p.look[1] - p.at[1]))));
  const far = ([x, z]) => t('away', Math.round(Math.hypot(x - at.x, z - at.z) / 10) * 10);
  const setMark = (x, z) => { settings.set({mark: [x, z]}); ask(); };

  const rows = new Map(), row = p => {
    const known = found().has(p.id), li = h(`li${known ? '.found' : ''}`, h('button.name', {type: 'button', onclick: () => choose(p, true)}, h('span', {dir: 'auto'}, said(p)), h('small', far(p.at))),
      known ? h('button.button', {type: 'button', 'aria-label': `${t('goThere')}: ${said(p)}`, onclick: () => visit(p)}, t('goThere')) : h('button.button', {type: 'button', 'aria-label': `${t('markHere')}: ${said(p)}`, onclick: () => { setMark(...p.at); view.look(...p.at, Math.max(view.scale, 1.4)); }}, t('markHere')));
    rows.set(p.id, li);
    return li;
  };
  const tasks = play.tasks?.list ?? [], count = plan.places.filter(p => found().has(p.id)).length;
  const side = h('div.map-list', h('h3', t('places'), h('small', t('found', count, plan.places.length))), count < plan.places.length && h('p.small.soft', t('findFirst')), h('ul', [...plan.places].sort((a, b) => found().has(b.id) - found().has(a.id)).map(row)),
    tasks.length > 0 && [h('h3', t('todo')), h('ul', tasks.map(task => h('li', h('button.name', {type: 'button', onclick: () => task.at && view.look(...task.at, Math.max(view.scale, 1.8)) && ask()}, h('span', {dir: 'auto'}, said(task.title)), h('small', task.best ? t('best', typeof task.best === 'number' ? spanText(task.best) : said(task.best)) : said(task.about))),
      h('button.button', {type: 'button', 'aria-label': `${t('start')}: ${said(task.title)}`, onclick: () => { close(); play.tasks.start(task.id); }}, t('start')))))]);
  body.append(field, side);

  function choose(p, look = false) {
    selected = p.id;
    for (const [id, li] of rows) li.classList.toggle('on', id === p.id);
    if (!look) { const li = rows.get(p.id); li.scrollIntoView({block: 'nearest'}); li.querySelector('.button').focus({preventScroll: true}); }
    else view.look(...p.at, Math.max(view.scale, 1.4));
    ask();
  }

  // Fingers and mouse: one drags, two zoom, a short press sets the mark.
  const spot = e => { const box = canvas.getBoundingClientRect(); return [e.clientX - box.left, e.clientY - box.top]; };
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, spot(e)); if (pointers.size === 1) moved = 0; };
  canvas.onpointermove = e => {
    const was = pointers.get(e.pointerId); if (!was) return;
    const now = spot(e), rest = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
    moved += Math.hypot(now[0] - was[0], now[1] - was[1]);
    if (rest) { const a = Math.hypot(was[0] - rest[0], was[1] - rest[1]), b = Math.hypot(now[0] - rest[0], now[1] - rest[1]); view.pan((now[0] - was[0]) / 2, (now[1] - was[1]) / 2).zoom(b / Math.max(20, a), (now[0] + rest[0]) / 2, (now[1] + rest[1]) / 2); } else if (moved > 5) view.pan(now[0] - was[0], now[1] - was[1]);
    pointers.set(e.pointerId, now); ask();
  };
  canvas.onpointerup = e => { const at = pointers.get(e.pointerId); pointers.delete(e.pointerId); if (at && moved <= 5 && !pointers.size) setMark(...view.toWorld(...at)); };
  canvas.onpointercancel = e => pointers.delete(e.pointerId);
  field.addEventListener('wheel', e => { e.preventDefault(); view.zoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0016)), ...spot(e)); ask(); }, {passive: false});
  canvas.onkeydown = e => {
    const step = 70, way = {ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step]}[e.key];
    if (way) view.pan(...way); else if (e.key === '+' || e.key === '=') view.zoom(1.4); else if (e.key === '-') view.zoom(1 / 1.4); else if (e.key === 'Enter') setMark(view.x, view.z); else return;
    e.preventDefault(); ask();
  };

  const put = (p, x, z) => { const [px, py] = view.toScreen(x, z); p.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`; p.hidden = px < -80 || py < -30 || px > view.w + 80 || py > view.h + 30; };
  function draw() {
    const w = field.clientWidth, hi = field.clientHeight, ratio = Math.min(2, devicePixelRatio || 1); if (!w || !hi) return;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(hi * ratio)) {
      const first = view.w === 100;
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(hi * ratio); view.resize(w, hi);
      if (first) view.look(at.x, at.z, w > 900 ? Math.max(view.least, 1.15) : .95);
    }
    const g = canvas.getContext('2d', {alpha: false});
    paper.draw(g, view, {ratio, night: ui.night}); paper.names(g, view, {ratio, night: ui.night, font: '"Atkinson Hyperlegible Next Variable", Alexandria, sans-serif'});
    pins.classList.toggle('few', view.scale < .55);
    for (const {x, z, place, node: p} of places) {
      p.classList.toggle('found', found().has(place.id)); p.classList.toggle('on', selected === place.id); put(p, x, z);
      p.classList.toggle('left', places.some(o => o.x > x && (o.x - x) * view.scale < NAME && Math.abs(o.z - z) * view.scale < 22)); // its name would run into the next place
    }
    const own = settings.mark; mark.hidden = drop.hidden = !own; if (own) put(mark, ...own);
    const next = ui.hud.goal; goal.hidden = !next; if (next) put(goal, ...next);
  }
  /** Every picture: who moves; the map itself only when it has changed. */
  function update() {
    if (wanted || canvas.clientWidth !== view.w || canvas.clientHeight !== view.h) { wanted = false; draw(); }
    put(me, play.at.x, play.at.z); me.firstChild.style.rotate = `${Math.PI - play.heading}rad`;
    const now = new Set();
    for (const one of ui.others()) {
      now.add(one.id);
      if (!others.has(one.id)) others.set(one.id, pin('other', one.name, () => go(() => ui.goTo(one.id)), h('i')));
      const p = others.get(one.id); p.title = t('goTo', one.name); put(p, one.x, one.z);
    }
    for (const [id, p] of others) if (!now.has(id)) { p.remove(); others.delete(id); }
  }
  return {node, update, ready() { document.fonts.ready.then(ask); (list ? side.querySelector('button') : canvas).focus({preventScroll: true}); }};
}
