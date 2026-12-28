"""Ties any mesh lying on the average GNM body to that body (used for clothes and hair).

attach() gives, per vertex, the GNM vertices to follow and the bones that move it;
cover() finds which GNM vertices a garment hides; save_bound() writes the .pak.
"""
import numpy as np
from numba import njit, prange
from scipy.sparse import coo_matrix, csr_matrix, diags
from scipy.spatial import cKDTree

from common import CACHE, OUT, Gnm, Surface, smoothstep, vertex_normals
from pak import read_pak, write_pak

K = 8


class Host:
    """The GNM body in its average shape, ready for attaching things to."""

    def __init__(self):
        self.gnm = gnm = Gnm()
        meta, a = read_pak(OUT / 'body.pak')
        self.bones = meta['bones']
        nv = len(gnm.V)
        self.W = csr_matrix((a['skinWeight'].reshape(-1) / 65535.0,
                             (np.repeat(np.arange(nv), 4), a['skinIndex'].reshape(-1))), (nv, len(self.bones)))
        self.W.sum_duplicates()
        self.ext = gnm.group('skin_exterior')
        self.F = gnm.F[self.ext[gnm.F].all(1)]
        self.N = vertex_normals(gnm.V, gnm.F)
        self.joint_of = gnm.W.argmax(1)
        e = np.unique(np.sort(np.r_[self.F[:, [0, 1]], self.F[:, [1, 2]], self.F[:, [2, 0]]], 1), axis=0)
        self.adj = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])),
                              (nv, nv)).tocsr()

    def skin_mask(self, exclude=()):
        """Exterior skin vertices, without those mainly driven by joints whose name contains any given text."""
        bad = [i for i, n in enumerate(self.gnm.names) if any(x in n for x in exclude)]
        return self.ext & ~np.isin(self.joint_of, bad)


def thin(P, spacing, seed=0):
    """Indices of a subset of P roughly `spacing` apart."""
    keep, tree, free = [], cKDTree(P), np.ones(len(P), bool)
    for i in np.random.default_rng(seed).permutation(len(P)):
        if free[i]:
            keep.append(i)
            free[tree.query_ball_point(P[i], spacing)] = False
    return np.array(keep)


def weld(P, tol=1e-5):
    _, first, inv = np.unique(np.round(P / tol).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return first, inv.ravel()


def attach(host, P, F, exclude=(), loose=(.006, .05), smooth=6, skin_smooth=4, zones=None, spacing=.022, k=K,
           fade=False):
    """P: vertices on the average GNM body; F: triangles.

    Near the skin a vertex follows the triangle below it; further out it follows a
    wider patch, so loose cloth stays smooth. `loose` = distances (m) where that
    change starts and ends. `zones`: [(mask over P, mask over GNM vertices)], so that
    e.g. sleeves only follow arms; without it everything may follow all skin. The wider
    patch is 8 points about `spacing` apart; `k` = body vertices kept per garment vertex;
    `fade`: where more than four bones pull, the weakest fade out instead of stopping short.
    Returns dict(bindIndex, bindWeight, skinIndex, skinWeight).
    """
    V = host.gnm.V
    first, inv = weld(P)
    Q, FQ = P[first], inv[F]
    n, nv = len(Q), len(V)
    corner, bary, dist = np.zeros((n, 3), np.int64), np.zeros((n, 3)), np.zeros(n)
    ring, rw = np.zeros((n, 8), np.int64), np.zeros((n, 8))
    for part, mask in zones or [(np.ones(len(P), bool), host.skin_mask(exclude))]:
        s = np.where(part[first])[0]
        if not len(s):
            continue
        tri = host.F[mask[host.F].all(1)]
        _, f, bary[s], dist[s] = Surface(V, tri).query(Q[s], k=16)
        corner[s] = tri[f]
        anchors = np.where(mask & host.ext)[0]
        anchors = anchors[thin(V[anchors], spacing)]
        d, near = cKDTree(V[anchors]).query(Q[s], k=8)
        w = 1 / np.maximum(d, 1e-4) ** 2 - 1 / np.maximum(d[:, -1:], 1e-4) ** 2 + 1e-9
        ring[s], rw[s] = anchors[near], w / w.sum(1, keepdims=True)
    tight = csr_matrix((bary.ravel(), (np.repeat(np.arange(n), 3), corner.ravel())), (n, nv))
    wide = csr_matrix((rw.ravel(), (np.repeat(np.arange(n), 8), ring.ravel())), (n, nv))
    t = smoothstep(loose[0], loose[1], dist)
    B = diags(1 - t) @ tight + diags(t) @ wide
    FQ = FQ[(FQ[:, 0] != FQ[:, 1]) & (FQ[:, 1] != FQ[:, 2]) & (FQ[:, 2] != FQ[:, 0])]
    e = np.unique(np.sort(np.r_[FQ[:, [0, 1]], FQ[:, [1, 2]], FQ[:, [2, 0]]], 1), axis=0)
    A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    A = diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A

    def relax(M, times, amount):
        for _ in range(times):
            M = diags(1 - .5 * amount) @ M + diags(.5 * amount) @ (A @ M)
        return M

    has = np.asarray(A.sum(1)).ravel() > 0
    B = relax(B, smooth, np.where(has, .25 + .75 * t, 0))
    S = relax(B @ host.W, skin_smooth, np.where(has, .3 + .7 * t, 0))
    bi, bw = top(B, k)
    si, sw = top(S, 4, fade)
    return {'bindIndex': bi[inv].astype(np.uint16), 'bindWeight': bw[inv],
            'skinIndex': si[inv].astype(np.uint8), 'skinWeight': sw[inv]}


def top(M, k, fade=False):
    """The k largest entries of each row as indices and uint16 weights that sum to 65535 (largest first).
    `fade` lessens them by the first one left out, so that neighbouring rows never differ by a jump."""
    M = M.tocsr()
    idx, val = np.zeros((M.shape[0], k), np.int64), np.zeros((M.shape[0], k))
    for i in range(M.shape[0]):
        a, z = M.indptr[i], M.indptr[i + 1]
        o = np.argsort(-M.data[a:z])
        left_out = M.data[a:z][o[k]] if fade and len(o) > k else 0
        o = o[:k]
        idx[i, :len(o)], val[i, :len(o)] = M.indices[a:z][o], M.data[a:z][o] - left_out
        idx[i, len(o):] = idx[i, 0]
    val /= val.sum(1, keepdims=True)
    q = np.round(val * 65535).astype(np.int64)
    q[:, 0] += 65535 - q.sum(1)
    return idx, q.astype(np.uint16)


@njit(parallel=True, cache=True)
def _hits(O, D, reach, A, E1, E2, C, R):
    out = np.zeros(len(O), np.bool_)
    for i in prange(len(O)):
        o, d = O[i], D[i]
        for j in range(len(A)):
            m = C[j] - o
            if m[0] * m[0] + m[1] * m[1] + m[2] * m[2] > (reach + R[j]) ** 2:
                continue
            e1, e2 = E1[j], E2[j]
            p = np.array([d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]])
            det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]
            if abs(det) < 1e-14:
                continue
            s = o - A[j]
            u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det
            if u < 0 or u > 1:
                continue
            q = np.array([s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]])
            v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det
            if v < 0 or u + v > 1:
                continue
            t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det
            if 0 <= t <= reach:
                out[i] = True
                break
    return out


def cover(host, P, F, inside=.02, reach=.05, erode=3, also=None):
    """GNM vertices hidden by the garment: cloth is met going straight out of the skin.

    Starts `inside` below the skin and looks up to `reach` above it; the rim of the
    covered area is then pulled in by `erode` vertex rings so openings show skin.
    `also`: extra boolean mask to count as covered. Returns a boolean mask over GNM vertices.
    """
    V, N = host.gnm.V, host.N
    A, E1, E2 = P[F[:, 0]], P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]
    C = P[F].mean(1)
    R = np.linalg.norm(P[F] - C[:, None], axis=2).max(1)
    c = np.zeros(len(V), bool)
    near = np.where(host.ext & (cKDTree(P).query(V)[0] < reach + inside + .08))[0]
    c[near] = _hits(V[near] - N[near] * inside, N[near], inside + reach, A, E1, E2, C, R)
    if also is not None:
        c |= also
    bare = host.ext & ~c
    for _ in range(erode):
        bare = bare | (host.adj @ bare.astype(float) > 0)
    return c & ~bare & host.ext


def save_bound(path, meta, P, uv, F, links, cover_mask=None, images=()):
    """images: list of (bytes, mime). uv: V x 2 with v running down (glTF style)."""
    arrays = {'position': P.astype(np.float32), 'uv': uv.astype(np.float32),
              'index': F.astype(np.uint32 if len(P) > 65535 else np.uint16), **links}
    if cover_mask is not None:
        arrays['cover'] = np.packbits(cover_mask, bitorder='little')
    meta = dict(meta, images=[])
    for i, (data, mime) in enumerate(images):
        arrays[f'image{i}'] = np.frombuffer(data, np.uint8)
        meta['images'].append({'array': f'image{i}', 'mime': mime})
    return write_pak(path, meta, arrays)
