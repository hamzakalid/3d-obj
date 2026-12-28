// The room where somebody is built from photos: scan the head from all sides with the camera, or choose photos or a film of it,
// say what they cannot tell, and build.
// The pictures are read on this device and let go of afterwards; only the skin that was taken from it is kept (src/lib/photos.js).
import './css/desk.css';
import './css/photo.css';
import {countSheets, forgetSheets} from '../lib/photos.js';
import {PhotoReader, personOf} from '../photo/reader.js';
import {nearestView, offBy, viewAt, VIEWS} from '../photo/views.js';
import {photoWords} from '../photo/words.js';
import {packLink} from './character.js';
import {controls} from './controls.js';
import {room} from './dialogs.js';
import {coarse, h, icon, iconButton} from './dom.js';
import {sayHeight} from './panels/body.js';
import {newSeed} from './reader.js';
import {framed} from './share.js';

const MOST = 2048, SMALL = 512, HEAD = 1600; // pixels to a side: of a photo that is read, of a film's picture while the head is followed, and of what is kept of a head
const HINTS = {
  front: 'Look straight ahead with a calm face and closed lips, in even light. Take off glasses, and keep hair out of the face.',
  half: 'The head turned halfway to this side. The nose and the cheek come out better with it.',
  far: 'The head turned far to this side. It gives the ear, the jaw and the side of the nose.',
  up: 'The chin lifted a little. It shows the skin under the nose and under the chin.',
  all: 'One photo from the front is enough. For a scan of the whole face, turn the head slowly to one side, then to the other, then lift the chin: every view adds detail.'
};
const hintOf = id => HINTS[id === 'front' || id === 'up' ? id : id.startsWith('far') ? 'far' : 'half'];
const BUILDS = {slim: ['Slim', {weight: -.9, muscle: .2}], average: ['Average', {weight: 0, muscle: .2}], strong: ['Strong', {weight: .4, muscle: .9}], heavy: ['Heavy', {weight: 1.4, muscle: .2}]};
const TROUBLE = {
  film: 'This film could not be opened. Record a short one with the camera of the phone, or choose photos instead.',
  front: 'No view from the front was found. Look straight into the camera first, then turn the head.',
  none: 'There is no face to be found in this photo. Take one that shows the whole face, from the front.',
  small: 'The face is too small in this photo. Come closer, or cut the photo to the head.',
  dark: 'This photo is too dark to read the face. Turn to a window or a lamp and take another one.',
  skin: 'Too little skin can be seen in this photo. Take one without a mask, a hand or hair in front of the face.',
  open: 'This picture could not be opened. Save it as JPEG or PNG and choose it again.'
};
const cameraTrouble = ({name}) => (/NotFound|Overconstrained/.test(name) ? 'No camera was found. Choose a photo instead.'
  : /NotReadable|Abort/.test(name) ? 'The camera is in use by another program. Close that one and try again, or choose a photo.'
    : framed ? 'The page around this one does not let the camera through. Choose a photo instead, or open this app in its own tab.'
      : 'This page may not use the camera. Allow it in the settings of the browser for this page, or choose a photo.');

/** A picture file, or what a video shows, as a canvas that is not too large to work with. */
function canvasFrom(source, width, height, canvas = document.createElement('canvas')) {
  const k = Math.min(1, MOST / Math.max(width, height));
  Object.assign(canvas, {width: Math.round(width * k), height: Math.round(height * k)});
  const g = canvas.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
async function opened(file) {
  const bitmap = await createImageBitmap(file, {imageOrientation: 'from-image'});
  try { return canvasFrom(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}
const pictureOf = canvas => ({data: canvas.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width, height: canvas.height});
/** A smaller copy of a canvas for following a head, and how much smaller it is. */
function smallOf(canvas, into) {
  const k = Math.min(1, SMALL / Math.max(canvas.width, canvas.height));
  Object.assign(into, {width: Math.round(canvas.width * k), height: Math.round(canvas.height * k)});
  into.getContext('2d', {willReadFrequently: true}).drawImage(canvas, 0, 0, into.width, into.height);
  return k;
}
/** The part of a canvas around a head, with the hair and the shoulders that are read too. box: of the head, in pixels of the canvas. */
function headOf(canvas, [x0, y0, x1]) {
  const d = x1 - x0, cx = (x0 + x1) / 2, cy = y0 + d / 2 + d * .25, half = d * 1.2;
  const left = Math.max(0, Math.round(cx - half)), top = Math.max(0, Math.round(cy - half)), right = Math.min(canvas.width, Math.round(cx + half)), bottom = Math.min(canvas.height, Math.round(cy + half));
  const k = Math.min(1, HEAD / Math.max(right - left, bottom - top)), out = Object.assign(document.createElement('canvas'), {width: Math.round((right - left) * k), height: Math.round((bottom - top) * k)});
  const g = out.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, left, top, right - left, bottom - top, 0, 0, out.width, out.height);
  return out;
}
/** How crisp a picture is inside a box: more for a head that holds still. */
function crispness({data, width, height}, [x0, y0, x1, y1]) {
  const left = Math.max(1, Math.round(x0 + (x1 - x0) * .25)), right = Math.min(width - 2, Math.round(x1 - (x1 - x0) * .25)), top = Math.max(1, Math.round(y0 + (y1 - y0) * .25)), bottom = Math.min(height - 2, Math.round(y1 - (y1 - y0) * .2));
  let sum = 0, count = 0;
  for (let y = top; y < bottom; y += 2) for (let x = left; x < right; x += 2) {
    const o = (y * width + x) * 4 + 1, d = 4 * data[o] - data[o - 4] - data[o + 4] - data[o - width * 4] - data[o + width * 4];
    sum += d * d;
    count++;
  }
  return count ? sum / count : 0;
}

/** studio(): the app, once it is there; enter(who): puts somebody on the stage, and resolves true once they are there. */
export function photoDesk({studio, enter, say}) {
  const {node, body, open: show, close} = room('Build somebody from photos', 'photo');
  const shots = new Map(); // view -> {canvas, looked, turn, off, trouble, reading}
  const about = {gender: null, age: 30, heightCm: null, build: 'average', agreed: false};
  let showing = null, wanted = 'front', stream = null, filming = false, refused = false, facing = 'user', reader = null, job = 0, busy = false;

  const readerOf = async () => reader ??= new PhotoReader((await studio()).library);

  // The picture

  const video = h('video', {playsInline: true, muted: true, autoplay: true}), still = h('canvas'), oval = h('i.oval', {'aria-hidden': 'true'});
  const empty = h('div.empty', icon('face'), h('p', coarse.matches ? 'Scan the head with the camera, or choose photos of it.' : 'Scan the head with the camera, choose photos of it, or drop them here.'));
  const prompt = h('p.prompt', {role: 'status'}), way = h('i.way', {'aria-hidden': 'true'}), dots = new Map(VIEWS.map(v => [v.id, h('i', {title: v.name})]));
  const stations = h('div.stations', {'aria-hidden': 'true'}, ['far-right', 'right', 'front', 'up', 'left', 'far-left'].map(id => dots.get(id)));
  const guide = h('div.guide', {hidden: true}, stations, way, prompt);
  const frame = h('div.frame', empty, video, still, oval, guide), told = h('p.told', {role: 'status'}), wrong = h('p.wrong', {role: 'alert'});
  const files = (props = {}) => h('input.sr', {type: 'file', accept: 'image/*', tabIndex: -1, 'aria-hidden': 'true', onchange: e => { take([...e.target.files]); e.target.value = ''; }, ...props});
  // The second and third open the camera of a phone where the page may not: for one photo, and for a film of the head turning.
  const chooser = files({accept: 'image/*,video/*', multiple: true}), camera = files({capture: 'user'}), filmer = files({accept: 'video/*', capture: 'user'});
  const start = h('button.button.solid', {type: 'button', onclick: () => (refused && coarse.matches ? filmer.click() : film())}, icon('camera'), h('span', 'Scan the head'));
  const choose = h('button.button', {type: 'button', onclick: () => chooser.click()}, icon('picture'), h('span', 'Choose photos'));
  const single = h('button.button', {type: 'button', hidden: true, onclick: () => camera.click()}, icon('camera'), 'Take a photo');
  const finish = h('button.button.solid', {type: 'button', onclick: () => ended()}, icon('check'), 'Use these views'), turn = iconButton('Use the other camera', 'turn', () => { facing = facing === 'user' ? 'environment' : 'user'; film(); });
  const stop = h('button.button', {type: 'button', onclick: () => { cut(); for (const [id, shot] of shots) if (!shot.looked) shots.delete(id); draw(); start.focus(); }}, 'Cancel');
  const remove = h('button.button', {type: 'button', onclick: () => { for (const [id, shot] of shots) if (shot === showing) shots.delete(id); showing = null; draw(); start.focus(); }}, icon('bin'), 'Remove');
  const hint = h('p.soft.small');
  const tabs = new Map(VIEWS.map(({id, name}) => [id, h('button.slot', {type: 'button', onclick: () => { if (stream || filming) return; wanted = id; showing = shots.get(id) ?? null; draw(); }}, h('span.mark', h('canvas', {width: 96, height: 120})), h('span', name))]));

  /** Gets the models while somebody is still looking for a good place to stand. */
  function ahead() { readerOf().then(r => r.load(part => { loaded = part; if (!stream) tell(); }).then(() => r.stand())).catch(() => {}); } // whoever reads a photo hears of it
  let loaded = 0;

  /** The camera, live: it follows the head and keeps the best picture from each side. */
  async function film() {
    wrong.textContent = '';
    cut();
    const mine = ++job;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera'), {name: 'NotAllowedError'});
      const got = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: facing, width: {ideal: 1920}, height: {ideal: 1440}}});
      if (mine !== job || !node.open) return got.getTracks().forEach(t => t.stop());
      stream = got;
      refused = false;
      video.srcObject = stream;
      video.classList.toggle('mirror', facing === 'user');
      await video.play().catch(() => {});
      const cameras = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput');
      turn.hidden = cameras.length < 2;
      showing = null;
      draw();
      finish.focus({preventScroll: true});
      const pause = ms => new Promise(next => setTimeout(next, ms));
      await watch(mine, async () => { await pause(40); while (mine === job && stream && video.readyState < 2) await pause(80); return mine === job && Boolean(stream); }, () => VIEWS.every(v => shots.has(v.id)));
      if (mine === job) ended();
    } catch (error) {
      if (mine !== job) return;
      console.warn(error);
      cut();
      refused = !/NotFound|Overconstrained/.test(error.name);
      draw();
      wrong.textContent = cameraTrouble(error);
    }
  }
  function cut() {
    job++;
    stream?.getTracks().forEach(t => t.stop());
    stream = video.srcObject = null;
    if (filming) { filming = false; URL.revokeObjectURL(video.src); video.removeAttribute('src'); video.load(); }
  }

  /** A film of a head that turns: looked through picture by picture, as the camera is. */
  async function scanFilm(file) {
    cut();
    const mine = ++job, once = (name, ms) => new Promise((done, fail) => { const end = () => { video.removeEventListener(name, good); video.removeEventListener('error', bad); clearTimeout(late); }, good = () => { end(); done(); }, bad = () => { end(); fail(new Error('film')); }, late = setTimeout(bad, ms); video.addEventListener(name, good); video.addEventListener('error', bad); });
    wrong.textContent = '';
    filming = true;
    showing = null;
    video.classList.remove('mirror');
    video.src = URL.createObjectURL(file);
    try {
      await once('loadedmetadata', 15000);
      if (!Number.isFinite(video.duration) || !video.videoWidth) throw new Error('film');
      const count = Math.round(Math.min(48, Math.max(8, video.duration / .22))), step = video.duration / count;
      let i = 0;
      draw();
      await watch(mine, async () => {
        if (i >= count || mine !== job) return false;
        told.textContent = `Looking through the film: ${Math.round(100 * i / count)} %`;
        video.currentTime = Math.min(video.duration - .03, (i++ + .5) * step);
        await once('seeked', 8000);
        return mine === job;
      }, () => false);
      if (mine === job) ended();
    } catch (error) {
      if (mine !== job) return;
      console.warn(error);
      cut();
      draw();
      wrong.textContent = TROUBLE.film;
    }
  }

  /** Follows the head through the pictures that next() brings, and keeps the best one of each view. enough(): no more are needed. */
  async function watch(mine, next, enough) {
    const reader = await readerOf(), whole = document.createElement('canvas'), small = document.createElement('canvas');
    prompt.textContent = 'Getting ready…';
    await reader.load(part => { loaded = part; if (mine === job) prompt.textContent = `Getting ready: ${Math.round(part * 100)} %`; });
    await reader.stand();
    let box = null, lost = 0;
    while (mine === job && await next()) {
      if (!video.videoWidth) continue;
      canvasFrom(video, video.videoWidth, video.videoHeight, whole);
      const k = smallOf(whole, small), picture = pictureOf(small), found = await reader.track(picture, box).catch(() => null);
      if (mine !== job) return;
      box = found?.box ?? null;
      lost = found ? 0 : lost + 1;
      if (found?.turn) keep(whole, found, picture, k);
      lead(found, picture, lost);
      if (enough()) return;
    }
  }

  /** Keeps a picture of a film if it shows its view better than what there is: nearer to where the view is, and crisper. */
  function keep(whole, {turn: [yaw, pitch], box, tall, sure}, picture, k) {
    const id = viewAt([yaw, pitch]), view = VIEWS.find(v => v.id === id);
    const x = (box[0] + box[2]) / 2 / picture.width, y = (box[1] + box[3]) / 2 / picture.height;
    if (!view || tall / k < 200 || Math.abs(x - .5) > .22 || Math.abs(y - .5) > .25) return; // too small, or half out of the picture
    const off = offBy(view, [yaw, pitch]), score = Math.log(crispness(picture, box) + 1) - (off / 9) ** 2 - sure / 2, had = shots.get(id);
    if (had && (had.looked || had.score >= score)) return;
    if (!had) navigator.vibrate?.(25);
    shots.set(id, {canvas: headOf(whole, box.map(v => v / k)), turn: [yaw, pitch], off, score});
    drawTabs();
  }

  /** Says what to do next while the head is followed. */
  function lead(found, picture, lost) {
    const next = VIEWS.find(v => !shots.has(v.id)), mirrored = video.classList.contains('mirror');
    for (const [id, dot] of dots) dot.classList.toggle('on', shots.has(id));
    for (const [id, dot] of dots) dot.classList.toggle('next', id === next?.id);
    stations.classList.toggle('mirror', mirrored);
    way.className = 'way';
    if (filming) return void (prompt.textContent = '');
    if (!found) return void (prompt.textContent = lost > 1 ? 'Bring the face into the oval.' : prompt.textContent);
    if (found.tall < .3 * picture.height) return void (prompt.textContent = 'Come a little closer.');
    if (!next) return void (prompt.textContent = 'Done.');
    if (next.id === 'front') prompt.textContent = 'Look straight into the camera.';
    else if (next.id === 'up') { prompt.textContent = 'Now lift the chin a little.'; way.classList.add('up'); }
    else {
      const far = next.id.startsWith('far'), back = Math.sign(found.turn[0]) === -Math.sign(next.yaw) && Math.abs(found.turn[0]) > 15;
      prompt.textContent = far && !back ? 'A little further, slowly.' : back ? 'Now slowly to the other side.' : 'Turn the head slowly this way.';
      way.classList.add((next.yaw > 0) !== mirrored ? 'right' : 'left');
    }
  }

  /** The film is over: what it gave is read in full, view by view. */
  async function ended() {
    cut();
    const fresh = [...shots].filter(([, shot]) => !shot.looked && !shot.trouble);
    if (!fresh.length || !shots.has('front')) {
      const none = !shots.has('front');
      if (none) for (const [id] of fresh) shots.delete(id);
      draw();
      if (none) wrong.textContent = TROUBLE.front;
      return;
    }
    showing = shots.get('front');
    draw();
    const mine = job;
    for (const [i, [id, shot]] of fresh.entries()) {
      if (mine !== job) return;
      shot.reading = true;
      showing = shot;
      draw();
      told.textContent = `Reading view ${i + 1} of ${fresh.length}…`;
      await read(shot);
      if (shot.trouble && id !== 'front') shots.delete(id); // a view that is no good is left out
    }
    if (mine !== job) return;
    showing = shots.get('front') ?? null;
    draw();
    const n = [...shots.values()].filter(s => s.looked).length, missing = VIEWS.filter(v => !shots.has(v.id)).map(v => v.name.toLowerCase());
    if (showing?.looked) told.textContent = `${n === 1 ? 'One view was' : `${n} views were`} read.${missing.length ? ` Not there yet: ${missing.join(', ')}. Scan again to add them, or build with what there is.` : ' The whole face is there.'}`;
  }

  /** Picture files and films: chosen, dropped or pasted. Each photo goes to the view that it shows. */
  async function take(list) {
    const film = list.find(f => f.type.startsWith('video/')), photos = list.filter(f => f.type.startsWith('image/')).slice(0, 12);
    if (film && !photos.length) return scanFilm(film);
    if (!photos.length) return;
    cut();
    wrong.textContent = '';
    const mine = job;
    for (const file of photos) {
      const canvas = await opened(file).catch(() => null);
      if (mine !== job) return;
      if (!canvas) { wrong.textContent = TROUBLE.open; continue; }
      const shot = showing = {canvas, reading: true};
      draw();
      await read(shot, true);
      if (mine !== job) return;
      if (shot.looked) {
        const view = VIEWS.find(v => v.id === viewAt(shot.turn)) ?? nearestView(shot.turn);
        shot.off = offBy(view, shot.turn);
        shots.set(view.id, shot);
        wanted = view.id;
      }
      draw();
    }
    const next = VIEWS.find(v => !shots.has(v.id));
    if (showing?.looked && photos.length === 1) told.textContent = `${remark(showing.looked)} It is the view “${VIEWS.find(v => shots.get(v.id) === showing)?.name}”.${next ? ` Next, if you like: ${next.name.toLowerCase()}.` : ''}`;
  }

  /** Reads a picture in full. cutting: it is a whole photo, of which only the head is kept. */
  async function read(shot, cutting = false) {
    try {
      const reader = await readerOf();
      await reader.load(part => { loaded = part; tell(); });
      loaded = 1;
      tell();
      await reader.stand();
      if (cutting) { // a look at a small copy finds the head, so that not all of a large photo has to be kept and sent around
        const small = document.createElement('canvas'), k = smallOf(shot.canvas, small), found = await reader.track(pictureOf(small)).catch(() => null);
        if (found && found.tall / k > 160) shot.canvas = headOf(shot.canvas, found.box.map(v => v / k));
      }
      const looked = await reader.look(pictureOf(shot.canvas));
      if (looked.trouble) shot.trouble = TROUBLE[looked.trouble];
      else Object.assign(shot, {looked, turn: looked.turn ?? [0, 0, 0]});
    } catch (error) {
      console.warn(error);
      shot.trouble = navigator.onLine === false || /fetch|load/i.test(error.message) ? 'What it takes to read photos could not be loaded. Check the connection and choose the photo again.' : 'This photo could not be read. A second try often works.';
    }
    shot.reading = false;
    if (showing === shot) draw();
  }

  const remark = ({shut, wide, others}) => (shut ? 'The face was read, but the eyes are closed: their colour is a guess.' : wide ? 'The face was read. With closed lips the mouth comes out better.'
    : others ? 'The largest face in the photo was read.' : 'The face was read.');
  function tell() {
    if (stream || filming) return;
    const shot = showing;
    told.textContent = !shot ? '' : shot.reading ? loaded < 1 ? `Getting ready to read faces: ${Math.round(loaded * 100)} %` : told.textContent.startsWith('Reading view') ? told.textContent : 'Reading the face…'
      : shot.looked ? remark(shot.looked) : '';
    if (shot?.trouble) wrong.textContent = shot.trouble;
  }

  /** The part of a photo around the head, with the points that were read. */
  function drawShot(canvas, {canvas: from, looked}, dots) {
    const {width: w, height: high} = canvas, g = canvas.getContext('2d'), box = looked?.box ?? [0, 0, from.width, from.height];
    const most = Math.min(from.width, from.height * w / high), wide = looked ? Math.min(most, Math.max(box[2] - box[0], (box[3] - box[1]) * w / high) * 1.12) : most, k = w / wide;
    const within = (middle, part, all) => Math.max(0, Math.min(all - part, middle - part / 2)), x = within((box[0] + box[2]) / 2, wide, from.width), y = within((box[1] + box[3]) / 2, high / k, from.height);
    g.drawImage(from, -x * k, -y * k, from.width * k, from.height * k);
    if (!looked || !dots) return;
    g.fillStyle = 'rgb(255 255 255 / .82)';
    for (let i = 0; i < looked.points.length; i += 2) {
      g.beginPath();
      g.arc((looked.points[i] - x) * k, (looked.points[i + 1] - y) * k, w / 420, 0, 7);
      g.fill();
    }
  }

  function drawTabs() {
    for (const [id, tab] of tabs) {
      const canvas = tab.querySelector('canvas'), shot = shots.get(id), on = shot ? shot === showing : !showing && id === wanted;
      tab.setAttribute('aria-pressed', on);
      tab.querySelector('.mark').classList.toggle('on', on);
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      if (shot) drawShot(canvas, shot);
      tab.classList.toggle('there', Boolean(shot));
      tab.classList.toggle('bad', Boolean(shot?.trouble));
    }
  }

  function draw() {
    const shot = showing, live = Boolean(stream) || filming;
    empty.hidden = live || Boolean(shot);
    video.hidden = !live;
    oval.hidden = !stream;
    guide.hidden = !live;
    still.hidden = live || !shot;
    frame.classList.toggle('reading', Boolean(shot?.reading) && !live);
    if (shot && !live) {
      const k = Math.min(2, devicePixelRatio || 1);
      Object.assign(still, {width: 480 * k, height: 600 * k});
      still.setAttribute('role', 'img');
      still.setAttribute('aria-label', 'The photo');
      drawShot(still, shot, true);
    }
    const any = shots.size > 0, phone = refused && coarse.matches;
    start.hidden = choose.hidden = live;
    single.hidden = live || !phone;
    start.classList.toggle('solid', !shots.get('front')?.looked);
    start.querySelector('span').textContent = phone ? 'Film the head turning' : any ? 'Scan again' : 'Scan the head';
    choose.querySelector('span').textContent = any ? 'Add photos' : 'Choose photos';
    remove.hidden = live || !shot || shot.reading;
    finish.hidden = stop.hidden = !live;
    finish.hidden ||= filming;
    if (!stream) turn.hidden = true;
    hint.textContent = live ? '' : any ? hintOf(wanted) : HINTS.all;
    drawTabs();
    if (!shot?.trouble && !live) wrong.textContent = '';
    tell();
  }

  // What a photo cannot tell

  const ui = controls({edit(change) { change(about); fill(); }, commit() {}}), heightOf = s => s.heightCm ?? {0: 164, 1: 177}[s.gender] ?? 170;
  const who = ui.choice({label: 'Who is on the photo?', options: [['0', 'A woman'], ['1', 'A man']], get: s => s.gender, choose: v => { about.gender = Number(v); missing.gender.textContent = ''; fill(); }});
  const parts = [who,
    ui.slider({label: 'Age', min: 18, max: 90, step: 1, get: s => s.age, set: (s, v) => { s.age = v; }, say: v => `${Math.round(v)} years`}),
    ui.slider({label: 'Height', min: 140, max: 210, step: 1, get: heightOf, set: (s, v) => { s.heightCm = v; }, say: sayHeight}),
    ui.choice({label: 'Build', options: Object.entries(BUILDS).map(([id, [name]]) => [id, name]), get: s => s.build, choose: v => { about.build = v; }})];
  const alert = () => h('p.wrong.small', {role: 'alert'}), missing = {gender: alert(), agreed: alert()};
  const agreed = h('input', {type: 'checkbox', onchange: () => { about.agreed = agreed.checked; missing.agreed.textContent = ''; }});
  const fill = () => { for (const p of parts) p.sync(about); };

  const go = h('button.button.solid.go', {type: 'button', onclick: build}, icon('body'), 'Build in 3D');
  const bar = h('i'), doing = h('p', {role: 'status'}), progress = h('div.progress', {hidden: true}, h('div.track', {role: 'progressbar', 'aria-label': 'Building the person', 'aria-valuemin': 0, 'aria-valuemax': 100}, bar), doing);
  const step = (share, words) => {
    bar.style.width = `${share * 100}%`;
    progress.firstChild.setAttribute('aria-valuenow', Math.round(share * 100));
    doing.textContent = words;
  };

  async function build() {
    if (busy) return;
    const front = shots.get('front'), lacks = !front?.looked && !front?.reading;
    if (stream || filming || lacks) {
      wrong.textContent = stream ? 'Finish the scan first.' : filming ? 'The film is still being looked through.' : front?.trouble ?? 'A view of the face from the front comes first.';
      if (!stream && !filming) { wanted = 'front'; showing = front ?? null; draw(); wrong.textContent ||= 'A view of the face from the front comes first.'; }
      return (stream ? finish : start).focus();
    }
    missing.gender.textContent = about.gender === null ? 'Choose one, so that the body fits the face.' : '';
    missing.agreed.textContent = about.agreed ? '' : 'Only with a yes from whoever is on the photo.';
    if (about.gender === null) return who.node.querySelector('input').focus();
    if (!about.agreed) return agreed.focus();
    const mine = ++job;
    busy = true;
    form.inert = true;
    go.hidden = true;
    progress.hidden = false;
    step(.08, 'Reading the face…');
    try {
      while ([...shots.values()].some(s => s.reading)) await new Promise(next => setTimeout(next, 100));
      if (!front.looked) return void draw();
      // The view from the front first; it gives the eyes and the hair. Then those that are turned least.
      const views = [front, ...[...shots].filter(([id, s]) => id !== 'front' && s.looked).map(([, s]) => s).sort((a, b) => Math.abs(a.turn[0]) - Math.abs(b.turn[0]))];
      const app = await studio(), {hair} = app.catalogues, {gender, age, build} = about, person = {gender, age: Math.round(age), heightCm: Math.round(heightOf(about)), ...BUILDS[build][1]};
      const got = await (await readerOf()).build(views.map(({canvas, looked}) => ({picture: pictureOf(canvas), looked})), person,
        what => step(what === 'fit' ? .2 : .5, what === 'fit' ? 'Shaping the head…' : views.length > 1 ? `Joining ${views.length} views into one skin…` : 'Taking over skin, eyes and hair…'));
      if (mine !== job) return;
      if (got.trouble) { front.trouble = TROUBLE[got.trouble]; front.looked = null; wanted = 'front'; showing = front; return void draw(); }
      step(.85, 'Dressing them…');
      const text = photoWords(got, person, hair), seed = newSeed(), spec = await personOf(app.reader.read(text, seed, {}).spec, got, person, hair);
      const packed = await packLink({text, seed, choices: {}, spec, scene: app.store.state?.scene});
      if (mine !== job || !await enter({packed})) return;
      shots.clear();
      showing = null;
      about.agreed = agreed.checked = false;
      wanted = 'front';
      close();
      app.viewer.look('face');
      const found = [got.marks > 2 && `${got.marks} small marks of the skin`, got.beard && 'the beard, hair by hair'].filter(Boolean).join(' and ');
      say(`${views.length > 1 ? `Here they are, from ${views.length} views.` : got.turn > .5 ? 'Here they are. The head was turned on the photo, so its far side is a guess: one straight from the front works better.' : 'Here they are.'}${found ? ` Taken over: ${found}.` : ''} The hair and the clothes are the nearest there are, and all of it can be changed.`);
    } catch (error) {
      console.error(error);
      if (mine === job) wrong.textContent = 'Nobody could be built from this. A second try often works; if not, take other photos.';
    } finally {
      busy = false;
      form.inert = false;
      go.hidden = false;
      progress.hidden = true;
      if (node.open) draw();
    }
  }

  // The skins that are kept

  const kept = h('div.kept-skins');
  async function count() {
    const n = await countSheets(), ask = h('button.link', {type: 'button', onclick: () => {
      const no = h('button.button', {type: 'button', onclick: count}, 'Keep them');
      kept.replaceChildren(h('p', 'Delete them? The people stay, with a painted skin instead.'), h('div.row', h('button.button', {type: 'button', onclick: async () => { await forgetSheets(); await count(); say('The skins from photos were deleted from this device.'); }}, icon('bin'), 'Delete'), no));
      no.focus();
    }}, n === 1 ? 'Delete it' : 'Delete all of them');
    kept.replaceChildren(...(n ? [h('p.soft.small', `${n === 1 ? 'The skin of 1 person' : `The skins of ${n} people`} from photos ${n === 1 ? 'is' : 'are'} kept on this device.`), ask] : []));
  }

  const form = h('section.docket', h('h2', 'What a photo cannot tell'), h('div.stack', h('div', who.node, missing.gender), parts.slice(1).map(p => p.node)),
    h('div.consent', h('label', agreed, h('span', 'This is me, or an adult who agreed to it')), missing.agreed));
  body.append(h('div.photo-desk',
    h('section.viewer', h('div.sheet', frame), h('div.slots', {role: 'group', 'aria-label': 'Views of the head'}, [...tabs.values()]), hint, told, wrong, h('div.row.wrap.acts', start, single, choose, finish, stop, turn, remove), chooser, camera, filmer),
    h('div.rest', form, h('div.make', go, progress, h('p.soft.small', icon('lock'), h('span', 'Photos and films stay on this device. They are read here, sent nowhere, and forgotten afterwards.'))), kept)));

  node.addEventListener('dragover', e => { e.preventDefault(); frame.classList.add('over'); });
  node.addEventListener('dragleave', () => frame.classList.remove('over'));
  node.addEventListener('drop', e => { e.preventDefault(); frame.classList.remove('over'); if (!busy) take([...e.dataTransfer.files]); });
  node.addEventListener('paste', e => { if (!busy) take([...e.clipboardData?.files ?? []]); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && stream) ended(); }); // no camera runs that nobody sees
  node.addEventListener('close', () => {
    cut();
    setTimeout(() => { if (!node.open) { reader?.rest(); loaded = 0; } }, 20000);
  });

  return {open() { fill(); draw(); count(); show(); }};
}
