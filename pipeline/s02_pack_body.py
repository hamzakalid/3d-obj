"""Step 2: pack GNM Body for the browser -> public/data/body.pak, plus cache/shape.npz.

Keeps Google's mesh, joints, twist rig and skin weights as they are, and replaces
the 352 identity numbers with a short list of meaningful controls (see CONTROLS)
plus the output space of Google's face sampler, and adds the movements and strong
features of looks.py.
"""
import re

import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.spatial import cKDTree

from common import CACHE, OUT, Gnm, smoothstep
from looks import Movements, Strong, closed_rows
from pak import quantise, write_pak
from shape import Decoder, body_corners, head_basis

HEAD_COMPS, HEAD16 = 64, 20
VARIATION = range(63, 75)  # GNM body components 2..13

gnm = Gnm()
d = gnm.d
IB, JIB = d['vertex_identity_basis'].astype(np.float64), d['joint_identity_basis'].astype(np.float64)
names, C, err, D = body_corners(gnm)
at = {n: i for i, n in enumerate(names)}
nv = len(gnm.V)
comp_of = np.stack([gnm.group(c) for c in ('skin', 'left_eye', 'right_eye', 'upper_teeth_and_gums',
                                           'lower_teeth_and_gums', 'tongue')]).argmax(0)
skin = comp_of == 0
head_w = gnm.W[:, gnm.names.index('head')]

# --- how much of MakeHuman's finer relief to keep on top of GNM's own space ----
e = np.unique(np.sort(np.r_[gnm.F[:, [0, 1]], gnm.F[:, [1, 2]], gnm.F[:, [2, 0]]], 1), axis=0)
adj = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (nv, nv)).tocsr()
avg = diags(1 / np.maximum(np.asarray(adj.sum(1)).ravel(), 1)) @ adj


def smooth(x, n):
    for _ in range(n):
        x = .5 * x + .5 * (avg @ x)
    return x


eyes = gnm.V[(comp_of == 1) | (comp_of == 2)]
lid = smoothstep(.004, .016, cKDTree(eyes).query(gnm.V)[0])  # leave eyelids to GNM
mouth = smoothstep(.0, .012, cKDTree(gnm.V[~skin & (comp_of > 2)]).query(gnm.V)[0])
hands = 1 - np.clip(gnm.W[:, [i for i, n in enumerate(gnm.names) if 'hand' in n]].sum(1), 0, 1)
relief = skin * gnm.group('skin_exterior') * lid * mouth * hands


def corner(*n):
    return C[at[n]]


def vec(c, resid=None, mask=0.0, it=10):
    """Vertex and joint displacement of a coefficient vector, plus smoothed relief."""
    v = np.tensordot(c, IB, 1)
    if resid is not None:
        r = resid - v
        near = r - smooth(r, 200)  # only local detail: large-scale form stays GNM's
        v = v + smooth(near, it) * (relief * mask)[:, None]
    return v, np.tensordot(c, JIB, 1)


def head_size(amount):
    """The head and its joints made larger by `amount`, from the top of the neck."""
    joints = [i for i, n in enumerate(gnm.names) if n in ('head', 'left_eye', 'right_eye')]
    pivot, J = gnm.J[joints[0]], np.zeros((len(gnm.names), 3))
    J[joints] = amount * (gnm.J[joints] - pivot)
    return amount * gnm.W[:, joints].sum(1)[:, None] * (gnm.V - pivot), J


def head_slim(amount, clear=(.015, .034)):
    """The head and its joints narrower by `amount`; the eyeballs stay round, and the lids stay on them."""
    joints = [i for i, n in enumerate(gnm.names) if n in ('head', 'left_eye', 'right_eye')]
    J = np.zeros((len(gnm.names), 3))
    J[joints, 0] = -amount * gnm.J[joints, 0]
    way = -amount * gnm.V[:, 0]
    for i in joints[1:]:
        own = 1 - smoothstep(*clear, np.linalg.norm(gnm.V - gnm.J[i], axis=1))
        way = way + own * (J[i, 0] - way)
    x = way * gnm.W[:, joints].sum(1)
    return np.stack([x, 0 * x, 0 * x], 1), J


young = {g: corner(g, 'young', 'averagemuscle', 'averageweight') for g in ('female', 'male')}
unit = np.eye(len(IB))
W0, SEX = unit[61], unit[62]  # GNM's first two body components: weight, and build
controls = {}
controls['gender'] = vec(.5 * (young['male'] - young['female']) - .75 * SEX)  # +1 male, -1 female
# Google's face sampler has men's larger heads too; both together would be twice the difference there is.
controls['gender'] = tuple(a + b for a, b in zip(controls['gender'], head_size(-.04)))
controls['weight'] = vec(W0)
torso = 1 - head_w
for g in ('female', 'male'):
    o = (g, 'old', 'averagemuscle', 'averageweight')
    y = (g, 'young', 'averagemuscle', 'averageweight')
    controls[f'old_{g}'] = vec(C[at[o]] - C[at[y]], D[at[o]] - D[at[y]], .9 * head_w + .25 * torso)
    m = (g, 'young', 'maxmuscle', 'averageweight')
    controls[f'muscle_{g}'] = vec(C[at[m]] - C[at[y]], D[at[m]] - D[at[y]], .85 * torso)
tall = np.mean([corner(g, 'young', 'averagemuscle', 'averageweight', 'maxheight')
                - corner(g, 'young', 'averagemuscle', 'averageweight', 'minheight') for g in ('female', 'male')], 0) / 11.28  # one unit = 10 cm
controls['tall'] = vec(tall)
for k, i in enumerate(VARIATION):
    controls[f'body_{k + 2}'] = vec(unit[i])
# GNM's average belly stands out as far as the bust, and MakeHuman's weight only makes the whole body thinner.
X, Y, Z = gnm.V.T
bare = skin * (1 - smoothstep(.1, .5, gnm.W[:, [i for i, n in enumerate(gnm.names) if re.search('arm|elbow|hand|shoulder', n)]].sum(1)))
still = np.zeros_like(gnm.J)
belly = bare * smoothstep(.83, 1.0, Y) * smoothstep(1.22, 1.07, Y) * smoothstep(-.01, .1, Z) * (1 - .65 * smoothstep(.03, .14, np.abs(X)))
controls['belly_in'] = belly[:, None] * [0, 0, -.022], still
waist = bare * smoothstep(.92, 1.08, Y) * smoothstep(1.24, 1.10, Y)
controls['waist_in'] = np.stack([-.011 * waist * np.clip(X / .15, -1, 1), 0 * X, 0 * X], 1), still
# The sampler's women have heads as wide as its men's on faces 2 cm shorter; people's are 6 % narrower.
controls['head_slim'] = head_slim(.055)
CN = list(controls)
VB = np.stack([controls[n][0] for n in CN])
JB = np.stack([controls[n][1] for n in CN])

# --- faces: Google's sampler, compressed to the directions it really uses ------
HB, HJ = head_basis(gnm)
dec = Decoder()
rng = np.random.default_rng(0)
Z = []
for g in range(2):
    for a in range(4):
        x = np.zeros((300, 70))
        x[:, :64] = rng.normal(size=(300, 64))
        x[:, 64 + g] = x[:, 66 + a] = 1
        Z.append(dec(x))
apart = np.concatenate([z - z.mean(0) for z in Z])  # how people of one ancestry and sex differ
Z = np.concatenate(Z)
hv = np.where((np.abs(HB).max((0, 2)) > 1e-7))[0]
A = HB[:, hv].reshape(253, -1)
cov = Z.T @ Z / len(Z)
L = np.linalg.cholesky(cov + 1e-9 * np.eye(253))
lam, U = np.linalg.eigh(L.T @ (A @ A.T) @ L)
U, lam = U[:, ::-1][:, :HEAD_COMPS], lam[::-1]
P = L @ U  # 253 x K: identity directions with unit variance under the sampler
# vertex components are the images of the principal z directions
FB = np.tensordot(P.T, HB, 1)
FJ = np.tensordot(P.T, HJ, 1)
# best weights in vertex space for a given z: (FB FB^T)^-1 FB A^T z
FA = FB[:, hv].reshape(HEAD_COMPS, -1)
proj = np.linalg.solve(FA @ FA.T, FA @ A.T)  # K x 253
zz = Z[::7]
true = zz @ A
approx = (zz @ proj.T) @ FA
r = np.sqrt(((true - approx).reshape(len(zz), -1, 3) ** 2).sum(2))
print('face compression to %d numbers: mean %.2f mm, p99.9 %.2f mm; weights std %.2f..%.2f' % (
    HEAD_COMPS, r.mean() * 1e3, np.percentile(r, 99.9) * 1e3, (zz @ proj.T).std(0).max(), (zz @ proj.T).std(0).min()))

# Mirroring, used to make faces more or less symmetrical.
mir = d['mirror_indices']
FM = (FB[:, mir] * np.array([-1, 1, 1]))[:, hv].reshape(HEAD_COMPS, -1)
mirror = np.linalg.solve(FA @ FA.T, FA @ FM.T).T  # weights w -> mirrored weights w @ mirror

# --- expressions ---------------------------------------------------------------
EX = ('surprise disgust suck squeeze open_wide happy squint grimace blow funnel grin sad pucker '
      'wink_left wink_right mouth_left mouth_right lips_in snarl tongue').split()
xdec = Decoder('expression')
en = np.array([str(n) for n in d['expression_names']])
EB = d['expression_basis'].astype(np.float64)
xc = {n: xdec(np.r_[np.zeros(64), np.eye(20)[i]]) for i, n in enumerate(EX)}
isL, isR = (np.char.startswith(en, s + '_eye') for s in ('left', 'right'))
low = np.char.startswith(en, 'lower_face')
both = xc['wink_left'] * isL + xc['wink_right'] * isR
moves = Movements(gnm)
xc['blink'] = moves.blink(both)
for n, side in (('wink_left', isL), ('wink_right', isR)):
    xc[n] = np.where(side, xc['blink'], xc[n])
xc['talk_a'] = xc['open_wide'] * low * .42
xc['talk_o'] = xc['funnel'] * low * .8
xc['talk_e'] = xc['happy'] * low * .55 + xc['open_wide'] * low * .12
# GNM's own moods barely move the brows, which is what a face is read by from afar.
sad, surprise = xc['sad'], xc['surprise']
xc['angry'] = (moves.brows(-7.6, -4.6, .5, draw=4) + moves.smile(-1.6, -.6) + xc['squint'] * (isL | isR) * .3
               + moves.sealed(sad * low * .8 + xc['snarl'] * low * .3 + xc['squeeze'] * low * .15))
xc['scared'] = moves.brows(8, 6, 1.5, draw=2, lids=2) + surprise * .5 + xc['grimace'] * low * .7
xc['tired'] = moves.brows(.5, -1, -2) + both * .62 + moves.sealed(sad * low * .4)
xc['gentle'] = moves.brows(1, 1.2, 1) + moves.smile(2.4, 1.2) + moves.sealed(xc['happy'] * low * .2)
xc['sad'] = moves.brows(6.5, 1, -1.5, draw=1.5) + both * .22 + moves.sealed(sad * low * 1.1) + moves.smile(-2.2, -.4)
xc['surprise'] = moves.brows(7, 8, 6, lids=2.2) + surprise + xc['open_wide'] * low * .25
xc['happy'] = xc['happy'] + moves.brows(.8, 1.2, .8, below=1.3)  # a smile shows in the eyes
xc['grin'] = xc['grin'] + moves.brows(.4, .6, .4, below=1)
XN = list(xc)
XB = np.tensordot(np.stack([xc[n] for n in XN]), EB, 1)
# GNM's tongue stays up at the palate when the jaw falls; it lies down behind the lower teeth.
tongue, front = gnm.group('tongue'), gnm.group('lower_teeth_and_gums') & (gnm.V[:, 2] > .12)
for n, D in zip(XN, XB):
    if n != 'tongue':
        D[tongue, 1] -= np.clip(-D[front, 1].mean() * .5, 0, .007)
xv = np.where(np.abs(XB).max((0, 2)) > 2e-5)[0]

# --- strong features --------------------------------------------------------------
strong = {n: moves.closed(D) for n, D in Strong(gnm, HB, np.cov(apart.T)).shapes().items()}
strong['eyes_open'] = np.tensordot(moves.brows(0, 0, 0, lids=2), moves.B, 1)  # mm
SB = np.stack(list(strong.values())) / 1000
sv = np.where(np.abs(SB).max((0, 2)) > 2e-5)[0]

# --- render mesh: split vertices where uvs or materials part ---------------------
F, UV = gnm.F, d['triangle_uvs']
tri_comp = comp_of[F[:, 0]]
mat = np.array([0, 1, 1, 2, 2, 3])[tri_comp]  # skin, eyes, teeth+gums, tongue
order = np.argsort(np.where(mat == 1, 1 + (tri_comp == 2) * .1, mat), kind='stable')
F, UV, mat, tri_comp = F[order], UV[order], mat[order], tri_comp[order]
UV = np.stack([UV[..., 0], 1 - UV[..., 1]], -1)  # glTF style: v runs down the image
key = np.c_[F.reshape(-1, 1), np.round(UV.reshape(-1, 2) * 65535).astype(np.int64)]
uniq, inv = np.unique(key, axis=0, return_inverse=True)
index = inv.reshape(-1, 3).astype(np.uint32)
vmap, uv = uniq[:, 0].astype(np.uint16), uniq[:, 1:].astype(np.uint16)
groups = [{'name': n, 'start': int(np.where(mat == k)[0][0] * 3), 'count': int((mat == k).sum() * 3)}
          for k, n in enumerate(('skin', 'eyes', 'mouth', 'tongue'))]
print('render vertices', len(vmap), 'triangles', len(F), groups)

# --- rig: 64 joints, plus deform bones that carry twist -------------------------
rj = [str(n) for n in d['deformation_rig/joint_names']]
ctl, drv, frac = (d[f'deformation_rig/{k}'] for k in ('control_joint_indices', 'twist_driver_indices', 'twist_fractions'))
bones, slot, twist = list(gnm.names), {}, []
parents = [int(p) for p in gnm.parents]
for i, n in enumerate(rj):
    if drv[i] < 0:
        slot[i] = int(ctl[i])
        assert i < 64 and ctl[i] == i
        continue
    slot[i] = len(bones)
    bones.append(n if i >= 64 else n + '_twist_0')
    parents.append(int(ctl[i]))
    twist.append({'bone': slot[i], 'follows': int(ctl[i]), 'driver': int(drv[i]),
                  'scale': round(float(frac[i]) - float(drv[i] == ctl[i]), 4)})
axes = d['bone_aligned_template_joint_orientations'][:, :, 2]
for t in twist:
    t['axis'] = [round(float(x), 6) for x in axes[t['follows']]]
W = d['deformation_rig/skinning_weights'].T
top = np.argsort(-W, 1)[:, :4]
tw = np.take_along_axis(W, top, 1)
tw = tw / tw.sum(1, keepdims=True)
si = np.vectorize(slot.get)(top).astype(np.uint8)
sw = np.round(tw * 65535).astype(np.int64)
sw[:, 0] += 65535 - sw.sum(1)

VBq, VBs = quantise(VB, 16)
F1, s1 = quantise(FB[:HEAD16, hv], 16)
F2, s2 = quantise(FB[HEAD16:, hv], 8)
XBq, XBs = quantise(XB[:, xv], 8)
SBq, SBs = quantise(SB[:, sv], 8)
kern = {}
for i in range(5):
    k, b = dec.k[i], dec.b[i]
    if i == 4:
        k, b = k @ proj.T, b @ proj.T
    q, s = quantise(k[None], 16)
    kern[f'dec_k{i}'], kern[f'dec_s{i}'], kern[f'dec_b{i}'] = q[0], s, b.astype(np.float32)

meta = {
    'format': 1, 'model': 'GNM Body 4.0', 'height': round(float(np.ptp(gnm.V[skin][:, 1])), 5),
    'controls': CN, 'faceComps': HEAD_COMPS, 'faceComps16': HEAD16, 'expressions': XN, 'strong': list(strong),
    'lids': [{'upper': u.tolist(), 'lower': w.tolist()} for u, w in moves.lids],
    'lips': [v.tolist() for v in moves.lips],
    'genders': ['female', 'male'], 'ancestries': ['middle_eastern', 'asian', 'white', 'black'],
    'groups': groups, 'bones': bones, 'parents': parents, 'joints': 64, 'twist': twist}
arrays = {
    'position': closed_rows(gnm).astype(np.float32), 'joint': gnm.J.astype(np.float32),
    'vmap': vmap, 'uv': uv, 'index': index, 'skinIndex': si, 'skinWeight': sw.astype(np.uint16),
    'body': VBq, 'bodyScale': VBs, 'bodyJoint': JB.astype(np.float32),
    'faceVerts': hv.astype(np.uint16), 'faceA': F1, 'faceAScale': s1, 'faceB': F2, 'faceBScale': s2,
    'faceJoint': FJ.astype(np.float32), 'mirror': mirror.astype(np.float32),
    'exprVerts': xv.astype(np.uint16), 'expr': XBq, 'exprScale': XBs,
    'strongVerts': sv.astype(np.uint16), 'strong': SBq, 'strongScale': SBs, **kern}
size = write_pak(OUT / 'body.pak', meta, arrays)
print('body.pak %.1f MB' % (size / 1e6), {k: round(v.nbytes / 1e6, 2) for k, v in arrays.items() if v.nbytes > 2e5})

np.savez(CACHE / 'shape.npz', controls=np.array(CN), VB=VB.astype(np.float32), JB=JB.astype(np.float32),
         FB=FB.astype(np.float32), FJ=FJ.astype(np.float32), proj=proj, tri=F, mat=mat, comp=comp_of,
         vmap=vmap, index=index, uv=UV.astype(np.float32))
