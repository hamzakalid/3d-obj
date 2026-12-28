"""Shape controls expressed on the GNM Body mesh.

* body corners: MakeHuman's gender/age/muscle/weight/height targets, carried over
  by the registration and solved into GNM's own skeleton + body components, so the
  results stay inside Google's space of real body shapes;
* faces: GNM Head's semantic sampler (gender x ancestry), whose head shapes are
  copied to the matching body vertices and faded out down the neck.
"""
import gzip
import itertools

import numpy as np

from common import CACHE, HM_BODY, MPFB, SRC, Surface, smoothstep, vertex_normals

TARGETS = MPFB / 'targets' / 'macrodetails'
GENDERS, AGES = ('female', 'male'), ('young', 'old')
MUSCLE = ('minmuscle', 'averagemuscle', 'maxmuscle')
WEIGHT = ('minweight', 'averageweight', 'maxweight')
HEIGHT = ('minheight', 'maxheight')


def read_target(name):
    d = np.zeros((HM_BODY, 3))
    for line in gzip.open(TARGETS / f'{name}.target.gz', 'rt'):
        p = line.split()
        if len(p) == 4 and p[0].isdigit() and int(p[0]) < HM_BODY:
            d[int(p[0])] = [float(x) * 0.1 for x in p[1:]]
    return d


class Transfer:
    """Carries hm08 displacements to GNM vertices, turning them with the limbs."""

    def __init__(self, gnm):
        r = np.load(CACHE / 'hm08_on_gnm.npz')
        V0, V1 = r['rest'][:HM_BODY], r['on_gnm'][:HM_BODY]
        tri = r['tri'][~r['inner'][r['tri']].any(1)]
        N = vertex_normals(gnm.V, gnm.F)
        _, f, self.bary, self.dist = Surface(V1, tri).query(gnm.V, k=24, normals=N, min_dot=0.2)
        lost = f < 0
        if lost.any():
            _, f2, b2, d2 = Surface(V1, tri).query(gnm.V[lost], k=12)
            f[lost], self.bary[lost], self.dist[lost] = f2, b2, d2
        self.idx = tri[f]
        # rotation of each limb between the two rest poses, blended over the skin
        Rj = []
        P0, P1 = self(V0), self(V1)
        for j in range(64):
            w = gnm.W[:, j] ** 2 * (self.dist < .01)
            if w.sum() < 1:
                Rj.append(np.eye(3))
                continue
            a = P0 - (w[:, None] * P0).sum(0) / w.sum()
            b = P1 - (w[:, None] * P1).sum(0) / w.sum()
            U, _, Vt = np.linalg.svd((w[:, None] * b).T @ a)
            Rj.append(U @ np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))]) @ Vt)
        U, _, Vt = np.linalg.svd(np.einsum('vj,jab->vab', gnm.W, np.array(Rj)))
        self.R = U @ Vt
        self.scale = (np.ptp(V1[:, 1])) / np.ptp(V0[:, 1])

    def __call__(self, X):
        return np.einsum('vk,vk...->v...', self.bary, X[self.idx])

    def delta(self, d):
        return self.scale * np.einsum('vab,vb->va', self.R, self(d))


def body_corners(gnm):
    """Returns names and GNM identity coefficients for every macro corner, plus fit errors."""
    t = Transfer(gnm)
    names, D = [], []
    # MakeHuman stores the basic woman/man, young/old shapes once per ancestry group;
    # their mean is used so that ancestry never decides anyone's body type here.
    form = {(g, a): np.mean([read_target(f'{r}-{g}-{a}') for r in ('african', 'asian', 'caucasian')], 0)
            for g in GENDERS for a in AGES}
    for g, a, m, w in itertools.product(GENDERS, AGES, MUSCLE, WEIGHT):
        names.append((g, a, m, w))
        D.append(t.delta(form[g, a] + read_target(f'universal-{g}-{a}-{m}-{w}')))
    base = .5 * (D[names.index(('female', 'young', 'averagemuscle', 'averageweight'))]
                 + D[names.index(('male', 'young', 'averagemuscle', 'averageweight'))])
    D = [d - base for d in D]
    for g, a, m, w, h in itertools.product(GENDERS, AGES, MUSCLE, WEIGHT, HEIGHT):
        names.append((g, a, m, w, h))
        D.append(t.delta(read_target(f'height/{g}-{a}-{m}-{w}-{h}')))
    D = np.array(D)
    idn = [str(n) for n in gnm.d['identity_names']]
    keep = [i for i, n in enumerate(idn) if n.startswith(('skel_', 'body_', 'hand_', 'face_'))]
    ext = gnm.group('skin_exterior')
    B = gnm.d['vertex_identity_basis'][keep].astype(np.float64)
    sub = np.where(ext)[0]
    A = np.concatenate([B[:, sub], np.repeat(np.eye(3)[:, None], len(sub), 1) * .3]).reshape(len(keep) + 3, -1)
    sigma = .004 * np.sqrt(3 * len(sub) / 600)  # ~4 mm unexplained, ~600 independent patches
    prior = np.r_[np.full(len(keep), 1.0), np.zeros(3)]
    C = np.linalg.solve(A @ A.T + sigma ** 2 * np.diag(prior), A @ D[:, sub].reshape(len(D), -1).T).T
    fit = (C @ A).reshape(len(D), -1, 3)
    err = np.linalg.norm(fit - D[:, sub], axis=2) * 1000
    full = np.zeros((len(D), len(idn)))
    full[:, keep] = C[:, :-3]
    return names, full, err, D


class Decoder:
    def __init__(self, kind='identity'):
        s = np.load(SRC / f'gnm-repo/gnm/shape/data/semantic_sampler/{kind}_decoder_model.npz')
        self.k = [s[f'kernel_{i}'] for i in range(5)]
        self.b = [s[f'bias_{i}'] for i in range(5)]

    def __call__(self, x):
        for i in range(5):
            x = x @ self.k[i] + self.b[i]
            if i < 4:
                x = np.maximum(x, 0)
        return x


def sampled_faces(decoder, n=300):
    """Heads (z, 253 numbers each) of every sex and ancestry, and how each differs from the mean of its own group."""
    rng, Z = np.random.default_rng(0), []
    for g in range(2):
        for a in range(4):
            x = np.zeros((n, 70))
            x[:, :64] = rng.normal(size=(n, 64))
            x[:, 64 + g] = x[:, 66 + a] = 1
            Z.append(decoder(x))
    return np.concatenate(Z), np.concatenate([z - z.mean(0) for z in Z])


def head_basis(gnm):
    """GNM Head identity basis placed on body vertices (253 x V x 3) and joints (253 x 64 x 3)."""
    h = np.load(SRC / 'gnm' / 'gnm_head.npz')
    M = np.load(CACHE / 'head_to_body.npy')
    w = gnm.W[:, gnm.names.index('head')] + gnm.W[:, 6] + gnm.W[:, 7]
    B = np.zeros((253, len(gnm.V), 3))
    B[:, M] = h['vertex_identity_basis']
    ring = np.zeros(len(gnm.V), bool)
    ring[M] = True
    ring &= (w > .15) & (w < .45) & gnm.group('skin_exterior')
    B -= B[:, ring].mean(1, keepdims=True)  # hold the neck still
    B *= smoothstep(.02, .7, w)[None, :, None]
    JB = np.zeros((253, 64, 3))
    for n in ('left_eye', 'right_eye'):
        side = gnm.group(n)
        JB[:, gnm.names.index(n)] = B[:, side].mean(1)
    return B, JB
