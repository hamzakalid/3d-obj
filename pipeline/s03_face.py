"""Step 3: everything a face can do beyond body.pak -> public/data/face/*.pak, loaded when somebody asks for it.

* sculpt.pak: the traits of sculpt.py, and the 68 named muscles of GNM's OpenXR head;
* google_*.pak: GNM's own directions as they are, 253 for the shape of a head and 383 for its
  movements, for whoever wants to turn every screw of the model.
Needs only Google's files (gnm/ and gnm-repo/) and head_to_body.npy of s00_head_map.py.
"""
import numpy as np

from common import CACHE, OUT, SRC, Gnm
from looks import Movements
from pak import quantise, write_pak
from sculpt import Sculpt
from shape import Decoder, head_basis, sampled_faces

gnm = Gnm()
EYES = [gnm.names.index(n) for n in ('left_eye', 'right_eye')]


def pack_sets(path, sets, **meta):
    """sets: name -> (names, displacements in metres (n, vertices, 3), eye joints (n, 2, 3) or None)."""
    arrays, about = {}, {}
    for key, (names, D, J) in sets.items():
        at = np.where(np.abs(D).max((0, 2)) > 5e-6)[0]
        D = D[:, at]
        wide = np.abs(D).max((1, 2)) > .005  # large ones would show their steps in 8 bits
        order = np.r_[np.where(wide)[0], np.where(~wide)[0]]
        about[key] = {'names': [names[i] for i in order], 'wide': int(wide.sum())}
        arrays[f'{key}_verts'] = at.astype(np.uint16)
        for part, some, bits in (('wide', D[wide], 16), ('fine', D[~wide], 8)):
            if len(some):
                arrays[f'{key}_{part}'], arrays[f'{key}_{part}_scale'] = quantise(some, bits)
        if J is not None and np.abs(J).max() > 0:
            arrays[f'{key}_joints'] = J[order].astype(np.float32)
    size = write_pak(OUT / 'face' / path, {'format': 1, 'model': 'GNM 4.0', 'sets': about, **meta}, arrays)
    print(f'{path}: {size / 1e6:.2f} MB', {k: (len(v["names"]), v['wide']) for k, v in about.items()})


# --- traits ---------------------------------------------------------------------------
HB, HJ = head_basis(gnm)
_, apart = sampled_faces(Decoder())
moves = Movements(gnm)
traits = Sculpt(gnm, HB, np.cov(apart.T), moves).traits()
sculpt = list(traits), np.stack([D for D, _ in traits.values()]) / 1000, np.stack([J for _, J in traits.values()]) / 1000

# --- muscles --------------------------------------------------------------------------
M = np.load(CACHE / 'head_to_body.npy')
xr = np.load(SRC / 'gnm' / 'gnm_openxr_head.npz')
muscles = [str(n) for n in xr['expression_names']]
XB = np.zeros((len(muscles), len(gnm.V), 3))
XB[:, M] = xr['expression_basis']
pack_sets('sculpt.pak', {'sculpt': sculpt, 'muscles': (muscles, XB, None)})

# --- Google's own directions ----------------------------------------------------------
head = [str(n) for n in np.load(SRC / 'gnm' / 'gnm_head.npz')['identity_names']]
face = [str(n) for n in gnm.d['expression_names']]
EB = gnm.d['expression_basis'].astype(np.float64)


def some(names, B, J, *starts):
    keep = [i for i, n in enumerate(names) if n.startswith(starts)]
    return [names[i] for i in keep], B[keep], None if J is None else J[keep][:, EYES]


for key, parts in {
        'head': {'head': some(head, HB, HJ, 'head_')},
        'inside': {'eyes': some(head, HB, HJ, 'eyes_'), 'teeth': some(head, HB, HJ, 'teeth_'), 'tongue': some(face, EB, None, 'tongue_'), 'pupils': some(face, EB, None, 'pupils_')},
        'eyes': {'left_eye_region': some(face, EB, None, 'left_eye'), 'right_eye_region': some(face, EB, None, 'right_eye')},
        'mouth': {'lower_face_region': some(face, EB, None, 'lower_face')}}.items():
    pack_sets(f'google_{key}.pak', parts)
