// The parts every reel is made of: paper that rolls down, big words, the red pencil, the words box of the app,
// people filmed in the engine, film with holes, and the last card. Each part also says when it makes a sound.
import {LINEUP} from '/src/app/lineup.js';
import {b, boxOf, E, h, H, Player, W, words} from './rt.js';

const light = hex => {
  const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * bl;
};
const contrast = (p, q) => { const [low, high] = [light(p), light(q)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
export const INK = '#17191b', WHITE = '#f4f5f4';
/** The ink that can be read on a paper, as the app chooses it. */
export const inkOn = color => contrast(INK, color) >= 4.5 ? INK : WHITE;

/** A roll of paper comes down over what was there. Everything of a shot is put on what this returns. */
export function paper(reel, {color, at = 0, drop = .5, until = Infinity, onto = reel.root, sound = 'whoosh'}) {
  const ink = inkOn(color), dark = ink !== INK;
  const el = h(`div.paper${dark ? '.dark' : ''}`, {css: {
    '--paper': color, '--ink': ink, '--soft': dark ? '#c3c9ca' : '#3d4447', '--line': dark ? 'rgb(255 255 255 / .22)' : 'rgb(23 25 27 / .18)', '--pencil': dark ? '#ff7a66' : '#c4261a'
  }});
  onto.append(el);
  reel.show(el, at, until);
  if (drop && at > 0) {
    const roll = h('div.roll');
    el.append(roll);
    reel.fromTo(el, {cb: 100}, {cb: -3.3}, at, drop, E.out4);
    reel.fromTo(roll, {y: 0}, {y: H + 62}, at, drop, E.out4);
    reel.show(roll, at, at + drop);
    if (sound) reel.cue(sound, at, {dur: drop});
  }
  return el;
}

export function slate(reel, on, {day, of = 7}) {
  const el = h('div.slate', h('div.name', 'Anybody'), h('div.day', h('i'), `Day ${day} of ${of}`));
  on.append(el);
  return el;
}

/**
 * Big words, a line per entry. They rise into their line one after the other, wide at first, then as wide as they stay.
 * step: seconds between lines; each: between the words of a line. Returns {el, lines, words, out(at)}.
 */
export function headline(reel, on, lines, {x = 64, y = 300, size = 172, at = 0, step = b(1), each = .06, dur = .5, wdth = 88, wght = 800, wide = 132, lang, sound = 'hit', lead = .94, max = 872} = {}) {
  const rtl = lang === 'ar'; // Arabic is written from the right edge of the part TikTok leaves free
  let el = h('p.head', {lang, dir: rtl ? 'rtl' : null, style: {...rtl ? {right: `${W - 912}px`} : {left: `${x}px`}, top: `${y}px`, fontSize: `${size}px`, lineHeight: rtl ? 1.25 : lead, fontVariationSettings: `'wdth' ${wdth}, 'wght' ${wght}`}}, lines.map(l => h('span.line', l)));
  on.append(el);
  if (el.offsetWidth > max) { // too long for the part of the picture TikTok leaves free: smaller letters
    size *= max / el.offsetWidth;
    el.style.fontSize = `${size}px`;
  }
  const rows = [...el.children], all = rows.map(row => words(row));
  reel.show(el, at - .02);
  all.forEach((row, i) => row.forEach((w, j) => {
    const t = at + i * step + j * each;
    reel.from(w, {y: size * 1.4}, t, dur, E.expo);
    if (lang !== 'ar') reel.set(w, {wght}).fromTo(w, {wdth: wide}, {wdth}, t, dur * 2, E.spring);
    if (!j && sound) reel.cue(sound, t);
  }));
  return {
    el, lines: rows, words: all,
    /** The words leave upwards, and the lines are gone after that. */
    out(when, {gone = .28} = {}) {
      all.flat().forEach((w, k) => reel.to(w, {y: -size * 1.4}, when + k * .025, gone, E.in3));
      reel.until(el, when + gone + all.flat().length * .025);
    }
  };
}

const LOOP = 'M71 6C50 1 22 3 9 11 1 19 2 36 2.5 52 3 74 3 88 11 94 26 99.5 72 99 89 94 97.5 88 98 68 97.5 48 97 26 98 14 88 8 74 3 52 3 34 9';
const SHAPES = {
  loop: LOOP, under: 'M1 62C18 38 30 70 49 50 66 34 80 66 99 42', tick: 'M8 52C18 62 28 76 36 90 50 58 70 30 94 8', strike: 'M1 56C30 44 68 60 99 46', line: 'M0 50L100 50'
};
/** The red pencil draws around (or under) an element, where it lies when nothing moves. Returns the svg. */
export function pencil(reel, on, target, {at, dur = .38, pad = [20, 8], width = 9, kind = 'loop', until = Infinity, sound = 'pencil'} = {}) {
  const box = target instanceof Element ? boxOf(target, on) : target; // or {x, y, w, h}
  const place = kind === 'under' ? {x: box.x - 6, y: box.y + box.h * .84, w: box.w + 12, h: Math.max(26, box.h * .2)} : kind === 'strike' ? {x: box.x - 10, y: box.y + box.h * .3, w: box.w + 20, h: box.h * .4}
    : {x: box.x - pad[0], y: box.y - pad[1], w: box.w + 2 * pad[0], h: box.h + 2 * pad[1]};
  const path = h('path', {d: SHAPES[kind], pathLength: 1, 'stroke-width': width});
  const svg = h('svg.pencil', {viewBox: '0 0 100 100', preserveAspectRatio: 'none', style: {left: `${place.x}px`, top: `${place.y}px`, width: `${place.w}px`, height: `${place.h}px`}}, path);
  on.append(svg);
  reel.fromTo(path, {dash: 1}, {dash: 0}, at, dur, E.io3).show(svg, at, until);
  if (sound) reel.cue(sound, at, {dur});
  return svg;
}

/** The words box of the app. say(text, at, dur) types towards `text` (or takes letters away). */
export function field(reel, on, {x = 64, y = 300, w = 848, label = 'Describe a person', size = 56, lang} = {}) {
  const typed = h('span'), caret = h('span.caret');
  const ask = h('div.ask', {style: {left: `${x + 8}px`, top: `${y}px`}}, label);
  const box = h('div.box', {lang, dir: lang === 'ar' ? 'rtl' : 'ltr', style: {left: `${x}px`, top: `${y + 46}px`, width: `${w}px`, fontSize: `${size}px`}}, typed, caret);
  on.append(ask, box);
  const script = [];
  let last = null;
  reel.hook(t => {
    let step = null;
    for (const s of script) if (t >= s.at) step = s;
    let text = '', busy = false;
    if (step) {
      const u = step.dur > 0 ? Math.min(1, (t - step.at) / step.dur) : 1, grows = step.to.length >= step.from.length;
      text = (grows ? step.to : step.from).slice(0, Math.round(step.from.length + (step.to.length - step.from.length) * u));
      busy = u < 1;
    }
    if (text !== last) typed.textContent = last = text;
    caret.style.opacity = busy || (t * 1.7) % 1 < .58 ? 1 : 0;
  });
  return {
    ask, box, all: [ask, box],
    say(to, at, dur = .4) {
      const from = script.at(-1)?.to ?? '';
      script.push({at, dur, from, to});
      const n = Math.abs(to.length - from.length);
      if (to.length > from.length) for (let i = 0; i < n; i++) reel.cue('key', at + dur * i / n);
      else if (n) reel.cue('back', at);
      return this;
    }
  };
}

/** How the words were read: the word, and under it what the reader took it for ("Beard: white"). */
export function gloss(reel, on, {x = 64, y = 700, w = 330, title = 'How your words were read', lang} = {}) {
  const rtl = lang === 'ar', el = h('div.gloss', {lang, dir: rtl ? 'rtl' : null, style: {left: `${x}px`, top: `${y}px`, width: `${w}px`}}, title && h('div.title', title));
  on.append(el);
  const rows = [];
  return {
    el, rows,
    add(word, label, at) {
      const [kind, ...value] = label.split(': ');
      const row = h('div.row', h('b', {dir: 'auto'}, word), value.length ? h('span', h('i', kind), value.join(': ')) : h('span', kind));
      el.append(row);
      rows.push(row);
      reel.show(row, at).from(row, {x: rtl ? 60 : -60, o: 0}, at, .32, E.expo).cue('tick', at);
      return row;
    }
  };
}

/**
 * People filmed in the engine, standing at (x, y) of the picture: that is the spot on the floor the camera turned around.
 * add(shot, meta) brings one of the films; the newest is in front. scale: of the filmed pixels.
 */
export function cast(reel, on, {x, y, scale = 1, dir}) {
  const el = h('div.cast', {style: {left: `${x}px`, top: `${y}px`, transformOrigin: '0 0'}});
  on.append(el);
  reel.set(el, {s: scale});
  return {
    el,
    add(shot, meta, {fade = false} = {}) {
      const player = new Player(reel, `${dir}/${shot}`, meta), {width, height, facts: {span = 2.25, lookY = .95} = {}} = meta;
      const ax = width / 2, ay = height / 2 + lookY * height / span; // where the floor under the middle is in the film
      Object.assign(player.canvas.style, {left: `${-ax}px`, top: `${-ay}px`, width: `${width}px`, height: `${height}px`});
      if (fade) player.canvas.classList.add('fade');
      el.append(player.canvas);
      player.metre = height / span;
      return player;
    }
  };
}

/** Film across the picture, with holes along both edges. */
export function film(on, {y, height, x = 0, width = W}) {
  const el = h('div.film', {style: {left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`}}, h('div.holes.top'), h('div.holes.bottom'));
  on.append(el);
  return el;
}

/**
 * The last card, the same in every reel: the name, what it is, three facts, what comes tomorrow, and some of the
 * people of the app's first visit. Returns the second it ends.
 */
/** Where the code lives. The last card of every film shows it, because a link in a TikTok caption cannot be pressed. */
export const REPO = 'github.com/hamzakalid/3d-obj';

export function endCard(reel, {at, day, of = 7, next, nextLabel = `Tomorrow · Day ${day + 1}`, follow = 'Follow for one feature a day', people = ['chef', 'reader', 'dancer', 'grandma'], link = REPO, beats = 8}) {
  const on = paper(reel, {color: '#efefeb', at});
  slate(reel, on, {day, of});
  const t = at + .3;
  const mark = h('p.wordmark', {style: {left: '58px', top: '296px', fontSize: '186px'}}, 'Anybody');
  on.append(mark);
  reel.set(mark, {wght: 800}).fromTo(mark, {wdth: 50, y: 60, o: 0}, {wdth: 100, y: 0, o: 1}, t, .7, E.spring).to(mark, {wdth: 106}, t + .8, b(beats) - 1.2, E.io3).cue('hit', t);
  const tag = h('p.sub', {style: {left: '64px', top: '500px'}}, 'Type a few words. Get a 3D person.');
  on.append(tag);
  reel.from(tag, {y: 40, o: 0}, t + .25, .45).show(tag, t + .25);
  const facts = h('div.facts', {style: {left: '64px', top: '594px'}}, ['One web page', 'Nothing to install', 'Open source'].map(text => h('div', h('span.tick'), h('span', text))));
  on.append(facts);
  [...facts.children].forEach((row, i) => {
    const when = at + b(2 + i);
    reel.show(row, when).from(row, {x: -50, o: 0}, when, .3, E.expo).cue('tick', when);
    pencil(reel, row.firstChild, {x: 0, y: 0, w: 46, h: 46}, {at: when + .08, dur: .22, kind: 'tick', pad: [0, 0], width: 8, sound: null});
  });
  const where = h('p.link', {style: {left: '132px', top: '808px'}}, link);
  on.append(where);
  reel.show(where, at + b(4.5)).from(where, {x: -50, o: 0}, at + b(4.5), .3, E.expo);
  const under = boxOf(where, on);
  const rule = h('b.rule', {style: {left: `${under.x}px`, top: `${under.y + under.h + 2}px`, width: `${under.w}px`}});
  on.append(rule);
  reel.show(rule, at + b(4.5) + .12).from(rule, {sx: 0}, at + b(4.5) + .12, .35, E.expo).cue('pencil', at + b(4.5) + .12, {dur: .35});
  const band = film(on, {y: 892, height: 236});
  band.classList.add('band');
  band.append(h('div.small', nextLabel), h('div.big', next), h('div.follow', follow));
  reel.from(band, {x: W}, at + b(5.5), .5, E.expo).show(band, at + b(5.5)).cue('whoosh', at + b(5.5), {dur: .4});
  const line = h('div.lineup.layer');
  on.append(line);
  const metre = 264, feet = 1650;
  people.forEach((id, i) => {
    const p = LINEUP.find(l => l.id === id), k = metre / p.metre, x = 150 + i * (W - 300) / (people.length - 1);
    const img = h('img', {src: `/${p.file}`, style: {left: `${x - p.foot[0] * k}px`, top: `${feet - p.foot[1] * k}px`, width: `${p.width * k}px`, height: `${p.height * k}px`}});
    line.append(img);
    reel.wait(img.decode());
    reel.from(img, {y: 760}, at + .45 + i * .1, .6, E.spring);
  });
  return at + b(beats);
}

/**
 * The paper's ruler, as in the app: a mark every 10 cm from the floor up, and a red line at the person's height.
 * x: where the marks stand; floor: the picture's y of the floor; metre: pixels a metre.
 */
export function ruler(reel, on, {x = 0, floor, metre, cm, at, until = Infinity, top = 200, label = `${cm} cm`, width = W}) {
  const el = h('div.ruler.layer');
  on.append(el);
  reel.show(el, at, until + .4);
  for (let c = 10; floor - c / 100 * metre > 330; c += 10) {
    const big = c % 50 === 0, y = floor - c / 100 * metre, mark = h('i', {style: {left: `${x}px`, top: `${y - 1.5}px`, width: `${big ? 54 : 26}px`}});
    el.append(mark);
    reel.from(mark, {sx: 0}, at + c * .0022, .25, E.expo).to(mark, {sx: 0}, until + c * .001, .2, E.in3);
    if (big && c >= 50) {
      const n = h('span', {style: {left: `${x + 64}px`, top: `${y - 15}px`}}, String(c));
      el.append(n);
      reel.from(n, {o: 0}, at + c * .0022 + .1, .2).to(n, {o: 0}, until, .2);
    }
  }
  const y = floor - cm / 100 * metre, line = h('b', {style: {left: `${x}px`, top: `${y - 3}px`, width: `${width - x}px`}}), tag = h('em', {style: {right: `${W - 912}px`, top: `${y + 18}px`}}, label);
  el.append(line, tag);
  reel.from(line, {sx: 0}, at + .45, .5, E.expo).to(line, {sx: 0}, until, .25, E.in3).from(tag, {y: 24, o: 0}, at + .75, .3).to(tag, {o: 0}, until, .2).cue('pencil', at + .45, {dur: .4});
  return el;
}

/**
 * A contact sheet: black film with frames in rows, a number under each. cells[i].add(shot, meta, at) rolls a new
 * picture into frame i, as paper comes down; cells[i].box is where the frame lies in the picture.
 */
export function sheet(reel, on, {x = 64, y = 630, cols = 3, rows = 2, size = [260, 350], gap = 14, dir}) {
  const [cw, ch] = size, width = cols * cw + (cols - 1) * gap + 40, height = 46 + rows * (ch + 34) + 40;
  const el = film(on, {x, y, width, height}), cells = [];
  for (let i = 0; i < cols * rows; i++) {
    const cx = 20 + (i % cols) * (cw + gap), cy = 46 + Math.floor(i / cols) * (ch + 34), labels = [];
    const cell = h('div.cell', {style: {left: `${cx}px`, top: `${cy}px`, width: `${cw}px`, height: `${ch}px`}}), num = h('div.num', {style: {left: `${cx}px`, top: `${cy + ch + 5}px`, width: `${cw}px`}});
    el.append(cell, num);
    reel.hook(t => { let text = ''; for (const [at, label] of labels) if (t >= at) text = label; if (num.textContent !== text) num.textContent = text; });
    cells.push({el: cell, num, box: {x: x + cx, y: y + cy, w: cw, h: ch},
      add(shot, meta, at, {label, roll = .22} = {}) {
        const player = new Player(reel, `${dir}/${shot}`, meta), k = Math.max(cw / meta.width, ch / meta.height), frame = h('div.frame', player.canvas);
        Object.assign(player.canvas.style, {width: `${meta.width * k}px`, height: `${meta.height * k}px`, left: `${(cw - meta.width * k) / 2}px`, top: `${(ch - meta.height * k) / 2}px`});
        cell.append(frame);
        reel.show(frame, at).fromTo(frame, {cb: 100}, {cb: 0}, at, roll, E.out4);
        if (label != null) labels.push([at, String(label)]);
        const {span = 2.3, lookY = .95} = meta.facts ?? {};
        /** The spot on the floor under the person, in the picture, and how many pixels a metre is there. */
        const floor = {x: x + cx + (cw - meta.width * k) / 2 + meta.width / 2 * k, y: y + cy + (ch - meta.height * k) / 2 + (meta.height / 2 + lookY * meta.height / span) * k, metre: meta.height / span * k};
        return {player, frame, floor};
      }});
  }
  return {el, cells, width, height};
}

/** A button of the app. press(at) pushes it. */
export function button(reel, on, {x, y, label, dark = true}) {
  const el = h(`div.btn${dark ? '.dark' : ''}`, {style: {left: `${x}px`, top: `${y}px`}}, label);
  on.append(el);
  return {el, press(at) { reel.to(el, {s: .9}, at - .07, .07, E.out2).to(el, {s: 1}, at, .3, E.spring).cue('tick', at - .05); return this; }};
}

/** Words that change at given seconds: says(reel, el, [[0, '6 people'], [4.5, '12 people']]). The element twitches when they do. */
export function says(reel, el, steps) {
  let last = null;
  reel.hook(t => { let text = ''; for (const [at, words] of steps) if (t >= at) text = words; if (text !== last) el.textContent = last = text; });
  for (const [at] of steps.slice(1)) reel.fromTo(el, {s: 1.18}, {s: 1}, at, .3, E.expo);
  return el;
}
