"""Microsoft Rocketbox avatars: reading them, and moving their clothes onto GNM.

All adult avatars of one sex share one skeleton and one naked body, seen on the two
swimmers. register() lays that body over a GNM body of the same sex; Fit then carries
anything worn by any avatar of that sex the same way.
"""
import io
import subprocess
import zipfile
from types import SimpleNamespace

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.sparse import bmat, coo_matrix, diags, eye
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

from common import CACHE, ROOT, SRC, Surface, smoothstep, vertex_normals
from garments import clear_body
from pak import read_pak
from person import Person

RAW = CACHE / 'rocketbox'
SWIMMER = {'male': 'Sports_Male_01', 'female': 'Sports_Female_01'}
# GNM bodies built like the avatars, so that little has to be warped.
BUILD = {'male': {'gender': 1, 'weight': -.6}, 'female': {'gender': -1, 'weight': -1.4}}

MAP = {'Pelvis': 'hips', 'Spine': 'spine_1', 'Spine1': 'spine_2', 'Spine2': 'spine_3', 'Neck': 'neck', 'Head': 'head'}
for _s, _g in (('L', 'left'), ('R', 'right')):
    MAP.update({f'{_s} Clavicle': f'{_g}_shoulder', f'{_s} UpperArm': f'{_g}_arm', f'{_s} Forearm': f'{_g}_elbow',
                f'{_s} Hand': f'{_g}_hand', f'{_s} Thigh': f'{_g}_leg', f'{_s} Calf': f'{_g}_knee',
                f'{_s} Foot': f'{_g}_foot', f'{_s} Toe0': f'{_g}_toe_base'})
    for _i, _f in enumerate(('thumb', 'index', 'middle', 'ring', 'pinky')):
        for _k in range(3):
            MAP[f'{_s} Finger{_i}{_k or ""}'] = f'{_g}_hand_{_f}_{_k + 1}'
BONES = list(MAP)

TORSO, HEAD, ARM, HAND, LEG, FOOT = range(6)
RIGHT = 10  # added to the region of right-hand limbs


def _region(gnm_name):
    side = RIGHT if gnm_name.startswith('right') else 0
    for part, region in (('eye', HEAD), ('shoulder', TORSO), ('hand', HAND), ('arm', ARM), ('elbow', ARM),
                         ('leg', LEG), ('knee', LEG), ('foot', FOOT), ('toe', FOOT)):
        if part in gnm_name:
            return region + (side if region > HEAD else 0)
    return HEAD if gnm_name in ('neck', 'head') else TORSO


REGION = np.array([_region(MAP[b]) for b in BONES])


def unpack():
    """Decodes the downloaded avatars once (level "high" of ch-bas/rocketbox-threejs v0.1.0: 2048 px textures)."""
    if not (RAW / 'Wood_Male_01.pak').exists():
        with zipfile.ZipFile(SRC / 'rocketbox-high' / 'high.zip') as z:
            z.extractall(RAW / 'glb', [n for n in z.namelist() if n.endswith('.glb') and '/' not in n])
        subprocess.run(['node', ROOT / 'pipeline' / 'rocketbox_glb.mjs', RAW / 'glb', RAW], check=True)


def _matrix(node):
    x, y, z, w = node['r']
    M = np.eye(4)
    M[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                          [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                          [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * node['s']
    M[:3, 3] = node['t']
    return M


class Avatar:
    """parts: dicts with material, V (rest pose, metres), F, uv, W (per BONES), image name, blend."""

    def __init__(self, name):
        meta, self.arrays = read_pak(RAW / f'{name}.pak')
        self.name, self.sex = name, 'female' if '_Female' in name or name.startswith('Female') else 'male'
        if name.startswith(('Fire_Female', 'Police_Female')):
            self.sex = 'male'  # these wear the male body
        nodes = meta['nodes']
        parent = np.full(len(nodes), -1)
        for i, n in enumerate(nodes):
            parent[n['children']] = i
        world = {}

        def place(i):
            if i not in world:
                world[i] = _matrix(nodes[i]) if parent[i] < 0 else place(parent[i]) @ _matrix(nodes[i])
            return world[i]
        G = np.array([place(i) for i in range(len(nodes))])
        self.joint = {n['name'][6:]: G[i, :3, 3] for i, n in enumerate(nodes)}
        # face bones and helpers count as the nearest mapped bone above them
        look = np.zeros(len(nodes), int)
        for i in range(len(nodes)):
            j = i
            while j >= 0 and nodes[j]['name'][6:] not in MAP:
                j = parent[j]
            look[i] = BONES.index(nodes[j]['name'][6:]) if j >= 0 else 0
        self.parts = {}
        for i, p in enumerate(meta['parts']):
            a = {k: self.arrays[f'{k}{i}'] for k in 'PJWFB'} | {'uv': self.arrays[f'uv{i}'].astype(float)}
            weight = a['W'].astype(float) / a['W'].sum(1, keepdims=True)
            bones = np.array(p['joints'])
            M = G[bones] @ a['B'].reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
            V = np.einsum('vk,vkab,vb->va', weight, M[a['J']], np.c_[a['P'], np.ones(len(a['P']))])[:, :3]
            W = np.zeros((len(V), len(BONES)))
            np.add.at(W, (np.arange(len(V))[:, None], look[bones[a['J']]]), weight)
            t = p['transform'] or {}
            uv = a['uv'] * t.get('scale', [1, 1]) + t.get('offset', [0, 0])
            name = p['material'].split('_', 1)[-1]
            self.parts[name] = {'V': V, 'F': a['F'].reshape(-1, 3).astype(np.int64), 'uv': uv, 'W': W,
                                'image': p.get('color'), 'normal': p.get('normal'), 'blend': p['blend']}

    def image(self, name):
        return Image.open(io.BytesIO(self.arrays[f'image_{name}'].tobytes()))


def weld(V, tol=2e-4):
    _, first, inv = np.unique(np.round(V / tol).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return first, inv.ravel()


def solid(F):
    return F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0])]


def neighbours(n, F):
    e = np.unique(np.sort(np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], 1), axis=0)
    A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    return diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A


# ---- the naked body onto GNM ------------------------------------------------------------

def _turn(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    x, y, z = np.cross(a, b)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + K + K @ K / (1 + a @ b)


def _place(A, src, dst):
    M = np.eye(4)
    M[:3, :3], M[:3, 3] = A, dst - A @ src
    return M


def _start(r, g, V0, W0, V):
    """One affine map per bone from the avatar's joints r to the GNM joints g."""
    def mid(d, x):
        return (d['L ' + x] + d['R ' + x]) / 2
    hr, hg, sr, sg = mid(r, 'Thigh'), mid(g, 'Thigh'), mid(r, 'UpperArm'), mid(g, 'UpperArm')
    k = V[:, 1].max() / (V0[:, 1].max() - .01)
    T = np.diag([k, (sg[1] - hg[1]) / (sr[1] - hr[1]), k])
    T[2, 1] = ((sg[2] - hg[2]) - k * (sr[2] - hr[2])) / (sr[1] - hr[1])
    M = dict.fromkeys(('Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'L Clavicle', 'R Clavicle'), _place(T, hr, hg))

    def nose(P, near):
        return P[near][P[near][:, 2].argmax()]
    M['Head'] = _place(np.eye(3) * k, nose(V0, W0[:, BONES.index('Head')] > .9), nose(V, V[:, 1] > g['Head'][1]))
    for s in 'LR':
        for b, c in (('UpperArm', 'Forearm'), ('Forearm', 'Hand'), ('Thigh', 'Calf'), ('Calf', 'Foot')):
            b, c = f'{s} {b}', f'{s} {c}'
            d, e = r[c] - r[b], g[c] - g[b]
            u = d / np.linalg.norm(d)
            along = np.linalg.norm(e) / np.linalg.norm(d)
            M[b] = _place(_turn(d, e) @ (k * np.eye(3) + (along - k) * np.outer(u, u)), r[b], g[b])
        palm = [f'{s} Hand'] + [f'{s} Finger{i}' for i in range(5)]
        A, B = (np.array([d[x] for x in palm]) for d in (r, g))
        a, b = A - A.mean(0), B - B.mean(0)
        U, _, Vt = np.linalg.svd(b.T @ a)
        H = U @ np.diag([1, 1, np.linalg.det(U @ Vt)]) @ Vt * np.sqrt((b ** 2).sum() / (a ** 2).sum())
        M[palm[0]] = _place(H, A.mean(0), B.mean(0))
        for i in range(5):
            c = [f'{s} Finger{i}{n}' for n in ('', 1, 2)]
            for n, b in enumerate(c):
                o = min(n, 1)
                d, e = H @ (r[c[o + 1]] - r[c[o]]), g[c[o + 1]] - g[c[o]]
                M[b] = _place(_turn(d, e) @ H * np.linalg.norm(e) / np.linalg.norm(d), r[b], g[b])
        d, e = (x[f'{s} Toe0'] - x[f'{s} Foot'] for x in (r, g))
        t = np.arctan2(e[0], e[2]) - np.arctan2(d[0], d[2])
        Y = np.array([[np.cos(t), 0, np.sin(t)], [0, 1, 0], [-np.sin(t), 0, np.cos(t)]]) * k
        M[f'{s} Foot'] = M[f'{s} Toe0'] = _place(Y, r[f'{s} Foot'] * [1, 0, 1], g[f'{s} Foot'] * [1, 0, 1])
    return np.array([M[b] for b in BONES])


def _blend(M, W, P):
    return np.einsum('vj,jab,vb->va', W, M, np.c_[P, np.ones(len(P))])[:, :3]


def register(host, sex):
    """The swimmer's body in the avatar's rest pose (V0) and lying on a GNM body (X)."""
    path = CACHE / f'rocketbox_{sex}.npz'
    if path.exists():
        return dict(np.load(path))
    a, person = Avatar(SWIMMER[sex]), Person()
    V, J = person.shape(**BUILD[sex])
    names, F = host.gnm.names, host.F
    parts = [a.parts['body'], a.parts['head']]
    P, W = (np.concatenate([p[k] for p in parts]) for k in 'VW')
    first, inv = weld(P)
    F0 = solid(inv[np.r_[parts[0]['F'], parts[1]['F'] + len(parts[0]['V'])]])
    V0, W0, n = P[first], W[first], len(first)
    M = _start(a.joint, {b: J[names.index(MAP[b])] for b in BONES}, V0, W0, V)
    X0 = X = _blend(M, W0, V0)
    region = REGION[W0.argmax(1)]
    target = np.array([_region(x) for x in names])[host.joint_of]
    fits = np.eye(20, dtype=bool)
    for i, j in ((TORSO, HEAD), (TORSO, ARM), (ARM, HAND), (TORSO, LEG), (LEG, FOOT)):
        for s in (0, RIGHT):
            p, q = (i if i == TORSO else i + s), (j if j == HEAD else j + s)
            fits[p, q] = fits[q, p] = True
    fits[LEG, LEG + RIGHT] = fits[LEG + RIGHT, LEG] = True
    # hair, and the inside of mouth and eyes, must not pull
    c = a.joint['Head']
    use = (region != HEAD) | (V0[:, 1] < c[1] - .02) | ((V0[:, 2] > c[2] + .05) & (V0[:, 1] < c[1] + .13))
    L = eye(n) - neighbours(n, F0)
    LL, zero = L.T @ L, 0 * eye(n)
    surface = Surface(V, F, labels=target[F[:, 0]])
    for step, stiff in enumerate([300] * 6 + [100] * 6 + [30] * 8 + [10] * 8 + [4] * 8):
        q, f, _, d = surface.query(X, k=24, normals=vertex_normals(X, F0), min_dot=.35 if step < 12 else .5,
                                   labels=region, compat=fits)
        w = np.where((f >= 0) & use & (d < (.1 if step < 12 else .06)), 1 / (1 + (np.minimum(d, 1) / .03) ** 2), 0)
        N, gap = surface.N[f], np.where(w[:, None] > 0, q - X0, 0)
        K = [[diags(w * (N[:, i] * N[:, j] + (.06 if i == j else 0))) + (stiff * LL + 1e-4 * eye(n) if i == j else zero)
              for j in range(3)] for i in range(3)]
        rhs = np.concatenate([w * N[:, i] * (N * gap).sum(1) + .06 * w * gap[:, i] for i in range(3)])
        X = X0 + splu(bmat(K).tocsc()).solve(rhs).reshape(3, n).T
    out = {'V0': V0, 'W0': W0, 'F0': F0, 'M': M, 'X': X, 'body': V}
    np.savez(path, **out)
    off = d[w > 0] * 1000
    print(sex, 'body registered: %.1f mm mean, %.1f mm 95th percentile' % (off.mean(), np.percentile(off, 95)))
    return out


class Fit:
    """Carries clothes of one sex from the avatars' rest pose onto the GNM body `self.body`."""

    def __init__(self, host, sex):
        r = register(host, sex)
        self.V0, self.W0, self.body = r['V0'], r['W0'], r['body']
        self.F0, self.X = r['F0'], r['X']
        H, M = np.c_[self.V0, np.ones(len(self.V0))], []
        for j, start in enumerate(r['M']):  # best affine map of each bone's flesh, held near the start
            w = self.W0[:, j]
            A = (H * w[:, None]).T @ H + 1e-3 * np.eye(4)
            M.append(np.vstack([np.linalg.solve(A, (H * w[:, None]).T @ self.X + 1e-3 * start[:3].T).T, [0, 0, 0, 1]]))
        self.M = np.array(M)
        self.rest = self.X - _blend(self.M, self.W0, self.V0)
        self.tree = cKDTree(self.V0)
        self.skin = Surface(self.body, host.F)
        self.dressed = SimpleNamespace(gnm=SimpleNamespace(V=self.body), N=vertex_normals(self.body, host.gnm.F),
                                       F=host.F, ext=host.ext, adj=host.adj)

    def __call__(self, V, W):
        d, k = self.tree.query(V, k=32)
        alike = np.minimum(W[:, None], self.W0[k]).sum(-1)
        w = (alike ** 2 + 1e-6) * np.exp(-(d ** 2 - d[:, :1] ** 2) / (.02 + .7 * d[:, :1]) ** 2)
        return _blend(self.M, W, V) + (w[..., None] * self.rest[k]).sum(1) / w.sum(1, keepdims=True)

    def shoes(self, V, W):
        """Where closed shoes go: like the foot, but without bending, so that soles stay flat.
        Also returns how much of a foot each point is."""
        out, share = np.zeros_like(V), np.zeros(len(V))
        for side in 'LR':
            j = [BONES.index(f'{side} {b}') for b in ('Foot', 'Toe0')]
            own = self.W0[:, j].sum(1) > .9
            a, b = (P[own][:, [0, 2]] @ [1, 1j] for P in (self.V0, self.X))
            turn = np.vdot(a - a.mean(), b - b.mean()) / np.vdot(a - a.mean(), a - a.mean()) * 1.045  # room for the foot
            w = W[:, j].sum(1)
            at = (V[:, [0, 2]] @ [1, 1j] - a.mean()) * turn + b.mean()
            out += w[:, None] * np.c_[at.real, V[:, 1] * abs(turn), at.imag]
            share += w
        return out / np.maximum(share, 1e-6)[:, None], smoothstep(.3, .8, share)

    def lift(self, P, F, zones, gap):
        """Lifts cloth that comes closer than `gap` to the skin; layers keep their order."""
        return clear_body(self.dressed, P, F, gap, zones)


# ---- telling skin and garments apart --------------------------------------------------

def lab(rgb):
    c = np.where(rgb > .04045, ((rgb + .055) / 1.055) ** 2.4, rgb / 12.92)
    c = c @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]]) / [.9505, 1, 1.089]
    f = np.where(c > .008856, np.cbrt(c), 7.787 * c + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def islands(n, F):
    e = np.r_[F[:, [0, 1]], F[:, [1, 2]]]
    return connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1]


def draw_uv(uv, F, size, values):
    """Paints one integer per triangle into its texture area; -1 elsewhere."""
    im = Image.new('I', size, -1)
    pen = ImageDraw.Draw(im)
    for t, v in zip(uv[F] * size - .5, values):
        pen.polygon([tuple(p) for p in t], fill=int(v), outline=int(v))
    return np.asarray(im)


class Outfit:
    """An avatar's body mesh split into skin and garments.

    `island`: uv island of every triangle; `label`: skin, top, bottom, shoes, gloves or trinket per island;
    `texel` and `bare`: island number and whether skin shows, per texel of a 1024 px map.
    skin: the parts of the body where bare skin may be found; mixed: islands that are not
    all skin although most of them is; labels: {label: islands} to correct the guesses;
    least: texels of the smallest patch of skin.
    """

    def __init__(self, avatar, part='body', labels=(), skin=range(6), mixed=(), least=150):
        self.avatar, p = avatar, avatar.parts[part]
        self.part = p
        V, F, uv, W = p['V'], p['F'], p['uv'], p['W']
        im = avatar.image(p['image']).convert('RGBA')
        self.rgba = np.asarray(im, np.float32) / 255
        im = im.resize((1024, 1024), Image.BOX)  # skin is told apart at this size
        of = islands(len(V), F)[F[:, 0]]
        _, self.island = np.unique(of, return_inverse=True)
        n = self.island.max() + 1
        self.texel = draw_uv(uv, F, im.size, self.island)
        vertex = REGION[W.argmax(1)] % RIGHT
        region = np.array([np.bincount(vertex[F[self.island == i]].ravel(), minlength=6).argmax() for i in range(n)])
        size = np.bincount(self.island)
        area = np.bincount(self.texel[self.texel >= 0], minlength=n)
        colour = lab(ndi.gaussian_filter(np.asarray(im, np.float32)[..., :3] / 255, (1, 1, 0)))
        self.bare = np.zeros(self.texel.shape, bool)
        kind = np.full(n, '', object)
        if len(skin):
            like, near = self.skin_like(colour, np.isin(self.texel, np.where(region == HAND)[0]))
            for i in range(n):
                here = self.texel == i
                share = like[here].mean() if area[i] and region[i] in skin else 0
                if share > (.35 if region[i] in (ARM, HAND, LEG) else .85) and i not in mixed:
                    kind[i] = 'skin'
                elif (region[i] in (TORSO, HEAD, FOOT) or i in mixed) and share > .02:
                    self.bare |= self.patch(here & like, here & near, least)
        top = np.array([V[F[self.island == i], 1].max() for i in range(n)])
        for i in np.where(kind == '')[0]:
            low = region[i] in (LEG, FOOT)
            kind[i] = 'gloves' if region[i] == HAND else 'shoes' if low and top[i] < .52 else 'bottom' if low else 'top'
        self.small_ones(kind, size, V, F, colour, area)
        kind[self.trinkets(V, F, vertex, n)] = 'trinket'
        for name, ids in dict(labels).items():
            kind[list(ids)] = name
        self.bare[np.isin(self.texel, np.where(kind == 'skin')[0])] = True
        self.label = kind

    def trinkets(self, V, F, region, n):
        """Watches, bracelets and earrings: small meshes of their own on the arms or head."""
        _, at = weld(V)
        piece = islands(at.max() + 1, at[F])[at[F[:, 0]]]
        small = np.bincount(piece)[piece] < 260
        there = np.isin(region[F[:, 0]], (ARM, HAND, HEAD))
        return [i for i in range(n) if (small & there)[self.island == i].all()]

    @staticmethod
    def skin_like(colour, hands):
        S = colour[hands]
        if len(S) < 100:
            return (np.zeros(hands.shape, bool),) * 2
        m = np.median(S, 0)
        inv = np.linalg.inv(np.cov((S[:, 1:] - m[1:]).T) + 2 * np.eye(2))
        d = colour[..., 1:] - m[1:]
        far = np.sqrt(np.einsum('...i,ij,...j->...', d, inv, d))
        lo, hi = np.percentile(S[:, 0], [1, 99.5])
        L, vivid = colour[..., 0], np.linalg.norm(colour[..., 1:], axis=-1) > .5 * np.linalg.norm(m[1:])
        return (ndi.median_filter((vivid & (far < 3.2) & (L > lo - 14) & (L < hi + 8)).astype(np.uint8), 7) > 0,
                vivid & (far < 5.5) & (L > lo - 28) & (L < hi + 12))

    @staticmethod
    def patch(seed, near, least):
        """Grows sure skin into likely skin; drops specks and fills holes."""
        near = ndi.binary_opening(near | seed, iterations=1)
        ids, _ = ndi.label(near)
        size = np.bincount(ids[seed], minlength=ids.max() + 1)
        size[0] = 0
        out = size[ids] > least
        holes, _ = ndi.label(~out)
        out |= np.bincount(holes.ravel())[holes] < 400
        return ndi.binary_dilation(out, iterations=2)

    def small_ones(self, kind, size, V, F, colour, area):
        """Hems and folds have islands of their own: they belong with what they touch and look like."""
        _, at = weld(V)
        mean = np.array([colour[self.texel == i].mean(0) if area[i] else [0, 0, 0] for i in range(len(kind))])
        big = [i for i in range(len(kind)) if size[i] >= 45 and kind[i] != 'skin']
        touch = {i: np.unique(at[F[self.island == i]]) for i in range(len(kind))}
        for i in np.where((size < 45) & (kind != 'skin'))[0]:
            near = [j for j in big if len(np.intersect1d(touch[i], touch[j], assume_unique=True)) > 1]
            if near:
                kind[i] = kind[min(near, key=lambda j: np.linalg.norm(mean[i] - mean[j]))]


# ---- textures -------------------------------------------------------------------------

class Atlas:
    """Collects the used patches of several textures into one image, for colour, bareness and masks alike."""

    PAD = 6

    def __init__(self, sheets, biggest=1024):
        """sheets: [(uv per corner (t x 3 x 2), island per triangle, (width, height))]"""
        self.sheets, boxes = sheets, []
        for s, (uv, island, size) in enumerate(sheets):
            corners = uv * size
            own = [[corners[island == i].min((0, 1)), corners[island == i].max((0, 1)), {i}] for i in np.unique(island)]
            merged = True
            while merged:  # islands that interlock travel together
                merged = False
                for a in range(len(own)):
                    for b in range(len(own) - 1, a, -1):
                        if (own[a][0] < own[b][1] + 2).all() and (own[b][0] < own[a][1] + 2).all():
                            own[a] = [np.minimum(own[a][0], own[b][0]), np.maximum(own[a][1], own[b][1]),
                                      own[a][2] | own[b][2]]
                            del own[b]
                            merged = True
            for lo, hi, ids in own:
                lo, hi = np.floor(lo).astype(int) - 1, np.ceil(hi).astype(int) + 1
                boxes.append({'sheet': s, 'lo': lo, 'size': hi - lo, 'ids': sorted(ids)})
        boxes.sort(key=lambda b: -b['size'][1])
        self.scale = 1.0
        while True:
            fits = [f for f in (self.shelves(boxes, w, biggest) for w in range(64, biggest + 1, 32)) if f]
            if fits:
                (self.width, self.height), places = min(fits, key=lambda f: f[0][0] * f[0][1])
                break
            self.scale *= .94
        for b, at in zip(boxes, places):
            b['at'] = at
        self.boxes = boxes

    def shelves(self, boxes, width, biggest):
        x = y = shelf = right = 0
        places = []
        for b in boxes:
            w, h = np.ceil(b['size'] * self.scale).astype(int) + 2 * self.PAD
            if w > width:
                return None
            if x + w > width:
                x, y, shelf = 0, y + shelf, 0
            places.append((x + self.PAD, y + self.PAD))
            x, shelf = x + w, max(shelf, h)
            right = max(right, x)
        size = -(-right // 4) * 4, -(-(y + shelf) // 4) * 4
        return (size, places) if max(size) <= biggest else None

    def uv(self, s):
        uv, island, size = self.sheets[s]
        out = np.zeros_like(uv)
        for b in self.boxes:
            if b['sheet'] == s:
                t = np.isin(island, b['ids'])
                out[t] = ((uv[t] * size - b['lo']) * self.scale + b['at']) / (self.width, self.height)
        return out

    def draw(self, images, used, order=1):
        """images / used: per sheet an array (any resolution) and a mask of texels that matter. Returns image and mask."""
        c = images[0].shape[2]
        out, where = np.zeros((self.height, self.width, c), np.float32), np.zeros((self.height, self.width), bool)
        for b in self.boxes:
            im, ok = images[b['sheet']], used[b['sheet']]
            (x, y), (w, h), P = b['at'], np.ceil(b['size'] * self.scale).astype(int), self.PAD
            gy, gx = np.mgrid[-P:h + P, -P:w + P]
            size = self.sheets[b['sheet']][2]

            def sample(a, **how):
                k = np.array(a.shape[1::-1]) / size
                lo = np.maximum((b['lo'] * k).astype(int) - 24, 0)
                hi = ((b['lo'] + b['size']) * k).astype(int) + 24
                a = a[lo[1]:hi[1], lo[0]:hi[0]]
                at = [((g + .5) / self.scale + b['lo'][i]) * k[i] - .5 - lo[i] for i, g in ((1, gy), (0, gx))]
                blur = .4 * k[0] / self.scale
                if a.ndim == 2:
                    return ndi.map_coordinates(a, at, **how)
                if blur > .5 and how['order']:
                    a = ndi.gaussian_filter(a, (blur, blur, 0))
                return np.stack([ndi.map_coordinates(a[..., i], at, **how) for i in range(c)], -1)
            sl = slice(y - P, y + h + P), slice(x - P, x + w + P)
            out[sl] = sample(im, order=order, mode='nearest')
            where[sl] = sample(ok.astype(np.uint8), order=0, mode='constant') > 0
        return out, where


def spread(im, known):
    """Continues the known texels outwards, so that neither skin nor black bleeds into cloth."""
    if known.all() or not known.any():
        return im
    d, (i, j) = ndi.distance_transform_edt(~known, return_indices=True)
    near = im[i, j]
    w = known[..., None].astype(np.float32)
    far = np.broadcast_to((im * w).sum((0, 1)) / w.sum(), im.shape)
    t = np.clip((d - 10) / 30, 0, 1)[..., None]
    return near * (1 - t) + far * t


def even_out(rgb, cloth, radius=14):
    """Plain cloth of one colour: keeps the weave and small folds, drops painted-in shadows and stains."""
    grey = rgb @ np.float32([.21, .72, .07])
    low = ndi.gaussian_filter(grey * cloth, radius) / (ndi.gaussian_filter(cloth.astype(np.float32), radius) + 1e-4)
    colour = rgb[cloth & (grey >= np.percentile(grey[cloth], 60))].mean(0)
    return np.clip(np.clip(grey / np.maximum(low, .02), .95, 1.04)[..., None] * colour, 0, 1).astype(np.float32)


def lift_shadows(rgb, cloth, radius=10):
    """Brightens what long hair used to shade, up to the usual brightness of the cloth."""
    grey = rgb @ np.float32([.21, .72, .07])
    low = ndi.gaussian_filter(grey * cloth, radius) / (ndi.gaussian_filter(cloth.astype(np.float32), radius) + 1e-4)
    gain = np.where(cloth, np.clip(np.percentile(low[cloth], 60) / np.maximum(low, .02), 1, 3), 1)
    return np.clip(rgb * ndi.gaussian_filter(gain, 1)[..., None], 0, 1).astype(np.float32)


def webp(rgb, alpha=None, quality=82):
    a = np.clip(rgb * 255 + .5, 0, 255).astype(np.uint8)
    if alpha is not None:
        a = np.dstack([a, np.clip(alpha * 255 + .5, 0, 255).astype(np.uint8)])
    out = io.BytesIO()
    Image.fromarray(a).save(out, 'WEBP', quality=quality, method=6, alpha_quality=80, exact=True)
    return out.getvalue(), 'image/webp'
