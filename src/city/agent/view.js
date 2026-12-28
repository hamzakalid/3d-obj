// The admin's page about the boss: who he is, what goes through his head, what he does and has done, and the phone to him. In the game it is a window; alone (city.html#boss) it needs no 3D at all.
import {MapView} from '../ui/map-view.js';
import {beside, h, iconButton, newId, plate} from '../ui/parts.js';
import {lang, said, t} from '../ui/words.js';
import {newId as orderId} from './keep.js';
import {Ledger} from './ledger.js';
import {NAME, TITLE} from './who.js';
import {giftText, taskText, w} from './words.js';
import './desk.css';

const FIRST = 14, STROKES = 40, GIFTS = [['money', 'money', 500], ['gun', 'gun', 1], ['car', 'car', 1], ['wife', 'wife', 1]];
const ago = at => { const s = Math.min(0, (at - Date.now()) / 1000), f = new Intl.RelativeTimeFormat(lang() === 'ar' ? 'ar-u-nu-latn' : 'en', {numeric: 'auto', style: 'short'}); return s > -50 ? f.format(0, 'second') : s > -3300 ? f.format(Math.round(s / 60), 'minute') : s > -80000 ? f.format(Math.round(s / 3600), 'hour') : f.format(Math.round(s / 86400), 'day'); };
const metres = n => (lang() === 'ar' ? `${n} م` : `${n} m`);
const when = at => h('time', {dateTime: new Date(at).toISOString(), title: new Date(at).toLocaleString(lang() === 'ar' ? 'ar-u-nu-latn' : 'en'), 'data-at': at}, ago(at));

/** Strokes of the red pencil, five to a bundle, as one counts on a wall. */
function strokes(n) {
  const shown = Math.min(n, STROKES), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path'); let d = '', x = 3;
  for (let i = 0; i < shown; i++) { const lean = Math.sin(i * 12.9) * 1.3, low = Math.cos(i * 7.3) * 1.5; if (i % 5 === 4) { d += `M${x - 25} ${23 + low}L${x - 1} ${6 + lean}`; x += 7; } else { d += `M${x + lean} ${4 + low}Q${x - lean} 14 ${x + lean * .4} ${25 - low}`; x += 6.2; } }
  svg.setAttribute('viewBox', `0 0 ${Math.max(8, x)} 29`); svg.setAttribute('width', Math.max(8, x)); svg.setAttribute('height', 29); svg.setAttribute('class', 'strokes'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', d); svg.append(path);
  return svg;
}

/**
 * boss: {now, data, order(o), on('change', ...)}: the one in the game (boss.js) or his end of the wire (keep.js). paper: ui/map-paint.js; night(): whether the map is dark. alone: a page of its own; find(): goes to him.
 */
export function deskView(boss, {paper, night = () => false, alone = false, find = null, enter = null} = {}) {
  const order = o => boss.order({id: orderId(), ...o}), was = new Map();
  /** Writes a part anew only when something in it has changed, so that nobody loses what they are pressing or reading. */
  const fill = (node, key, make) => { key = JSON.stringify(key); if (was.get(node) === key) return false; const inside = node.contains(document.activeElement) ? document.activeElement.dataset?.key : null; was.set(node, key); node.replaceChildren(...[make()].flat(Infinity).filter(Boolean)); if (inside) (node.querySelector(`[data-key="${CSS.escape(inside)}"]`) ?? node.querySelector('button') ?? node.closest('section')?.querySelector('h3'))?.focus?.({preventScroll: true}); return true; };
  const part = (name, title, ...inner) => { const id = newId('desk'); return h(`section.desk-${name}`, {'aria-labelledby': id}, h('h3', {id, tabIndex: -1}, w(title)), ...inner); };

  // Who he is and what goes on in him
  const thought = h('blockquote.thought', {dir: 'auto'}), about = h('p.small.soft'), facts = h('dl.facts'), state = h('div.state');
  const now = h('section.desk-now', {'aria-label': w('now')}, h('img.portrait', {src: beside('./city/saqr.webp'), alt: '', width: 300, height: 375}), h('div', alone ? h('h1', plate(NAME, 'span')) : plate(NAME), h('p.soft', said(TITLE)), thought, about), facts);

  // His mind, and whose money it costs
  const mind = h('div.mind'); let password = null;
  // The phone
  const thread = h('ol.thread', {tabIndex: 0, 'aria-label': w('call'), role: 'log'}), field = h('textarea', {rows: 2, maxLength: 600, id: newId('call'), enterKeyHint: 'send', dir: 'auto', onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); call(); } }});
  const call = () => { const text = field.value.trim(); if (!text) { field.focus(); return; } const there = order({kind: 'call', text}); field.value = ''; if (there === false) later.push({id: `l${later.length}`, t: Date.now(), from: 'admin', x: text, waits: true}); refresh(true); thread.scrollTop = thread.scrollHeight; };
  const later = [], gifts = h('div.gifts', GIFTS.map(([what, word, n]) => h('button.button', {type: 'button', 'data-key': what, onclick: () => { order({kind: 'gift', what, n}); refresh(true); }}, w(word))));
  const phone = part('phone', 'call', thread, h('form', {onsubmit: e => { e.preventDefault(); call(); }}, h('label.label', {htmlFor: field.id}, w('callHelp')), h('div.field', field), h('button.button.enamel', {type: 'submit'}, w('send'))), h('p.label', w('gifts')), gifts);

  // The count
  const kills = h('div.tally'), thefts = h('div.tally'), has = h('p.has.small'), sums = h('section.desk-sums', {'aria-label': `${w('killed')}, ${w('stolen')}`}, kills, thefts, has);
  const dealList = h('ul.rows'), deals = part('deals', 'deals', dealList);

  // What was written down: one list at a time
  const lists = {thoughts: h('ol.rows'), actions: h('ol.rows'), crimes: h('ol.rows'), memory: h('ul.rows')}, more = new Set(), numbers = {}, tabs = {}, name = newId('records'); let open = 'thoughts';
  const choose = id => { open = id; for (const [k, node] of Object.entries(lists)) node.hidden = k !== id; };
  const records = h('section.desk-records', {'aria-label': w('thoughts')}, h('div.seg', {role: 'radiogroup', 'aria-label': `${w('thoughts')}, ${w('actions')}, ${w('crimes')}, ${w('memory')}`}, Object.keys(lists).map(id => h('label', tabs[id] = h('input.sr', {type: 'radio', name, checked: id === open, onchange: () => choose(id)}), h('span.mark', w(id), ' ', numbers[id] = h('small'))))), ...Object.values(lists)); choose(open);

  // Where
  const canvas = h('canvas', {role: 'img', 'aria-label': w('map')}), view = new MapView({scale: .8}), place = h('p.small'), map = h('section.desk-map', {'aria-label': w('map')}, canvas, h('div.map-tools', iconButton(t('closer'), 'plus', () => { view.zoom(1.5); draw(); }), iconButton(t('further'), 'minus', () => { view.zoom(1 / 1.5); draw(); })), h('div.foot', place, find && h('button.button', {type: 'button', onclick: find}, w('find'))));

  let sure = 0; const anew = h('button.link.small', {type: 'button', onclick: () => { if (performance.now() - sure < 5000) { sure = 0; order({kind: 'reset'}); later.length = 0; anew.textContent = w('anew'); refresh(true); } else { sure = performance.now(); anew.textContent = w('sure'); setTimeout(() => { if (performance.now() - sure >= 4900) anew.textContent = w('anew'); }, 5000); } }}, w('anew'));
  const main = h('div.desk-main', now, sums, records, h('div.desk-aside', deals, map), h('p.end', anew)), side = h('div.desk-side', state, phone, mind), node = h('div.desk', side, main);

  function draw() {
    const box = canvas.getBoundingClientRect(), ratio = Math.min(2, devicePixelRatio || 1), wide = Math.round(box.width * ratio), high = Math.round(box.height * ratio); if (!wide || !high || !paper) return;
    if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; view.resize(box.width, box.height); }
    const g = canvas.getContext('2d', {alpha: false}), {now: n, data} = boss, dark = night(), last = data.crimes.at(-1), at = n ?? last; if (at) view.look(at.x, at.z, view.scale);
    paper.draw(g, view, {ratio, night: dark}); paper.names(g, view, {ratio, night: dark, font: '"Atkinson Hyperlegible Next Variable", Alexandria, sans-serif'});
    g.setTransform(ratio, 0, 0, ratio, 0, 0); const css = getComputedStyle(node), red = css.getPropertyValue('--pencil'), blue = css.getPropertyValue('--enamel'), paperColour = css.getPropertyValue('--sheet'); g.lineCap = 'round';
    for (const c of data.crimes) { const [x, y] = view.toScreen(c.x, c.z); if (x < -9 || y < -9 || x > view.w + 9 || y > view.h + 9) continue; for (const [colour, thick] of [[paperColour, 5.5], [red, 2.6]]) { g.strokeStyle = colour; g.lineWidth = thick; g.beginPath(); if (c.k === 'kill') { g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); } else g.arc(x, y, 4.2, 0, 7); g.stroke(); } }
    if (n) { const [x, y] = view.toScreen(n.x, n.z); g.save(); g.translate(x, y); g.rotate(Math.PI - n.h); g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = paperColour; g.lineWidth = 5; g.stroke(); g.fillStyle = blue; g.fill(); g.restore(); }
  }

  const deedText = c => ({kill: [w('killed'), c.who], rob: [w('stolen'), c.what, c.who], car: [w('stolen'), c.what], shop: [w('stolen'), c.what, c.who]})[c.k];
  const row = (id, big, small, at, ...rest) => h('li', {'data-id': id}, h('div', h('p', {dir: 'auto'}, big), h('p.small.soft', ...small.filter(Boolean).flatMap((s, i) => (i ? [' · ', s] : [s])), at && [small.filter(Boolean).length ? ' · ' : '', when(at)])), ...rest);
  const write = (id, all, none, make) => { const newest = [...all].reverse(), some = more.has(id) ? newest : newest.slice(0, FIRST); numbers[id].textContent = all.length || ''; fill(lists[id], [some, more.has(id), lang()], () => (all.length ? [some.map(make), newest.length > some.length && h('li.more', h('button.button', {type: 'button', 'data-key': 'more', onclick: () => { more.add(id); refresh(true); }}, w('more', newest.length - some.length)))] : h('li.none', w(none)))); };

  function refresh() {
    const {now: n, data} = boss, book = Object.assign(Object.create(Ledger.prototype), {data}), {sum, has: own} = data, last = data.thoughts.at(-1), live = Boolean(n) && (!alone || boss.alive); node.classList.toggle('away', !live);
    fill(state, [live, alone], () => (live ? null : [h('p', h('b', alone ? w('asleep') : w('waits'))), alone && h('p.small', w('asleepHelp')), alone && enter && h('button.button', {type: 'button', onclick: enter}, w('enter'))])); state.hidden = live;
    fill(thought, [last?.x], () => (last ? `“${last.x}”` : w('noThoughts')));
    fill(about, [last?.by, last?.t, n?.mood], () => last && [last.by === 'mind' ? w('byMind') : w('byInstinct'), n?.mood && [' · ', h('span', {dir: 'auto'}, n.mood)], ' · ', when(last.t)]);
    const sees = n ? [...n.sees.people.slice(0, 5).map(p => `${p.kind === 'player' ? p.name : said(p.name)}${p.kind === 'player' ? '' : `, ${said(p.what)}`} (${metres(p.far)})`), ...n.sees.cars.slice(0, 2).map(c => `${said(c.name)} (${metres(c.far)})`), ...n.sees.shops.slice(0, 1).map(s => `${said(s.name)} (${metres(s.far)})`)] : [];
    const fact = (word, ...value) => [h('dt', w(word)), h('dd', {dir: 'auto'}, ...value)];
    facts.hidden = !live; if (live) fill(facts, [n.doing, n.next, n.goal, sees, n.thinking], () => [fact('does', said(n.doing)), n.next.length > 0 && fact('then', n.next.map(said).join(lang() === 'ar' ? '، ثم ' : ', then ')), n.goal && fact('goal', n.goal), fact('sees', sees.join(lang() === 'ar' ? '؛ ' : '; ') || w('nothing'))]);

    fill(kills, [sum.kill], () => [h('p', h('b', `${sum.kill}`), ' ', w('killed')), strokes(sum.kill)]); const taken = sum.rob + sum.car + sum.shop; fill(thefts, [taken], () => [h('p', h('b', `${taken}`), ' ', w('stolen')), strokes(taken)]);
    fill(has, [own, lang()], () => [w('has'), ': ', [w('coins', own.money), w('guns', own.guns, own.ammo), w('cars', own.cars.length), own.wife ? w('married') : w('single')].join(lang() === 'ar' ? '، ' : ', ')]); gifts.querySelector('[data-key=wife]').disabled = own.wife;

    fill(dealList, [data.deals.map(d => [d.id, d.state, book.progress(d)]), lang()], () => (data.deals.length ? [...data.deals].reverse().map(d => { const done = book.progress(d); return h(`li.${d.state}`, h('div', h('p', {dir: 'auto'}, `${said(taskText(d.task))} ${lang() === 'ar' ? '←' : '→'} ${said(giftText(d.reward.kind, d.reward.n, d.reward.text))}`), h('p.small.soft', d.state === 'done' ? w('done') : d.state === 'off' ? w('off') : w('of', done, d.task.n)), d.state === 'open' && h('progress', {max: d.task.n, value: done, 'aria-label': w('of', done, d.task.n)})), d.state === 'open' && h('button.button', {type: 'button', 'data-key': d.id, 'aria-label': `${w('drop')}: ${said(taskText(d.task))}`, onclick: () => { order({kind: 'drop', deal: d.id}); refresh(true); }}, w('drop'))); }) : h('li.none', w('noDeals'))));
    write('thoughts', data.thoughts, 'noThoughts', o => row(o.id, o.x, [o.by === 'mind' ? w('byMind') : w('byInstinct')], o.t));
    write('actions', data.deeds, 'noActions', o => row(o.id, said(o.x), [!o.ok && w('failed')], o.t));
    write('crimes', data.crimes, 'noCrimes', c => { const [what, ...who] = deedText(c); const li = row(c.id, [h('b', what), ': ', who.filter(Boolean).map(said).join(lang() === 'ar' ? '، ' : ', ')], [c.k === 'kill' ? w({gun: 'by_gun', car: 'by_car'}[c.how] ?? 'fists') : c.worth ? w('coins', c.worth) : null, c.at && said(c.at)], c.t); li.classList.add(c.k); return li; });
    write('memory', data.memory, 'noMemory', m => row(m.id, m.x, [], m.t, iconButton(w('forget', m.x), 'close', () => { order({kind: 'forget', memory: m.id}); refresh(true); }, {'data-key': m.id})));

    while (later.length && data.calls.some(c => c.from === 'admin' && c.x === later[0].x && c.t >= later[0].t - 1000)) later.shift();
    const calls = [...data.calls, ...later], low = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 60;
    if (fill(thread, [calls, lang()], () => (calls.length ? calls.map(c => h(`li.${c.from}`, h('p', {dir: 'auto'}, c.x), h('p.small.soft', c.from === 'admin' ? w('you') : w('him'), ' · ', c.waits ? w('delivered') : when(c.t)))) : h('li.none', w('noCalls')))) && low) thread.scrollTop = thread.scrollHeight;

    const b = n?.brain, awake = n?.awake ?? 0;
    fill(mind, [live, b && [b.kind, b.missing, b.locked, b.closed, awake > 0 && b.model], awake, n?.trouble, n?.thinking, lang()], () => {
      if (!live) return null; const old = password?.value ?? '';
      const wake = () => { order({kind: 'wake', ...(password && {password: password.value})}); refresh(true); }, can = b && !b.missing && !b.closed, why = n.trouble && (n.trouble === 'key' && b?.kind === 'claude' ? 'why_keyClaude' : `why_${n.trouble}`);
      password = can && b.locked ? h('input', {type: 'password', autocomplete: 'off', value: old, id: newId('pass'), 'data-key': 'pass'}) : null;
      return [h('h3', w('mind')), h('p.small', awake > 0 ? w('awake', awake, b?.model ?? '') : w('instinct'), n.thinking ? ` ${w('thinking')}…` : ''), why && h('p.small.trouble', {role: 'status'}, w(why)),
        !b && h('p.small.soft', w('noBrain')), b?.missing && h('p.small.soft', w('noKey')), b?.closed && h('p.small.soft', w('why_closed')),
        can && awake === 0 && [password && [h('label.label', {htmlFor: password.id}, w('password')), h('div.field', password)], h('p.small.soft', w(b.kind === 'claude' ? 'costClaude' : 'cost', 40)), h('button.button', {type: 'button', 'data-key': 'wake', onclick: wake}, w('wake'))],
        can && awake > 0 && h('button.button', {type: 'button', 'data-key': 'wake', onclick: () => { order({kind: 'sleep'}); refresh(true); }}, w('sleep'))];
    });
    fill(place, [n?.place, n?.on, live], () => n && live && [said(n.place), n.on && `, ${said(n.on)}`]);
  }

  let due = 0, soon = true; const stop = boss.on('change', () => { soon = true; });
  function update() { const time = performance.now(); if (time < due) return; due = time + 400; if (soon) { soon = false; refresh(); draw(); } if (time > (update.clock ?? 0)) { update.clock = time + 20000; for (const e of node.querySelectorAll('time')) e.textContent = ago(Number(e.dataset.at)); } }
  return {node, update, ready() { refresh(); draw(); thread.scrollTop = thread.scrollHeight; document.fonts.ready.then(draw); }, gone: stop};
}
