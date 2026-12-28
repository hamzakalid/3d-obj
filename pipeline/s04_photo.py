"""Step 4: what reads a photo -> public/data/photo/, loaded when somebody brings one.

* points.tflite: Google's landmark regressor for GNM (GLR small, huggingface.co/google/glr-v4): 729 points of a head;
* areas.tflite: MediaPipe's selfie segmenter for several classes: hair, skin of the face, skin of the body, clothes, things;
* faces.tflite: MediaPipe's short-range face detector, out of face_landmarker.task;
* points.pak: how each of those points moves with every direction of GNM, for fitting the head to them, and which part of a face
  each spot of the skin's sheet is.
Sources: glr/{model.tflite,metadata.json}, mediapipe/{selfie_multiclass_256x256.tflite,face_landmarker.task}, gnm/.
The two large models are stored smaller (12 MB instead of 33, 5 instead of 16), which moves the points by .3 of 448 pixels; their own error is 2.4.
Needs litert-quantizer. `python pipeline/s04_photo.py points` makes only the pak.
"""
import json
import sys
import zipfile

import numpy as np
from PIL import Image, ImageFilter

from common import CACHE, OUT, SRC, Gnm
from pak import quantise, write_pak
from shape import head_basis

TO = OUT / 'photo'
TO.mkdir(exist_ok=True)


def shrink(source, target, small):
    """Weights in half precision, those of the operations `small` in 8 bits, one scale per channel. All of it still computes in float."""
    from litert_quantizer import qtyping as q, quantizer
    work, name = quantizer.Quantizer(str(source)), q.TFLOperationName
    weights = lambda **how: q.OpQuantizationConfig(weight_tensor_config=q.TensorQuantizationConfig(**how), compute_precision=q.ComputePrecision.FLOAT, explicit_dequantize='symmetric' in how)
    work.update_quantization_recipe(regex='.*', operation_name=name.ALL_SUPPORTED, algorithm_key='float_casting', op_config=weights(num_bits=16, dtype=q.TensorDataType.FLOAT))
    for op in small:
        work.update_quantization_recipe(regex='.*', operation_name=name[op], algorithm_key='min_max_uniform_quantize',
                                        op_config=weights(num_bits=8, symmetric=True, granularity=q.QuantGranularity.CHANNELWISE))
    work.quantize().export_model(str(target), overwrite=True)
    target.chmod(0o644)
    print(target.name, f'{target.stat().st_size / 1e6:.1f} MB')


ZONES = 'other', 'lips', 'nostrils', 'eyes', 'brows', 'ears', 'scalp', 'beard', 'plain'


def zones(size=256):
    """What each spot of the skin's sheet belongs to, on its upper left quarter, the head: a number into ZONES."""
    about = json.loads((OUT / 'skin' / 'index.json').read_text())

    def mask(name, wider=0):
        x, y, s, *share = (about['masks'] | about['zones'])[name]
        sheet = Image.open(OUT / 'skin' / ('zones.webp' if name in about['zones'] else 'masks.webp')).convert('L')
        im = sheet.crop((x, y, x + s, y + s) if share else (x, y, x + s // 2, y + s // 2)).resize((size, size), Image.LANCZOS)
        return np.array(im.filter(ImageFilter.MaxFilter(2 * wider + 1)) if wider else im) > 60

    v, u = np.mgrid[:size, :size] / size
    face = (abs(u - .5) < .32) & (v > .09) & (v < .74)
    out = np.where(face, ZONES.index('plain'), 0).astype(np.uint8)
    for name, part in (('beard', mask('beard')), ('scalp', mask('scalp', 2)), ('ears', mask('ears', 2)), ('brows', mask('brows', 5)),
                       ('eyes', mask('rims', 6) | mask('lids', 2)), ('nostrils', mask('nostrils', 2)), ('lips', mask('lips', 2))):
        out[part & ((v > .15) | (name == 'scalp'))] = ZONES.index(name)
    return out


def points():
    """Points on the skin of the head, and in the middle of each iris. The neck turns by itself, and the tongue makes nobody."""
    gnm = Gnm()
    at = np.array(json.loads((SRC / 'glr' / 'metadata.json').read_text())['signatures'][0]['tasks'][0]['landmarks']['landmark_indices'])
    body = np.load(CACHE / 'head_to_body.npy')[at]
    on_head = gnm.W[:, [gnm.names.index(n) for n in ('head', 'left_eye', 'right_eye')]].sum(1)
    keep = np.where((gnm.group('skin')[body] | gnm.group('eyes')[body]) & (on_head[body] > .85))[0]
    verts = body[keep]
    HB, _ = head_basis(gnm)
    head = [str(n) for n in np.load(SRC / 'gnm' / 'gnm_head.npz')['identity_names']]
    face, EB = [str(n) for n in gnm.d['expression_names']], gnm.d['expression_basis'].astype(np.float64)
    bones, moves = [i for i, n in enumerate(head) if n.startswith('head_')], [i for i, n in enumerate(face) if n.startswith(('left_eye', 'right_eye', 'lower_face'))]
    arrays = {'slot': keep.astype(np.uint16), 'verts': verts.astype(np.uint16), 'eye': gnm.group('eyes')[verts].astype(np.uint8)}
    arrays['head'], arrays['head_scale'] = quantise(HB[bones][:, verts], 16)
    arrays['face'], arrays['face_scale'] = quantise(EB[moves][:, verts], 8)
    arrays['zones'] = zones()
    size = write_pak(TO / 'points.pak', {'format': 1, 'model': 'GNM 4.0, GLR 4.0', 'zones': ZONES, 'head': [head[i] for i in bones], 'face': [face[i] for i in moves]}, arrays)
    print(f'points.pak: {size / 1e6:.2f} MB, {len(keep)} points, {len(bones)} directions of a head, {len(moves)} of its movements')


if __name__ == '__main__':
    parts = sys.argv[1:] or ['points', 'models']
    if 'points' in parts:
        points()
    if 'models' in parts:
        shrink(SRC / 'glr' / 'model.tflite', TO / 'points.tflite', ['FULLY_CONNECTED'])
        shrink(SRC / 'mediapipe' / 'selfie_multiclass_256x256.tflite', TO / 'areas.tflite', ['CONV_2D'])
        with zipfile.ZipFile(SRC / 'mediapipe' / 'face_landmarker.task') as z:
            (TO / 'faces.tflite').write_bytes(z.read('face_detector.tflite'))
