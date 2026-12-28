"""Hair and beards -> public/data/hair/*.pak and _makehuman.json (brows and lashes: s31_brows_lashes.py).

STYLES are MakeHuman's CC0 community meshes. They are placed on MakeHuman's own head, carried
to GNM's head by one smooth warp, lifted out of the skin and tied to the scalp. Their pictures
are reduced to strand lightness and alpha, so any colour works.
ROPES and ROWS (braids, locs, twists, curls, layers, cornrows) are made here: flat tubes that
fall from a parted scalp (ropes.py) with drawn pictures (rope_pictures.py).
SCALPS and BEARDS are layers of drawn hairs over the skin.
Long parts get chains of bones that src/engine/hair.js swings.

    python s30_hair.py [id ...]
"""
import gzip
import io
import json
import struct
import sys
from functools import partial

import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw
from scipy.ndimage import binary_closing, binary_erosion, distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix, csr_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

from bind import Host, attach, save_bound, thin, top, weld
from common import CACHE, HM_BODY, OUT, SRC, Surface, dump_json, rbf, smoothstep
from hair_items import ITEMS
from pak import read_pak
from rope_pictures import PITCH, locks, normal_map, ringlets, rope
import ropes

VRM = SRC / 'vrm-avatar-maker' / 'web' / 'assets'
FORGE = SRC / 'humanforge' / 'assets' / 'human'
FIRST_BONE = 92
AXIS_Z = .02  # hair is measured round a vertical line through the head


# ---------------------------------------------------------------- reading the sources

registered = np.load(CACHE / 'hm08_on_gnm.npz')
REST, ON_GNM = registered['rest'], registered['on_gnm']


def fit(refs, weights, offsets, scale):
    """MakeHuman's rule: a point follows three base mesh vertices plus a scaled offset."""
    s = np.array([abs(REST[a, k] - REST[b, k]) / d for k, (a, b, d) in enumerate(scale)])
    return (REST[refs] * weights[..., None]).sum(1) + offsets * s


def read_vrm(name):
    j = json.load(open(VRM / 'items' / f'{name}.json'))
    raw = gzip.open(VRM / 'items' / f'{name}.bin.gz').read()
    a = {k: np.frombuffer(raw, '<u4' if t == 'I' else '<f4', n, o) for k, (o, n, t) in j['layout'].items()}
    P = fit(a['refs'].reshape(-1, 3), a['weights'].reshape(-1, 3), a['offsets'].reshape(-1, 3),
            [j['scale'][c] for c in 'xyz'])[a['source']]
    uv = a['uv'].reshape(-1, 2) * [1, -1] + [0, 1]
    return P, uv, a['indices'].reshape(-1, 3).astype(np.int64), VRM / 'textures' / j['texture']


def read_forge(name):
    item = next(p for p in json.load(open(FORGE / 'manifest.json'))['proxies'] if p['id'] == name)
    raw = gzip.open(FORGE / item['file']).read()
    n = struct.unpack('<I', raw[12:16])[0]
    j, body = json.loads(raw[20:20 + n]), raw[28 + n:]

    def accessor(i):
        c = j['accessors'][i]
        view, k = j['bufferViews'][c['bufferView']], {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[c['type']]
        t = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1', 5122: '<i2'}[c['componentType']]
        size = int(t[-1])
        x = np.ndarray((c['count'], k), t, body, view.get('byteOffset', 0) + c.get('byteOffset', 0),
                       (view.get('byteStride') or k * size, size))
        return x / np.iinfo(t).max if c.get('normalized') else np.array(x)

    p = j['meshes'][0]['primitives'][0]
    at = {k: accessor(i) for k, i in p['attributes'].items() if k in ('_REFS', '_REFW', '_OFFS', 'TEXCOORD_0')}
    P = fit(at['_REFS'].astype(int), at['_REFW'], at['_OFFS'], item['scale'])
    return P, at['TEXCOORD_0'], accessor(p['indices']).reshape(-1, 3).astype(np.int64), FORGE / item['texture']


def head_warp():
    """MakeHuman's head and neck -> GNM's, as one smooth map of space."""
    tri, V = registered['tri'], ON_GNM[:HM_BODY]
    m = np.zeros(HM_BODY, bool)
    m[tri[tri.max(1) < HM_BODY]] = True
    m &= ~registered['inner'] & (V[:, 1] > 1.4) & (np.abs(V[:, 0]) < .13)
    at = np.where(m)[0]
    at = at[thin(V[at], .016)]
    return rbf(REST[at], ON_GNM[at], reg=1e-3)


# ---------------------------------------------------------------- fitting

class Head:
    def __init__(self):
        self.host = h = Host()
        gnm = h.gnm
        self.V = V = gnm.V
        self.skin = Surface(V, h.F)
        self.warp = head_warp()
        head = gnm.W[:, gnm.names.index('head')] + gnm.W[:, 6] + gnm.W[:, 7] > .5
        face = (V[:, 2] > .07) & (V[:, 1] < 1.632)
        self.ears = gnm.group('ears')
        # what hair may hold on to: the skull, without ears, face and neck
        self.scalp = h.ext & head & ~self.ears & ~face & (V[:, 1] > 1.54)
        self.bare = Surface(self.without_ears(), h.F)

    def without_ears(self):
        """The skin with a smooth sheet in place of each ear."""
        F, n = self.host.F, len(self.V)
        e = np.r_[F[:, :2], F[:, 1:], F[:, ::2]]
        A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
        A.data[:] = 1
        L = diags(np.asarray(A.sum(1)).ravel()) - A
        ear = np.where(self.ears & (np.asarray(A.sum(1)).ravel() > 0))[0]
        rest = np.setdiff1d(np.arange(n), ear)
        out = self.V.copy()
        out[ear] = splu(L[ear][:, ear].tocsc()).solve(np.asarray(-L[ear][:, rest] @ out[rest]))
        return out

    def height(self, P):
        """Signed distance to the skin (without the ears) and its outward direction."""
        Q, f, _, d = self.bare.query(P, k=24)
        N = self.bare.N[f]
        s = np.where(((P - Q) * N).sum(1) < 0, -d, d)
        out = np.where(d[:, None] > 1e-4, (P - Q) / np.where(d > 1e-4, s, 1)[:, None], N)
        return s, out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)

    def lift(self, P, F, gap=.0015, soft=.004):
        """Raises whatever lies in or on the skin to `gap` above it, keeping layers in order."""
        A = averaging(P, F)
        for _ in range(3):
            s, out = self.height(P)
            deep = np.maximum(s, -.03)
            move = np.where(s < gap + 4 * soft, gap + soft * np.log1p(np.exp((deep - gap) / soft)) - s, 0)
            move = np.where(s < -.03, 0, np.maximum(move, 0))[:, None] * out
            for _ in range(3):
                move = np.where(np.linalg.norm(move, axis=1, keepdims=True) > 0, .5 * move + .5 * (A @ move), .5 * (A @ move))
            P = P + move
        return P

    def flatten(self, P, most):
        """Presses hair that stands far off the crown down to about `most` metres."""
        s, out = self.height(P)
        far = np.maximum(s, 0)
        return P - out * ((far - most * np.tanh(far / most)) * smoothstep(1.6, 1.66, P[:, 1]))[:, None]

    def press_sides(self, P, most):
        """Presses hair beside the temples and over the ears down to about `most` metres."""
        s, out = self.height(P)
        far = np.maximum(s, 0)
        near = smoothstep(1.715, 1.645, P[:, 1]) * smoothstep(.035, .06, np.abs(P[:, 0]))
        return P - out * ((far - most * np.tanh(far / most)) * near)[:, None]

    def beside(self, P, start):
        """Lets the front of a bob hang beside the jaw instead of curling in under the chin, below height `start`."""
        V = self.V[self.host.ext & ~self.ears & (self.V[:, 1] > 1.44) & (self.V[:, 1] < 1.62) & (self.V[:, 2] > 0)]
        x, y, z = P.T
        front = np.where((y < start + .02) & (z > .02))[0]
        near = cKDTree(V[:, 1:]).query_ball_point(P[front, 1:], .012)
        wide = np.array([np.abs(V[i, 0]).max() if i else 0 for i in near])
        least = np.maximum(wide + .009, .066) - np.abs(x[front])
        X = P.copy()
        X[front, 0] += np.sign(x[front]) * np.maximum(least, 0) * smoothstep(start + .02, start, y[front])
        return X

    def over_ears(self, P, _):
        """Lays hair that hangs beside the head over the ears. src/engine/hair.js does the same for each person's own ears."""
        X, s = P.copy(), self.height(P)[0]
        for side in (-1, 1):
            ear = self.V[self.host.ext & self.ears & (self.V[:, 0] * side > 0)] * [side, 1, 1]
            near = np.where((P[:, 0] * side > .05) & (s > .003) & (np.abs(P[:, 1] - 1.57) < .08) & (np.abs(P[:, 2] - .03) < .06))[0]
            x, y, z = (P[near] * [side, 1, 1]).T
            dy, dz = y[:, None] - ear[:, 1], z[:, None] - ear[:, 2]
            least = (ear[:, 0] + .005 - np.where(dy > 0, .9, .6) * np.maximum(np.hypot(dy, dz) - .008, 0)).max(1)
            need = .004 * np.logaddexp(0, (least - x) / .004)
            # the outermost hair says how far, and what lies beneath moves with it, so that no layer comes through another
            apart = np.hypot(y[:, None] - y, z[:, None] - z)
            top = ~((x > x[:, None] + .002) & (apart < .006)).any(1)
            w = np.exp(-(apart[:, top] / .006) ** 2)
            X[near, 0] += side * (w @ need[top]) / np.maximum(w.sum(1), 1e-9)
        return X

    def taper(self, P, start):
        """Lets short hair grow closer and closer to the neck, from height `start` down to its edge."""
        x, y, z = P.T
        s, out = self.height(P)
        low = np.quantile(y[z < 0], .02)
        near = smoothstep(start, low + .012, y) * smoothstep(.03, .008, z)
        return P - out * (np.maximum(.86 * s - .001, 0) * near)[:, None]

    def part(self, P, side):
        """Draws a fringe that hangs over one eye aside to the temple. side: -1 or 1, where it goes."""
        u, y = P[:, 0] * side, P[:, 1]
        low = smoothstep(1.652, 1.622, y) * smoothstep(.045, .07, P[:, 2])
        to = np.interp(u, [-.05, -.032, .1], [-.05, .056, .1])
        X = P.copy()
        X[:, 0] += (to - u) * low * side
        s = self.height(P)[0]
        for _ in range(3):  # as far off the skin as before
            now, out = self.height(X)
            X -= out * ((now - np.minimum(s, .012)) * (low > 0) * smoothstep(0, .01, np.abs(to - u) * low))[:, None]
        return X

    def trim(self, P, hem):
        """Draws a full fringe up until it ends at `hem` metres, clear of the eyes."""
        x, y, z = P.T
        fringe = smoothstep(.062, .048, np.abs(x)) * smoothstep(.055, .07, z) * smoothstep(1.555, 1.57, y)
        low = np.percentile(y[fringe > .5], 1)
        up = np.interp(y, [low, 1.675], [max(hem - low, 0), 0])
        return P + np.c_[0 * x, up * fringe, 0 * x]

    def bind(self, P, F):
        """Ties hair to the scalp; what hangs below the ears follows the scalp above it."""
        h, y0 = self.host, 1.565
        Q = P.copy()
        Q[:, 1] = np.where(P[:, 1] < y0, y0 + .12 * (P[:, 1] - y0), P[:, 1])
        ext, h.ext = h.ext, self.scalp
        links = attach(h, Q, F, loose=(.008, .05))
        h.ext = ext
        return links


def averaging(P, F):
    first, inv = weld(P)
    f = inv[F]
    e = np.r_[f[:, :2], f[:, 1:], f[:, ::2]]
    n = len(first)
    A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    A.data[:] = 1
    A = A[inv][:, inv]  # every copy of a welded point counts the same neighbours
    D = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    return coo_matrix((1 / D, (np.arange(len(P)), np.arange(len(P))))).tocsr() @ A


def iron(P, F, rounds, below):
    """Takes dents out of sheets of hair below a height (they were moulded round MakeHuman's ears)."""
    first, inv = weld(P)
    f = inv[F]
    side, times = np.unique(np.sort(np.r_[f[:, :2], f[:, 1:], f[:, ::2]], 1), axis=0, return_counts=True)
    rim = np.zeros(len(first), bool)
    rim[side[times == 1]] = True
    A = averaging(P, F)
    move = (smoothstep(0, .05, below + .04 - P[:, 1]) * ~rim[inv])[:, None]
    for i in range(rounds):
        P = P + (.5 if i % 2 == 0 else -.51) * move * (A @ P - P)
    return P


def straighten(P, uv, F, rounds=8):
    """Moves the picture on the hair so strands run on smoothly from triangle to triangle. Its borders stay."""
    edge = np.r_[F[:, :2], F[:, 1:], F[:, [2, 0]]]
    far = P[np.r_[F[:, 2], F[:, 0], F[:, 1]]]
    a, b = P[edge[:, 0]] - far, P[edge[:, 1]] - far
    w = np.clip((a * b).sum(1) / np.maximum(np.linalg.norm(np.cross(a, b), axis=1), 1e-9), .05, 5)  # cotangent
    A = coo_matrix((np.r_[w, w], (edge.T.ravel(), edge[:, ::-1].T.ravel())), (len(P), len(P))).tocsr()
    total = np.maximum(np.asarray(A.sum(1)), 1e-9)
    a, b = uv[F[:, 1]] - uv[F[:, 0]], uv[F[:, 2]] - uv[F[:, 0]]
    turn = np.tile(np.where(a[:, 0] * b[:, 1] < a[:, 1] * b[:, 0], -1, 1), 3)
    side, at = np.unique(np.sort(edge, 1), axis=0, return_inverse=True)
    free = np.ones((len(P), 1))
    free[side[np.abs(np.bincount(at.ravel(), turn)) < 2]] = 0  # rims, and where the picture is mirrored
    for _ in range(rounds):
        uv = uv + .5 * free * (A @ uv / total - uv)
    return uv


def refine(P, uv, F):
    """One step of Loop subdivision, so coarse locks get round outlines. uv seams stay as they are."""
    first, inv = weld(P)
    n, X, f = len(first), P[first], inv[F]
    corner = np.stack([F, F[:, [1, 2, 0]]], 2).reshape(-1, 2)  # each triangle side as vertex pairs
    side = np.sort(np.stack([f, f[:, [1, 2, 0]]], 2).reshape(-1, 2), 1)
    far = f[:, [2, 0, 1]].ravel()
    e, at, times = np.unique(side, axis=0, return_inverse=True, return_counts=True)
    at = at.ravel()
    mid = X[e].mean(1)
    opposite = np.zeros_like(mid)
    np.add.at(opposite, at, X[far])
    inner = times == 2
    mid[inner] = .75 * mid[inner] + .125 * opposite[inner]
    # old points: average with neighbours; rims only along the rim
    rim = np.zeros(n, bool)
    rim[e[~inner]] = True
    total, count = np.zeros((n, 3)), np.zeros(n)
    for a, b in ((0, 1), (1, 0)):
        k = e[inner != rim[e[:, a]]]
        np.add.at(total, k[:, a], X[k[:, b]])
        np.add.at(count, k[:, a], 1)
    mean = total / np.maximum(count, 1)[:, None]
    w = np.where(rim, .25, np.where(count == 3, .5625, .375))
    w[(rim & (count != 2)) | (count == 0)] = 0
    X = X + w[:, None] * (mean - X)
    pair, slot = np.unique(np.sort(corner, 1), axis=0, return_inverse=True)
    slot = slot.ravel().reshape(-1, 3) + len(P)
    where = np.zeros(len(pair), np.int64)
    where[slot.ravel() - len(P)] = at
    P2 = np.r_[X[inv], mid[where]]
    uv2 = np.r_[uv, uv[pair].mean(1)]
    a, b, c = slot[:, 0], slot[:, 1], slot[:, 2]
    F2 = np.r_[np.c_[F[:, 0], a, c], np.c_[a, F[:, 1], b], np.c_[c, b, F[:, 2]], np.c_[a, b, c]]
    return P2, uv2, F2


def parts(P, F):
    """Number of the connected piece each vertex belongs to."""
    first, inv = weld(P)
    f, n = inv[F], len(first)
    return connected_components(coo_matrix((np.ones(len(F) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (n, n)))[1][inv]


def without_slivers(P, uv, F, width):
    """Leaves out stray strips narrower than `width` on average."""
    part = parts(P, F)
    area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1) / 2
    size = np.bincount(part[F[:, 0]], area, part.max() + 1)
    length = np.array([np.linalg.norm(np.ptp(P[part == k], axis=0)) for k in range(len(size))])
    keep = (size / length > width)[part]
    at = np.cumsum(keep) - 1
    return P[keep], uv[keep], at[F[keep[F[:, 0]]]]


def outward(P):
    """Direction away from the middle of the head, or of the hair hanging below it."""
    c = np.zeros_like(P)
    c[:, 1] = np.clip(P[:, 1], 1.2, 1.6)
    c[:, 2] = AXIS_Z
    d = P - c
    return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)


def orient(P, F):
    """Turns the triangles of every connected piece the same way round, and most of the piece to face out of the hair."""
    f, n = weld(P)[1][F], len(F)
    side = np.stack([f, f[:, [1, 2, 0]]], 2).reshape(-1, 2)
    at, times = np.unique(np.sort(side, 1), axis=0, return_inverse=True, return_counts=True)[1:]
    order = np.argsort(at.ravel(), kind='stable')
    a, b = order[times[at.ravel()[order]] == 2].reshape(-1, 2).T
    against = side[a, 0] == side[b, 0]
    a, b = a // 3, b // 3
    # triangle i stands in the graph twice, i as it is and i + n turned over, so a piece says which belong together
    graph = coo_matrix((np.ones(2 * len(a)), (np.r_[a, a + n], np.r_[b + n * against, b + n * ~against])), (2 * n, 2 * n))
    piece = connected_components(graph, directed=False)[1]
    out = (np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]) * outward(P[F].mean(1))).sum(1)
    votes = np.bincount(piece, np.r_[out, -out])
    flip = votes[piece[n:]] > votes[piece[:n]]
    F = F.copy()
    F[flip] = F[flip][:, ::-1]
    return F


@njit(parallel=True, cache=True)
def _dark(P, N, C, D, reach):
    """Light kept out by small facets C (area-weighted normals D) above each point."""
    out = np.zeros(len(P))
    for i in prange(len(P)):
        for j in range(len(C)):
            x, y, z = C[j, 0] - P[i, 0], C[j, 1] - P[i, 1], C[j, 2] - P[i, 2]
            d2 = x * x + y * y + z * z
            if d2 > reach * reach or d2 < 1e-6:
                continue
            d = np.sqrt(d2)
            up = (x * N[i, 0] + y * N[i, 1] + z * N[i, 2]) / d
            if up > 0:
                face = abs(x * D[j, 0] + y * D[j, 1] + z * D[j, 2]) / d
                out[i] += up * face / (d2 + 2e-5) * (1 - d / reach)
    return out


def shade(P, F):
    """0..1 per vertex: how open to the light it lies between the other locks."""
    cross = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]) / 2
    return np.exp(-.6 * _dark(P + outward(P) * .002, outward(P), P[F].mean(1), cross / np.pi, .08))


# ---------------------------------------------------------------- textures

def covered(uv, F, w, h):
    """Which pixels of a w x h texture the triangles use."""
    im = Image.new('L', (w, h))
    draw = ImageDraw.Draw(im)
    for t in uv[F] * [w, h]:
        draw.polygon([tuple(p) for p in t], fill=255, outline=255)
    return np.asarray(im) > 0


def flow(light, alpha, m, reach):
    """Unit direction (x, y) of the strands at every pixel, from the picture itself."""
    def tensor(x, weight):
        x = gaussian_filter(x, 1.2)
        gx, gy = np.gradient(x, axis=1), np.gradient(x, axis=0)
        return [q * weight for q in (gx * gx, gy * gy, gx * gy)]

    solid = np.maximum(gaussian_filter(m.astype(np.float32), 3), 1e-3)
    inside = tensor(np.where(m, light, gaussian_filter(light * m, 3) / solid), binary_erosion(m, iterations=5))
    # narrow locks have no inside to speak of: their outline tells the direction
    outline = tensor(alpha * m, 1.)
    unit = max(gaussian_filter(inside[0] + inside[1], reach)[m].mean(), 1e-9)
    edge = max((outline[0] + outline[1])[m].mean(), 1e-9)
    xx, yy, xy = (gaussian_filter(i, reach) + .1 * gaussian_filter(i, reach * 4) + .02 * unit / edge * gaussian_filter(o, reach)
                  for i, o in zip(inside, outline))
    a = .5 * np.arctan2(2 * xy, xx - yy) + np.pi / 2
    return np.cos(a), np.sin(a)


@njit(parallel=True, cache=True)
def _along(noise, dx, dy, reach):
    """Sums noise along the flow line through every pixel."""
    h, w = noise.shape
    out = np.zeros((h, w), np.float32)
    for i in prange(h):
        for j in range(w):
            total = noise[i, j]
            for side in (1, -1):
                x, y, px, py = float(j), float(i), dx[i, j] * side, dy[i, j] * side
                for k in range(reach):
                    x, y = x + px, y + py
                    c, r = int(np.floor(x)), int(np.floor(y))
                    a, b = x - c, y - r
                    c0, c1, r0, r1 = c % w, (c + 1) % w, r % h, (r + 1) % h
                    v = ((noise[r0, c0] * (1 - a) + noise[r0, c1] * a) * (1 - b) + (noise[r1, c0] * (1 - a) + noise[r1, c1] * a) * b)
                    total += v * (1 - (k + 1) / (reach + 1))
                    qx, qy = dx[r0, c0], dy[r0, c0]
                    back = -1 if qx * px + qy * py < 0 else 1  # a direction has no sign
                    px, py = qx * back, qy * back
            out[i, j] = total
    return out


def streaks(way, reach, seed=1):
    """Fine strands: noise drawn out along the flow. Zero mean, unit spread."""
    dx, dy = (np.asarray(q, np.float32) for q in way)
    total = _along(np.random.default_rng(seed).normal(size=dx.shape).astype(np.float32), dx, dy, reach)
    total -= gaussian_filter(total, 8)
    return total / total.std()


def strand_map(path, uv, F, size=1024, contrast=.12, fine=.11, broad=.12, straight=False, rooted=None, reach=1 / 72):
    """Lightness of the strands (even all over the lock, no baked colour or shine) and alpha."""
    im = Image.open(path).convert('RGBA')
    im = im.resize((size, size * im.height // im.width), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    h, w = a.shape[:2]
    alpha = a[..., 3]
    m = covered(uv, F, w, h) & (alpha > .35)
    light = a[..., :3] @ np.float32([.35, .5, .15]) + .02
    s = w / 40
    low = gaussian_filter(light * m, s) / np.maximum(gaussian_filter(m.astype(np.float32), s), 1e-3)
    low = np.where(m, np.maximum(low, 1e-3), 1)
    way = (np.zeros((h, w), np.float32), np.ones((h, w), np.float32)) if straight else flow(light, alpha, m, w * reach)
    # painted shine lies across the strands: only what runs along them is kept
    dx, dy = (np.asarray(q, np.float32) for q in way)
    keep = lambda x: _along(np.asarray(x, np.float32), dx, dy, 120 if straight else 40)
    detail = keep(np.where(m, np.log(light / low), 0)) / np.maximum(keep(m), 1)
    detail *= contrast / max(detail[m].std(), .02)
    detail = np.clip(detail, -3 * contrast, 1.8 * contrast)
    detail += np.where(m, np.clip(np.log(low / np.exp(np.log(low[m]).mean())) * (.03 if straight else broad), -.3, .2), 0)
    lines = streaks(way, 28)
    out = np.exp(detail + fine * np.clip(lines, -2.5, 2))
    out *= .8 / out[m].mean()
    # colour bleeds past the edges so mipmaps do not pick up a dark rim
    near = gaussian_filter(m.astype(np.float32), 6)
    out = np.where(m, out, np.where(near > .01, gaussian_filter(out * m, 6) / np.maximum(near, .01), .8))
    # strands end one by one instead of along a straight cut
    edge = np.clip(alpha * (1 + .35 * np.clip(lines, -2, 2) * (1 - alpha) * 4), 0, 1)
    if rooted is not None:  # single hairs at the hairline instead of a border
        near = rooted(w, h)
        locks = gaussian_filter(streaks(way, 60, 2), 1.5)
        edge *= np.where(near < 1, smoothstep(.4, .75, near + .2 * np.clip(lines, -2, 2) + .13 * np.clip(locks / locks.std(), -2, 2)), 1)
    return webp(out, edge)


@njit(cache=True)
def _bake(xy, F, value, w, h):
    """Values per vertex -> picture; where parts of the mesh share pixels the highest counts."""
    out = np.full((h, w), -1., np.float32)
    for f in F:
        (x0, y0), (x1, y1), (x2, y2) = xy[f[0]], xy[f[1]], xy[f[2]]
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 1e-9:
            continue
        for y in range(max(0, int(min(y0, y1, y2)) - 1), min(h, int(max(y0, y1, y2)) + 2)):
            for x in range(max(0, int(min(x0, x1, x2)) - 1), min(w, int(max(x0, x1, x2)) + 2)):
                b = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / area
                c = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / area
                if b > -.1 and c > -.1 and b + c < 1.1:
                    out[y, x] = max(out[y, x], value[f[0]] * (1 - b - c) + value[f[1]] * b + value[f[2]] * c)
    return out


@njit(cache=True)
def _texels(xy, F, w, h):
    """Every picture place of every triangle: pixel, triangle and shares of its corners."""
    n = 0
    for f in F:
        x, y = xy[f, 0], xy[f, 1]
        n += (int(x.max()) - int(x.min()) + 3) * (int(y.max()) - int(y.min()) + 3)
    at, share, k = np.zeros((n, 2), np.int64), np.zeros((n, 2), np.float32), 0
    for i, f in enumerate(F):
        (x0, y0), (x1, y1), (x2, y2) = xy[f[0]], xy[f[1]], xy[f[2]]
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 1e-9:
            continue
        for y in range(max(0, int(min(y0, y1, y2)) - 1), min(h, int(max(y0, y1, y2)) + 2)):
            for x in range(max(0, int(min(x0, x1, x2)) - 1), min(w, int(max(x0, x1, x2)) + 2)):
                b = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / area
                c = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / area
                if b > -.1 and c > -.1 and b + c < 1.1 and k < n:
                    at[k, 0], at[k, 1], share[k, 0], share[k, 1], k = y * w + x, i, b, c, k + 1
    return at[:k], share[:k]


def webp(light, alpha, quality=68, alpha_quality=60):
    x = np.repeat(np.clip(light, 0, 1)[..., None], 3, 2)
    x = np.dstack([x, np.clip(alpha, 0, 1)])
    b = io.BytesIO()
    Image.fromarray(np.round(x * 255).astype(np.uint8)).save(b, 'webp', quality=quality, alpha_quality=alpha_quality, method=6)
    return b.getvalue(), 'image/webp'


# ---------------------------------------------------------------- swinging parts

def curtain(P, top, n=12, step=.065, inner=.3, **motion):
    """Chains side by side round the head for hair that hangs from height `top`.

    Returns chains, and per vertex its place across them and down them (in joints).
    """
    y, a = P[:, 1], np.arctan2(P[:, 0], -(P[:, 2] - AXIS_Z))  # 0 = straight behind
    r = np.hypot(P[:, 0], P[:, 2] - AXIS_Z)
    low = y < top
    levels = np.arange(top, y.min() - 1e-6, -.02)
    edge = np.array([np.quantile(a[np.abs(y - l) < .025], [.01, .99]) if (np.abs(y - l) < .025).sum() > 12
                     else [np.nan] * 2 for l in levels])
    for k in range(2):
        ok = np.isfinite(edge[:, k])
        edge[:, k] = gaussian_filter(np.interp(np.arange(len(levels)), np.where(ok)[0], edge[ok, k]), 1.5, mode='nearest')
    lo, hi = (np.interp(-y, -levels, edge[:, k]) for k in range(2))
    across = np.clip((a - lo) / np.maximum(hi - lo, .05), 0, 1) * (n - 1)
    chains, down = [], np.zeros((len(P), n))
    for i in range(n):
        near = low & (np.abs(across - i) < .75)
        if near.sum() < 6 or top - np.quantile(y[near], .03) < .035:
            chains.append(None)
            continue
        bottom = np.quantile(y[near], .02)
        m = int(np.clip(round((top - bottom) / step), 1, 10)) + 1
        ys, J, last = np.linspace(top, bottom, m), [], None
        for yj in ys:
            w = near & (np.abs(y - yj) < max(step * .6, .025))
            rj = np.quantile(r[w], inner) if w.sum() > 3 else last
            last = rj if rj is not None else np.quantile(r[near], inner)
            aj = np.interp(-yj, -levels, edge[:, 0]) * (1 - i / (n - 1)) + np.interp(-yj, -levels, edge[:, 1]) * i / (n - 1)
            J.append([last * np.sin(aj), yj, AXIS_Z - last * np.cos(aj)])
        chains.append((np.array(J), motion))
        down[:, i] = np.interp(-y, -ys, np.arange(m))
        above = y > top
        down[above, i] = -(y[above] - top) / ((top - bottom) / (m - 1))
    return chains, across, down


def between(chains, across):
    """How much every vertex goes with each chain of a curtain, by its place between two of them."""
    near = np.zeros((len(across), len(chains)))
    for i, c in enumerate(chains):
        if c is None:
            continue
        near[:, i] = np.nan_to_num(np.clip(1 - np.abs(across - i), 0, 1))
        # a missing neighbour leaves its share to this chain
        for side in (-1, 1) if len(chains) > 1 else ():
            if not (0 <= i + side < len(chains)) or chains[i + side] is None:
                near[:, i] += np.clip(1 - np.abs(across - (i + side)), 0, 1)
    return near


def chain_weights(chains, near, down, links, head_bone):
    """Smooth weights over chain bones; joint j turns what lies between joints j and j + 1.
    near: vertices x chains; down: how many joints down each chain (or all of them) a vertex is."""
    n = len(near)
    first, count = {}, 0
    for i, c in enumerate(chains):
        if c is not None:
            first[i], count = count, count + len(c[0])
    total = np.zeros((n, count + 1), np.float32)  # last column: rigid with the head
    down = np.broadcast_to(down[:, None] if down.ndim == 1 else down, near.shape)
    for i, c in enumerate(chains):
        if c is None:
            continue
        bones = len(c[0]) - 1
        b = np.clip(down[:, i], -.5, bones - .5) - .5
        k = np.floor(b).astype(int)
        f = smoothstep(0, 1, b - k)
        for j, w in ((k, 1 - f), (k + 1, f)):
            j = np.minimum(j, bones - 1)
            col = np.where(j < 0, count, first[i] + np.maximum(j, 0))
            np.add.at(total, (np.arange(n), col), near[:, i] * w)
    s = total.sum(1)
    total[s < 1e-3, -1] = 1
    order = np.argsort(-total, 1)[:, :4]
    if order.shape[1] < 4:
        order = np.c_[order, np.repeat(order[:, :1], 4 - order.shape[1], 1)]
    w = np.take_along_axis(total, order, 1)
    w[:, 1:][order[:, 1:] == order[:, :1]] = 0
    w /= w.sum(1, keepdims=True)
    idx = np.where(order == count, head_bone, FIRST_BONE + order)
    q = np.round(w * 65535).astype(np.int64)
    q[:, 0] += 65535 - q.sum(1)
    rigid = total[:, -1] / np.maximum(total.sum(1), 1e-6) > .999
    links['skinIndex'] = np.where(rigid[:, None], links['skinIndex'], idx).astype(np.uint8)
    links['skinWeight'] = np.where(rigid[:, None], links['skinWeight'], q).astype(np.uint16)
    return links


def chains_meta(head, chains):
    ids = np.where(head.scalp)[0]
    tree = cKDTree(head.V[ids])
    slot, out = {}, []
    for i, c in enumerate(chains):
        if c is not None:
            slot[i] = len(slot)
    for i, c in enumerate(chains):
        if c is None:
            continue
        J, motion = c
        Q = J.copy()
        Q[:, 1] = np.maximum(Q[:, 1], 1.565)
        # the whole chain follows the scalp where it leaves the head
        anchor = int(ids[tree.query(Q[0])[1]])
        out.append({'bones': [{'pos': [round(float(x), 4) for x in p], 'anchor': anchor} for p in J],
                    'parent': 'head', 'stiffness': .1, 'drag': 2.5, 'gravity': 9.8, 'radius': .012, **motion})
        if i + 1 in slot:
            other = chains[i + 1][0]
            both = min(len(J), len(other))
            if np.linalg.norm(J[:both] - other[:both], axis=1).max() < .12:  # not across a shoulder
                out[-1]['beside'] = slot[i + 1]
    return out


# ---------------------------------------------------------------- styles

def stretch(start, factor):
    """Longer or shorter hair below height `start`."""
    def reshape(P):
        y = P[:, 1]
        return np.c_[P[:, 0], np.where(y < start, start + (y - start) * factor, y), P[:, 2]]
    return reshape


def drape(start, factor):
    """Shorter hair below height `start` that falls straight instead of spreading over the shoulders."""
    def reshape(P):
        P = stretch(start, factor)(P)
        d = P - [0, 0, AXIS_Z]
        r, a = np.hypot(d[:, 0], d[:, 2]), np.arctan2(d[:, 0], d[:, 2])
        cell = np.floor((a / np.pi + 1) * 24).astype(int) % 48
        belt = np.abs(P[:, 1] - start) < .02
        most = np.zeros(48)
        np.maximum.at(most, cell[belt], r[belt])
        gaps = most == 0
        most[gaps] = np.interp(np.where(gaps)[0], np.where(~gaps)[0], most[~gaps], period=48)
        most = gaussian_filter(most, 1.5, mode='wrap')
        limit = np.interp((a / np.pi + 1) * 24 - .5, np.arange(48), most, period=48)
        low = smoothstep(0, .03, start - P[:, 1])
        s = np.where(r > limit, 1 - low * (1 - limit / np.maximum(r, 1e-6)), 1)
        return np.c_[P[:, 0] * s, P[:, 1], AXIS_Z + d[:, 2] * s]
    return reshape


def hang(top=1.58, **options):
    return lambda head, P, F: curtain(P, top, **options)


def tail(tie, m, end=.98, low=.17, **motion):
    """A pony tail or plait that leaves the head at `tie`; m = how many joints."""
    def build(head, P, F):
        part, d = parts(P, F), np.linalg.norm(P - tie, axis=1)
        loose = np.array([P[part == k, 1].min() for k in range(part.max() + 1)])[part] < tie[1] - low
        reach = np.quantile(d[loose], end)
        J = [np.array(tie, float)]
        for s in np.linspace(0, reach, m)[1:]:
            J.append(P[loose & (np.abs(d - s) < reach / m * .5)].mean(0))
        J = np.array(J)
        at = np.linalg.norm(J - J[0], axis=1)
        return [(J, motion)], np.where(loose, 0., np.nan), np.interp(d, at, np.arange(m))
    return build


STYLES = [
    # id, source, options
    ('short-side-part', (read_vrm, 'short02'), dict(sides=.006, reach=1 / 40, reshape=stretch(1.585, .68), taper=1.61)),
    ('short-swept', (read_vrm, 'short01'), dict(sides=.0035, reach=1 / 48, reshape=stretch(1.585, .68), taper=1.61)),
    ('short-fringe', (read_vrm, 'short03'), dict(part=-1, reshape=stretch(1.585, .68), taper=1.6)),
    ('cropped', (read_vrm, 'short04'), dict(close=1.5, reshape=stretch(1.6, .62), taper=1.62)),
    ('bob', (read_vrm, 'bob02'), dict(over_ears=True, reshape=stretch(1.57, .55), beside=1.57, reach=1 / 44, part=-1, chains=hang(1.57, n=10))),
    ('blunt-bob', (read_vrm, 'toigo_blunt_bob'), dict(free=.004, over_ears=True, straight=True, iron=(60, 1.6), reshape=drape(1.57, .72), chains=hang(1.57, n=11))),
    ('blunt-bob-bangs', (read_vrm, 'toigo_blunt_bob_with_bangs'), dict(over_ears=True, straight=True, trim=1.622, crown=.022, iron=(60, 1.6), reshape=drape(1.57, .72), chains=hang(1.57, n=11))),
    ('curled-bob', (read_vrm, 'toigo_curled_under_bob'), dict(free=.004, over_ears=True, straight=True, crown=.03, iron=(40, 1.8), reshape=drape(1.56, 1), chains=hang(1.56, n=11))),
    ('curled-bob-bangs', (read_vrm, 'toigo_curled_under_bob_with_bangs'), dict(over_ears=True, straight=True, trim=1.622, crown=.03, iron=(40, 1.8), reshape=drape(1.56, 1), chains=hang(1.56, n=11))),
    ('inverted-bob', (read_vrm, 'toigo_inverted_bob'), dict(free=.004, over_ears=True, straight=True, crown=.02, iron=(60, 1.6), reshape=drape(1.56, 1), chains=hang(1.56, n=11))),
    ('inverted-bob-bangs', (read_vrm, 'toigo_inverted_bob_with_bangs'), dict(over_ears=True, straight=True, trim=1.622, crown=.018, iron=(60, 1.6), reshape=drape(1.56, 1), chains=hang(1.56, n=11))),
    ('straight-bangs', (read_vrm, 'cortu_straight_bangs'), dict(over_ears=True, straight=True, trim=1.622, crown=.015, iron=(60, 1.6), reshape=drape(1.56, 1), chains=hang(1.57, n=11))),
    ('long-straight', (read_vrm, 'long01'), dict(free=.004, over_ears=True, straight=True, iron=(60, 1.6), slivers=.005, reshape=stretch(1.55, .58), chains=hang(1.55, n=11))),
    ('long', (read_vrm, 'long01'), dict(free=.004, over_ears=True, straight=True, iron=(60, 1.6), slivers=.005, chains=hang(1.55, n=11))),
    ('ponytail', (read_vrm, 'ponytail01'), dict(close=1.46, tie=(0, 1.638, -.085), chains=tail((0, 1.638, -.085), 6))),
    ('short-ponytail', (read_vrm, 'ponytail01'), dict(close=1.46, tie=(0, 1.638, -.085), reshape=stretch(1.62, .5), chains=tail((0, 1.638, -.085), 4, low=.09))),
    ('braid', (read_vrm, 'braid01'), dict(part=-1, tie=(0, 1.51, -.07), chains=tail((0, 1.51, -.07), 7))),
    ('bun', (read_forge, 'rehmanpolanski_hair_bun_brown'), dict(close=1.46, tie=(0, 1.67, -.09))),
]


# ---------------------------------------------------------------- short hair drawn on the skin

class Patch:
    """A piece of GNM's skin with a picture of its own, on which short hairs are drawn."""

    def __init__(self, head, amount, width):
        """amount: hair cover 0..1 per GNM vertex; width: picture size in pixels."""
        meta, a = read_pak(OUT / 'body.pak')
        vmap, tri = a['vmap'].astype(np.int64), a['index'].astype(np.int64)[:meta['groups'][0]['count'] // 3]
        tri = tri[(amount[vmap[tri]] > 0).any(1) & head.host.ext[vmap[tri]].all(1)]
        used, tri = np.unique(tri, return_inverse=True)
        self.F, self.vertex = tri.reshape(-1, 3), vmap[used]
        self.P, self.N = head.V[self.vertex], head.host.N[self.vertex]
        self.amount = amount[self.vertex]
        uv = a['uv'][used] / 65535 * [1, 1.5]  # GNM's sheet is half as tall again as wide
        low = uv.min(0) - .004
        span = uv.max(0) + .004 - low
        self.w, self.h = width, int(round(width * span[1] / span[0] / 4)) * 4
        self.xy = (uv - low) / span * [self.w, self.h]
        self.uv = (uv - low) / span
        A, B, C = (self.xy[self.F[:, k]] for k in range(3))
        P = [self.P[self.F[:, k]] for k in range(3)]
        E = np.stack([B - A, C - A], 2)
        inv = np.linalg.inv(E)
        self.jac = np.einsum('tka,tab->tkb', np.stack([P[1] - P[0], P[2] - P[0]], 2), inv)  # metres per pixel
        self.area = np.linalg.norm(np.cross(P[1] - P[0], P[2] - P[0]), axis=1) / 2

    def metres(self):
        """Size of a pixel on the body."""
        return np.median(np.abs(np.linalg.det(np.einsum('tka,tkb->tab', self.jac, self.jac))) ** .25)

    def heading(self, way):
        """A direction on the body per vertex -> pixels per metre along it, per vertex."""
        d = way[self.F].mean(1)
        G = np.linalg.inv(np.einsum('tka,tkb->tab', self.jac, self.jac))
        g = np.einsum('tab,tb->ta', G, np.einsum('tka,tk->ta', self.jac, d))
        out, n = np.zeros((len(self.P), 2)), np.zeros(len(self.P))
        for k in range(3):
            np.add.at(out, self.F[:, k], g * self.area[:, None])
            np.add.at(n, self.F[:, k], self.area)
        return out / np.maximum(n, 1e-12)[:, None]

    def scatter(self, count):
        """Random points on the patch, denser where `amount` is high: triangle and shares."""
        rng = np.random.default_rng(0)
        w = self.area * np.maximum(self.amount[self.F].mean(1), 0)
        t = rng.choice(len(self.F), count, p=w / w.sum())
        r = np.sort(rng.random((count, 2)), 1)
        return t, np.c_[r[:, 0], r[:, 1] - r[:, 0], 1 - r[:, 1]], rng

    def paint(self, values):
        """Values per vertex -> picture. The triangles are small: one tone each, then smoothed."""
        im = Image.new('F', (self.w, self.h), -1)
        draw = ImageDraw.Draw(im)
        for f in self.F:
            draw.polygon([tuple(p) for p in self.xy[f]], fill=float(values[f].mean()))
        x, on = np.asarray(im), np.asarray(im) >= 0
        # nothing fades towards the edge of the picture, where the next piece of skin goes on
        return gaussian_filter(x * on, 4) / np.maximum(gaussian_filter(on.astype(np.float32), 4), .02)


def spread(P, F, count, seed=0):
    """Random places on a mesh, even by area: triangles and shares of their corners."""
    rng = np.random.default_rng(seed)
    area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
    t = rng.choice(len(F), count, p=area / area.sum())
    r = np.sort(rng.random((count, 2)), 1)
    return t, np.c_[r[:, 0], r[:, 1] - r[:, 0], 1 - r[:, 1]]


def pictured(patch, values):
    """Values (n, k) per vertex of a patch -> one picture per column; nan outside the patch."""
    return np.stack([np.where(q == -1, np.nan, q * size - low) for q, size, low in
                     ((_bake(patch.xy, patch.F, (v - v.min()) / (np.ptp(v) + 1e-9), patch.w, patch.h), np.ptp(v) + 1e-9, -v.min()) for v in values.T)], 2)


def fur(patch, way, layers, count, length, tint=0., wave=.25, coil=0., deep=.72, solid=1., spread=.1):
    """Pictures of short hairs, one per layer of skin copies.

    layers: heights in metres. Hairs of `length` metres rise and bend along `way`; each layer
    shows the piece of them that passes through it. Returns light and alpha, layers stacked.
    """
    k = 2  # drawn larger, then reduced
    t, share, rng = patch.scatter(count)
    at = lambda x: np.einsum('ck,ck...->c...', share, x[patch.F[t]])
    root, go, amount = at(patch.xy), at(patch.heading(way)), at(patch.amount)
    turn = rng.normal(0, wave, count)
    go = np.c_[go[:, 0] * np.cos(turn) - go[:, 1] * np.sin(turn), go[:, 0] * np.sin(turn) + go[:, 1] * np.cos(turn)]
    own = length * rng.uniform(.55, 1.15, count) * np.clip(.35 + amount, 0, 1)
    light = np.clip(rng.normal(.8, spread, count), .35, 1)
    bend = rng.normal(0, wave * 1.2, count)
    highest = max(layers[-1], 1e-5)
    lights, alphas = [], []
    order = rng.permutation(count)
    for i, h in enumerate(layers):
        up = h / highest if len(layers) > 1 else 1
        depth = deep + (1 - deep) * up
        L, A = Image.new('L', (patch.w * k, patch.h * k), int(200 * depth)), Image.new('L', (patch.w * k, patch.h * k))
        dl, da = ImageDraw.Draw(L), ImageDraw.Draw(A)
        for j in order:
            if rng.random() > (amount[j] * (1 - .5 * up) if coil else amount[j] ** (1 + 1.5 * up * (len(layers) > 1))):
                continue
            tone = int(255 * light[j] * depth)
            if coil:
                r = coil * np.hypot(*go[j]) * rng.uniform(.6, 1.2) * k
                c = (root[j] + rng.normal(0, 1, 2)) * k
                a0 = rng.uniform(0, 360)
                box = [c[0] - r, c[1] - r * .8, c[0] + r, c[1] + r * .8]
                dl.arc(box, a0, a0 + 290, fill=tone, width=k)
                da.arc(box, a0, a0 + 290, fill=255, width=k)
                continue
            s = np.linspace(0, 1, 6) if len(layers) < 3 else np.clip(up * .8 + np.linspace(-.22, .3, 5), 0, 1)
            if len(layers) > 2 and own[j] < up * length * .7:
                continue
            side = np.array([-go[j, 1], go[j, 0]])
            pts = (root[j] + (go[j] * s[:, None] + side * (bend[j] * s ** 2)[:, None]) * own[j]) * k
            pts = [tuple(p) for p in pts]
            dl.line(pts, fill=tone, width=k)
            for q in range(len(pts) - 1):  # hairs thin out to the tip
                da.line(pts[q:q + 2], fill=int(255 * (1 - .55 * s[q + 1])), width=k - (s[q] >= .6))
        l, a = (np.asarray(x.resize((patch.w, patch.h), Image.LANCZOS)).astype(np.float32) / 255 for x in (L, A))
        a = a * solid
        if i == 0 and tint:
            cover = patch.paint(patch.amount)
            a = 1 - (1 - a) * (1 - np.clip(cover, 0, 1) * tint)
        lights.append(l)
        alphas.append(a)
    return np.concatenate(lights), np.concatenate(alphas)


def layered(patch, moves):
    """Copies of the patch, one above the other, each moved by so much (metres, per vertex)."""
    n, m = len(patch.P), len(moves)
    P = np.concatenate([patch.P + patch.N * .0003 + h for h in moves])
    uv = np.concatenate([(patch.uv + [0, i]) / [1, m] for i in range(m)])
    F = np.concatenate([patch.F + n * i for i in range(m)])
    return P, uv, F


class Hairline:
    """Where a hairstyle that was modelled as a cap grows out of the skin: its edge thins out into single hairs."""

    def __init__(self, head, P, F, uv, picture, free=.011):
        """free: hair this far above the skin hangs over it and has no roots there."""
        self.head, self.P, self.F, self.uv, self.free = head, P, F, uv, free
        self.ear = head.ears[head.host.F[head.bare.query(P, k=24)[1]]].all(1)
        V, natural = head.V, hairline(head)
        amount = ((natural > -.03) & (natural < .05) & ~head.ears).astype(float)
        self.patch = patch = Patch(head, amount, 1024)
        self.natural = np.nan_to_num(pictured(patch, natural[patch.vertex, None])[..., 0], nan=-1)
        at, normal = pictured(patch, patch.P), pictured(patch, patch.N)
        self.there = there = np.isfinite(at[..., 0])
        self.scale = patch.metres()
        # which skin has hair straight above it, and how high
        a = np.asarray(Image.open(picture).convert('RGBA'))[..., 3]
        t, share = spread(P, F, 200000)
        S, T = (np.einsum('ck,ck...->c...', share, x[F[t]]) for x in (P, uv % 1.00001))
        solid = a[np.clip(T[:, 1] * a.shape[0], 0, a.shape[0] - 1).astype(int), np.clip(T[:, 0] * a.shape[1], 0, a.shape[1] - 1).astype(int)] > 110
        tree, height = cKDTree(S[solid]), np.full(there.sum(), np.inf)
        for h in np.arange(.04, -.001, -.0025):
            height[np.isfinite(tree.query(at[there] + normal[there] * h, distance_upper_bound=.0024, workers=-1)[0])] = h
        self.height = np.full(there.shape, np.inf)
        self.height[there] = height
        self.under = binary_closing(np.isfinite(self.height), iterations=5) & there
        self.bare = cKDTree(at[there & ~self.under]) if (there & ~self.under).any() else None

    def close(self, P, low):
        """Lets combed back hair rise from the skin at its edge above height `low`, where the cap stands off it."""
        s, out = self.head.height(P)
        edge = self.bare.query(P - out * s[:, None], workers=-1)[0]
        nape = (P[:, 2] < 0) & (P[:, 1] > low) & (P[:, 1] < 1.56) & (s < .028)  # there the cap ends below the natural hairline
        if nape.any():
            edge[nape] = np.minimum(edge[nape], P[nape, 1] - P[nape, 1].min())
        return P - out * (np.maximum(s - .001 - .35 * edge, 0) * smoothstep(.028, .014, s) * smoothstep(low, low + .03, P[:, 1]))[:, None]

    def inside(self, w, h):
        """Picture of the hairstyle: 0 at the hairline .. 1 further in, or where the hair is off the skin."""
        P, F = self.P, self.F
        (pixel, t), share = (x.T for x in _texels(self.uv % 1.00001 * [w, h], F, w, h))
        share = np.c_[1 - share.sum(0), share.T]
        s = self.head.height(P)[0]
        low = s[F].min(1)[t] < .011  # the rest is off the skin
        pixel, t, share = pixel[low], t[low], share[low]
        X, s = np.einsum('ck,ckd->cd', share, P[F[t]]), np.einsum('ck,ck->c', share, s[F[t]])
        away = self.bare.query(X, distance_upper_bound=.04, workers=-1)[0] if self.bare else np.full(len(X), .04)
        value = smoothstep(0, .013, np.sqrt(np.maximum(np.minimum(away, .04) ** 2 - s ** 2, 0)))
        value = 1 - (1 - value) * smoothstep(self.free, .64 * self.free, s) * (X[:, 1] > 1.5)
        value[self.ear[F[t]].min(1) & (s < .012)] = 0  # nothing grows inside the ear
        out = np.full(w * h, -1.)
        np.maximum.at(out, pixel, value)
        return np.where(out < 0, 1, out).reshape(h, w)

    def down(self, tie=None):
        """Mesh, links and picture of the short hairs that grow at the edge. tie: where all hair is pulled to."""
        patch, rng, k = self.patch, np.random.default_rng(3), 2
        near = distance_transform_edt(~self.under, return_indices=True)[1]
        height = np.where(np.isfinite(self.height), self.height, .04)
        height = gaussian_filter(height[tuple(near)], .007 / self.scale)
        far = (distance_transform_edt(self.under) - distance_transform_edt(~self.under)) * self.scale
        far = np.maximum(far, gaussian_filter(far, .009 / self.scale) - .001)  # fills the steps and notches in the edge of the cap
        far += .0016 * gaussian_filter(rng.normal(size=far.shape), 12) * 12 * 3.5  # nobody's hairline is a clean curve
        far -= .007 * smoothstep(.008, .016, height)  # it draws back step by step to where the hair hangs over the skin
        grows = smoothstep(.02, .013, height) * smoothstep(-.03, -.016, self.natural) * self.there
        amount = grows * smoothstep(-.007, .006, far) ** 1.4 * smoothstep(.02, .012, far)
        P, N = patch.P, patch.N
        front = smoothstep(.02, .06, P[:, 2]) * smoothstep(1.605, 1.645, P[:, 1])
        way = front[:, None] * np.c_[P[:, 0] * 4, np.full(len(P), .5), np.full(len(P), -1.)] + (1 - front)[:, None] * [0, -1, -.45]
        if tie is not None:
            way = np.array(tie) - P
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        go = np.nan_to_num(pictured(patch, patch.heading(way - (way * N).sum(1, keepdims=True) * N)))
        chance = amount.ravel() / amount.sum()
        count = int(5.5e6 * amount.sum() * self.scale ** 2)
        pick = rng.choice(len(chance), count, p=chance)
        root = np.c_[pick % patch.w, pick // patch.w] + rng.random((count, 2))
        locks = gaussian_filter(rng.normal(size=far.shape), 7) * 25  # neighbours lean the same way
        turn = rng.normal(0, .13, count) + .28 * locks.ravel()[pick]
        bend, own = rng.normal(0, .2, count), rng.uniform(.007, .019, count)
        firm = .2 + .7 * smoothstep(-.005, .005, far.ravel()[pick])  # the outermost hairs are the finest
        d = go[pick // patch.w, pick % patch.w]
        d = np.c_[d[:, 0] * np.cos(turn) - d[:, 1] * np.sin(turn), d[:, 0] * np.sin(turn) + d[:, 1] * np.cos(turn)]
        tone = np.clip(rng.normal(.71, .11, count), .4, 1)
        L, A = Image.new('L', (patch.w * k, patch.h * k), 190), Image.new('L', (patch.w * k, patch.h * k))
        dl, da = ImageDraw.Draw(L), ImageDraw.Draw(A)
        s = np.linspace(0, 1, 5)
        for j in range(count):
            side = np.array([-d[j, 1], d[j, 0]])
            pts = [tuple(p) for p in (root[j] + (d[j] * s[:, None] + side * (bend[j] * s ** 2)[:, None]) * own[j]) * k]
            dl.line(pts, fill=int(255 * tone[j]), width=k)
            for q, strong in enumerate((.6, 1, .75, .35)):
                da.line(pts[q:q + 2], fill=int(255 * firm[j] * strong), width=k - (q > 2))
        light, alpha = (np.asarray(x.resize((patch.w, patch.h), Image.LANCZOS)).astype(np.float32) / 255 for x in (L, A))
        alpha = 1 - (1 - alpha) * (1 - .9 * gaussian_filter(grows * smoothstep(-.003, .006, far), 3))
        alpha *= smoothstep(.024, .016, far)
        P, uv, F = layered(patch, [.0002 * N])
        shown = alpha > .02
        reach = gaussian_filter(shown.astype(np.float32), 6)
        q = np.clip(patch.xy, 0, [patch.w - 1, patch.h - 1]).astype(int)
        F = F[(reach[q[:, 1], q[:, 0]] > .001)[F].any(1)]
        used, F = np.unique(F, return_inverse=True)
        links = skin_links(self.head.host, patch.vertex[used], 1)
        links['tone'] = np.full((len(used), 2), (225, 110), np.uint8)
        return P[used], uv[used], F.reshape(-1, 3), links, webp(light, alpha, 40, 40)


def skin_links(host, vertex, times):
    """Moves exactly with the skin vertices it was copied from."""
    n = len(vertex)
    bi = np.repeat(vertex[:, None], 8, 1)
    bw = np.zeros((n, 8), np.uint16)
    bw[:, 0] = 65535
    si, sw = top(host.W[vertex], 4)
    links = {'bindIndex': bi.astype(np.uint16), 'bindWeight': bw, 'skinIndex': si.astype(np.uint8), 'skinWeight': sw}
    return {k: np.tile(v, (times, 1)) for k, v in links.items()}


def beard_area(V, gnm):
    """0..1: where a full beard grows, drawn as lines round the average face."""
    x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]
    a = np.degrees(np.arctan2(x, z - .03))
    upper = np.interp(a, [0, 8, 16, 21, 26, 34, 48, 60, 66, 72, 80], [1.5595, 1.5605, 1.5600, 1.5570, 1.5510, 1.5520, 1.5625, 1.578, 1.600, 1.618, 1.618])
    lower = 1.469 + .85 * np.maximum(0, .088 - z)
    lips = cKDTree(V[gnm.group('upper_lip') | gnm.group('lower_lip')]).query(V)[0]
    uneven = .0011 * sum(np.sin(V @ d * f + i) for i, (d, f) in enumerate(zip(np.random.default_rng(8).normal(size=(6, 3)), (150, 190, 230, 280, 340, 420))))
    m = smoothstep(-.006, .012, upper - y + uneven) * smoothstep(-.005, .016, y - lower + uneven) * smoothstep(.0008, .0035, lips)
    return m * smoothstep(.040, .052, z) * gnm.group('skin_exterior') * (np.abs(V[:, 1] - 1.54) < .09)


def down_the_face(V):
    """How facial hair lies: down, outwards from the middle over the lip, back along the jaw."""
    x, y, z = V.T
    lip = smoothstep(1.533, 1.541, y) * smoothstep(.115, .13, z)
    d = np.stack([np.sign(x) * (.15 + 1.1 * lip * smoothstep(.002, .012, np.abs(x))), -np.ones(len(V)), .12 - .5 * smoothstep(.1, .05, z)], 1)
    return d / np.linalg.norm(d, axis=1, keepdims=True)


def from_the_crown(V):
    d = V - [0, 1.703, -.022]
    d += [0, -.02, 0] + np.outer(smoothstep(.02, .09, V[:, 2]), [0, 0, .06])
    return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)


def on_the_lip(x, y):
    """A moustache: fullest beside the middle, tapering to the corners of the mouth."""
    top = np.interp(x, [0, .003, .011, .024, .034, .046], [1.5545, 1.5565, 1.5585, 1.5545, 1.5475, 1.537])
    return smoothstep(-.0035, .004, top - y) * smoothstep(1.5315, 1.5365, y) * smoothstep(.047, .034, x) * (1 - .4 * np.exp(-(x / .002) ** 2))


def round_the_mouth(x, y):
    """Joins the moustache to a rounded chin beard."""
    wide = np.interp(y, [1.475, 1.49, 1.505, 1.525, 1.54, 1.56], [.018, .027, .033, .037, .038, .03])
    return smoothstep(.006, -.006, x - wide)


def on_the_chin(x, y):
    wide = np.interp(y, [1.475, 1.49, 1.508, 1.522, 1.533], [.016, .024, .0265, .02, .008])
    return smoothstep(.006, -.006, x - wide) * (y < 1.538)


BEARDS = [
    # id, which part (function of x, y), layers (mm; the first lies on the skin), picture width, drawing options
    ('stubble', lambda x, y: 1, [.1], 1536, dict(count=30000, length=.0013, tint=.2, solid=.62)),
    ('short-beard', lambda x, y: 1, [.15, 1.2, 2.4], 832, dict(count=15000, length=.007, tint=.82, spread=.2)),
    ('full-beard', lambda x, y: 1, [.15, 2.5, 5, 8], 768, dict(count=15000, length=.015, tint=.65, spread=.2)),
    ('goatee', on_the_chin, [.15, 2, 4, 6], 512,
     dict(count=4200, length=.012, tint=.75, spread=.2)),
    ('circle-beard', round_the_mouth, [.15, 1.4, 2.8], 704, dict(count=9000, length=.008, tint=.78, spread=.2)),
    ('moustache', on_the_lip, [.15, 1.3, 2.6], 512, dict(count=3200, length=.0095, tint=.5, spread=.2)),
]


def beard(head, part, layers, width, options):
    """Position, uv, triangles, links to the skin and picture of a beard drawn on the skin."""
    V, gnm = head.V, head.host.gnm
    amount = beard_area(V, gnm) * part(np.abs(V[:, 0]), V[:, 1])
    amount[amount < .02] = 0
    patch, layers = Patch(head, amount, width), [h / 1000 for h in layers]
    light, alpha = fur(patch, down_the_face(patch.P), layers, **options)
    P, uv, F = layered(patch, [h * (.25 + .75 * smoothstep(.15, .9, patch.amount))[:, None] * patch.N for h in layers])
    links = skin_links(head.host, patch.vertex, len(layers))
    # no beard is one colour: paler here and there, and towards the tips
    patches = sum(np.sin(patch.P @ d * f + i) for i, (d, f) in enumerate(zip(np.random.default_rng(9).normal(size=(5, 3)), (60, 90, 130, 180, 240))))
    links['tone'] = np.round(np.clip(np.concatenate([np.c_[.86 + .045 * patches, np.full(len(patches), .45 + .4 * i / len(layers))]
                                                     for i in range(len(layers))]), 0, 1) * 255).astype(np.uint8)
    return P, uv, F, links, webp(light, alpha, 40)


def beard_groups(start, triangles, layers, image):
    """The lowest layer lies on the skin and fades out over it; the others stand on it."""
    first = triangles // layers * 3
    look = {'image': image, 'cut': .5, 'gloss': .25}
    return [{'start': start, 'count': first, **look, 'soft': True}] + ([{'start': start + first, 'count': triangles * 3 - first, **look}] if layers > 1 else [])


def build_beard(head, id, part, layers, width, options):
    P, uv, F, links, picture = beard(head, part, layers, width, options)
    meta = {'id': id, 'kind': 'moustache' if id == 'moustache' else 'beard', 'followFace': True, 'groups': beard_groups(0, len(F), len(layers), 0)}
    save(meta, P, uv, F, links, picture)


# id, source, the drawn beard it grows out of
LONG_BEARDS = [
    ('long-beard', 'rehmanpolanski_beard_viking', BEARDS[2][1:]),
    ('long-moustache', 'rehmanpolanski_moustache_viking', BEARDS[-1][1:])
]


def build_long_beard(head, id, source, base):
    """MakeHuman's long locks, which start on the skin and move with it, over a drawn beard."""
    P, uv, F, picture = read_vrm(source)
    P = head.warp(P)
    if len(F) < 3000:
        P, uv, F = refine(P, uv, F)
    P = head.lift(P, F, gap=.001, soft=.002)
    if 'moustache' not in id:  # the sideburns are the drawn ones: the long locks come out from under them at the jaw
        s, out = head.height(P)
        P = P - out * ((s + .003) * smoothstep(1.522, 1.55, P[:, 1]))[:, None]
        P[:, 2] += .02 * smoothstep(1.505, 1.475, P[:, 1]) * smoothstep(.075, .11, P[:, 2])  # and hang from the chin, not from the throat
    links = attach(head.host, P, F, exclude=('eye', 'shoulder', 'spine'), loose=(.006, .04))
    links['tone'] = np.round(np.c_[shade(P, F), np.clip((1.56 - P[:, 1]) / .12, 0, 1)] * 255).astype(np.uint8)
    P0, uv0, F0, links0, picture0 = beard(head, *base)
    groups = [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .4, 'gloss': .5}] + beard_groups(int(F.size), len(F0), len(base[1]), 1)
    meta = {'id': id, 'kind': 'moustache' if 'moustache' in id else 'beard', 'followFace': True, 'groups': groups}
    save(meta, np.r_[P, P0], np.r_[uv, uv0], np.r_[F, F0 + len(P)], {k: np.r_[links[k], links0[k]] for k in links},
         strand_map(picture, uv, F, size=512), picture0)


def hairline(head):
    """Signed distance (m) of every GNM vertex inside the hairline, from s45_scalp.py."""
    _, a = read_pak(OUT / 'hair' / 'scalp.pak')
    d = np.full(len(head.V), -1.)
    d[a['vertex']] = a['edge'] * 1e-5
    return d


def even(depth):
    """The same depth all over, thinning out to the hairline."""
    return lambda P, N, edge: N * (depth * (.3 + .7 * smoothstep(-.002, .022, edge)))[:, None]


def ball(depth, middle, radius):
    """A round afro: full all over, falling to nothing at the hairline and never outside of a ball, with a slightly uneven outline."""
    def height(P, N, edge):
        bumps = sum(np.sin(P @ d * f + i) for i, (d, f) in enumerate(zip(np.random.default_rng(2).normal(size=(9, 3)), (60, 75, 90, 105, 120, 140, 160, 220, 260))))
        d = P - [0, *middle]
        along = (d * N).sum(1)
        room = np.sqrt(np.maximum(along ** 2 + radius ** 2 - (d ** 2).sum(1), 0)) - along
        tall = -.008 * np.logaddexp(-depth / .008, -room / .008)
        return N * (tall * np.clip(edge / .042, 0, 1) ** .5 * (1 + .016 * bumps))[:, None]
    return height


def high_top(top, side):
    """High and gently rounded on top, close at the sides."""
    def height(P, N, edge):
        r2 = P[:, 0] ** 2 + (P[:, 2] - AXIS_Z) ** 2
        up = smoothstep(1.628, 1.69, P[:, 1]) * smoothstep(-.002, .03, edge)
        rise = np.maximum(top - 3.6 * r2 - P[:, 1], 0)
        away = np.c_[P[:, 0], np.zeros(len(P)), P[:, 2] - AXIS_Z] * .12
        return N * (side * smoothstep(-.002, .015, edge) * (1 - up))[:, None] + (away + np.c_[np.zeros(len(P)), rise, np.zeros(len(P))]) * up[:, None]
    return height


COILS = dict(tint=.97, spread=.16)
SCALPS = [
    # id, height, layers (shares of the height), picture width, drawing options, coils that stand out of it
    ('buzz', even(.0008), [.1, 1], 1280, dict(count=26000, length=.0022, tint=.34, wave=.35, solid=.7, soft=True), None),
    ('coily-short', even(.011), [.02, .35, .7], 640, dict(count=8500, coil=.0016, deep=.45, **COILS), dict(apart=.0096, width=.0088, long=.0118)),
    ('afro', ball(.057, (1.627, .02), .150), [.80, .88, .95], 640, dict(count=9500, coil=.0017, deep=.6, **COILS), dict(apart=.0108, width=.0112, long=.016)),
    ('afro-big', ball(.095, (1.637, .018), .183), [.84, .91, .97], 640, dict(count=10500, coil=.0015, deep=.6, **COILS), dict(apart=.0128, width=.0132, long=.02)),
    ('high-top', high_top(1.749, .005), [.80, .88, .95], 640, dict(count=9500, coil=.0015, deep=.6, fade=True, **COILS), dict(apart=.0092, width=.0095, long=.014)),
]


def build_scalp(head, id, height, layers, width, options, coils):
    edge, options = hairline(head), dict(options)
    amount = smoothstep(-.002, .006 if options.get('coil') else .009, edge)
    fade = options.pop('fade', False)
    if fade:  # cut closer and closer towards the ears and the neck, where only stubble is left
        whole, y = amount, head.V[:, 1] + .1 * np.minimum(head.V[:, 2], 0)
        amount = amount * smoothstep(1.618, 1.632, y)
    patch = Patch(head, amount, width)
    soft = options.pop('soft', False)
    light, alpha = fur(patch, from_the_crown(patch.P), layers, length=options.pop('length', .009), **options)
    full = height(patch.P, patch.N, edge[patch.vertex])
    P, uv, F = layered(patch, [share * full for share in layers])
    meta = {'id': id, 'kind': 'hair', 'groups': [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .5, 'gloss': .1 if soft else .3, 'soft': soft}]}
    links, pictures = skin_links(head.host, patch.vertex, len(layers)), [webp(light, alpha, 45)]
    if not soft:  # dark at the hairline and low down, light where the sky reaches it
        sky = .75 + .25 * np.clip(patch.N[:, 1] + .6, 0, 1)
        links['tone'] = np.tile(np.round(np.c_[sky, np.full(len(sky), .8)] * 255).astype(np.uint8), (len(layers), 1))
    if coils:
        P1, uv1, F1, links1 = coils_on(head, patch, full, **coils)
        meta['groups'].append({'start': int(F.size), 'count': int(F1.size), 'image': 1, 'normal': 2, 'cut': .45, 'gloss': .3, 'round': True})
        P, uv, F, links = np.r_[P, P1], np.r_[uv, uv1], np.r_[F, F1 + len(P)], {k: np.r_[links[k], links1[k]] for k in links}
        pictures += rope_images('curl', 56, .5, even=.6)
        if fade:
            patch = Patch(head, whole * (.12 + .88 * smoothstep(1.57, 1.632, y)) * smoothstep(1.67, 1.655, y), 900)
            light, alpha = fur(patch, from_the_crown(patch.P), [.0002], length=.003, count=26000, tint=.8, wave=.5, solid=.85)
        else:  # single little coils at the hairline instead of a border
            patch = Patch(head, smoothstep(-.006, .005, edge) * smoothstep(.026, .016, edge), 1024)
            light, alpha = fur(patch, from_the_crown(patch.P), [.0002], length=.003, count=15000, coil=.0011, tint=.55, deep=.62, solid=.9, spread=.16)
        P1, uv1, F1 = layered(patch, [.0002 * patch.N])
        links1 = dict(skin_links(head.host, patch.vertex, 1), tone=np.full((len(P1), 2), (225, 150), np.uint8))
        meta['groups'].append({'start': int(F.size), 'count': int(F1.size), 'image': len(pictures), 'cut': .5, 'gloss': .1, 'soft': True})
        P, uv, F, links = np.r_[P, P1], np.r_[uv, uv1], np.r_[F, F1 + len(P)], {k: np.r_[links[k], links1[k]] for k in links}
        pictures.append(webp(light, alpha, 40))
    save(meta, P, uv, F, links, *pictures)


def coils_on(head, patch, full, apart, width, long):
    """Little coils all over a body of coily hair, so that its outline is made of hair too."""
    rng, tall = np.random.default_rng(6), np.linalg.norm(full, axis=1)
    fit = patch.F[(patch.amount[patch.F] > .5).all(1) & (tall[patch.F] > .005).all(1)]
    t, share = spread(patch.P + full, fit, 24000)
    at = lambda x: np.einsum('ck,ck...->c...', share, x[fit[t]])
    top = at(patch.P + full)
    keep = thin(top, apart)
    top, way = top[keep], at(full + patch.N * .004)[keep]
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    lean = rng.normal(size=top.shape)
    lean -= (lean * way).sum(1, keepdims=True) * way
    lean *= rng.uniform(.15, .65, (len(top), 1)) / np.linalg.norm(lean, axis=1, keepdims=True)
    s, long = np.linspace(-.6, .4, 7)[:, None, None], (long * rng.uniform(.75, 1.15, len(top)))[:, None]
    # each comes out of the hair and bends over sideways, so that the outline is a cloud and no hedgehog
    lines = (top + way * (s - 1.3 * np.maximum(s, 0) ** 2 - .04) * long + lean * (s + .6) ** 2 * long).transpose(1, 0, 2)
    look = dict(kind='curl', width=width, vary=.2, flat=.9, rings=4, sides=4, whole=[3], uneven=.75, swings=False)
    P, uv, F, links = rope_mesh(head, list(lines), look, rng)[:4]
    links['tone'][:, 0] = np.maximum(links['tone'][:, 0], 225)  # as light as the hair they stand in
    links['tone'][:, 1] = 200
    return P, uv, F, links


# ---------------------------------------------------------------- braids, twists and locs

def parted_scalp(head, edge, own, reach, width, line):
    """Short hair on the scalp combed into the ropes, with bare lines of this width between the sections (0: none).
    own(P): the section a place is in; reach(P, section): how far it is from its rope."""
    patch = Patch(head, smoothstep(-.003, .001, edge), width)
    at = pictured(patch, patch.P)
    there = np.isfinite(at[..., 0])
    label = np.full(there.shape, -1)
    label[there] = own(at[there])
    far = np.full(there.shape, 0.)
    far[there] = reach(at[there], label[there])
    smooth = gaussian_filter(far, 1.5)
    dx, dy = -np.gradient(smooth, axis=1), -np.gradient(smooth, axis=0)
    size = np.maximum(np.hypot(dx, dy), 1e-9)
    lines = streaks((dx / size, dy / size), 12)
    rim = np.zeros(there.shape, bool)
    for axis in (0, 1):
        rim |= (np.diff(label, axis=axis, append=-1) != 0) & there & (np.roll(label, -1, axis) >= 0)
    gap = distance_transform_edt(~rim) * patch.metres()
    inside = _bake(patch.xy, patch.F, edge[patch.vertex] + 1, patch.w, patch.h) - 1
    alpha = smoothstep(line * .35, line * 1.6, gap + line * .3 * np.clip(lines, -2, 2)) if line else 1.
    alpha = alpha * smoothstep(-.002, .007, inside + .0022 * np.clip(lines, -2, 2))
    light = (.62 if line else .72) * np.exp(.2 * np.clip(lines, -2.5, 2)) * (.75 + .25 * smoothstep(0, line * 4, gap) if line else 1)
    P, uv, F = layered(patch, [.0002 * patch.N])
    links = skin_links(head.host, patch.vertex, 1)
    links['tone'] = np.full((len(P), 2), (225, 170), np.uint8)
    return P, uv, F, links, webp(light, alpha * .97, 50)


def sections(edge, head, cut, smallest):
    """Parts the scalp: root places, their normals, and a function that tells which root a place belongs to."""
    F = head.host.F[(edge[head.host.F] > 0).any(1)]
    t, share = spread(head.V, F, 60000)
    at = lambda x: np.einsum('ck,ck...->c...', share, x[F[t]])
    P, N, inner = at(head.V), at(head.host.N), at(edge) > .0015
    P, N = P[inner], N[inner]
    section = cut(P)
    name, label, count = np.unique(section(P), axis=0, return_inverse=True, return_counts=True)
    label = label.ravel()
    big = count > smallest * np.median(count)
    middle = np.stack([np.bincount(label, P[:, k]) / count for k in range(3)], 1)
    normal = np.stack([np.bincount(label, N[:, k]) / count for k in range(3)], 1)
    middle, normal = middle[big], normal[big]
    slot = np.where(big, np.cumsum(big) - 1, -1)
    table = {tuple(n): slot[i] for i, n in enumerate(name)}
    tree = cKDTree(middle)

    def own(Q):
        s = np.array([table.get(tuple(n), -1) for n in section(Q)])
        return np.where(s < 0, tree.query(Q)[1], s)
    roots = P[cKDTree(P).query(middle)[1]]
    return roots, normal / np.linalg.norm(normal, axis=1, keepdims=True), own


def set_off(P, N, rng, wild=0., up=.5, across=0.):
    """How a rope leaves the scalp: away from the face at the front, down at the back.
    across: metres beside the middle from where ropes may also fall to the other side."""
    z, x = P[:, 2] - .03, P[:, 0] + (rng.uniform(-across, across, len(P)) if across else 0)
    front = np.clip(z / .05, 0, 1)
    side = np.clip(x / .05, -1, 1) * (1 - front) + np.where(x >= 0, 1, -1) * front
    way = np.c_[side * (.4 + 1.2 * front), -1 + 1.15 * front, -.45 - 1.6 * front]
    way = way / np.linalg.norm(way, axis=1, keepdims=True) + up * N + wild * rng.normal(size=P.shape)
    inward = np.minimum((way * N).sum(1), 0)[:, None]
    way = way - (inward - .15) * N
    return way / np.linalg.norm(way, axis=1, keepdims=True)


def rope_chains(lines, top=1.56, most=14, step=.065, **motion):
    """Chains for hanging ropes: one for each bundle of ropes that fall the same way, so none runs
    through a shoulder. Returns chains, each rope's shares in them, and how far along each rope hangs free."""
    free = np.array([next((k for k in range(len(l)) if (l[k:, 1] < top).all()), len(l) - 1) for l in lines])
    away = [np.r_[0, np.cumsum(np.linalg.norm(np.diff(l, axis=0), axis=1))] for l in lines]
    start = np.array([a[k] for a, k in zip(away, free)])
    long = np.array([a[-1] for a in away]) - start
    hangs = np.where(long > .03)[0]
    at = np.arange(0, max(long.max(), step) + 1e-6, step)
    path = np.array([[np.interp(start[i] + at, away[i], lines[i][:, k]) for k in range(3)] for i in hangs]).transpose(0, 2, 1)
    feature = path[:, :6].reshape(len(hangs), -1)
    most = min(most, max(1, len(hangs) // 2))
    middle = feature[ropes.spread_out(feature, most)]
    for _ in range(40):
        own = cKDTree(middle).query(feature)[1]
        middle = np.array([feature[own == k].mean(0) if (own == k).any() else middle[k] for k in range(most)])
    used = np.unique(own)
    first = np.array([path[own == k][:, 0].mean(0) for k in used])
    used = used[np.argsort(np.arctan2(first[:, 0], -(first[:, 2] - AXIS_Z)))]  # round the head
    chains = []
    for k in used:
        count = max(2, int(round(np.quantile(long[hangs][own == k], .7) / step)) + 1)
        bundle = path[own == k][:, :min(count, len(at))]
        middle_line = bundle.mean(0)
        out = middle_line * [1, 0, 1] - [0, 0, AXIS_Z - .03]
        deep = ((middle_line - bundle) * out / np.linalg.norm(out, axis=1, keepdims=True)).sum(2)
        # the bundle rests on its innermost ropes, not on its middle
        chains.append((middle_line, {'radius': round(float(np.clip(np.quantile(deep, .8) + .011, .015, .03)), 4), **motion}))
    d = np.linalg.norm(feature[:, None] - middle[used][None], axis=2)
    nearest = np.sort(d, 1)[:, :1]
    share = np.zeros((len(lines), len(used)))
    share[hangs] = np.clip(1.6 - d / np.maximum(nearest, .02), 0, 1) ** 2
    share[hangs] /= share[hangs].sum(1, keepdims=True)
    return chains, share, start, step


def follow(head, ring, own):
    """What the rings of ropes move with: on the scalp the skin below, further down the place where the rope left it. own: rope of each ring."""
    n, root = len(ring), np.r_[True, own[1:] != own[:-1]]
    _, face, share, off = head.skin.query(ring, k=24)
    hold = np.where(root, 1, smoothstep(.014, .007, off) * smoothstep(1.47, 1.51, ring[:, 1]))
    skin = csr_matrix((share.ravel(), (np.repeat(np.arange(n), 3), head.host.F[face].ravel())), (n, len(head.V)))
    later = np.where(~root)[0]
    before = csr_matrix((np.ones(len(later)), (later, later - 1)), (n, n))
    beside = before + before.T
    beside = diags(1 / np.asarray(beside.sum(1)).ravel()) @ beside
    B = skin
    for _ in range(np.bincount(own).max()):
        B = diags(hold) @ skin + diags(1 - hold) @ (before @ B)
    for _ in range(6):
        B = diags(.5 + .5 * hold) @ B + diags(.5 - .5 * hold) @ (beside @ B)
    return top(B, 8)


def rope_mesh(head, lines, look, rng):
    """Flat tubes along the lines, tied to the scalp."""
    half, tile = look['width'] / 2, 4 * PITCH.get(look['kind'], 1) * look['width']
    field = ropes.surroundings(head)
    P, uv, F, down, ring, own, n = [], [], [], [], [], [], 0
    for i, line in enumerate(lines):
        d = np.array([ropes._look(field, *p)[1:] for p in line])
        out = ropes.gaussian_filter1d(d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), .2), 4, axis=0, mode='nearest')
        long = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
        rings = look.get('rings') or max(5, round(long / look.get('step', .026)) + 3)
        whole = look.get('whole')  # pictures that show a rope from root to tip
        X, t, f, s = ropes.tube(line, out, half * rng.uniform(1 - look.get('vary', .1), 1 + look.get('vary', .1)), look.get('flat', .72), rings,
                                rng.choice(whole) if whole else rng.integers(3), tile, None if whole else min(tile, .6 * long),
                                **{k: look[k] for k in ('tip', 'root', 'sides') if k in look})
        k = X.shape[1]
        P.append(X.reshape(-1, 3))
        uv.append(t.reshape(-1, 2))
        F.append(f + n)
        down.append(np.repeat(s, k))
        ring.append(X.mean(1))
        own.append(np.full(len(s), i))
        n += len(s) * k
    P, uv, F, down, ring, own = (np.concatenate(x) for x in (P, uv, F, down, ring, own))
    long = np.array([np.linalg.norm(np.diff(l, axis=0), axis=1).sum() for l in lines])
    bi, bw = follow(head, ring, own)
    pick = np.repeat(np.arange(len(ring)), k)
    own = own[pick]
    links = {'bindIndex': bi[pick].astype(np.uint16), 'bindWeight': bw[pick],
             'skinIndex': np.full((n, 4), 5, np.uint8), 'skinWeight': np.tile(np.array([65535, 0, 0, 0], np.uint16), (n, 1))}
    links['tone'] = np.round(np.c_[shade(P, F) * rng.uniform(look.get('uneven', .8), 1, len(lines))[own], .35 + .65 * down] * 255).astype(np.uint8)
    chains = []
    if look.get('swings', True):
        chains, share, start, step = rope_chains(lines, drag=3)
        links = chain_weights(chains, share[own], (down * long[own] - start[own]) / step, links, 5)
    return P, uv, F, links, chains


def rope_images(kind, width, strength=1., tall=448, even=0.):
    """The strands and the bumps of a rope. even: 0..1, how much of the shading in it is left out."""
    loose = {'lock': locks, 'ringlet': ringlets, 'wave': partial(locks, wave=.22)}
    light, alpha, relief = loose[kind](width, tall) if kind in loose else rope(kind, width)
    light = light + (.8 - light) * even
    bumps = Image.fromarray(np.round(normal_map(relief, width, strength) * 255).astype(np.uint8))
    b = io.BytesIO()
    bumps.resize((bumps.width // 2, bumps.height // 2), Image.LANCZOS).save(b, 'webp', quality=72, method=6)
    return [webp(light, alpha), (b.getvalue(), 'image/webp')]


def save_ropes(head, id, look, lines, roots, scalp, rng):
    P, uv, F, links, chains = rope_mesh(head, lines, look, rng)
    meta = {'id': id, 'kind': 'hair', 'scalp': look.get('scalp', .15)}
    if chains:
        meta['chains'] = chains_meta(head, chains)
    P0, uv0, F0, links0, picture0 = scalp
    meta['groups'] = [{'start': 0, 'count': int(F.size), 'image': 0, 'normal': 1, 'cut': .5, 'gloss': look.get('gloss', .45)},
                      {'start': int(F.size), 'count': int(F0.size), 'image': 2, 'cut': .5, 'gloss': .1, 'soft': True}]
    print(f'{len(roots)} ropes', end=' ')
    save(meta, np.r_[P, P0], np.r_[uv, uv0], np.r_[F, F0 + len(P)], {k: np.r_[links[k], links0[k]] for k in links},
         *rope_images(look['kind'], look.get('picture', 88), look.get('relief', 1.), look.get('tall', 448)), picture0)


def build_ropes(head, id, look):
    """Hanging ropes, one from each section of the scalp."""
    rng, edge, field = np.random.default_rng(look.get('seed', 1)), hairline(head), ropes.surroundings(head)
    roots, normals, own = sections(edge, head, look['cut'], look.get('smallest', .4))
    if look.get('comb'):
        lines = look['comb'](field, roots, rng)
    else:
        front = np.clip((roots[:, 2] - .03) / .05, 0, 1)
        ragged = look.get('ragged', .05)
        lengths = look['length'] * (1 - .12 * front) * rng.uniform(1 - ragged, 1 + ragged, len(roots)) + look.get('even', .3) * (roots[:, 1] - 1.66)
        lines = ropes.fall(field, roots, set_off(roots, normals, rng, look.get('wild', 0), look.get('up', .5), look.get('across', 0)), lengths,
                           look['width'] * look.get('room', .38), look.get('firm', .93))
    if look.get('aside'):
        lines = [off_the_cheeks(line) for line in lines]
    if 'waves' in look:
        size, long = look['waves']
        late = 9 * np.sin(roots @ [14, 9, 11] + 1) + rng.normal(0, .5, len(roots))  # neighbours wave together
        lines = [waved(ropes.smooth_line(line), n, size, long * rng.uniform(.85, 1.15), at) for line, n, at in zip(lines, normals, late)]
    scalp = parted_scalp(head, edge, own, lambda P, s: np.linalg.norm(P - roots[s], axis=1), look.get('sheet', 900), look.get('line', .0013))
    lines = [ropes.smooth_line(line) for line in lines]
    if 'cover' in look:
        more, short = cover(head, edge, field, lines, look, rng)
        roots, lines = np.r_[roots, more], lines + short
    save_ropes(head, id, look, lines, roots, scalp, rng)


def cover(head, edge, field, lines, look, rng):
    """Short ropes across the front of the parting, where the long ones leave the scalp bare. Returns their roots and paths."""
    F = head.host.F[(edge[head.host.F] > .002).all(1)]
    t, share = spread(head.V, F, 20000, 3)
    P = np.einsum('ck,ckj->cj', share, head.V[F[t]])
    P = P[(cKDTree(np.concatenate(lines)).query(P)[0] > look['cover']) & (P[:, 2] > .045) & (np.abs(P[:, 0]) < .055)]
    P = P[thin(P, .010)]
    lean, high = rng.normal(0, .6, len(P)), rng.uniform(.003, .007, len(P))

    side = np.sign(P[:, 0] + rng.uniform(-.015, .015, len(P)))
    P = P - side[:, None] * [.01, 0, 0]  # they cross over the middle

    def way(Q):
        return np.c_[side * 1.2 + lean * .5, np.full(len(P), .1), lean - .7]
    return P, [ropes.smooth_line(line) for line in ropes.comb(field, P, way, rng.uniform(.045, .07, len(P)), lambda s: high * np.sin(np.pi * np.clip(s * .8 + .1, 0, 1)))]


def waved(line, way, size, long, late):
    """The same path in soft waves that grow towards the tip."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    t = np.gradient(line, axis=0)
    side = np.cross(t, way)
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    out = np.cross(side, t)
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
    turn, grow = 2 * np.pi * s / long + late, size * smoothstep(.02, .16, s)
    return line + side * (np.sin(turn) * grow)[:, None] + out * ((1 + np.cos(turn)) * .5 * grow)[:, None]


def off_the_cheeks(line):
    """Draws what hangs beside the face back towards the ears, so that a profile stays free. Further down it lies on the chest."""
    x, y, z = line.T
    low = smoothstep(1.68, 1.62, y) * smoothstep(1.41, 1.51, y) * smoothstep(.05, .072, np.abs(x)) * (z > .045)
    return np.c_[x + np.sign(x) * low * .1 * np.maximum(z - .045, 0), y, z - low * .6 * (z - .045)]


def messy(field, roots, rng):
    """Layers combed from the crown to one side, clear of the eyes. Most reach the hem, some end on the way."""
    n = len(roots)
    turn, high = rng.normal(0, .2, n), rng.uniform(.002, .012, n) * smoothstep(0, .05, np.linalg.norm(roots - [-.018, 1.7, -.02], axis=1))

    def way(P):
        x, y, z = P.T
        out = P - [-.018, 1.71, -.02]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        ahead = smoothstep(.05, .095, z) * smoothstep(-.058, -.034, x)  # at the temple it falls straight
        d = out * [1, .9, .8] + ahead[:, None] * np.c_[np.full(n, .75), np.full(n, .1), np.full(n, -.35)]
        d[:, 1] -= .5 * smoothstep(.055, .08, np.abs(x)) + .8 * smoothstep(-.03, -.08, z)
        d[:, 1] += ahead * 2 * smoothstep(1.645, 1.625, y) * (np.abs(x) < .062)  # stays above the brows
        side = np.c_[-d[:, 1], d[:, 0], np.zeros(n)]
        return d + side * turn[:, None] + [0, 0, .001]

    lines, out = ropes.comb(field, roots, way, np.full(n, .19), lambda s: high * np.clip(s / .12, 0, 1) + .0015), []
    for line, early in zip(lines, rng.random(n)):
        x, y, z = line.T
        hem = np.interp(z, [-.07, -.02, .02, .05, .08], [1.533, 1.545, 1.592, 1.600, 1.612]) + rng.uniform(-.006, .012)
        end = np.argmax(np.r_[(y < hem) | ((z > .08) & (np.arange(len(line)) > 24)), True])
        if early < .4:
            end *= rng.uniform(.6, .9)
        line = line[:max(int(end), 8)]
        s = np.linspace(0, 1, len(line))[:, None]
        out.append(line + (line[-1] - ropes.SKULL) * s ** 3 * rng.uniform(-.02, .1))
    return out


def build_cornrows(head, id, look):
    """Braids lying on the scalp in rows, with loose ends."""
    rng, edge, field = np.random.default_rng(1), hairline(head), ropes.surroundings(head)

    def inside(P):
        _, f, share, _ = head.skin.query(P, k=24)
        return (edge[head.host.F[f]] * share).sum(1)

    lines, middle = ropes.rows(field, inside, ROW_COUNT), (ROW_COUNT - 1) // 2
    lift = look['width'] * .5 * .72 * .35
    lines = [line + lift * np.array([ropes._look(field, *p)[1:] for p in line]) for line in lines]
    ends = np.array([line[-1] for line in lines])
    ways = np.array([line[-1] - line[-4] for line in lines]) / .012 + [0, -.3, -.15]
    tails = ropes.fall(field, ends, ways / np.linalg.norm(ways, axis=1, keepdims=True), look['length'] * rng.uniform(.9, 1.1, len(ends)), look['width'] * .45, .93)
    lines = [ropes.smooth_line(np.r_[line, tail[2:]]) for line, tail in zip(lines, tails)]

    def own(P):
        f, g = ropes.around(P)
        return np.clip(np.round(f / ropes.row_width(g)) + middle, 0, ROW_COUNT - 1).astype(int)

    def reach(P, row):
        f, g = ropes.around(P)
        return np.abs(f / ropes.row_width(g) + middle - row)

    scalp = parted_scalp(head, edge, own, reach, 1024, .0022)
    save_ropes(head, id, dict(look, step=.012), lines, np.array([line[0] for line in lines]), scalp, rng)


BRAID = dict(scalp=.5, line=.0005, aside=True, kind='braid', cut=lambda P: ropes.bricks(.0205, .17), width=.0105, firm=.94, up=.6)
LOC = dict(aside=True, scalp=.55, line=.0003, kind='loc', cut=lambda P: ropes.free(.0225, P), width=.0142, vary=.2, flat=.85, firm=.95, wild=.18, up=.7, gloss=.2)
TWIST = dict(aside=True, scalp=.55, line=.0004, kind='twist', cut=lambda P: ropes.bricks(.0195), width=.0108, flat=.85, firm=.95, wild=.12, up=.8, gloss=.35)
CURL = dict(kind='ringlet', picture=96, cut=lambda P: ropes.free(.0172, P), width=.036, vary=.3, flat=.32, sides=4, whole=[0, 1, 2, 3], uneven=.85, tip=.95, root=.6, step=.024,
            firm=.93, wild=.3, up=.9, room=.17, ragged=.12, across=.03, cover=.0065, waves=(.004, .08), line=0, scalp=.7, gloss=.6, relief=.5, aside=True)
LAYERS = dict(kind='lock', picture=112, cut=lambda P: ropes.free(.0165, P), width=.030, vary=.35, flat=.1, tip=.5, root=.8, step=.026, whole=[0, 1, 2, 3], uneven=.9, line=0, scalp=.7, gloss=.8, relief=.4, comb=messy, swings=False)
WAVES = dict(LAYERS, kind='wave', comb=None, cut=lambda P: ropes.free(.0184, P), width=.046, step=.026, sides=4, length=.34, even=.5, room=.1, firm=.95, up=.2, root=.5, tip=.9, waves=(.007, .13), aside=True, gloss=.55, tall=896, swings=True)
ROW_COUNT = 19
ROPES = [
    ('box-braids-bob', dict(BRAID, length=.185, even=.5)), ('box-braids', dict(BRAID, length=.30)), ('box-braids-long', dict(BRAID, length=.50, step=.05)),
    ('locs-short', dict(LOC, length=.12, even=.2)), ('locs', dict(LOC, length=.25)), ('locs-long', dict(LOC, length=.42, step=.038)),
    ('curls-short', dict(CURL, length=.115, even=.15, tall=304)), ('curls', dict(CURL, length=.21, tall=560)), ('curls-long', dict(CURL, length=.35, step=.032, tall=880)),
    ('layered', LAYERS), ('waves', dict(WAVES, length=.19, even=.35, step=.021, tall=640)), ('long-waves', WAVES),
    ('locs-thick', dict(LOC, cut=lambda P: ropes.free(.034, P), width=.0215, length=.23)),
    ('twists-short', dict(TWIST, length=.105, even=.15)), ('twists', dict(TWIST, length=.2)), ('twists-long', dict(TWIST, length=.36, step=.041)),
]
ROWS = [('cornrows', dict(kind='braid', width=.0112, length=.045)), ('cornrows-long', dict(kind='braid', width=.0112, length=.30))]


def save(meta, P, uv, F, links, *pictures):
    P, uv = np.round(P * 2 ** 14) / 2 ** 14, np.round(uv * 2 ** 13) / 2 ** 13  # finer steps would only make the file bigger
    size = save_bound(OUT / 'hair' / f"{meta['id']}.pak", meta, P, uv, F, links, None, pictures)
    print(f"{meta['id']:20} {len(P):5} vertices {len(F):5} triangles {len(meta.get('chains', [])):2} chains {size / 1e3:4.0f} kB")


def build_hair(head, id, source, options):
    read, key = source
    P, uv, F, picture = read(key)
    P, uv, F = without_slivers(head.warp(P), uv, F, options.get('slivers', 0))
    P = options.get('reshape', lambda P: P)(P)
    if 'crown' in options:
        P = head.flatten(P, options['crown'])
    if 'iron' in options:
        P = iron(P, F, *options['iron'])
    while len(F) < 4200:
        P, uv, F = refine(P, uv, F)
    A = averaging(P, F)
    for shape, setting in ((head.beside, 'beside'), (head.over_ears, 'over_ears'), (head.part, 'part'), (head.part, 'part'), (head.trim, 'trim')):
        if setting in options:
            move = shape(P, options[setting]) - P
            for _ in range(6):
                move = .5 * move + .5 * (A @ move)
            P = P + move
    F = orient(P, F)
    P = head.lift(P, F)
    if 'iron' in options:
        P = head.lift(iron(P, F, options['iron'][0] // 2, options['iron'][1]), F)
    uv = straighten(P, uv, F)
    light = shade(P, F)
    if 'close' in options:
        P = Hairline(head, P, F, uv, picture).close(P, options['close'])
    if 'sides' in options:
        P = head.press_sides(P, options['sides'])
    if 'taper' in options:
        P = head.taper(P, options['taper'])
    links = head.bind(P, F)
    meta = {'id': id, 'kind': 'hair', 'groups': [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .4}]}
    if 'over_ears' in options:
        meta['overEars'] = True
    if 'chains' in options:
        chains, across, down = options['chains'](head, P, F)
        links = chain_weights(chains, between(chains, across), down, links, 5)
        meta['chains'] = chains_meta(head, chains)
    s = head.height(P)[0]
    far = np.clip(np.maximum(s / .05, (1.6 - P[:, 1]) / .25), 0, 1)
    links['tone'] = np.round(np.c_[light, far] * 255).astype(np.uint8)
    edge = Hairline(head, P, F, uv, picture, options.get('free', .011))
    strands = strand_map(picture, uv, F, straight=options.get('straight', False), reach=options.get('reach', 1 / 72), rooted=edge.inside)
    P0, uv0, F0, links0, picture0 = edge.down(options.get('tie'))
    meta['groups'].append({'start': int(F.size), 'count': int(F0.size), 'image': 1, 'cut': .5, 'gloss': .3, 'soft': True})
    save(meta, np.r_[P, P0], np.r_[uv, uv0], np.r_[F, F0 + len(P)], {k: np.r_[links[k], links0[k]] for k in links}, strands, picture0)


if __name__ == '__main__':
    head, only = Head(), sys.argv[1:]
    for build, styles in ((build_hair, STYLES), (build_beard, BEARDS), (build_long_beard, LONG_BEARDS), (build_scalp, SCALPS), (build_ropes, ROPES), (build_cornrows, ROWS)):
        for style in styles:
            if not only or style[0] in only:
                build(head, *style)
    dump_json(OUT / 'hair' / '_makehuman.json', ITEMS)
