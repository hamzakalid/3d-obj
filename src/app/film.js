// The film strip: the movement on the stage in six frames with a playhead to drag, and some others to try.
import {drawLoop, h, icon, iconButton, relabel, sideways} from './dom.js';
import {copyOf} from './likeness.js';
import {movesFor} from './reader.js';
import {fits} from './wardrobe.js';

const SPEEDS = [.25, .5, 1, 1.5, 2];
// One of each kind of thing people do, found by what the catalogue says about its movements.
const SHORT = {guitar: 'Guitar', phone: 'Phone call', think: 'Thinking'}; // instead of names that are too long for a picture
const TRY = ['walk', 'wave', 'sit', 'dance', 'guitar', 'phone', 'clap', 'run', 'laugh', 'think', 'jump', 'drink'];

/** Play and speed, as they stand on the film strip and, on a phone, in the panel of moves. */
export function playButtons(viewer) {
  const play = iconButton('Pause', 'pause', () => viewer.setPlaying(!viewer.playing)), speed = h('button.speed', {type: 'button', onclick: () => {
    viewer.speed = SPEEDS[(SPEEDS.indexOf(viewer.speed) + 1) % SPEEDS.length];
  }});
  play.classList.add('main');
  const draw = () => {
    relabel(play, viewer.playing ? 'Pause' : 'Play', viewer.playing ? 'pause' : 'play');
    speed.textContent = `${Number(viewer.speed.toFixed(2))}×`;
    speed.setAttribute('aria-label', `Speed: ${Number(viewer.speed.toFixed(2))} times. Press to change it.`);
    speed.title = 'Change the speed';
  };
  viewer.addEventListener('play', draw);
  draw();
  return [play, speed];
}

export function filmStrip(app) {
  const {store, viewer, thumb, likeness, catalogues: {anim}} = app;
  const strip = h('div.strip'), head = h('i.playhead'), name = h('span'), time = h('span.time');
  const gate = h('div.gate', {
    role: 'slider', tabIndex: 0, 'aria-label': 'Moment in the movement', 'aria-valuemin': 0,
    onkeydown: e => {
      const step = {ArrowLeft: -.1, ArrowRight: .1, ArrowDown: -.1, ArrowUp: .1, PageDown: -1, PageUp: 1, Home: -1e9, End: 1e9}[e.key], now = viewer.moment;
      if (!step || !now) return;
      e.preventDefault();
      viewer.setPlaying(false);
      viewer.seek(Math.min(now.clip.duration, Math.max(0, now.time + step)));
      place();
    },
    onpointerdown: e => {
      if (finger !== null) return;
      gate.setPointerCapture(finger = e.pointerId);
      resume = viewer.playing;
      viewer.setPlaying(false);
      drag(e);
    },
    onpointermove: e => { if (e.pointerId === finger) drag(e); },
    onlostpointercapture: e => { // let go, or taken away by the system
      if (e.pointerId !== finger) return;
      finger = null;
      if (resume) viewer.setPlaying(true);
    }
  }, h('div.frames', strip, head), h('div.label', name, time));
  let resume = false, finger = null;
  const drag = e => {
    const {left, width} = strip.getBoundingClientRect(), now = viewer.moment;
    if (now) viewer.seek(Math.min(.999, Math.max(0, (e.clientX - left) / width)) * now.clip.duration);
    place();
  };
  /** Moves the playhead to where the movement is. */
  let last = '';
  const place = () => {
    const now = viewer.moment;
    if (!now) return;
    const {time: at, clip: {duration}} = now;
    head.style.transform = `translateX(${(at / duration * strip.offsetWidth).toFixed(1)}px)`;
    const text = `${at.toFixed(1)} of ${duration.toFixed(1)} s`;
    if (text === last || (last && viewer.playing && document.activeElement !== gate)) return;
    last = text;
    gate.setAttribute('aria-valuemax', duration.toFixed(1));
    gate.setAttribute('aria-valuenow', at.toFixed(1));
    gate.setAttribute('aria-valuetext', text);
  };
  viewer.each(place);

  const cell = ([word, item]) => {
    const button = h('button.cell', {type: 'button', title: item.name, 'data-id': item.id, onclick: () => { store.edit(s => { s.animation = item.id; }); drawLoop(button.firstChild); }},
      h('span.mark', h('span.shot.on-paper', h('span', {style: thumb('anim', item.id) ?? ''}))), h('span.name', SHORT[word] ?? item.name));
    return button;
  };
  const more = sideways(h('div.more'));
  const all = h('button.all', {type: 'button', onclick: () => app.open('moves')}, icon('grid'), `All ${movesFor(anim, {}).length}`);
  const node = h('section.reel.film.on-film', {'aria-label': 'Movement'}, h('div.holes'), h('div.lane', h('div.deck', playButtons(viewer)), gate, more, all), h('div.holes'));

  let shown = '';
  return {
    node, place,
    sync({spec}) {
      const now = anim.find(i => i.id === spec.animation), sex = spec.gender >= .5 ? 'male' : 'female';
      name.textContent = now?.name ?? '';
      if (shown !== sex) {
        shown = sex;
        const list = TRY.map(word => [word, anim.find(i => fits(i, spec.gender) && i.keywords?.includes(word))]);
        more.replaceChildren(...list.filter(([, item], n) => item && list.findIndex(([, i]) => i === item) === n).map(cell));
      }
      for (const c of more.children) {
        const on = c.dataset.id === spec.animation;
        c.setAttribute('aria-pressed', on);
        c.firstChild.classList.toggle('on', on);
      }
    },
    /** The pictures of this very person. */
    draw() {
      const {frames} = likeness.pictures;
      if (frames.length) strip.replaceChildren(...frames.map(f => h('span.shot', copyOf(f))));
      time.textContent = viewer.moment ? `${viewer.moment.clip.duration.toFixed(1)} s` : '';
      last = '';
      place();
    }
  };
}
