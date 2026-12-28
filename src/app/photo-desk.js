// The room where somebody is built from a photo: take one or choose one, say what it cannot tell, and build.
// The photo itself is read on this device and let go of afterwards; only the skin that was taken from it is kept (src/lib/photos.js).
import './css/desk.css';
import './css/photo.css';
import {countSheets, forgetSheets} from '../lib/photos.js';
import {PhotoReader, personOf} from '../photo/reader.js';
import {photoWords} from '../photo/words.js';
import {packLink} from './character.js';
import {controls} from './controls.js';
import {room} from './dialogs.js';
import {coarse, h, icon, iconButton} from './dom.js';
import {sayHeight} from './panels/body.js';
import {newSeed} from './reader.js';
import {framed} from './share.js';

const MOST = 2048; // pixels of a photo that are read, to a side
const SLOTS = [{id: 'front', name: 'Front'}, {id: 'side', name: 'Side'}];
const HINTS = {
  front: 'Look straight ahead with a calm face and closed lips, in even light. Take off glasses, and keep hair out of the face.',
  side: 'If you like, add one with the head turned halfway to a side. The nose and the chin come out better with it.'
};
const BUILDS = {slim: ['Slim', {weight: -.9, muscle: .2}], average: ['Average', {weight: 0, muscle: .2}], strong: ['Strong', {weight: .4, muscle: .9}], heavy: ['Heavy', {weight: 1.4, muscle: .2}]};
const TROUBLE = {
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
function canvasFrom(source, width, height) {
  const k = Math.min(1, MOST / Math.max(width, height)), canvas = Object.assign(document.createElement('canvas'), {width: Math.round(width * k), height: Math.round(height * k)});
  const g = canvas.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
async function opened(file) {
  const bitmap = await createImageBitmap(file, {imageOrientation: 'from-image'});
  try { return canvasFrom(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}

/** studio(): the app, once it is there; enter(who): puts somebody on the stage, and resolves true once they are there. */
export function photoDesk({studio, enter, say}) {
  const {node, body, open: show, close} = room('Build somebody from a photo', 'photo');
  const shots = {front: null, side: null}; // {canvas, looked, trouble, reading}
  const about = {gender: null, age: 30, heightCm: null, build: 'average', agreed: false};
  let slot = 'front', stream = null, facing = 'user', reader = null, job = 0, busy = false;

  const readerOf = async () => reader ??= new PhotoReader((await studio()).library);

  // The picture

  const video = h('video', {playsInline: true, muted: true, autoplay: true}), still = h('canvas'), oval = h('i.oval', {'aria-hidden': 'true'});
  const empty = h('div.empty', icon('face'), h('p', coarse.matches ? 'Take a photo of the face, or choose one.' : 'Take a photo of the face, choose one, or drop one here.'));
  const frame = h('div.frame', empty, video, still, oval), told = h('p.told', {role: 'status'}), wrong = h('p.wrong', {role: 'alert'});
  const files = (props = {}) => h('input.sr', {type: 'file', accept: 'image/*', tabIndex: -1, 'aria-hidden': 'true', onchange: e => { take(e.target.files[0]); e.target.value = ''; }, ...props});
  const chooser = files(), camera = files({capture: 'user'}); // the second one opens the camera of a phone where the page may not
  const start = h('button.button.solid', {type: 'button', onclick: () => film()}, icon('camera'), h('span', 'Take a photo')), choose = h('button.button', {type: 'button', onclick: () => chooser.click()}, icon('picture'), h('span', 'Choose a photo'));
  const shoot = h('button.button.solid', {type: 'button', onclick: snap}, icon('camera'), 'Take it now'), turn = iconButton('Use the other camera', 'turn', () => { facing = facing === 'user' ? 'environment' : 'user'; film(); }), stop = h('button.button', {type: 'button', onclick: () => { cut(); draw(); start.focus(); }}, 'Cancel');
  const remove = h('button.button', {type: 'button', onclick: () => { shots[slot] = null; draw(); start.focus(); }}, icon('bin'), 'Remove');
  const hint = h('p.soft.small'), tabs = new Map(SLOTS.map(({id, name}) => [id, h('button.slot', {type: 'button', onclick: () => { cut(); slot = id; draw(); }}, h('span.mark', h('canvas', {width: 96, height: 120})), h('span', name, id === 'side' && h('small', 'if you like')))]));

  /** The camera, live. */
  async function film() {
    wrong.textContent = '';
    cut();
    const mine = ++job;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera'), {name: 'NotAllowedError'});
      const got = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: facing, width: {ideal: 1920}, height: {ideal: 1440}}});
      if (mine !== job || !node.open) return got.getTracks().forEach(t => t.stop());
      stream = got;
      video.srcObject = stream;
      video.classList.toggle('mirror', facing === 'user');
      await video.play().catch(() => {});
      const cameras = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput');
      turn.hidden = cameras.length < 2;
      ahead();
      draw();
      shoot.focus({preventScroll: true});
    } catch (error) {
      if (mine !== job) return;
      if (coarse.matches && !/NotFound|Overconstrained/.test(error.name)) camera.click(); // the phone's own camera program
      draw();
      wrong.textContent = cameraTrouble(error);
    }
  }
  function cut() {
    job++;
    stream?.getTracks().forEach(t => t.stop());
    stream = video.srcObject = null;
  }
  function snap() {
    if (!stream || !video.videoWidth) return;
    const canvas = canvasFrom(video, video.videoWidth, video.videoHeight);
    cut();
    read(canvas);
  }

  /** A picture file: chosen, dropped or pasted. */
  async function take(file) {
    if (!file) return;
    cut();
    wrong.textContent = '';
    const canvas = await opened(file).catch(() => null);
    if (canvas) return read(canvas);
    wrong.textContent = TROUBLE.open;
  }

  /** Gets the models while somebody is still looking for a good place to stand. */
  function ahead() { readerOf().then(r => r.load(part => { loaded = part; if (!stream) tell(); })).catch(() => {}); } // whoever reads a photo hears of it
  let loaded = 0;

  async function read(canvas) {
    const own = slot, shot = shots[own] = {canvas, reading: true}, {width, height} = canvas;
    wrong.textContent = '';
    draw();
    (own === 'front' ? tabs.get('front') : tabs.get(own)).scrollIntoView?.({block: 'nearest'});
    try {
      const reader = await readerOf();
      await reader.load(part => { loaded = part; tell(); });
      loaded = 1;
      tell();
      const picture = {data: canvas.getContext('2d').getImageData(0, 0, width, height).data, width, height}, looked = await reader.look(picture);
      if (shots[own] !== shot) return; // another one was taken since
      if (looked.trouble) Object.assign(shot, {trouble: TROUBLE[looked.trouble]});
      else Object.assign(shot, {looked, picture});
    } catch (error) {
      console.warn(error);
      if (shots[own] === shot) shot.trouble = navigator.onLine === false || /fetch|load/i.test(error.message) ? 'What it takes to read photos could not be loaded. Check the connection and choose the photo again.' : 'This photo could not be read. A second try often works.';
    }
    shot.reading = false;
    draw();
  }

  const remark = ({shut, wide, others}) => (shut ? 'The face was read, but the eyes are closed: their colour is a guess.' : wide ? 'The face was read. With closed lips the mouth comes out better.'
    : others ? 'The largest face in the photo was read.' : 'The face was read.');
  function tell() {
    const shot = shots[slot];
    told.textContent = stream ? 'Bring the face into the oval.' : !shot ? '' : shot.reading ? loaded < 1 ? `Getting ready to read faces: ${Math.round(loaded * 100)} %` : 'Reading the face…'
      : shot.looked ? remark(shot.looked) : '';
    if (shot?.trouble && !stream) wrong.textContent = shot.trouble;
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

  function draw() {
    const shot = shots[slot], live = Boolean(stream);
    empty.hidden = live || Boolean(shot);
    video.hidden = oval.hidden = !live;
    still.hidden = live || !shot;
    frame.classList.toggle('reading', Boolean(shot?.reading) && !live);
    if (shot && !live) {
      const k = Math.min(2, devicePixelRatio || 1);
      Object.assign(still, {width: 480 * k, height: 600 * k});
      still.setAttribute('role', 'img');
      still.setAttribute('aria-label', 'The photo');
      drawShot(still, shot, true);
    }
    start.hidden = choose.hidden = live;
    start.classList.toggle('solid', !shot?.looked);
    start.querySelector('span').textContent = shot ? 'Take another' : 'Take a photo';
    choose.querySelector('span').textContent = shot ? 'Choose another' : 'Choose a photo';
    remove.hidden = live || !shot || shot.reading;
    shoot.hidden = stop.hidden = !live;
    if (!live) turn.hidden = true;
    hint.textContent = HINTS[slot];
    for (const [id, tab] of tabs) {
      const canvas = tab.querySelector('canvas');
      tab.setAttribute('aria-pressed', id === slot);
      tab.querySelector('.mark').classList.toggle('on', id === slot);
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      if (shots[id]) drawShot(canvas, shots[id]);
      tab.classList.toggle('bad', Boolean(shots[id]?.trouble));
    }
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
    const {front, side} = shots, lacks = !front?.looked && !front?.reading;
    if (stream || lacks) {
      wrong.textContent = stream ? 'Take the photo first.' : front?.trouble ?? 'A photo of the face from the front comes first.';
      if (!stream && slot !== 'front') { slot = 'front'; draw(); }
      return (stream ? shoot : start).focus();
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
      while (front.reading || side?.reading) await new Promise(next => setTimeout(next, 100));
      if (!front.looked) return void draw();
      const app = await studio(), {hair} = app.catalogues, {gender, age, build} = about, person = {gender, age: Math.round(age), heightCm: Math.round(heightOf(about)), ...BUILDS[build][1]};
      const got = await (await readerOf()).build([front, side].filter(s => s?.looked), person, what => step(what === 'fit' ? .2 : .55, what === 'fit' ? 'Shaping the head…' : 'Taking over skin, eyes and hair…'));
      if (mine !== job) return;
      if (got.trouble) { front.trouble = TROUBLE[got.trouble]; front.looked = null; slot = 'front'; return void draw(); }
      step(.85, 'Dressing them…');
      const text = photoWords(got, person, hair), seed = newSeed(), spec = await personOf(app.reader.read(text, seed, {}).spec, got, person, hair);
      const packed = await packLink({text, seed, choices: {}, spec, scene: app.store.state?.scene});
      if (mine !== job || !await enter({packed})) return;
      shots.front = shots.side = null;
      about.agreed = agreed.checked = false;
      slot = 'front';
      close();
      app.viewer.look('face');
      say(got.turn > .5 ? 'Here they are. The head was turned on the photo, so its far side is a guess: one straight from the front works better.' : 'Here they are. The hair and the clothes are the nearest there are, and all of it can be changed.');
    } catch (error) {
      console.error(error);
      if (mine === job) wrong.textContent = 'Nobody could be built from this photo. A second try often works; if not, take another photo.';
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
    h('section.viewer', h('div.sheet', frame), h('div.slots', [...tabs.values()], hint), told, wrong, h('div.row.wrap.acts', start, choose, shoot, stop, turn, remove), chooser, camera),
    h('div.rest', form, h('div.make', go, progress, h('p.soft.small', icon('lock'), h('span', 'The photo stays on this device. It is read here, sent nowhere, and forgotten afterwards.'))), kept)));

  node.addEventListener('dragover', e => { e.preventDefault(); frame.classList.add('over'); });
  node.addEventListener('dragleave', () => frame.classList.remove('over'));
  node.addEventListener('drop', e => { e.preventDefault(); frame.classList.remove('over'); if (!busy) take([...e.dataTransfer.files].find(f => f.type.startsWith('image/'))); });
  node.addEventListener('paste', e => { if (!busy) take([...e.clipboardData?.files ?? []].find(f => f.type.startsWith('image/'))); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { cut(); draw(); } }); // no camera runs that nobody sees
  node.addEventListener('close', () => {
    cut();
    setTimeout(() => { if (!node.open) { reader?.rest(); loaded = 0; } }, 20000);
  });

  return {open() { fill(); draw(); count(); show(); }};
}
