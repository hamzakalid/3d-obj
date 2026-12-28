"""Shared paths and mesh helpers for the offline asset pipeline.

The pipeline reads third-party source files from SRC (never committed) and
writes intermediate results to CACHE and browser files to public/data.
"""
import json
import os
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(os.environ.get('CHAR_SRC', ROOT / 'pipeline' / 'sources'))
CACHE = Path(os.environ.get('CHAR_CACHE', ROOT / 'pipeline' / 'cache'))
OUT = ROOT / 'public' / 'data'
CACHE.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

MPFB = SRC / 'mpfb2' / 'src' / 'mpfb' / 'data'
HM_BODY = 13380  # hm08 vertices 0..13379 are skin; the rest are helpers.

# MakeHuman (mixamo-named rig) bone -> GNM joint.
MH2GNM = {'Hips': 'hips', 'Spine': 'spine_1', 'Spine1': 'spine_2', 'Spine2': 'spine_3',
          'Neck': 'neck', 'Head': 'head'}
for _s, _g in (('Left', 'left'), ('Right', 'right')):
    MH2GNM.update({
        f'{_s}Shoulder': f'{_g}_shoulder', f'{_s}Arm': f'{_g}_arm',
        f'{_s}ForeArm': f'{_g}_elbow', f'{_s}Hand': f'{_g}_hand',
        f'{_s}UpLeg': f'{_g}_leg', f'{_s}Leg': f'{_g}_knee',
        f'{_s}Foot': f'{_g}_foot', f'{_s}ToeBase': f'{_g}_toe_base'})
    for _f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'):
        for _k in (1, 2, 3):
            MH2GNM[f'{_s}Hand{_f}{_k}'] = f'{_g}_hand_{_f.lower()}_{_k}'


class Gnm:
    """The raw GNM Body v4 archive with a few derived lookups."""

    def __init__(self):
        d = np.load(SRC / 'gnm' / 'gnm_body.npz', allow_pickle=False)
        self.d = d
        self.V = d['template_vertex_positions'].astype(np.float64)
        self.J = d['template_joint_positions'].astype(np.float64)
        self.names = [str(n) for n in d['joint_names']]
        self.parents = d['joint_parent_indices']
        self.F = d['triangles']
        self.groups = {str(n): g for n, g in zip(d['vertex_group_names'], d['vertex_groups'])}
        self.W = d['skinning_weights'].T.astype(np.float64)  # V x 64

    def joint(self, name):
        return self.J[self.names.index(name)]

    def group(self, name):
        return self.groups[name] > 0.5


def read_obj(path):
    """Positions, uvs and faces (as lists of (v, vt)) of an OBJ file, plus group names."""
    V, T, F, G, g = [], [], [], [], None
    for line in open(path):
        p = line.split()
        if not p:
            continue
        if p[0] == 'v':
            V.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt':
            T.append([float(x) for x in p[1:3]])
        elif p[0] == 'g':
            g = p[1]
        elif p[0] == 'f':
            F.append([tuple(int(i) - 1 for i in c.split('/')[:2]) for c in p[1:]])
            G.append(g)
    return np.array(V), np.array(T), F, G


def load_hm08():
    """hm08 in metres, standing on y=0 with the same facing (+z) as GNM."""
    V, T, F, G = read_obj(MPFB / '3dobjs' / 'base.obj')
    V = V * 0.1
    V[:, 1] -= V[:HM_BODY, 1].min()
    return V, T, F, G


def triangulate(faces, keep=lambda i: True):
    out = []
    for i, f in enumerate(faces):
        if not keep(i):
            continue
        v = [c[0] for c in f]
        out += [[v[0], v[k], v[k + 1]] for k in range(1, len(v) - 1)]
    return np.array(out, np.int64)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def vertex_normals(V, F):
    n = np.zeros_like(V)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for k in range(3):
        np.add.at(n, F[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def closest_on_triangles(P, A, B, C):
    """Closest points (and barycentrics) of P[i] on triangle (A,B,C)[i], vectorised."""
    ab, ac, ap = B - A, C - A, P - A
    d1, d2 = (ab * ap).sum(-1), (ac * ap).sum(-1)
    bp = P - B
    d3, d4 = (ab * bp).sum(-1), (ac * bp).sum(-1)
    cp = P - C
    d5, d6 = (ab * cp).sum(-1), (ac * cp).sum(-1)
    va, vb, vc = d3 * d6 - d5 * d4, d5 * d2 - d1 * d6, d1 * d4 - d3 * d2
    den = va + vb + vc
    den = np.where(np.abs(den) < 1e-20, 1e-20, den)
    v, w = vb / den, vc / den
    out = np.stack([1 - v - w, v, w], -1)

    def put(mask, bary):
        out[mask] = np.stack([np.broadcast_to(b, P.shape[:-1])[mask] for b in bary], -1)
    eps = 1e-20
    t = d1 / np.where(np.abs(d1 - d3) < eps, eps, d1 - d3)
    e_ab = (vc <= 0) & (d1 >= 0) & (d3 <= 0)
    put(e_ab, (1 - t, t, 0 * t))
    t = d2 / np.where(np.abs(d2 - d6) < eps, eps, d2 - d6)
    e_ac = (vb <= 0) & (d2 >= 0) & (d6 <= 0)
    put(e_ac, (1 - t, 0 * t, t))
    s = (d4 - d3) + (d5 - d6)
    t = (d4 - d3) / np.where(np.abs(s) < eps, eps, s)
    e_bc = (va <= 0) & ((d4 - d3) >= 0) & ((d5 - d6) >= 0)
    put(e_bc, (0 * t, 1 - t, t))
    o = np.zeros_like(d1)
    put((d1 <= 0) & (d2 <= 0), (o + 1, o, o))
    put((d3 >= 0) & (d4 <= d3), (o, o + 1, o))
    put((d6 >= 0) & (d5 <= d6), (o, o, o + 1))
    Q = A * out[..., :1] + B * out[..., 1:2] + C * out[..., 2:]
    return Q, out


class Surface:
    """Closest-point queries on a triangle mesh with optional normal and label checks."""

    def __init__(self, V, F, labels=None):
        self.V, self.F = V, F
        self.N = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
        self.N /= np.maximum(np.linalg.norm(self.N, axis=1, keepdims=True), 1e-15)
        self.tree = cKDTree(V[F].mean(1))
        self.labels = labels  # per face

    def query(self, P, k=24, normals=None, min_dot=0.3, labels=None, compat=None):
        """Returns point, face index, barycentrics, distance; face -1 where nothing matched."""
        _, idx = self.tree.query(P, k=min(k, self.tree.n))
        idx = idx.reshape(len(P), -1)
        tri = self.F[idx]
        A, B, C = (self.V[tri[..., i]] for i in range(3))
        Q, bary = closest_on_triangles(np.broadcast_to(P[:, None], A.shape), A, B, C)
        dist = np.linalg.norm(Q - P[:, None], axis=-1)
        if normals is not None:
            dist = np.where((self.N[idx] * normals[:, None]).sum(-1) < min_dot, np.inf, dist)
        if labels is not None:
            dist = np.where(compat[labels[:, None], self.labels[idx]], dist, np.inf)
        b = dist.argmin(1)
        r = np.arange(len(P))
        face = np.where(np.isfinite(dist[r, b]), idx[r, b], -1)
        return Q[r, b], face, bary[r, b], dist[r, b]


def rbf(src, dst, reg=1e-9):
    """Smooth 3D warp sending src points to dst points (linear kernel + affine)."""
    n = len(src)
    K = np.linalg.norm(src[:, None] - src[None], axis=-1) - reg * np.eye(n)
    P = np.c_[np.ones(n), src]
    A = np.block([[K, P], [P.T, np.zeros((4, 4))]])
    X = np.linalg.solve(A, np.r_[dst - src, np.zeros((4, 3))])

    def f(Q):
        return Q + np.linalg.norm(Q[:, None] - src[None], axis=-1) @ X[:n] + np.c_[np.ones(len(Q)), Q] @ X[n:]
    return f


def dump_json(path, obj):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(obj, separators=(',', ':')))
