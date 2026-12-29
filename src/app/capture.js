// Where a movement is made of what a camera sees: somebody's face, their body or both. At once, while the camera looks and the person on
// the stage does the same; or from a part of a film that is cut to what is wanted. Pictures are read on this device and let go of at once:
// only the movement stays (src/capture, src/lib/moves.js).
import {FOLLOW, HANDS, Live, movementFrom} from '../capture/take.js';
import {nameOf} from '../motion/import.js';
import {MOST_SECONDS} from '../motion/pose.js';
import {controls} from './controls.js';
import {coarse, h, icon, iconButton} from './dom.js';
import {framed} from './share.js';

const COUNT = 3, LEAST = .5, STEP = 1 / 30; // seconds before the camera's pictures count; that a part of a film has to last; between two pictures of a film
const cameraTrouble = ({name}) => (/NotFound|Overconstrained/.test(name) ? 'No camera was found. Choose a film instead.'
  : /NotReadable|Abort/.test(name) ? 'The camera is in use by another program. Close that one and try again, or choose a film.'
    : framed ? 'The page around this one does not let the camera through. Film with the camera of the phone instead, or choose a film.'
      : 'This page may not use the camera. Allow it in the settings of the browser for this page, or choose a film.');
const clock = seconds => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
/** Until something of `types` happens to it, or `ms` have passed. */
const once = (target, types, ms) => new Promise(done => {
  const end = () => { clearTimeout(timer); for (const type of types) target.removeEventListener(type, end); done(); }, timer = setTimeout(end, ms);
  for (const type of types) target.addEventListener(type, end);
});

/** app: the App; back(): leaves the room. Returns {node, open(), close()}. */
export function captureRoom(app, {back}) {
  const {viewer, store, library} = app, {human} = viewer, ui = controls(store);
  let follow = 'both', hands = 'loose', facing = 'user', source = null, stream = null, film = null, see = null, seeFor = null, live = null;
  let taking = null, counting = 0, busy = false, job = 0, last = 0, fresh = false, unfollow = null, from = 0, to = 0, refused = false, playing = 0;

  // A camera in front of somebody is a mirror to them; a film shows people as they are.
  const mirrors = {camera: true, film: false}, mirror = () => mirrors[source === 'film' ? 'film' : 'camera'];

  const video = h('video', {playsInline: true, muted: true, 'aria-label': 'What the camera sees'}), lines = h('canvas', {'aria-hidden': 'true'});
  const number = h('b.count', {'aria-hidden': 'true', hidden: true}), screen = h('div.screen', {hidden: true}, video, lines, number);
  const told = h('p.small', {role: 'status'}), tell = (words, wrong = false) => { told.textContent = words; told.classList.toggle('wrong', wrong); };
  const files = props => h('input.sr', {type: 'file', accept: 'video/*', tabIndex: -1, 'aria-hidden': 'true', onchange: e => { const [file] = e.target.files; e.target.value = ''; if (file) open(file); }, ...props});
  const chooser = files(), filmer = files({capture: 'user'});

  const camera = h('button.button.solid', {type: 'button', onclick: () => (refused && coarse.matches ? filmer.click() : look())}, icon('camera'), 'Open the camera');
  const choose = h('button.button', {type: 'button', onclick: () => chooser.click()}, icon('picture'), 'Choose a film');
  const record = h('button.button.solid', {type: 'button', onclick: () => (taking || counting ? stop() : begin())}, icon('record'), h('span', 'Record'));
  const turn = iconButton('Use the other camera', 'turn', () => { facing = facing === 'user' ? 'environment' : 'user'; mirrors.camera = facing === 'user'; mirrored.sync(); look(); });
  const calm = h('button.button', {type: 'button', onclick: () => { live?.calm(); tell('This is the face at rest now.'); }}, 'My face is at rest');
  const make = h('button.button.solid', {type: 'button', onclick: () => (busy ? stop() : cutFilm())}, icon('check'), h('span', 'Make the movement'));
  const preview = h('button.button', {type: 'button', onclick: () => playPart()}, icon('play'), 'Play this part');
  const close = h('button.link', {type: 'button', onclick: () => { end(); draw(); camera.focus(); }}, 'Close it');

  const following = ui.choice({label: 'Follow', options: FOLLOW, get: () => follow, choose: value => { follow = value; again(); }});
  const holding = ui.choice({label: 'Hands', options: HANDS, get: () => hands, choose: value => { hands = value; again(); }});
  const mirrored = ui.toggle({label: 'As in a mirror', hint: 'Your right hand moves theirs on the right', get: () => mirror(), set: on => { mirrors[source === 'film' ? 'film' : 'camera'] = on; again(); }});
  // The part of a film that counts: where it begins and where it ends.
  const edge = (label, get, set) => {
    const input = h('input', {type: 'range', min: 0, max: 1, step: .05, 'aria-label': label, oninput: () => { set(Number(input.value)); part(); video.currentTime = get(); }});
    return input;
  };
  const start = edge('The part begins', () => from, value => { from = Math.min(value, video.duration - LEAST); to = Math.min(Math.max(to, from + LEAST), from + MOST_SECONDS); });
  const finish = edge('The part ends', () => to, value => { to = Math.max(value, LEAST); from = Math.max(Math.min(from, to - LEAST), to - MOST_SECONDS); });
  const span = h('output.small'), cut = h('div.cut', {hidden: true}, h('label', h('span', 'From'), start), h('label', h('span', 'To'), finish), span);
  function part() {
    start.value = from;
    finish.value = to;
    span.textContent = `${clock(from)} to ${clock(to)}: ${(to - from).toFixed(1)} seconds`;
    for (const input of [start, finish]) input.setAttribute('aria-valuetext', clock(Number(input.value)));
  }

  const acts = h('div.row.wrap.acts', camera, choose, record, make, preview, turn, calm, close);
  const top = h('div.top',
    h('div.row.back', h('button.link', {type: 'button', onclick: () => back()}, '‹ All moves'), h('h3', 'A movement from a camera')),
    h('p.soft.small.lead', 'Open the camera and move: they move with you, and what is recorded stays as a movement. Or choose a film, cut it to the part you want, and they do what is done in it.'));
  const scroll = h('div.scroll', screen, cut, acts, told, following.node, holding.node, mirrored.node, chooser, filmer,
    h('p.soft.small', 'One person, all of them in the picture, works best. Pictures are read on this device and not kept; only the movement is.'));
  const node = h('div.capture', top, scroll);

  function draw() {
    const on = source === 'camera', filmed = source === 'film', counted = taking || counting;
    screen.hidden = !source;
    cut.hidden = !filmed || busy; // while a film is read, what is told about it is in sight instead
    camera.hidden = choose.hidden = Boolean(source);
    record.hidden = !on;
    record.replaceChildren(icon(counted ? 'stop' : 'record'), h('span', taking ? 'Stop' : counting ? 'Wait' : 'Record'));
    record.classList.toggle('on', Boolean(taking));
    turn.hidden = !on || Boolean(counted) || !turn.dataset.more;
    calm.hidden = !on || follow === 'body';
    make.hidden = preview.hidden = !filmed;
    make.replaceChildren(icon(busy ? 'stop' : 'check'), h('span', busy ? 'Stop' : 'Make the movement'));
    preview.disabled = busy;
    close.hidden = !source || busy || Boolean(counted);
    camera.replaceChildren(icon('camera'), refused && coarse.matches ? 'Film with the camera' : 'Open the camera');
    video.classList.toggle('mirror', mirror());
    lines.classList.toggle('mirror', mirror());
    for (const box of [following.node, holding.node, mirrored.input]) box.disabled = busy || Boolean(counted);
    holding.node.hidden = follow === 'face';
    following.sync();
    holding.sync();
    mirrored.sync();
  }

  /** What the trackers see, drawn over the picture: the lines of a body, the edge of a face. */
  function sketch(seen) {
    const g = lines.getContext('2d'), w = lines.width = video.videoWidth || 1, hgt = lines.height = video.videoHeight || 1;
    g.clearRect(0, 0, w, hgt);
    g.lineWidth = Math.max(2, w / 160);
    g.lineCap = 'round';
    g.strokeStyle = 'rgb(255 255 255 / .9)';
    if (seen.image) {
      g.beginPath();
      for (const [a, b] of bones) if (seen.world[a][3] > .4 && seen.world[b][3] > .4) { g.moveTo(seen.image[a][0] * w, seen.image[a][1] * hgt); g.lineTo(seen.image[b][0] * w, seen.image[b][1] * hgt); }
      g.stroke();
    }
    if (seen.face) {
      g.fillStyle = 'rgb(255 255 255 / .8)';
      for (let i = 0; i < seen.face.length; i += 7) g.fillRect(seen.face[i].x * w - 1, seen.face[i].y * hgt - 1, 2.5, 2.5);
    }
  }
  let bones = [];

  /** The trackers for what is followed now, fetched when first asked for. */
  async function ready() {
    if (seeFor !== follow) {
      const before = told.textContent, fetching = `Fetching what follows a ${follow === 'face' ? 'face' : 'body'}: once, about ${follow === 'face' ? 20 : follow === 'body' ? 25 : 30} MB…`, wanted = follow;
      tell(fetching);
      const track = await import('../capture/track.js');
      bones = track.BONES;
      const made = await track.watch(wanted);
      if (wanted !== follow) return ready();
      [see, seeFor] = [made, wanted];
      if (told.textContent === fetching) tell(before);
    }
    live = new Live(await library.body(), {follow, mirror: mirror(), hands});
    if (follow !== 'body') library.face('sculpt').catch(() => {});
    return see;
  }
  /** The stage shows what is followed: the face from close by, or all of the person. */
  const frame = () => { if (!app.stage.zoomed) viewer.look(follow === 'face' ? 'face' : 'body'); };
  /** Something was chosen anew: what is followed, or how. */
  function again() {
    draw();
    if (source) frame();
    if (!source || busy) return;
    const mine = job;
    ready().then(() => { if (mine === job) draw(); }, trouble);
  }
  function trouble(error) {
    console.warn(error);
    tell(error?.told ? error.message : 'What follows somebody with its eyes could not be fetched. Is the device online? Then try once more.', true);
  }

  /** The person on the stage does what was seen. */
  function show({pose, face}) {
    human.player.live = pose;
    human.seen = face;
    if (!viewer.playing) { human.update(0); viewer.stage.stirred = true; }
  }
  function free() {
    if (human.player) human.player.live = null;
    human.seen = null;
    if (!viewer.playing && human.figure) { human.update(0); viewer.stage.stirred = true; }
  }

  /** The camera, live. */
  async function look() {
    end();
    const mine = ++job;
    tell('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera'), {name: 'NotAllowedError'});
      const got = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: facing, width: {ideal: 960}, height: {ideal: 720}}});
      if (mine !== job) return got.getTracks().forEach(t => t.stop());
      stream = video.srcObject = got;
      source = 'camera';
      refused = false;
      draw();
      await video.play().catch(() => {});
      const cameras = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput');
      if (cameras.length > 1) turn.dataset.more = 'yes';
      await ready();
      if (mine !== job) return;
      draw();
      frame();
      tell(follow === 'face' ? 'Move your face: they do the same.' : 'Step back until all of you is in the picture, and move: they do the same.');
      const arrived = () => { fresh = true; if (mine === job && video.requestVideoFrameCallback) video.requestVideoFrameCallback(arrived); };
      arrived();
      unfollow = viewer.each(() => {
        if (mine !== job || !see || video.readyState < 2 || (!fresh && video.requestVideoFrameCallback)) return;
        fresh = false;
        const now = performance.now(), dt = last ? Math.min(.2, (now - last) / 1000) : STEP, seen = see(video);
        last = now;
        sketch(seen);
        if (taking) {
          taking.push({t: now / 1000, world: seen.world, image: seen.image, shapes: seen.shapes, head: seen.head});
          if (now / 1000 - taking[0].t >= MOST_SECONDS) stop();
        }
        show(live.step(seen, dt));
      });
      record.focus({preventScroll: true});
    } catch (error) {
      if (mine !== job) return;
      end();
      if (error?.name && /NotAllowed|NotFound|Overconstrained|NotReadable|Abort|Security/.test(error.name)) {
        refused = !/NotFound|Overconstrained/.test(error.name);
        tell(cameraTrouble(error), true);
      } else trouble(error);
      draw();
    }
  }

  /** Counts down, so that there is time to step back, and then keeps what is seen. */
  async function begin() {
    const mine = job;
    for (counting = COUNT; counting > 0; counting--) {
      number.hidden = false;
      number.textContent = counting;
      draw();
      tell(`Recording in ${counting}…`);
      await new Promise(next => setTimeout(next, 1000));
      if (mine !== job || !counting) { number.hidden = true; return draw(); }
    }
    number.hidden = true;
    counting = 0;
    taking = [];
    scroll.scrollTop = 0;
    tell('Recording. Stop when it is done.');
    draw();
  }

  /** Ends a recording, a countdown or the reading of a film. What was recorded becomes a movement. */
  function stop() {
    if (busy) { busy = false; return; }
    if (counting) { counting = 0; number.hidden = true; tell(''); return draw(); }
    const frames = taking;
    taking = null;
    draw();
    if (frames) keep(frames, `From the camera ${numberOf('From the camera')}`, video.videoWidth / video.videoHeight);
  }
  const numberOf = prefix => 1 + app.catalogues.anim.filter(i => i.category === 'own' && i.name.startsWith(prefix)).length;

  /** A film that somebody chose: shown, with all of it as the part that counts, or its first minute. */
  async function open(file) {
    end();
    const mine = ++job;
    tell('');
    source = 'film';
    film = file;
    video.src = URL.createObjectURL(file);
    draw();
    await once(video, ['loadeddata', 'error'], 8000);
    if (mine !== job) return;
    if (!(video.duration > 0) || !video.videoWidth) {
      end();
      draw();
      return tell('This film could not be opened here. Record a short one with the camera of the phone, or save it as MP4.', true);
    }
    const whole = Number.isFinite(video.duration) ? video.duration : MOST_SECONDS;
    [from, to] = [0, Math.min(whole, MOST_SECONDS)];
    for (const input of [start, finish]) input.max = Math.floor(whole * 20) / 20;
    part();
    draw();
    tell(whole > MOST_SECONDS ? 'Choose the part that counts: up to a minute.' : 'Cut it to the part that counts, then make the movement.');
    make.focus({preventScroll: true});
    frame();
    ready().catch(trouble);
  }
  async function playPart() {
    const mine = ++playing;
    video.currentTime = from;
    await video.play().catch(() => {});
    const watchIt = () => { if (mine !== playing || source !== 'film') return; if (video.currentTime >= to || video.ended) video.pause(); else requestAnimationFrame(watchIt); };
    watchIt();
  }

  /** The part of the film, picture by picture: the trackers see each one, the person on the stage does the same, and a movement is made of it. */
  async function cutFilm() {
    const mine = job, frames = [];
    playing++;
    video.pause();
    busy = true;
    draw();
    scroll.scrollTop = 0;
    try {
      await ready();
      const count = Math.max(2, Math.round((to - from) / STEP) + 1);
      for (let i = 0; i < count && busy && mine === job; i++) {
        const t = Math.min(from + i * STEP, video.duration - .001);
        video.currentTime = t;
        await once(video, ['seeked', 'error'], 3000);
        if (mine !== job) return;
        const seen = see(video);
        sketch(seen);
        frames.push({t: from + i * STEP, world: seen.world, image: seen.image, shapes: seen.shapes, head: seen.head});
        show(live.step(seen, STEP));
        tell(`Looking at the film: ${Math.round(100 * (i + 1) / count)} %`);
        await new Promise(requestAnimationFrame);
      }
      const whole = busy;
      busy = false;
      if (mine !== job) return;
      if (!whole && frames.length < 15) { free(); draw(); return tell('Stopped.'); }
      await keep(frames, nameOf(film.name.replace(/\.[a-z0-9]{2,4}$/i, '')), video.videoWidth / video.videoHeight);
    } catch (error) {
      busy = false;
      free();
      trouble(error);
    }
    draw();
  }

  /** What was seen becomes a movement of the person's own, and they do it. */
  async function keep(frames, name, aspect) {
    tell('Making the movement…');
    await new Promise(next => setTimeout(next, 30));
    try {
      const move = movementFrom(await library.body(), frames, {follow, mirror: mirror(), hands, aspect, name}), about = await app.keepCapture(move);
      free();
      tell(`“${about.name}” is here: ${about.loop ? 'it repeats' : 'it plays once'}, ${about.seconds < 10 ? about.seconds.toFixed(1) : Math.round(about.seconds)} seconds${about.face ? ', with the face' : ''}. It is with your moves.`);
    } catch (error) {
      free();
      tell(error?.told ? error.message : 'No movement could be made of this. Another film may work.', true);
      if (!error?.told) console.warn(error);
    }
  }

  /** Lets go of the camera or the film, and of the person. */
  function end() {
    job++;
    playing++;
    unfollow?.();
    unfollow = taking = null;
    counting = last = 0;
    busy = false;
    number.hidden = true;
    stream?.getTracks().forEach(t => t.stop());
    stream = video.srcObject = null;
    if (source === 'film') { URL.revokeObjectURL(video.src); video.removeAttribute('src'); video.load(); }
    source = film = live = null;
    free();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { end(); draw(); } }); // no camera runs that nobody sees

  draw();
  return {node, open() { draw(); (camera.hidden ? record : camera).focus({preventScroll: true}); }, close() { end(); tell(''); draw(); }, film: open};
}
