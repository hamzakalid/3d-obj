"""Step 10: skin, eye and mouth textures -> public/data/skin.

The 18 MakeHuman skins are moved to GNM's uv layout, cleaned (no painted hair, brows,
eyes or body details) and stored as *detail*: the logarithm of each texel relative to
the face's average colour. src/engine/skin.js lays that detail over any skin tone.
Pores, freckles and regional masks are made here from the body's 3D surface.
`python s10_skin.py zones` needs nothing but Google's GNM.
"""
import argparse
import json

import numpy as np
from numba import njit, prange
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

from common import CACHE, HM_BODY, OUT, SRC, Gnm, Surface, dump_json, load_hm08, smoothstep, vertex_normals
from looks import teeth_of

SKINS = SRC / 'humans' / 'public' / 'mh' / 'assets'
EYES = SRC / 'digital_human' / 'textures'
AGES, PEOPLES, SEXES = ('young', 'middleage', 'old'), ('african', 'asian', 'caucasian'), ('female', 'male')
N = 1024  # detail and masks; pores use 2 N
RANGE = 1.1  # natural-log span that maps to 0..255 around 128
DEST = OUT / 'skin'

gnm = Gnm()
V, F = gnm.V, gnm.F
skin_faces = np.where(gnm.group('skin')[F].all(1))[0]
UV = gnm.d['triangle_uvs'].astype(np.float64)
UV = np.stack([UV[..., 0], 1 - UV[..., 1]], -1)  # v runs down the image
VN = vertex_normals(V, F[skin_faces])


# --- uv space -------------------------------------------------------------------
@njit(cache=True)
def raster(T, n):
    face, bary = np.full((n, n), -1, np.int32), np.zeros((n, n, 3), np.float32)
    for i in range(len(T)):
        x0, y0, x1, y1, x2, y2 = T[i, 0, 0], T[i, 0, 1], T[i, 1, 0], T[i, 1, 1], T[i, 2, 0], T[i, 2, 1]
        ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(ar) < 1e-12:
            continue
        for y in range(max(int(min(y0, y1, y2) - .5), 0), min(int(max(y0, y1, y2) + .5) + 1, n)):
            for x in range(max(int(min(x0, x1, x2) - .5), 0), min(int(max(x0, x1, x2) + .5) + 1, n)):
                px, py = x + .5, y + .5
                w1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / ar
                w2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / ar
                if min(w1, w2, 1 - w1 - w2) >= -1e-6:
                    face[y, x] = i
                    bary[y, x] = 1 - w1 - w2, w1, w2
    return face, bary


class Tile:
    """The texels of an n x n image that some triangles cover, with their surface points."""

    def __init__(self, n, faces):
        f, b = raster(UV[faces] * n, n)
        self.n, self.ok = n, f >= 0
        self.tri, self.b = F[faces][f[self.ok]], b[self.ok]
        d, self.near = distance_transform_edt(~self.ok, return_indices=True)
        self.pad = d

    def at(self, values):
        """Vertex values (V or V x k) at the covered texels."""
        v = values[self.tri]
        return (v * (self.b if v.ndim == 2 else self.b[..., None])).sum(1)

    def gather(self, texels, weight):
        """Texel values averaged onto the vertices around them, and the weight found there."""
        w = self.b * weight[:, None]
        total = np.bincount(self.tri.ravel(), w.ravel(), len(V))
        sums = [np.bincount(self.tri.ravel(), (w * t[:, None]).ravel(), len(V)) for t in texels.T]
        return np.stack(sums, -1) / np.maximum(total, 1e-9)[:, None], total

    def image(self, texels, empty=0.0, pad=14):
        """Covered texels as an image, their borders continued outwards by `pad` texels."""
        im = np.full((self.n, self.n) + texels.shape[1:], empty, np.float32)
        im[self.ok] = texels
        out = im[self.near[0], self.near[1]]
        out[self.pad > pad] = empty
        return out


# --- smoothing over the body's surface, across uv seams ---------------------------
class Smoother:
    """Heat diffusion with cotangent weights: smooth(x, sigma) blurs over sigma metres."""

    def __init__(self):
        f, n = F[skin_faces], len(V)
        area = np.zeros(n)
        rows = []
        for k in range(3):
            a, b, c = f[:, k], f[:, (k + 1) % 3], f[:, (k + 2) % 3]
            u, v = V[b] - V[a], V[c] - V[a]
            cr = np.linalg.norm(np.cross(u, v), axis=1)
            np.add.at(area, a, cr / 6)
            rows.append((b, c, np.clip((u * v).sum(1) / np.maximum(cr, 1e-12), 0.02, 20) / 2))
        i, j, w = (np.concatenate(x) for x in zip(*rows))
        W = coo_matrix((np.r_[w, w], (np.r_[i, j], np.r_[j, i])), (n, n)).tocsr()
        self.L = diags(np.asarray(W.sum(1)).ravel()) - W
        self.area = np.maximum(area, 1e-12)

    def __call__(self, x, sigma, weight=None):
        """weight 0 ignores a vertex's own value and fills it from around."""
        m = self.area * (1 if weight is None else np.maximum(weight, 1e-6))
        lu = splu((diags(m) + self.L * (sigma ** 2 / 2)).tocsc())
        return lu.solve(m[:, None] * x) if x.ndim > 1 else lu.solve(m * x)


# --- noise that lives in 3D, so it has no seams -----------------------------------
@njit(cache=True)
def _hash(x, y, z, s):
    h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 16)) * 2246822519) & 0xffffffff
    return ((h ^ (h >> 13)) & 0xffffff) / 16777216.0


@njit(cache=True, parallel=True)
def cells(P, size, seed):
    """Distances to the nearest and second nearest random point (in cells), and the nearest one's number."""
    out = np.zeros((len(P), 3), np.float32)
    for i in prange(len(P)):
        s = size[i]
        x, y, z = P[i, 0] / s + 500, P[i, 1] / s + 500, P[i, 2] / s + 500
        ix, iy, iz = int(x), int(y), int(z)
        a = b = 9.0
        who = 0.0
        for dx in range(-1, 2):
            for dy in range(-1, 2):
                for dz in range(-1, 2):
                    cx, cy, cz = ix + dx, iy + dy, iz + dz
                    d = ((cx + _hash(cx, cy, cz, seed) - x) ** 2 + (cy + _hash(cx, cy, cz, seed + 1) - y) ** 2
                         + (cz + _hash(cx, cy, cz, seed + 2) - z) ** 2) ** .5
                    if d < a:
                        b, a, who = a, d, _hash(cx, cy, cz, seed + 3)
                    elif d < b:
                        b = d
        out[i, 0], out[i, 1], out[i, 2] = a, b, who
    return out


@njit(cache=True, parallel=True)
def noise(P, seed):
    """Smooth value noise in -1..1 with one wave per unit."""
    out = np.zeros(len(P), np.float32)
    for i in prange(len(P)):
        x, y, z = P[i, 0] + 500, P[i, 1] + 500, P[i, 2] + 500
        ix, iy, iz = int(x), int(y), int(z)
        fx, fy, fz = x - ix, y - iy, z - iz
        fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
        s = 0.0
        for k in range(8):
            a, b, c = k & 1, k >> 1 & 1, k >> 2
            s += _hash(ix + a, iy + b, iz + c, seed) * (fx if a else 1 - fx) * (fy if b else 1 - fy) * (fz if c else 1 - fz)
        out[i] = s * 2 - 1
    return out


# --- where things are on the body --------------------------------------------------
smooth = Smoother()
X, Y, Z = V.T
AX = np.abs(X)
grp = gnm.group
head = grp('head') & grp('skin')


def soft(name_or_mask, sigma):
    m = grp(name_or_mask) if isinstance(name_or_mask, str) else name_or_mask
    return np.clip(smooth(m.astype(float), sigma), 0, 1)


def bump(center, radius, both=True):
    """A soft round spot around a point, mirrored to the other side."""
    c = np.asarray(center, float)
    d = np.linalg.norm(V - c, axis=1)
    if both:
        d = np.minimum(d, np.linalg.norm(V - c * [-1, 1, 1], axis=1))
    return 1 - smoothstep(.35, 1.0, d / radius)


def fingers():
    """For each finger: its skin weight, tip, axis, nail-side direction and size."""
    out = []
    for s in ('left', 'right'):
        J = {f: [gnm.joint(f'{s}_hand_{f}_{k}') for k in (1, 2, 3, 4)] for f in ('thumb', 'index', 'middle', 'ring', 'pinky')}
        wrist = gnm.joint(f'{s}_hand')
        across, along = J['index'][0] - J['pinky'][0], J['middle'][0] - wrist
        back = np.cross(along, across)
        back /= np.linalg.norm(back) * np.sign(back[1])  # palms face down in the rest pose
        for f, j in J.items():
            axis = (j[3] - j[2]) / np.linalg.norm(j[3] - j[2])
            # The thumb is turned towards the fingers.
            up = back * .75 + across / np.linalg.norm(across) * .65 if f == 'thumb' else back
            up = up - axis * (up @ axis)
            w = sum(gnm.W[:, gnm.names.index(f'{s}_hand_{f}_{k}')] for k in (1, 2, 3, 4))
            near = (w > .5) & (np.linalg.norm(V - j[3], axis=1) < .03)
            out.append({'side': s, 'name': f, 'w': w, 'joints': j, 'axis': axis, 'up': up / np.linalg.norm(up), 'back': back,
                        'wrist': wrist, 'along': along / np.linalg.norm(along), 'end': (V[near] @ axis).max()})
    return out


FINGERS = fingers()


def nails(P, N, weight):
    """0..1 on the fingernails; weight(w) carries vertex values to the points P."""
    out = np.zeros(len(P))
    for f in FINGERS:
        near = np.where((weight(f['w']) > .5) & (np.linalg.norm(P - f['joints'][3], axis=1) < .03))[0]
        p, side = P[near], np.cross(f['axis'], f['up'])
        half, length = {'thumb': (.0064, .0130), 'pinky': (.0042, .0090)}.get(f['name'], (.0052, .0108))
        r = (p - f['joints'][3]) @ side / half
        t = (p @ f['axis'] - f['end'] + .0012 + length / 2) / (length / 2)
        d = np.where(t < 0, np.hypot(r, t), (np.abs(r) ** 4 + np.abs(t) ** 4) ** .25)
        out[near] = np.maximum(out[near], (1 - smoothstep(.86, 1.06, d)) * smoothstep(.0, .25, N[near] @ f['up']))
    return out


def hand_masks():
    palm, knuckle, tip = np.zeros(len(V)), np.zeros(len(V)), np.zeros(len(V))
    for f in FINGERS:
        g, j = grp(f['side'] + '_hand'), f['joints']
        palm = np.maximum(palm, g * smoothstep(-.012, .012, (V - f['wrist']) @ f['along']) * (1 - smoothstep(-.35, .3, VN @ f['back'])))
        tip = np.maximum(tip, f['w'] * smoothstep(-.022, -.003, V @ f['axis'] - f['end']))
        for k in ((1, 2) if f['name'] == 'thumb' else (0, 1, 2)):
            d = np.linalg.norm(V - j[k] - f['up'] * .008, axis=1) / ((.011, .0085, .007)[k] * 1.5)
            knuckle = np.maximum(knuckle, g * smoothstep(-.1, .5, VN @ f['up']) * (1 - smoothstep(.4, 1.1, d)))
    return palm, knuckle, tip


def body_masks():
    m = {}
    m['lips'] = np.clip(smooth((grp('upper_lip') | grp('lower_lip')).astype(float), .0006), 0, 1)
    ears = soft('ears', .004)
    nose_tip = V[grp('nose_region')][V[grp('nose_region')][:, 2].argmax()]

    def glow(centre, spread):
        return np.exp(-(((np.c_[AX, Y, Z] - centre) / spread) ** 2).sum(1))

    m['cheeks'] = np.clip(.95 * glow((.043, 1.566, .118), (.017, .015, .02)) + .5 * glow((.058, 1.578, .098), (.016, .012, .02))
                          + .4 * glow(nose_tip * [0, 1, 1], (.011, .012, .015)) + .15 * glow((0, 1.497, .137), (.012, .010, .02)), 0, 1) * head
    m['flush'] = np.clip(.8 * ears + bump(nose_tip, .02) + .8 * bump((.016, 1.558, .137), .013), 0, 1)

    # Beard: from the sideburns along the jaw to the chin, moustache, and a little of the neck.
    line = np.interp(AX, [0, .012, .03, .045, .06, .075, .09], [1.552, 1.551, 1.535, 1.530, 1.545, 1.580, 1.60])
    low = np.interp(Z, [0, .04, .10, .14], [1.505, 1.488, 1.462, 1.455])
    beard = smoothstep(-.004, .008, line - Y) * smoothstep(-.012, .010, Y - low) * smoothstep(.028, .046, Z) * head
    beard *= (1 - m['lips']) * (1 - ears) * (1 - bump((.014, 1.519, .14), .010) * .5)
    m['beard'] = np.clip(smooth(beard, .003), 0, 1)

    # Upper lid from the lashes to just under the brow.
    lid = np.linalg.norm(V[:, None, :] - np.stack([gnm.joint('left_eye'), gnm.joint('right_eye')])[None], axis=2).min(1)
    eye_x, eye_y = gnm.joint('left_eye')[:2]
    up = (Y - eye_y) - .1 * (AX - eye_x)
    r = np.hypot((AX - eye_x - .0015) / np.where(AX > eye_x, .0225, .0185), (Y - eye_y - .002 - .10 * (AX - eye_x)) / .0145)
    m['lids'] = np.clip(smooth((1 - smoothstep(.52, 1, r)) * smoothstep(-.001, .002, up) * (Z > .09) * head, .0012), 0, 1)
    m['rims'] = np.clip(smooth((lid < .0163) * head * 1.0, .0008), 0, 1)
    bx = (AX - .036) / .026
    by = (Y - (1.6225 + .004 * (1 - bx ** 2) - .002 * bx)) / (.0055 - .002 * bx)
    m['brows'] = np.clip(smooth(((np.abs(bx) < 1) & (np.abs(by) < 1) & (Z > .08)) * head * 1.0, .0022) * 1.1, 0, 1)

    palm, knuckle, tip = hand_masks()
    foot = sum(gnm.W[:, gnm.names.index(f'{s}_{b}')] for s in ('left', 'right') for b in ('foot', 'toe_base'))
    sole = smoothstep(.5, .9, foot) * smoothstep(-.1, .55, -VN[:, 1]) * (1 - smoothstep(.012, .030, Y))
    m['palms'] = np.clip(smooth(np.maximum(palm, sole), .0025), 0, 1)
    bends = np.zeros(len(V))
    for s in ('left', 'right'):
        for joint, to, radius in (('elbow', [0, 0, -.035], .05), ('knee', [0, 0, .05], .06)):
            bends = np.maximum(bends, 1 - smoothstep(.02, radius, np.linalg.norm(V - gnm.joint(f'{s}_{joint}') - to, axis=1)))
    m['joints'] = np.clip(smooth(np.maximum(knuckle, .8 * bends), .002), 0, 1)
    m['flush'] = np.clip(np.maximum(m['flush'], .8 * tip), 0, 1)
    inside, nose = grp('skin') & ~grp('skin_exterior'), (AX < .025) & (Y > 1.545) & (Y < 1.59)
    m['flesh'] = np.clip(smooth((inside & ~nose) * 1.0, .0008), 0, 1)
    m['nostrils'] = np.clip(smooth((inside & nose) * 1.0, .0008) * 1.2, 0, 1)
    return m


ZONE = 256  # pixels for the quarter of the image that the head lies in


def face_zones(lips):
    """Parts of a face that differ in blood and melanin, or that somebody may want to colour by themselves."""
    tip = V[grp('nose_region')][V[grp('nose_region')][:, 2].argmax()]
    front = head * smoothstep(.055, .095, Z)

    def glow(centre, spread):
        return np.exp(-(((np.c_[AX, Y, Z] - centre) / spread) ** 2).sum(1))

    seam = grp('skin') & ~grp('skin_exterior') & (np.abs(Y - 1.532) < .008) & (AX < .027) & (Z > .118)
    m = {'nose': np.maximum(bump(tip, .021), .85 * bump((.0165, 1.563, .137), .0125)),
         'ears': soft('ears', .003),
         'under': np.clip(glow((.031, 1.585, .118), (.0145, .0072, .02)) + .9 * glow((.0195, 1.592, .121), (.0062, .0075, .012)), 0, 1) * (1 - soft('eye_sockets', .001)),
         'forehead': smooth(front * smoothstep(1.628, 1.642, Y) * (1 - smoothstep(1.665, 1.69, Y)), .006),
         'lower': smooth(front * (1 - smoothstep(1.538, 1.553, Y)) * smoothstep(1.475, 1.49, Y) * (1 - smoothstep(.035, .062, AX)), .006) * (1 - lips),
         'lips_in': np.exp(-(cKDTree(V[seam]).query(V)[0] / .0032) ** 2) * lips,
         'lips_soft': np.clip(smooth(lips, .0019), 0, 1)}
    P = V + .004 * np.stack([noise(V / .013, k) for k in (31, 32, 33)], 1)  # bent, or the patches would look like a grid
    patch = (noise(P / .015, 41) + .6 * noise(P / .0065, 42) + .35 * noise(P / .003, 43)) * smooth(front * smoothstep(1.482, 1.50, Y), .008) * (1 - lips)
    return m | {'warm': np.clip(patch, 0, 1), 'cool': np.clip(-patch, 0, 1)}


# --- the painted skins --------------------------------------------------------------
def linear(c):
    c = c / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def makehuman_uv(tile):
    """Where each covered texel lies in MakeHuman's texture; also whether it has a counterpart at all."""
    reg = np.load(CACHE / 'hm08_on_gnm.npz')
    _, T, faces, _ = load_hm08()
    tri, uv = [], []
    for f in faces:
        if all(c[0] < HM_BODY for c in f):
            for k in range(1, len(f) - 1):
                tri.append([f[0][0], f[k][0], f[k + 1][0]])
                uv.append([T[f[0][1]], T[f[k][1]], T[f[k + 1][1]]])
    tri, uv = np.array(tri), np.array(uv)
    keep = ~reg['inner'][tri].any(1)
    tri, uv = tri[keep], uv[keep]
    surface = Surface(reg['on_gnm'], tri)
    P, N_ = tile.at(V), tile.at(VN)
    st, found = np.zeros((len(P), 2)), np.zeros(len(P), bool)
    for s in range(0, len(P), 60000):
        e = slice(s, s + 60000)
        _, face, bary, _ = surface.query(P[e], k=16, normals=N_[e], min_dot=.2)
        st[e], found[e] = (uv[face] * bary[..., None]).sum(1), face >= 0
    return st, found


def sample(im, st):
    h, w = im.shape[:2]
    at = [(1 - st[:, 1]) * h - .5, st[:, 0] * w - .5]
    return np.stack([map_coordinates(im[..., k], at, order=1, mode='nearest') for k in range(im.shape[2])], -1)


def soft_limit(x, a):
    return a * np.tanh(x / a)


class Cleaner:
    """Turns a painted skin into detail around its own average face colour."""

    def __init__(self, tile, masks):
        self.tile = tile
        self.st, self.found = makehuman_uv(tile)
        # The red islands are MakeHuman's eye sockets and mouth.
        u, v = self.st.T
        self.found &= ~((u < .157) & (v > .53) & (v < .65)) & ~((u > .74) & (v < .15))
        self.logs = {}
        for age in AGES:
            for people in PEOPLES:
                for sex in SEXES:
                    im = np.asarray(Image.open(SKINS / f'skin-{age}_{people}_{sex}.jpg').convert('RGB')).astype(np.float32)
                    self.logs[age, people, sex] = np.log(np.maximum(linear(sample(im, self.st)), .0015)).astype(np.float32)
        self.scalp = self.find_scalp()
        self.masks = masks
        w = gnm.W
        torso = 1 - np.clip(w[:, [gnm.names.index(n) for n in ('head', 'neck')]].sum(1), 0, 1)
        self.ends = np.clip(sum(w[:, i] for i, n in enumerate(gnm.names) if 'hand' in n or 'foot' in n or 'toe' in n), 0, 1)
        self.torso = np.clip(torso - self.ends, 0, 1)
        self.face = head * bump((0, 1.585, .14), .075, False) * (1 - masks['lips']) * (1 - masks['rims']) * (1 - masks['brows'])
        fork = V[(AX < .004) & grp('skin') & (Y < 1.1) & (Y > .5)][:, 1].min()
        ears = soft('ears', .003)
        trunk = self.torso > .5
        # The painted hair thins out over the temples and down to the ears.
        self.fringe = np.maximum(smoothstep(.03, .2, smooth(self.scalp, .013)), smoothstep(.06, .3, smooth(self.scalp, .032)) * smoothstep(1.56, 1.59, Y) * (AX > .055))
        # Nothing painted is kept here; the skin around it is carried in.
        self.hole = np.max([
            np.clip(smooth(masks['rims'], .0022) * 3, 0, 1), masks['flesh'], masks['nostrils'], np.clip(smooth(masks['brows'], .003) * 2.2, 0, 1),
            np.clip(smooth(np.maximum(masks['lips'], (AX < .03) * (Y > 1.512) * (Y < 1.53) * (Z > .11)), .002) * 1.6, 0, 1),
            self.fringe * (1 - ears),
            self.areolas(),
            (1 - smoothstep(.10, .15, AX)) * smoothstep(fork - .09, fork - .04, Y) * (1 - smoothstep(fork + .10, fork + .16, Y)) * trunk,
            smoothstep(fork - .06, fork, Y) * (1 - smoothstep(fork + .06, fork + .13, Y)) * (Z < 0) * trunk], 0)

    def find_scalp(self):
        """The painted hair on the darkest skins shows where hair grows; the same on both sides."""
        tile, total = self.tile, 0
        for (age, people, sex), lg in self.logs.items():
            if people != 'african' or age == 'old':
                continue
            v, _ = tile.gather(lg.mean(1, keepdims=True), self.found.astype(float))
            brow = v[grp('forehead_region') & (Y < 1.635), 0].mean()
            total = total + 1 - smoothstep(-1.1, -.45, v[:, 0] - brow)
        s = total / 4 * head * (Y > 1.52) * ((Z < .06) | (Y > 1.63))
        s = (s + s[gnm.d['mirror_indices']]) / 2
        s = smooth(s * (1 - grp('ears')), .004)
        return np.clip(smoothstep(.15, .85, s), 0, 1)

    def areolas(self):
        """Both areolas: the spot of the chest that stands out most in the painted skins."""
        stand_out = 0
        for lg in self.logs.values():
            v, _ = self.tile.gather(lg[:, 1:2], self.found.astype(float))
            stand_out = stand_out + (smooth(v, .02) - smooth(v, .004))[:, 0]
        stand_out = stand_out + stand_out[gnm.d['mirror_indices']]
        area = (X > .05) & (X < .17) & (Y > 1.17) & (Y < 1.34) & (VN[:, 2] > .3) & (self.torso > .5)
        return bump(V[np.where(area)[0][stand_out[area].argmax()]], .05)

    def __call__(self, key):
        """The skin's detail at the covered texels (log ratio, 3 channels) and its average face colour."""
        tile, m, lg = self.tile, self.masks, self.logs[key]
        ok = tile.at(1 - self.hole) * self.found
        v, w = tile.gather(lg, ok)
        w = np.minimum(w / np.percentile(w[w > 0], 50), 1) * (1 - self.hole)
        near, wide = smooth(v, .010, w), smooth(v, .075, w)
        weight = self.face * smooth.area
        centre = (near * weight[:, None]).sum(0) / weight.sum()

        def calm(x, light, colour, keep):
            """Limits outliers; colour differences are kept weaker than light and dark."""
            grey = x.mean(1, keepdims=True)
            return soft_limit(grey, light) + soft_limit((x - grey) * keep, colour)

        body = self.torso[:, None]
        # Shaved beards and grey temples are painted as speckles; only their soft part is kept.
        speckled = tile.at(np.clip(np.maximum(m['beard'], smoothstep(.02, .12, smooth(self.scalp, .03))) * head, 0, 1))[:, None]
        lg = lg * (1 - .8 * speckled) + .8 * speckled * tile.at(smooth(v, .003, w))
        fine = calm((lg - tile.at(near)) * ok[:, None], .55, .14, .7) * (1 - .6 * tile.at(body))
        broad = calm(near - wide, .26, .08, .5) * (1 - .45 * np.maximum(body, self.ends[:, None])) + calm(wide - centre, .3, .2, .7) * .25
        broad = broad * (.6 if key[1] == 'african' else .8)  # dark paint holds more noise than tone
        return fine + tile.at(broad - (broad * weight[:, None]).sum(0) / weight.sum()), np.exp(centre)


def mottling(P, hole):
    """The faint unevenness of real skin, for the places that were filled in."""
    a = noise(P / .012, 3) * .5 + noise(P / .005, 4) * .35 + noise(P / .0022, 5) * .3
    b = noise(P / .009, 6)
    return (a[:, None] * [.045, .055, .06] + b[:, None] * [.0, -.03, -.025]) * hole[:, None]


# --- pores and creases ----------------------------------------------------------------
def pores(tile, masks, nail):
    """A height map (0..1, 0.5 = level): pores on the face, fine lines elsewhere, creases on the lips."""
    P, at = tile.at(V), tile.at
    face = at(np.clip(smooth(head * smoothstep(.02, .06, Z) * (Y > 1.47) * 1.0, .006), 0, 1))
    big = at(np.clip(masks['cheeks'] + masks['flush'], 0, 1)) * face
    lips, hands = at(masks['lips']), at(np.clip(soft('left_hand', .01) + soft('right_hand', .01), 0, 1))
    p = cells(P, (.00105 + .00035 * big).astype(np.float32), 11)
    pit = (1 - smoothstep(.05, .5, p[:, 0])) * (.35 + .65 * p[:, 2])
    q = cells(P, (.0017 - .0004 * hands).astype(np.float32), 21)
    lines = 1 - smoothstep(.0, .28, q[:, 1] - q[:, 0])
    grain = noise(P / .0012, 31) * .5 + noise(P / .0035, 32) * .5
    h = -face * pit * (.55 + .45 * big) - (.35 + .25 * hands) * (1 - .5 * face) * lines + .16 * grain
    wave = noise(P / .004, 41) * .0007
    crease = noise(np.stack([(P[:, 0] + wave) / .0011, P[:, 1] / .009, P[:, 2] / .009], -1), 42)
    crease = crease * .6 + .4 * noise(np.stack([(P[:, 0] + wave) / .0024, P[:, 1] / .012, P[:, 2] / .012], -1), 43)
    h = h * (1 - lips) + lips * (-.75 * (1 - smoothstep(.0, .45, np.abs(crease))) + .1 * grain)
    h = h * (1 - nail) + nail * .25
    h -= np.average(h[face > .5])
    return np.clip(.5 + .42 * h, 0, 1)


FRONT = np.where(grp('skin_exterior') & (VN[:, 2] > .05) & (Y > 1.38))[0]
# Lines that come with age, seen from the front on their left side: width in mm, depth 0..1, points (x, y) in mm.
AGE_LINES = [
    (2.6, 1.0, [(18.5, 1566), (24, 1556), (30, 1546), (33.5, 1536), (34, 1528)]),  # nose to mouth
    (1.9, .7, [(27.5, 1529), (30, 1521), (29.5, 1512), (26, 1505)]),  # mouth to chin
    (1.6, .55, [(0, 1513.5), (8, 1513), (15, 1510.5)]),  # under the lower lip
    (1.4, .75, [(16, 1597), (21, 1590), (30, 1587), (39, 1590), (46, 1596)]),  # under the eyes
    (1.7, .5, [(15, 1594), (21, 1583), (30, 1576), (39, 1574)]),
    (.7, .35, [(20, 1594), (30, 1591), (40, 1594)]),
    (1.7, .6, [(5.5, 1611), (6.5, 1619), (5.8, 1628)]), (1.2, .35, [(9.5, 1613), (11, 1620), (10.5, 1627)]),  # between the brows
    (.9, .5, [(0, 1607), (5, 1606.5), (9, 1604)]),
    (.9, .8, [(47, 1605), (54, 1608.5), (64, 1616)]), (.9, .9, [(47.5, 1602), (56, 1603), (67, 1607)]),  # corners of the eyes
    (.9, .8, [(47.5, 1599), (56, 1597), (66, 1596)]), (.9, .65, [(46, 1596), (53, 1591), (61, 1586)]),
    (.7, .4, [(45, 1592.5), (50, 1586), (55, 1580)]),
    (1.1, .6, [(3, 1637), (15, 1640), (28, 1640.5), (40, 1636)]), (1.4, .85, [(0, 1645.5), (14, 1646), (30, 1650), (46, 1644)]),  # forehead
    (1.2, .7, [(0, 1654.5), (13, 1654.5), (27, 1658), (41, 1653)]), (1.0, .4, [(5, 1662), (15, 1664), (27, 1663)]),
    (.9, .4, [(43, 1571), (47, 1558), (46, 1545)]), (.9, .35, [(50, 1572), (54, 1558), (52, 1542)]),  # cheeks
    (.8, .3, [(38, 1566), (41, 1553), (40, 1541)]), (.8, .28, [(57, 1566), (60, 1552), (58, 1536)]),
    (1.5, .6, [(0, 1452), (20, 1453), (38, 1460), (52, 1470)]), (1.5, .55, [(0, 1431), (22, 1433), (40, 1441), (54, 1452)]),  # neck
    (1.2, .35, [(0, 1441), (18, 1442), (34, 1448)]),
] + [(.55, .5, [(x, 1550.5), (x * .97, 1543.5)]) for x in (3, 6.6, 10.4, 14, 17.8)] + [
    (.55, .4, [(x, 1522), (x * 1.02, 1517)]) for x in (5, 9, 13)]


def age_lines(tile, masks):
    """Height (-1..0.4) of the lines an old face has, laid along curves on the surface."""
    P = tile.at(V)
    P = P + np.stack([noise(P / .015, 101 + k) for k in range(3)], -1) * .0011
    near = np.where((P[:, 1] > 1.38) & (P[:, 2] > .02))[0]
    q, out = P[near], np.zeros(len(P))
    raise_, sink = np.zeros(len(near)), np.zeros(len(near))
    for i, (width, depth, points) in enumerate(AGE_LINES):
        pts = np.array(points, float) / 1000
        along = np.linspace(0, len(pts) - 1, 60)
        # A smooth curve through the points, dropped onto the face from the front.
        k = np.arange(len(pts))
        curve = np.stack([np.polynomial.Polynomial.fit(k, pts[:, j], min(3, len(pts) - 1))(along) for j in (0, 1)], -1)
        for side in (1, -1):
            c = curve * [side, 1]
            d2 = ((V[FRONT][None, :, :2] - c[:, None]) ** 2).sum(-1)
            pick = np.argpartition(d2, 4, 1)[:, :4]
            w = 1 / (np.take_along_axis(d2, pick, 1) + 1e-8)
            c3 = np.c_[c, (V[FRONT][pick, 2] * w).sum(1) / w.sum(1)]
            d, j = cKDTree(c3).query(q, distance_upper_bound=.008)
            hit = np.isfinite(d)
            t = along[np.where(hit, j, 0)] / (len(pts) - 1)
            starts = 1 if points[0][0] < 1 else smoothstep(0, .22, t)
            fade = starts * (1 - smoothstep(.72, 1, t)) * np.clip(.68 + .6 * noise(q / .014, 111 + i), .25, 1)
            s = np.where(hit, d, 1) / (width / 1000)
            sink = np.maximum(sink, depth * fade * np.exp(-s ** 1.6))
            raise_ = np.maximum(raise_, depth * fade * .4 * np.exp(-((s - 2.1) / 1.1) ** 2))
    fine = cells(q * [1, 1.5, 1], np.full(len(q), .0034, np.float32), 121)
    mesh = 1 - smoothstep(0, .16, fine[:, 1] - fine[:, 0])
    out[near] = raise_ * (1 - np.minimum(1, sink * 2)) - np.maximum(sink, .16 * mesh)
    return out * (1 - tile.at(np.maximum(masks['lips'], masks['rims'])))


def freckles(P, amount):
    out = np.zeros(len(P), np.float32)
    for size, seed, share in ((.0034, 51, .8), (.0058, 61, .5), (.011, 71, .16)):
        c = cells(P, np.full(len(P), size, np.float32), seed)
        rank = (c[:, 2] * 7.13) % 1
        spot = 1 - smoothstep(.14, .16 + .22 * (.4 + c[:, 2]), c[:, 0] + .05 * noise(P / size * 3, seed + 5))
        out = np.maximum(out, spot * (rank < amount * share * 1.25) * (.35 + .65 * (rank * 13.7 % 1)))
    return out


# --- shade in ears, nostrils and between fingers ------------------------------------------
@njit(cache=True)
def depth_map(S, F, n):
    zb = np.full((n, n), -1e9, np.float32)
    for i in range(len(F)):
        a, b, c = F[i]
        x0, y0, x1, y1, x2, y2 = S[a, 0], S[a, 1], S[b, 0], S[b, 1], S[c, 0], S[c, 1]
        ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if ar <= 1e-9:  # only the outside of the surface casts shade
            continue
        for y in range(max(int(min(y0, y1, y2)), 0), min(int(max(y0, y1, y2)) + 2, n)):
            for x in range(max(int(min(x0, x1, x2)), 0), min(int(max(x0, x1, x2)) + 2, n)):
                w1 = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / ar
                w2 = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / ar
                if min(w1, w2, 1 - w1 - w2) >= -1e-4:
                    zb[y, x] = max(zb[y, x], (1 - w1 - w2) * S[a, 2] + w1 * S[b, 2] + w2 * S[c, 2])
    return zb


def openness(directions=128, size=700):
    """Share of the sky each vertex of the head and hands sees, weighted by the angle, in the rest pose."""
    f = F[grp('skin')[F].all(1) | grp('eyes')[F].all(1)]
    k = np.arange(directions) + .5
    phi, up = np.pi * (1 + 5 ** .5) * k, 1 - 2 * k / directions
    dirs = np.stack([np.cos(phi) * np.sqrt(1 - up ** 2), up, np.sin(phi) * np.sqrt(1 - up ** 2)], -1)
    out, total = np.zeros(len(V)), np.zeros(len(V))
    for part, span in ((head, .36), (grp('left_hand'), .24), (grp('right_hand'), .24)):
        v, c = np.where(part)[0], (V[part].min(0) + V[part].max(0)) / 2
        near = f[(np.abs(V[f].mean(1) - c) < span * .75).all(1)]
        for d in dirs:
            u = np.cross([.1, 1, .05], d)
            R = np.array([u / np.linalg.norm(u), np.cross(d, u / np.linalg.norm(u)), d]).T
            S, Q = (V - c) @ R, (V[v] + VN[v] * 6e-4 - c) @ R
            S[:, :2] = S[:, :2] * size / span + size / 2
            q = np.clip(np.round(Q[:, :2] * size / span + size / 2).astype(int), 0, size - 1)
            facing = np.clip(VN[v] @ d, 0, 1)
            out[v] += facing * (Q[:, 2] > depth_map(S, near, size)[q[:, 1], q[:, 0]] - 4e-4)
            total[v] += facing
    return np.where(total > 0, out / np.maximum(total, 1e-9), 1)


# --- writing ---------------------------------------------------------------------------
def save(name, im, quality, size=None):
    """Greyscale or RGB floats 0..1 -> WebP."""
    out = Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8))
    if size:
        out = out.resize((size, size), Image.LANCZOS)
    DEST.mkdir(parents=True, exist_ok=True)
    out.convert('RGB').save(DEST / f'{name}.webp', quality=quality, method=6)
    print(f'{name}.webp', out.size, round((DEST / f'{name}.webp').stat().st_size / 1024), 'KB')


SHARP = ('lips', 'nails', 'flesh', 'freckles', 'rims', 'lids')  # full size; the rest are soft and stored at half size


def save_masks(images):
    """One greyscale sheet; returns where each mask lies as [x, y, size]."""
    h, layout = N // 2, {}
    rest = [n for n in images if n not in SHARP]
    below = N * (len(SHARP) // 2)
    sheet = np.zeros((below + h * -(-len(rest) // 4), 2 * N), np.float32)
    for i, n in enumerate(SHARP):
        layout[n] = [i % 2 * N, i // 2 * N, N]
    for i, n in enumerate(rest):
        layout[n] = [i % 4 * h, below + i // 4 * h, h]
    for n, (x, y, s) in layout.items():
        im = images[n]
        sheet[y:y + s, x:x + s] = im if s == N else im.reshape(h, 2, h, 2).mean((1, 3))
    save('masks', sheet, 92)
    return layout


def surface_map(masks, shade):
    """R = how open to the light, G = roughness."""
    rough = np.full(len(V), .60)
    zone = np.max([bump((0, 1.575, .150), .028), bump((0, 1.645, .135), .035), .7 * bump((.045, 1.572, .118), .022),
                   .6 * bump((0, 1.497, .138), .018)], 0) * head
    for value, m in ((.57, head * 1.0), (.50, zone), (.54, soft('ears', .003)), (.50, masks['lids']), (.40, masks['lips']),
                     (.58, masks['palms']), (.3, masks['rims']), (.32, masks['flesh'])):
        rough = rough * (1 - m) + value * m
    keep = np.clip(smooth(((head & (Y > 1.44)) | grp('left_hand') | grp('right_hand')) * 1.0, .012), 0, 1)
    open_ = 1 - (1 - np.clip(shade * 1.12, 0, 1)) * keep * (1 - masks['rims'])
    # The rays above miss an open mouth, whose cheeks are dark red and not black.
    open_ = np.maximum(open_, .5 * masks['flesh'] * grp('mouth_sock') * smoothstep(.075, .125, Z))
    return open_, rough


def save_details(tile, cleaner, masks):
    """The 18 painted skins; returns the linear colour each one's detail is relative to."""
    hole, ends = tile.at(np.clip(cleaner.hole, 0, 1)), tile.at(np.clip(smooth(cleaner.ends, .01), 0, 1))[:, None]
    fill = mottling(tile.at(V), np.maximum(hole, .45) * (1 - tile.at(masks['lips'])))
    tones = {}
    for age in AGES:
        for sex in SEXES:
            detail = {}
            for people in PEOPLES:
                detail[people], tone = cleaner((age, people, sex))
                tones[f'{age}_{people}_{sex}'] = [round(float(x), 5) for x in tone]
            # Pale palms are added by tone, so the hands and feet painted with them are not used.
            detail['african'] = detail['african'] * (1 - ends) + detail['caucasian'] * ends
            for people, d in detail.items():
                save(f'{age}_{people}_{sex}', tile.image(.5 + (d + fill) / (2 * RANGE), .5), 95)
    return tones


def save_regions(tile, cleaner, masks):
    """The masks, openness and roughness; returns where each mask lies on the sheet."""
    P, nail = tile.at(V), nails(tile.at(V), tile.at(VN), tile.at)
    speckled = np.clip(masks['cheeks'] * .75 + bump((0, 1.58, .145), .035) * .8 + head * smoothstep(.04, .09, Z) * smoothstep(1.47, 1.5, Y) * .32
                       + .22 * (1 - head) * smoothstep(1.2, 1.38, Y) * cleaner.torso
                       + .25 * sum(gnm.W[:, gnm.names.index(f'{s}_elbow')] for s in ('left', 'right')), 0, 1)
    speckled = speckled * (1 - np.max([masks['lips'], masks['rims'], masks['palms'], masks['flesh'], masks['lids'] * .6], 0))
    layers = {n: tile.at(masks[n]) for n in ('cheeks', 'beard', 'lids', 'brows', 'palms', 'joints', 'flush', 'lips', 'flesh', 'rims', 'nostrils')}
    layers |= {'scalp': tile.at(cleaner.scalp), 'nails': nail, 'freckles': freckles(P, tile.at(speckled))}
    layers['palms'] = layers['palms'] * (1 - nail)
    open_, rough = surface_map(masks, openness())
    open_, rough = tile.at(open_), tile.at(rough) * (1 - nail) + .32 * nail
    save('surface', tile.image(np.stack([open_, rough, 0 * open_], -1), .5), 90)
    return save_masks({n: tile.image(v) for n, v in layers.items()})


def save_zones(columns=5):
    """The zones on one sheet; returns where each lies as [x, y, size, share of the skin's image]."""
    lips = np.clip(smooth((grp('upper_lip') | grp('lower_lip')).astype(float), .0006), 0, 1)
    tile, zones = Tile(2 * ZONE, skin_faces), face_zones(lips)
    sheet, layout = np.zeros((-(-len(zones) // columns) * ZONE, columns * ZONE), np.float32), {}
    for i, (name, values) in enumerate(zones.items()):
        x, y = i % columns * ZONE, i // columns * ZONE
        sheet[y:y + ZONE, x:x + ZONE] = tile.image(tile.at(values))[:ZONE, :ZONE]
        layout[name] = [x, y, ZONE, .5]
    save('zones', sheet, 90)
    return layout


def save_relief(masks):
    fine = Tile(2 * N, skin_faces)
    save('pores', fine.image(pores(fine, masks, nails(fine.at(V), fine.at(VN), fine.at)), .5, 8), 72)
    save('lines', fine.image(np.clip(.6 + .55 * age_lines(fine, masks), 0, 1), .6, 8), 80)


def save_mouth(n=512):
    """Teeth, gums and tongue: ivory and pink, darker towards the throat, as lips and cheeks keep the light out."""
    jaws = np.where((grp('upper_teeth_and_gums') | grp('lower_teeth_and_gums'))[F].all(1))[0]
    t = Tile(n, jaws)
    P, tooth = t.at(V), grp('teeth')[t.tri].all(1)[:, None]
    lower = t.at(grp('lower_teeth_and_gums').astype(float)) > .5
    root = np.where(lower, Y[grp('teeth') & grp('lower_teeth_and_gums')].max() - P[:, 1],
                    P[:, 1] - Y[grp('teeth') & grp('upper_teeth_and_gums')].min())  # metres from the biting edge
    sides = np.zeros(len(V))  # of each tooth, where it touches the next
    for jaw in ('upper', 'lower'):
        for k in teeth_of(gnm, jaw):
            m = V[k].mean(0)
            way = np.cross([0, 1, 0], m - [0, m[1], .1])
            s = np.abs((V[k] - m) @ way)
            sides[k] = (s / s.max()) ** 4
    light = (.16 + .84 * smoothstep(.098, .133, P[:, 2])) * np.where(lower, .8, 1)
    streak = noise(P / [.0012, .02, .0012], 81)
    enamel = np.array([.84, .815, .765]) + smoothstep(.003, .010, root)[:, None] * [-.05, -.08, -.12] + streak[:, None] * .012
    enamel = enamel * (1 - t.at(sides)[:, None] * [.14, .17, .2])
    gum = np.array([.60, .33, .32]) + noise(P / .0016, 82)[:, None] * [.025, .03, .03]
    # What light there is at the back has been reflected by red cheeks.
    save('mouth', t.image(np.where(tooth, enamel, gum) * light[:, None] ** [.85, 1.2, 1.25], .4, 6), 88)

    t = Tile(256, np.where(grp('tongue')[F].all(1))[0])
    P = t.at(V)
    front = smoothstep(.07, .128, P[:, 2])[:, None]
    bumps = cells(P, np.full(len(P), .0011, np.float32), 91)[:, :1]
    groove = np.exp(-(P[:, 0:1] / .0016) ** 2)
    c = np.array([.68, .36, .35]) * (1.05 - .16 * bumps) * (1 - .10 * groove) * (.28 + .72 * front)
    save('tongue', t.image(c, .4, 6), 85)


def save_eyes():
    # The painted irises are more vivid than real ones: (share of colour kept, brightness).
    for name, (colour, light) in {'brown': (.85, 1.1), 'hazel': (.72, .9), 'amber': (.62, .78), 'green': (.62, .9),
                                  'blue': (.75, .95), 'gray': (1, .92)}.items():
        im = np.asarray(Image.open(EYES / f'iris_color_{name}.webp').convert('RGB'), np.float32) / 255
        grey = im @ [.3, .59, .11]
        save(f"iris_{name.replace('gray', 'grey')}", (grey[..., None] + (im - grey[..., None]) * colour) * light, 86, 512)
    save('sclera', np.asarray(Image.open(EYES / 'sclera_color.webp').convert('RGB'), np.float32) / 255, 80, 512)


def blemish_sites(apart=.0055):
    """Places on the face and neck for moles, spots and warts, in an order that any first few are
    spread out: [u, v, image widths per metre, zone], zone 0 nose, 1 cheek, 2 forehead, 3 chin and jaw, 4 neck."""
    rng = np.random.default_rng(4)
    f, uv = F[skin_faces], UV[skin_faces]
    area = np.linalg.norm(np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]), axis=1) / 2
    a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    scale = np.sqrt(np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2 / np.maximum(area, 1e-12))
    # how much longer one way than the other a round spot would come out
    along, across = V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]
    length = np.linalg.norm(along, axis=1)
    x2 = (along * across).sum(1) / np.maximum(length, 1e-9)
    y2 = 2 * area / np.maximum(length, 1e-9)
    M = np.stack([a / np.maximum(length, 1e-9)[:, None], (b - a * (x2 / np.maximum(length, 1e-9))[:, None]) / np.maximum(y2, 1e-9)[:, None]], 2)
    sv = np.linalg.svd(M, compute_uv=False)
    stretch = sv[:, 0] / np.maximum(sv[:, 1], 1e-9)
    k = rng.choice(len(f), 60000, p=area / area.sum())
    r1, r2 = rng.random((2, len(k)))
    B = np.stack([1 - np.sqrt(r1), np.sqrt(r1) * (1 - r2), np.sqrt(r1) * r2], 1)
    P, at, n = (V[f[k]] * B[..., None]).sum(1), (uv[k] * B[..., None]).sum(1), (VN[f[k]] * B[..., None]).sum(1)
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    shy = np.zeros(len(V))
    for g in ('eye_sockets', 'ears', 'upper_lip', 'lower_lip', 'left_eye', 'right_eye'):
        shy[gnm.group(g)] = 1
    d = cKDTree(V[shy > 0]).query(P)[0]
    nose = (x < .018) & (y > 1.560) & (y < 1.602) & (z > .125)
    ok = (n[:, 2] > -.1) & (d > .007) & (y > 1.44) & (y < 1.652) & (z > .02) & ~((np.abs(y - 1.624) < .011) & (x < .064))
    ok &= stretch[k] < 1.7
    ok &= ~((y < 1.500) & (n[:, 1] < -.75)) & ~((n[:, 1] < -.45) & (z > .125) & (y > 1.55))  # under the chin and the nose
    zone = np.select([nose, y < 1.485, y > 1.632, (y < 1.535) & (x < .06)], [0, 4, 2, 3], 1)
    kept = []
    for i in np.where(ok)[0]:
        if not kept or np.linalg.norm(P[kept] - P[i], axis=1).min() > apart:
            kept.append(i)
    return [[round(float(at[i, 0]), 5), round(float(at[i, 1]), 5), round(float(scale[k[i]]), 3), int(zone[i])] for i in kept]


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('parts', nargs='*', default=['details', 'regions', 'zones', 'relief', 'mouth', 'eyes', 'sites'])
    parts = parser.parse_args().parts
    if {'details', 'regions', 'relief'} & set(parts):
        body = body_masks()
        if 'relief' in parts:
            save_relief(body)
        if {'details', 'regions'} & set(parts):
            atlas = Tile(N, skin_faces)
            paint = Cleaner(atlas, body)
            index = DEST / 'index.json'
            meta = json.loads(index.read_text()) if index.exists() else {}
            meta |= {'range': RANGE, 'size': N}
            if 'details' in parts:
                meta['tones'] = save_details(atlas, paint, body)
            if 'regions' in parts:
                meta['masks'] = save_regions(atlas, paint, body)
            dump_json(index, meta)
    if 'zones' in parts:
        index = DEST / 'index.json'
        dump_json(index, json.loads(index.read_text()) | {'zones': save_zones()})
    if 'mouth' in parts:
        save_mouth()
    if 'eyes' in parts:
        save_eyes()
    if 'sites' in parts:
        index = DEST / 'index.json'
        dump_json(index, json.loads(index.read_text()) | {'sites': blemish_sites()})
