// Google's trackers for bodies and faces (MediaPipe Tasks, Apache 2.0), run on this device: no picture leaves it. They are large, so
// they are fetched when a camera or a film is first followed. One tracker of each kind serves the whole app.
import loader from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import binary from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import {CHANNELS} from '../motion/face.js';
import {turnOf} from '../motion/pose.js';

const MODELS = {body: 'pose_landmarker_full.task', face: 'face_landmarker.task'}, made = {};
const base = `${import.meta.env.BASE_URL}data/capture/`;
let clock = 0; // the trackers want every picture later than the last one, whatever film it is from

/** Whether pictures are better read by the graphics card: not by one that is only software, which is slower than the processor. */
function fast() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2'), name = gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) ?? '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl && !/swiftshader|llvmpipe|software/i.test(name);
  } catch {
    return false;
  }
}

/** The trackers tell how they start as if it were an error. It is none: such lines go where nobody is alarmed by them. */
function hush() {
  const loud = console.error;
  if (loud.hushed) return;
  console.error = (...words) => (typeof words[0] === 'string' && /^(INFO: |[IW]\d{4} |Graph successfully)/.test(words[0]) ? console.debug(...words) : loud.apply(console, words));
  console.error.hushed = true;
}

/** kind: 'body' or 'face'. Resolves with its tracker, fetched and started once. */
function tracker(kind) {
  return made[kind] ??= (async () => {
    const {PoseLandmarker, FaceLandmarker} = await import('@mediapipe/tasks-vision'), files = {wasmLoaderPath: loader, wasmBinaryPath: binary};
    hush();
    const start = delegate => (kind === 'body'
      ? PoseLandmarker.createFromOptions(files, {baseOptions: {modelAssetPath: base + MODELS.body, delegate}, runningMode: 'VIDEO', numPoses: 1})
      : FaceLandmarker.createFromOptions(files, {baseOptions: {modelAssetPath: base + MODELS.face, delegate}, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true}));
    return fast() ? start('GPU').catch(() => start('CPU')) : start('CPU');
  })().catch(error => { delete made[kind]; throw error; });
}

/**
 * follow: 'face', 'body' or 'both'. Resolves with see(picture): what the trackers see in a video, a canvas or an ImageBitmap, as take.js
 * wants it: {world: 33 x [x, y, z, sure] or null, image: 33 x [x, y] or null, shapes: 51 numbers or null, head: a turn or null}.
 */
export async function watch(follow) {
  const [body, face] = await Promise.all([follow !== 'face' && tracker('body'), follow !== 'body' && tracker('face')]);
  return picture => {
    const now = clock = Math.max(clock + 1, Math.round(performance.now())), out = {world: null, image: null, shapes: null, head: null};
    if (body) {
      const seen = body.detectForVideo(picture, now);
      if (seen.worldLandmarks[0]) {
        out.world = seen.worldLandmarks[0].map(p => [p.x, p.y, p.z, p.visibility ?? 1]);
        out.image = seen.landmarks[0].map(p => [p.x, p.y]);
      }
    }
    if (face) {
      const seen = face.detectForVideo(picture, now), shapes = seen.faceBlendshapes?.[0]?.categories;
      if (shapes) {
        const by = Object.fromEntries(shapes.map(c => [c.categoryName, c.score]));
        out.shapes = Float32Array.from(CHANNELS, name => by[name] ?? 0);
        out.head = turnOf(seen.facialTransformationMatrixes[0].data);
        out.face = seen.faceLandmarks[0];
      }
    }
    return out;
  };
}

/** The lines between the points of a body, for drawing what the tracker sees. */
export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [27, 29], [28, 30]];
