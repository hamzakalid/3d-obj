// Draws the pictures that tools/thumbs.mjs and tools/lineup.mjs ask for, in dev/bench.html?transparent.
import * as THREE from 'three/webgpu';

const {stage, human, library} = window.bench, {camera, controls, renderer, scene, key: {shadow}} = stage;
const OVER = 2; // drawn this much larger, then made smaller for clean edges
const SEEN = 24; // of 255: how solid a pixel is to count for the framing
const V = new THREE.Vector3();

scene.background = null;
shadow.autoUpdate = false;

/** A pose for clothes with nobody in them: upright, the arms a little away from the sides; `legs`: turned inwards by this. */
const hanger = legs => ({
  meta: {loop: true, frames: 1, fps: 1}, duration: 1, about: {category: 'idle'},
  sample(time, pose) {
    const turn = (joint, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, z)).toArray(pose.rot, human.rig.at[joint] * 4);
    for (const [side, s] of [['left', 1], ['right', -1]]) {
      turn(`${side}_arm`, -.42 * s);
      turn(`${side}_leg`, -legs * s);
      turn(`${side}_foot`, legs * s);
    }
    pose.low = 0;
    pose.hands.fill(1); // well above the ground
  }
});

function canvasOf(width, height) {
  const canvas = Object.assign(document.createElement('canvas'), {width, height});
  return [canvas, canvas.getContext('2d', {willReadFrequently: true})];
}

/** What the camera sees, or a window of it given in shares from its left upper corner. rough: quickly, only to measure it. */
function draw(width, height, {x = 0, y = 0, w = 1, h = 1} = {}, rough = false) {
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const wide = width / w, high = height / h;
  camera.setViewOffset(wide, high, x * wide, y * high, width, height);
  camera.lookAt(controls.target);
  shadow.needsUpdate = !rough;
  if (rough) renderer.render(scene, camera);
  else stage.render();
  const [canvas, context] = canvasOf(width, height);
  context.drawImage(renderer.domElement, 0, 0);
  return [canvas, context];
}

/** The box around everything solid in the view, as shares of it. shadows: with the soft one on the ground. */
function extent(width, height, shadows = false) {
  const w = Math.round(width / 2), h = Math.round(height / 2), {data} = draw(w, h, {}, !shadows)[1].getImageData(0, 0, w, h);
  let left = w, right = 0, top = h, bottom = 0;
  for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (data[i] > (shadows ? 3 : SEEN)) {
    left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
  }
  if (right < left) throw new Error('nothing to see');
  return {left: left / w, right: right / w, top: top / h, bottom: bottom / h};
}

function look(at, distance, {yaw = 0, tilt = 0}) {
  const a = yaw * Math.PI / 180, b = tilt * Math.PI / 180;
  controls.target.copy(at);
  camera.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(distance).add(at);
}
const away = span => span / 2 / Math.tan(camera.fov * Math.PI / 360);

const placeOf = bone => human.rig.byName.get(bone).getWorldPosition(new THREE.Vector3());
const parts = () => human.group.children.filter(o => o.isSkinnedMesh);
const boxOf = meshes => meshes.reduce((all, mesh) => { mesh.computeBoundingBox(); return all.union(mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld)); }, new THREE.Box3());

/** The insides of necks, sleeves and legs, darker than the cloth. Returns how to take them off again. */
function lined(mesh) {
  const inside = [mesh.material].flat().map(m => {
    if (m.side === THREE.DoubleSide) return Object.assign(m.clone(), {visible: false});
    const back = m.clone();
    back.side = THREE.BackSide;
    back.color.multiplyScalar(.5);
    return back;
  });
  const lining = new THREE.SkinnedMesh(mesh.geometry, Array.isArray(mesh.material) ? inside : inside[0]);
  lining.frustumCulled = false;
  lining.receiveShadow = true;
  lining.bind(mesh.skeleton, new THREE.Matrix4());
  human.group.add(lining);
  return () => { lining.removeFromParent(); inside.forEach(m => m.dispose()); };
}

async function pose({clip, at = 0, settle = 20, together}) {
  const {player} = human;
  player.tracks = [];
  const moves = clip ? await library.clip(clip) : hanger(together ? .085 : 0);
  player.play(moves);
  player.current.time = moves.duration * at;
  human.update(0);
  for (let i = 0; i < settle; i++) { // hair needs a moment to hang down
    player.current.time -= 1 / 60;
    human.update(1 / 60);
  }
  human.group.updateMatrixWorld(true);
  await new Promise(requestAnimationFrame); // the renderer reads bones once per frame
}

/** Lets a shadow end softly where the picture ends. rim: the share of each side that lies outside of what is shown. */
function fadeOut(context, width, height, rim) {
  context.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[width, 0], [0, height]]) {
    const mask = context.createLinearGradient(0, 0, x, y);
    for (const [at, alpha] of [[0, 0], [rim, 1], [1 - rim, 1], [1, 0]]) mask.addColorStop(at, `rgb(0 0 0 / ${alpha})`);
    context.fillStyle = mask;
    context.fillRect(0, 0, width, height);
  }
}

/** Where the camera stands and which part of its view is the picture; rim: the share of each side that is left free. */
const FRAMES = {
  /** The garments alone, as large as they fit. */
  clothes({width, height}, {yaw = 14, tilt = 4, fill = .93}) {
    const box = boxOf(parts().filter(o => o.visible)), size = box.getSize(new THREE.Vector3());
    look(box.getCenter(new THREE.Vector3()), away(Math.max(size.y, size.x * height / width, size.z) * 1.35) + size.z / 2, {yaw, tilt});
    const seen = extent(width, height);
    const scale = Math.max(seen.right - seen.left, seen.bottom - seen.top) / fill;
    return {x: (seen.left + seen.right - scale) / 2, y: (seen.top + seen.bottom - scale) / 2, w: scale, h: scale, rim: (1 - fill) / 2};
  },
  /** A whole person with their things. Everybody stands on the same line, and is about equally large. aloft: nowhere near the ground. */
  person({width, height}, {yaw = 26, tilt = 5, fill = .94, least = 1.35, aloft}) {
    const span = 3.4, middle = placeOf('hips').setY(1.1);
    look(middle, away(span), {yaw, tilt});
    const objects = human.props.of(human.player.current.clip).filter(({object}) => object.visible).map(({object}) => object);
    objects.forEach(o => { o.visible = false; });
    const body = extent(width, height);
    objects.forEach(o => { o.visible = true; });
    const all = objects.length ? extent(width, height) : body, more = .24 * (body.bottom - body.top);
    // Things count too, as long as the person stays the larger part of the picture.
    const seen = {left: Math.max(all.left, body.left - more), right: Math.min(all.right, body.right + more), top: Math.max(all.top, body.top - more), bottom: Math.min(all.bottom, body.bottom + more)};
    const scale = Math.max(seen.right - seen.left, seen.bottom - seen.top, least / span) / fill;
    return {x: (seen.left + seen.right - scale) / 2, y: aloft ? (seen.top + seen.bottom - scale) / 2 : seen.bottom - scale * (1 + fill) / 2, w: scale, h: scale, rim: (1 - fill) / 2};
  },
  /** Head and hair, cut off at the shoulders. */
  head(size, {yaw = 24, tilt = 3, bone = 'head', up = 0, aside = 0, span, hair, longest = .62, margin = 1.08}) {
    const at = placeOf(bone).add(V.set(aside, up, 0));
    if (hair) {
      const box = boxOf(human.hair.filter(h => h.item.id === hair).map(h => h.mesh)).union(new THREE.Box3().setFromCenterAndSize(at, V.set(.2, .29, .2)));
      box.min.y = Math.max(box.min.y, box.max.y - longest); // hair to the hips would leave the head too small to see
      const wide = box.getSize(V).x * Math.cos(yaw * Math.PI / 180) + V.z * Math.sin(yaw * Math.PI / 180);
      span = Math.max(V.y, wide * size.height / size.width) * margin;
      box.getCenter(at);
    }
    look(at, away(span), {yaw, tilt});
    return {};
  }
};

/**
 * shot: {spec, clip, at (share of the clip), frame: [name of FRAMES, options], size: {width, height},
 * alone (only the clothes), together (the feet), ground (a shadow where the feet are), paper, light}. Returns a data URL.
 */
export async function picture({spec, frame: [name, options = {}], size, alone, ground, paper = null, light = 'soft', ...moment}) {
  await human.build(spec);
  await pose(moment);
  stage.setPaper(paper);
  stage.setLight(light);
  human.body.visible = !alone;
  const undo = alone ? parts().filter(o => o !== human.body).map(lined) : [];
  try {
    stage.floor.visible = stage.contact.mesh.visible = false;
    const view = FRAMES[name](size, options);
    stage.contact.mesh.visible = Boolean(ground);
    const {width, height} = size, [large] = draw(width * OVER, height * OVER, view), [canvas, context] = canvasOf(width, height);
    context.imageSmoothingQuality = 'high';
    if (alone && !ground) Object.assign(context, {shadowColor: 'rgb(14 24 28 / .38)', shadowBlur: width * .045, shadowOffsetY: width * .02});
    context.drawImage(large, 0, 0, width, height);
    if (ground) fadeOut(context, width, height, view.rim);
    return canvas.toDataURL('image/png');
  } finally {
    undo.forEach(f => f());
  }
}

/**
 * One of the people in the line-up, cut out with the shadow at their feet. sizes: pixels per metre, the largest first.
 * Returns for each {picture: webp as base64, width, height, foot: [x, y] of the ground under the hips}.
 */
export async function cutout({spec, clip, at, yaw = 0, sizes, quality}) {
  await human.build(spec);
  await pose({clip, at});
  stage.setPaper(null);
  stage.setLight('soft');
  human.body.visible = stage.contact.mesh.visible = true;
  stage.floor.visible = false;
  const {x: hipX, z: hipZ} = placeOf('hips'), metres = 2.8;
  look(V.set(hipX, 1.05, hipZ), away(metres), {yaw, tilt: 2});
  const {left, right, top, bottom} = extent(900, 900, true), foot = V.set(hipX, 0, hipZ).project(camera);
  const view = {x: left - .003, y: top - .003, w: right - left + .006, h: bottom - top + .006};
  const sharp = metres * sizes[0] * OVER, [large] = draw(Math.round(view.w * sharp), Math.round(view.h * sharp), view);
  return sizes.map(metre => {
    const all = metres * metre, width = Math.round(view.w * all), height = Math.round(view.h * all), [canvas, context] = canvasOf(width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(large, 0, 0, width, height);
    const place = (share, from) => Math.round((share - from) * all);
    return {width, height, foot: [place((foot.x + 1) / 2, view.x), place((1 - foot.y) / 2, view.y)], picture: canvas.toDataURL('image/webp', quality).split(',')[1]};
  });
}

const imageOf = async url => createImageBitmap(await (await fetch(url)).blob());

/** Draws pictures into a sheet, on top of what it held `before`. */
export async function compose(before, pictures, {across, down, width, height, stepX, stepY}, quality) {
  const [canvas, context] = canvasOf(across * stepX, down * stepY);
  if (before) context.drawImage(await imageOf(before), 0, 0);
  for (const {picture, x, y} of pictures) {
    context.clearRect(x, y, stepX, stepY);
    context.drawImage(await imageOf(picture), x, y, width, height);
  }
  return canvas.toDataURL('image/webp', quality).split(',')[1];
}
