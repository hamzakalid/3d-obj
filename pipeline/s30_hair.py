"""Hair, brows, lashes and beards -> public/data/hair/*.pak and _makehuman.json.

Hair meshes come from MakeHuman's CC0 community items. They are placed on MakeHuman's own
head, carried to GNM's head by one smooth warp, lifted out of the skin and tied to the
scalp. Their textures are reduced to strand lightness and alpha, so any colour works.
Long parts get chains of bones that src/engine/hair.js swings.
"""
import gzip
import io
import json
import struct
import sys

import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw
from scipy.ndimage import binary_erosion, gaussian_filter
from scipy.sparse import coo_matrix, csr_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

from bind import Host, attach, save_bound, thin, top, weld
from common import CACHE, HM_BODY, OUT, SRC, Surface, dump_json, rbf, smoothstep, vertex_normals
from hair_items import ITEMS
from pak import read_pak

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

    def rooted(self, P, F, uv, picture):
        """0 at the hairline .. 1 a centimetre inside it, per hair vertex near the skin; 1 elsewhere."""
        a = np.asarray(Image.open(picture).convert('RGBA'))[..., 3]
        g = [(i / 4, j / 4, 1 - (i + j) / 4) for i in range(5) for j in range(5 - i)]
        S, T = (np.concatenate([X[F[:, 0]] * i + X[F[:, 1]] * j + X[F[:, 2]] * k for i, j, k in g]) for X in (P, uv % 1.00001))
        there = a[np.clip(T[:, 1] * a.shape[0], 0, a.shape[0] - 1).astype(int), np.clip(T[:, 0] * a.shape[1], 0, a.shape[1] - 1).astype(int)] > 100
        S = S[there]
        V, N = self.V, self.host.N
        skin = np.where(self.host.ext & ~self.ears & (V[:, 1] > 1.46) & (np.abs(V[:, 0]) < .1))[0]
        under = np.zeros(len(skin), bool)
        for h in np.arange(0, .04, .004):  # is there hair straight above this bit of skin?
            under |= cKDTree(S).query(V[skin] + N[skin] * h)[0] < .005
        away = cKDTree(V[skin[~under]]).query(P)[0]
        s = self.height(P)[0]
        out = np.where((s < .009) & (P[:, 1] > 1.5), smoothstep(.001, .011, np.sqrt(np.maximum(away ** 2 - s ** 2, 0))), 1.)
        ear = self.ears[self.host.F[self.bare.query(P, k=24)[1]]].all(1)
        return np.where(ear & (s < .012), 0, out)  # nothing grows inside the ear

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
    """Turns every triangle to face out of the hair, so shared normals agree."""
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    flip = (n * outward(P[F].mean(1))).sum(1) < 0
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


def strand_map(path, uv, F, size=1024, contrast=.16, fine=.13, broad=.25, straight=False, rooted=None):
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
    detail = np.where(m, np.log(light / low), 0)
    detail *= contrast / max(detail[m].std(), .02)
    detail = np.clip(detail, -3 * contrast, 2.2 * contrast)
    detail += np.where(m, np.clip(np.log(low / np.exp(np.log(low[m]).mean())) * broad, -.3, .2), 0)
    way = (np.zeros((h, w), np.float32), np.ones((h, w), np.float32)) if straight else flow(light, alpha, m, w / 128)
    lines = streaks(way, 28)
    out = np.exp(detail + fine * np.clip(lines, -2.5, 2))
    out *= .8 / out[m].mean()
    # colour bleeds past the edges so mipmaps do not pick up a dark rim
    fill = gaussian_filter(out * m, 6) / np.maximum(gaussian_filter(m.astype(np.float32), 6), 1e-3)
    out = np.where(m, out, np.where(fill > .05, fill, .8))
    # strands end one by one instead of along a straight cut
    edge = np.clip(alpha * (1 + .35 * np.clip(lines, -2, 2) * (1 - alpha) * 4), 0, 1)
    if rooted is not None:  # single hairs at the hairline instead of a border
        near = _bake(uv % 1.00001 * [w, h], F, rooted, w, h)
        near = np.where(near < 0, 1, near)
        edge *= smoothstep(.25, .75, near * 1.25 + .16 * np.clip(lines, -2, 2) * (near < .98))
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


def webp(light, alpha, quality=68):
    x = np.repeat(np.clip(light, 0, 1)[..., None], 3, 2)
    x = np.dstack([x, np.clip(alpha, 0, 1)])
    b = io.BytesIO()
    Image.fromarray(np.round(x * 255).astype(np.uint8)).save(b, 'webp', quality=quality, alpha_quality=min(80, quality + 10), method=6)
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


def chain_weights(P, chains, across, down, links, head_bone):
    """Smooth weights over chain bones; joint j turns what lies between joints j and j + 1."""
    n = len(P)
    first, count = {}, 0
    for i, c in enumerate(chains):
        if c is not None:
            first[i], count = count, count + len(c[0])
    total = np.zeros((n, count + 1), np.float32)  # last column: rigid with the head
    if down.ndim == 1:
        down = down[:, None]
    for i, c in enumerate(chains):
        if c is None:
            continue
        near = np.clip(1 - np.abs(across - i), 0, 1)
        near[np.isnan(near)] = 0
        # a missing neighbour leaves its share to this chain
        if len(chains) > 1:
            for side in (-1, 1):
                if not (0 <= i + side < len(chains)) or chains[i + side] is None:
                    share = np.clip(1 - np.abs(across - (i + side)), 0, 1)
                    near = near + share
        bones = len(c[0]) - 1
        b = np.clip(down[:, i], -.5, bones - .5) - .5
        k = np.floor(b).astype(int)
        f = smoothstep(0, 1, b - k)
        for j, w in ((k, 1 - f), (k + 1, f)):
            j = np.minimum(j, bones - 1)
            col = np.where(j < 0, count, first[i] + np.maximum(j, 0))
            np.add.at(total, (np.arange(n), col), near * w)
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
        if len(chains) > 1 and i + 1 in slot:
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
    ('short-side-part', (read_vrm, 'short02'), {}),
    ('short-swept', (read_vrm, 'short01'), {}),
    ('short-fringe', (read_vrm, 'short03'), {}),
    ('cropped', (read_vrm, 'short04'), {}),
    ('layered', (read_vrm, 'culturalibre_hair_05'), {}),
    ('curls', (read_vrm, 'cortu_strawberry_cloud_hair'), dict(chains=hang(1.56, n=10))),
    ('bob', (read_vrm, 'bob02'), dict(chains=hang(1.57, n=10))),
    ('bob-swept', (read_vrm, 'bob01'), dict(chains=hang(1.56, n=10))),
    ('blunt-bob', (read_vrm, 'toigo_blunt_bob'), dict(straight=True, iron=(60, 1.6), reshape=drape(1.57, .72), chains=hang(1.57, n=11))),
    ('blunt-bob-bangs', (read_vrm, 'toigo_blunt_bob_with_bangs'), dict(straight=True, iron=(60, 1.6), reshape=drape(1.57, .72), chains=hang(1.57, n=11))),
    ('curled-bob', (read_vrm, 'toigo_curled_under_bob'), dict(straight=True, crown=.03, iron=(40, 1.8), reshape=drape(1.56, 1), chains=hang(1.56, n=11))),
    ('curled-bob-bangs', (read_vrm, 'toigo_curled_under_bob_with_bangs'), dict(straight=True, crown=.03, iron=(40, 1.8), reshape=drape(1.56, 1), chains=hang(1.56, n=11))),
    ('inverted-bob', (read_vrm, 'toigo_inverted_bob'), dict(straight=True, iron=(60, 1.6), reshape=drape(1.56, 1), chains=hang(1.56, n=11))),
    ('inverted-bob-bangs', (read_vrm, 'toigo_inverted_bob_with_bangs'), dict(straight=True, iron=(60, 1.6), reshape=drape(1.56, 1), chains=hang(1.56, n=11))),
    ('straight-bangs', (read_vrm, 'cortu_straight_bangs'), dict(straight=True, iron=(60, 1.6), reshape=drape(1.56, 1), chains=hang(1.57, n=11))),
    ('long-straight', (read_vrm, 'long01'), dict(straight=True, slivers=.005, reshape=stretch(1.55, .58), chains=hang(1.55, n=11))),
    ('long', (read_vrm, 'long01'), dict(straight=True, slivers=.005, chains=hang(1.55, n=11))),
    ('ponytail', (read_vrm, 'ponytail01'), dict(chains=tail((0, 1.638, -.085), 6))),
    ('short-ponytail', (read_vrm, 'ponytail01'), dict(reshape=stretch(1.62, .5), chains=tail((0, 1.638, -.085), 4, low=.09))),
    ('braid', (read_vrm, 'braid01'), dict(chains=tail((0, 1.51, -.07), 7))),
    ('bun', (read_forge, 'rehmanpolanski_hair_bun_brown'), {}),
    ('long-waves', (read_forge, 'sonntag78_junglebook_hair'), dict(chains=hang(1.56, n=11))),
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
        im = Image.new('F', (self.w, self.h))
        draw = ImageDraw.Draw(im)
        for f in self.F:
            draw.polygon([tuple(p) for p in self.xy[f]], fill=float(values[f].mean()))
        return gaussian_filter(np.asarray(im), 4)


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
            if rng.random() > amount[j] * (1 - .5 * up if coil else 1):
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
    m = smoothstep(-.001, .006, upper - y) * smoothstep(-.002, .011, y - lower) * smoothstep(.0012, .0035, lips)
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


BEARDS = [
    # id, which part (function of x, y), layers (mm), picture width, drawing options
    ('stubble', lambda x, y: 1, [.1], 1536,
     dict(count=30000, length=.0013, tint=.2, solid=.62, soft=True)),
    ('short-beard', lambda x, y: 1, [.1, 1.2, 2.4], 896, dict(count=13000, length=.006, tint=.72, spread=.16)),
    ('full-beard', lambda x, y: 1, [.1, 2.5, 5, 8], 896, dict(count=13000, length=.014, tint=.8, spread=.16)),
    ('goatee', lambda x, y: smoothstep(.030, .020, x) * smoothstep(1.534, 1.528, y), [.1, 2, 4, 6], 512,
     dict(count=3500, length=.011, tint=.7, spread=.16)),
    ('circle-beard', lambda x, y: smoothstep(.042, .034, x), [.1, 1.4, 2.8], 768,
     dict(count=6500, length=.007, tint=.68, spread=.16)),
    ('moustache', lambda x, y: smoothstep(1.5335, 1.537, y) * smoothstep(.040, .032, x + .35 * np.maximum(y - 1.545, 0)),
     [.1, 1.4, 2.8], 512, dict(count=2600, length=.008, tint=.72, spread=.16)),
]


def beard(head, part, layers, width, options):
    """Position, uv, triangles, links to the skin and picture of a beard drawn on the skin."""
    V, gnm = head.V, head.host.gnm
    amount = beard_area(V, gnm) * part(np.abs(V[:, 0]), V[:, 1])
    amount[amount < .02] = 0
    patch, layers = Patch(head, amount, width), [h / 1000 for h in layers]
    light, alpha = fur(patch, down_the_face(patch.P), layers, **options)
    P, uv, F = layered(patch, [h * (.25 + .75 * smoothstep(.05, .8, patch.amount))[:, None] * patch.N for h in layers])
    return P, uv, F, skin_links(head.host, patch.vertex, len(layers)), webp(light, alpha, 45)


def build_beard(head, id, part, layers, width, options):
    options = dict(options)
    soft = options.pop('soft', False)
    P, uv, F, links, picture = beard(head, part, layers, width, options)
    meta = {'id': id, 'kind': 'moustache' if id == 'moustache' else 'beard', 'followFace': True,
            'groups': [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .5, 'gloss': .25, 'soft': soft}]}
    save(meta, P, uv, F, links, picture)


# id, source, the drawn beard it grows out of
LONG_BEARDS = [
    ('long-beard', 'rehmanpolanski_beard_viking', (lambda x, y: 1, [.1, 2.5, 5], 640, dict(count=9000, length=.012, tint=.8, spread=.16))),
    ('long-moustache', 'rehmanpolanski_moustache_viking', BEARDS[-1][1:])
]


def build_long_beard(head, id, source, base):
    """MakeHuman's long locks, which start on the skin and move with it, over a drawn beard."""
    P, uv, F, picture = read_vrm(source)
    P = head.warp(P)
    if len(F) < 3000:
        P, uv, F = refine(P, uv, F)
    P = head.lift(P, F, gap=.001, soft=.002)
    links = attach(head.host, P, F, exclude=('eye', 'shoulder', 'spine'), loose=(.006, .04))
    links['tone'] = np.round(np.c_[shade(P, F), np.clip((1.56 - P[:, 1]) / .12, 0, 1)] * 255).astype(np.uint8)
    P0, uv0, F0, links0, picture0 = beard(head, *base)
    links0['tone'] = np.full((len(P0), 2), (235, 130), np.uint8)
    groups = [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .4, 'gloss': .5},
              {'start': int(F.size), 'count': int(F0.size), 'image': 1, 'cut': .5, 'gloss': .25}]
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


def ball(depth):
    """A round afro: full all over, falling to nothing at the hairline, with a slightly uneven outline."""
    def height(P, N, edge):
        bumps = sum(np.sin(P @ d * f + i) for i, (d, f) in enumerate(zip(np.random.default_rng(2).normal(size=(7, 3)), (60, 75, 90, 105, 120, 140, 160))))
        return N * (depth * np.clip(edge / .042, 0, 1) ** .5 * (1 + .012 * bumps))[:, None]
    return height


def flat_top(top, side):
    """High on top with a level crown, close at the sides."""
    def height(P, N, edge):
        up = smoothstep(1.628, 1.69, P[:, 1]) * smoothstep(-.002, .012, edge)
        lean = N * [.12, 0, .12] * np.clip(top - P[:, 1], 0, .1)[:, None]
        rise = np.c_[lean[:, 0], np.maximum(top - P[:, 1], 0) + 2 * (N[:, 1] - 1) * .004, lean[:, 2]]
        return N * (side * smoothstep(-.002, .015, edge) * (1 - up))[:, None] + rise * up[:, None]
    return height


COILS = dict(tint=.97, spread=.16)
SCALPS = [
    # id, height, layers (shares of the height), picture width, drawing options
    ('buzz', even(.0008), [.1, 1], 1280, dict(count=26000, length=.0022, tint=.5, wave=.35, solid=.7, soft=True)),
    ('coily-short', even(.0125), [.02, .3, .55, .78, 1], 704, dict(count=8500, coil=.0016, deep=.3, **COILS)),
    ('afro', ball(.058), [.74, .82, .88, .94, 1], 704, dict(count=9500, coil=.0017, deep=.5, **COILS)),
    ('afro-big', ball(.095), [.78, .84, .9, .95, 1], 704, dict(count=10500, coil=.0015, deep=.5, **COILS)),
    ('high-top', flat_top(1.738, .004), [.7, .8, .87, .94, 1], 704, dict(count=9500, coil=.0015, deep=.45, **COILS)),
]


def build_scalp(head, id, height, layers, width, options):
    edge, options = hairline(head), dict(options)
    patch = Patch(head, smoothstep(-.002, .006 if options.get('coil') else .009, edge), width)
    soft = options.pop('soft', False)
    light, alpha = fur(patch, from_the_crown(patch.P), layers, length=options.pop('length', .009), **options)
    full = height(patch.P, patch.N, edge[patch.vertex])
    P, uv, F = layered(patch, [share * full for share in layers])
    meta = {'id': id, 'kind': 'hair', 'groups': [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .5, 'gloss': .1 if soft else .45, 'soft': soft}]}
    links = skin_links(head.host, patch.vertex, len(layers))
    if not soft:  # dark at the hairline and low down, light where the sky reaches it
        sky = .75 + .25 * np.clip(patch.N[:, 1] + .6, 0, 1)
        links['tone'] = np.tile(np.round(np.c_[sky, np.full(len(sky), .8)] * 255).astype(np.uint8), (len(layers), 1))
    save(meta, P, uv, F, links, webp(light, alpha, 45))


def save(meta, P, uv, F, links, *pictures):
    size = save_bound(OUT / 'hair' / f"{meta['id']}.pak", meta, P, uv, F, links, None, pictures)
    print(f"{meta['id']:20} {len(P):5} vertices {len(F):5} triangles {len(meta.get('chains', [])):2} chains {size / 1e3:4.0f} kB")


# ---------------------------------------------------------------- brows and lashes

BROWS = ['natural', 'arched', 'angled', 'straight', 'flat', 'pencil', 'thin', 'soft', 'bushy', 'feathered', 'fine', 'thick']  # eyebrow001 and on


def build_brows(head, id, number):
    global REST
    rest, REST = REST, ON_GNM  # brows are placed on GNM's face directly, crease by crease
    P, uv, F, picture = read_vrm(f'eyebrow{number:03}')
    REST = rest
    for _ in range(2):
        P, uv, F = refine(P, uv, F)
    Q, f, _, _ = head.skin.query(P + (0, .009, 0), k=24)  # up from the lid's crease onto the brow bone
    N = vertex_normals(head.V, head.host.F)
    tri = head.host.F[f]
    P = Q + N[tri].mean(1) * .0008
    links = attach(head.host, P, F, exclude=('eye',), smooth=0)
    a = np.asarray(Image.open(picture).convert('RGBA').resize((512, 512), Image.LANCZOS)).astype(np.float32) / 255
    light = np.clip(.74 + .6 * (a[..., 3] - gaussian_filter(a[..., 3], 2.5)), .55, 1)
    m = covered(uv, F, 512, 512)
    meta = {'id': id, 'kind': 'brows', 'followFace': True,
            'groups': [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .5, 'gloss': .2, 'soft': True}]}
    save(meta, P, uv, F, links, webp(light, np.clip(a[..., 3] * 1.5, 0, 1) * m))


LASHES = [
    # id, upper and lower length (mm), lashes on the upper and lower lid, thickness (pixels), curl
    ('lashes-short', (6, 3), (80, 40), 4, .5),
    ('lashes-natural', (8, 4), (100, 50), 5, .75),
    ('lashes-full', (9.5, 4.8), (125, 60), 6, .95),
    ('lashes-dramatic', (12, 6), (110, 55), 8, 1.15),
]


def lid_edges(head):
    """For each eye the skin vertices along the front edge of the lids, inner to outer corner: upper, lower."""
    V, gnm = head.V, head.host.gnm
    e = np.r_[gnm.F[:, :2], gnm.F[:, 1:], gnm.F[:, ::2]]
    e = np.r_[e, e[:, ::-1]]
    seen = gnm.group('eye_sockets') & ~gnm.group('skin_exterior')
    ring = seen
    for _ in range(3):  # from the socket out over the rim
        step = np.zeros(len(V), bool)
        step[e[ring[e[:, 0]], 1]] = True
        ring = step & ~seen
        seen = seen | ring
    out = []
    for side in (1, -1):
        rim = np.where(ring & (V[:, 0] * side > 0))[0]
        x = V[rim, 0] * side
        a, b = V[rim[x.argmin()]], V[rim[x.argmax()]]
        t = (x - x.min()) / np.ptp(x)
        above = V[rim, 1] > a[1] + (b[1] - a[1]) * t
        out.append([rim[k][np.argsort(t[k])] for k in (above, ~above)])
    return out


def lash_picture(counts, thick, seed=3):
    """Tapered lashes side by side; the upper lid's in the upper half. Roots at the top edge."""
    w, h, k = 1024, 128, 2
    rng, halves = np.random.default_rng(seed), []
    for count in counts:
        im = Image.new('L', (w * k, h * k))
        draw = ImageDraw.Draw(im)
        for x in (np.arange(count) + rng.uniform(-.4, .4, count)) / count:
            clump, long = rng.normal(0, .006), rng.uniform(.62, .97)
            lean = .03 * (x - .35)
            s = np.linspace(0, 1, 9)
            at = np.c_[(x + clump * s + lean * s ** 2) * w, s * long * h] * k
            for i in range(8):
                draw.line([tuple(at[i]), tuple(at[i + 1])], fill=255, width=max(1, round(thick * k * (1 - s[i]) ** .7)))
        a = np.asarray(im.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255
        # where the roots crowd together they read as a line along the lid
        line = np.exp(-np.linspace(0, 1, h) / .06)[:, None] * (.75 if count == counts[0] else .3)
        halves.append(1 - (1 - a) * (1 - line))
    alpha = np.concatenate(halves)
    return np.full_like(alpha, .8), alpha


def build_lashes(head, id, lengths, counts, thick, curl):
    V, host, gnm = head.V, head.host, head.host.gnm
    columns, rows = 25, 6
    P, uv, F, blink, bi, bw = [], [], [], [], [], []
    for eye, lids in enumerate(lid_edges(head)):
        ball = V[gnm.group('left_eye' if V[lids[0], 0].mean() > 0 else 'right_eye')].mean(0)
        for lower, rim in enumerate(lids):
            at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(V[rim], axis=0), axis=1))]
            t = np.linspace(.12 if not lower else .3, .985, columns)
            i = np.clip(np.searchsorted(at, t * at[-1]) - 1, 0, len(rim) - 2)
            f = (t * at[-1] - at[i]) / (at[i + 1] - at[i])
            root = V[rim[i]] * (1 - f)[:, None] + V[rim[i + 1]] * f[:, None]
            along = np.gradient(root, axis=0)
            along /= np.linalg.norm(along, axis=1, keepdims=True)
            out = (root - ball) * [1.25, .15 if lower else .3, 1]
            out /= np.linalg.norm(out, axis=1, keepdims=True)
            size = lengths[lower] / 1000 * np.interp(t, [.1, .3, .7, .9, 1], [.45, .75, 1, .95, .7])
            sign = -1 if lower else 1
            s = np.linspace(0, 1, rows)
            angle = sign * np.radians(-12 if not lower else 14) + sign * curl * s * (1.15 if not lower else .55)
            step = np.c_[np.cos(angle), np.sin(angle)][1:] / (rows - 1)
            line = np.r_[[[0, 0]], np.cumsum(step, axis=0)]  # forward and up, for a lash of length 1
            def lash(line):
                return (line[:, 0, None, None] * out + line[:, 1, None, None] * np.array([0, 1, 0])) * size[:, None]
            open_ = lash(line)
            c, q = np.cos(-1.15), np.sin(-1.15)  # closed lids point their lashes down
            shut = lash(np.c_[line[:, 0] * c - line[:, 1] * q, line[:, 0] * q + line[:, 1] * c])
            base = len(P) * columns * rows
            P.append((root + out * .0002 + open_).reshape(-1, 3))
            blink.append(((shut - open_) * (0 if lower else 1)).reshape(-1, 3))
            uv.append(np.stack(np.meshgrid(np.linspace(.002, .998, columns), (.004 + s * .99 + lower) / 2), 2).reshape(-1, 2))
            a, b = np.zeros((columns, 8), np.int64), np.zeros((columns, 8))
            a[:, :2], b[:, :2] = np.c_[rim[i], rim[i + 1]], np.c_[1 - f, f]
            a[:, 2:] = a[:, :1]
            bi.append(np.tile(a, (rows, 1)))
            bw.append(np.tile(b, (rows, 1)))
            q0 = (np.arange(rows - 1)[:, None] * columns + np.arange(columns - 1)).ravel() + base
            F.append(np.r_[np.c_[q0, q0 + 1, q0 + columns], np.c_[q0 + 1, q0 + columns + 1, q0 + columns]])
    P, uv, F, blink, bi, bw = (np.concatenate(x) for x in (P, uv, F, blink, bi, bw))
    n = len(bi)
    tie = csr_matrix((bw.ravel(), (np.repeat(np.arange(n), 8), bi.ravel())), (n, len(V)))
    si, sw = top(tie @ host.W, 4)
    w = np.round(bw * 65535).astype(np.int64)
    w[:, 0] += 65535 - w.sum(1)
    links = {'bindIndex': bi.astype(np.uint16), 'bindWeight': w.astype(np.uint16), 'skinIndex': si.astype(np.uint8), 'skinWeight': sw,
             'blink': blink.astype(np.float32)}
    meta = {'id': id, 'kind': 'lashes', 'followFace': True,
            'groups': [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .5, 'gloss': 0, 'soft': True}]}
    save(meta, P, uv, F, links, webp(*lash_picture(counts, thick)))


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
    F = orient(P, F)
    P = head.lift(P, F)
    if 'iron' in options:
        P = iron(P, F, options['iron'][0] // 2, options['iron'][1])
    links = head.bind(P, F)
    meta = {'id': id, 'kind': 'hair', 'groups': [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .4}]}
    if 'chains' in options:
        chains, across, down = options['chains'](head, P, F)
        links = chain_weights(P, chains, across, down, links, 5)
        meta['chains'] = chains_meta(head, chains)
    light = shade(P, F)
    s = head.height(P)[0]
    far = np.clip(np.maximum(s / .05, (1.6 - P[:, 1]) / .25), 0, 1)
    links['tone'] = np.round(np.c_[light, far] * 255).astype(np.uint8)
    save(meta, P, uv, F, links, strand_map(picture, uv, F, straight=options.get('straight', False),
                                       rooted=head.rooted(P, F, uv, picture)))


if __name__ == '__main__':
    head, only = Head(), sys.argv[1:]
    brows = [(f'brows-{name}', i + 1) for i, name in enumerate(BROWS)]
    for build, styles in ((build_hair, STYLES), (build_beard, BEARDS), (build_long_beard, LONG_BEARDS), (build_scalp, SCALPS), (build_brows, brows), (build_lashes, LASHES)):
        for style in styles:
            if not only or style[0] in only:
                build(head, *style)
    dump_json(OUT / 'hair' / '_makehuman.json', ITEMS)
