"""Braids, twists and locs as ordinary meshes: where they root, how they fall, their shape.

The scalp is parted into sections with one rope each. The ropes fall over the average body
in a small simulation, so that they lie on each other and on the shoulders without passing
through; what the browser loads is the result. Everything is in metres on GNM's average body.
"""
import numpy as np
from numba import njit, prange
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree

from common import CACHE, Surface, smoothstep

SKULL = np.array([0, 1.612, .033])  # middle of the skull
LOW, STEP, SHAPE = np.array([-.3, 1.02, -.3]), .007, (86, 112, 80)  # the box round head and shoulders


def surroundings(head):
    """Signed distance to the skin at every point of a grid round head and shoulders."""
    file = CACHE / 'hair_field.npy'
    if file.exists():
        return np.load(file)
    P = (np.stack(np.meshgrid(*(np.arange(n) for n in SHAPE), indexing='ij'), -1).reshape(-1, 3) * STEP + LOW)
    d = np.concatenate([head.height(p)[0] for p in np.array_split(P, 40)])
    ears = cKDTree(head.V[head.ears & head.host.ext]).query(P)[0] - .002
    d = np.minimum(d, ears).reshape(SHAPE).astype(np.float32)
    np.save(file, d)
    return d


@njit(cache=True)
def _look(field, x, y, z):
    """Distance at a point and its gradient."""
    a, b, c = (x - LOW[0]) / STEP, (y - LOW[1]) / STEP, (z - LOW[2]) / STEP
    a, b, c = min(max(a, 0.), field.shape[0] - 1.01), min(max(b, 0.), field.shape[1] - 1.01), min(max(c, 0.), field.shape[2] - 1.01)
    i, j, k = int(a), int(b), int(c)
    u, v, w = a - i, b - j, c - k
    q = field[i:i + 2, j:j + 2, k:k + 2]
    x0 = q[0, 0, 0] * (1 - v) * (1 - w) + q[0, 1, 0] * v * (1 - w) + q[0, 0, 1] * (1 - v) * w + q[0, 1, 1] * v * w
    x1 = q[1, 0, 0] * (1 - v) * (1 - w) + q[1, 1, 0] * v * (1 - w) + q[1, 0, 1] * (1 - v) * w + q[1, 1, 1] * v * w
    y0 = q[0, 0, 0] * (1 - u) * (1 - w) + q[1, 0, 0] * u * (1 - w) + q[0, 0, 1] * (1 - u) * w + q[1, 0, 1] * u * w
    y1 = q[0, 1, 0] * (1 - u) * (1 - w) + q[1, 1, 0] * u * (1 - w) + q[0, 1, 1] * (1 - u) * w + q[1, 1, 1] * u * w
    z0 = q[0, 0, 0] * (1 - u) * (1 - v) + q[1, 0, 0] * u * (1 - v) + q[0, 1, 0] * (1 - u) * v + q[1, 1, 0] * u * v
    z1 = q[0, 0, 1] * (1 - u) * (1 - v) + q[1, 0, 1] * u * (1 - v) + q[0, 1, 1] * (1 - u) * v + q[1, 1, 1] * u * v
    return x0 * (1 - u) + x1 * u, (x1 - x0) / STEP, (y1 - y0) / STEP, (z1 - z0) / STEP


@njit(cache=True)
def _fall(X, count, fixed, step, radius, field, firm, rounds, face):
    """Lets ropes of points X (ropes x points x 3) fall and come to rest. count: points per rope."""
    n, m = X.shape[0], X.shape[1]
    old, cell = X.copy(), 2.2 * radius
    size = 1 << 15
    first, after = np.full(size, -1, np.int64), np.full(n * m, -1, np.int64)
    key = lambda i, j, k: ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) & (size - 1)
    for turn in range(rounds):
        for i in range(n):
            for j in range(fixed, count[i]):
                for k in range(3):
                    v = X[i, j, k] - old[i, j, k]
                    old[i, j, k] = X[i, j, k]
                    X[i, j, k] += v * .86 - (.0014 if k == 1 else 0.)
                # long hair goes down in front of the shoulder or behind it
                y, z = X[i, j, 1], X[i, j, 2]
                if 1.36 < y < 1.5:
                    X[i, j, 2] += .0006 if z > .03 else -.0006
                    X[i, j, 0] -= .02 * (X[i, j, 0] - min(max(X[i, j, 0], -.09), .09))
        first[:] = -1
        for i in range(n):
            for j in range(count[i]):
                q = key(int(np.floor(X[i, j, 0] / cell)), int(np.floor(X[i, j, 1] / cell)), int(np.floor(X[i, j, 2] / cell)))
                after[i * m + j] = first[q]
                first[q] = i * m + j
        for again in range(6):
            for i in range(n):
                for j in range(1, count[i]):
                    a, b, c = X[i, j, 0], X[i, j, 1], X[i, j, 2]
                    if j >= fixed:
                        d, gx, gy, gz = _look(field, a, b, c)
                        rest = radius * min(1., .5 + j * .12) + (.004 if b < 1.5 else 0.)
                        if d < rest:
                            l = max(np.sqrt(gx * gx + gy * gy + gz * gz), .3)
                            by = min(rest - d, .01) / l
                            X[i, j, 0] += gx * by
                            X[i, j, 1] += gy * by
                            X[i, j, 2] += gz * by
                            for k in range(3):  # hair drags on what it lies on
                                old[i, j, k] += (X[i, j, k] - old[i, j, k]) * .3
                        # nothing falls into the face
                        ex, ey, ez = X[i, j, 0] / face[3], (X[i, j, 1] - face[1]) / face[4], (X[i, j, 2] - face[2]) / face[5]
                        e = np.sqrt(ex * ex + ey * ey + ez * ez)
                        if e < 1:
                            X[i, j, 0] += (1 - e) * face[3] * (.5 if X[i, j, 0] >= 0 else -.5)
                    if again % 2:
                        continue
                    ci, cj, ck = int(np.floor(a / cell)), int(np.floor(b / cell)), int(np.floor(c / cell))
                    for x in range(-1, 2):
                        for y in range(-1, 2):
                            for z in range(-1, 2):
                                o = first[key(ci + x, cj + y, ck + z)]
                                while o >= 0:
                                    p, q = o // m, o % m
                                    if p > i:
                                        dx, dy, dz = X[i, j, 0] - X[p, q, 0], X[i, j, 1] - X[p, q, 1], X[i, j, 2] - X[p, q, 2]
                                        d2 = dx * dx + dy * dy + dz * dz
                                        if 1e-12 < d2 < 4 * radius * radius:
                                            d = np.sqrt(d2)
                                            s = (2 * radius - d) / d * .4
                                            wa, wb = (0. if j < fixed else 1.), (0. if q < fixed else 1.)
                                            t = wa + wb
                                            if t > 0:
                                                X[i, j, 0] += dx * s * wa / t
                                                X[i, j, 1] += dy * s * wa / t
                                                X[i, j, 2] += dz * s * wa / t
                                                X[p, q, 0] -= dx * s * wb / t
                                                X[p, q, 1] -= dy * s * wb / t
                                                X[p, q, 2] -= dz * s * wb / t
                                    o = after[o]
            for i in range(n):
                for j in range(fixed, count[i]):
                    # ropes bend in a curve, firmest at the root
                    open_ = 2 * step * (firm + (.995 - firm) * max(0., 1 - j / 7.))
                    for back, aim, least in ((2, open_, True), (1, step, False)):
                        if j - back < 0:
                            continue
                        dx, dy, dz = X[i, j, 0] - X[i, j - back, 0], X[i, j, 1] - X[i, j - back, 1], X[i, j, 2] - X[i, j - back, 2]
                        d = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9
                        if least and d >= aim:
                            continue
                        s = (d - aim) / d
                        up = 0. if j - back < fixed else .35
                        for k, v in ((0, dx), (1, dy), (2, dz)):
                            X[i, j, k] -= v * s * (1 - up)
                            X[i, j - back, k] += v * s * up
    return X


def fall(field, roots, starts, lengths, radius, firm=.93, spacing=.008, rounds=420, face=(0, 1.575, .115, .080, .125, .085)):
    """Paths of ropes that leave `roots` in the directions `starts`: a list of n x 3 arrays."""
    count = np.maximum(np.round(np.asarray(lengths) / spacing).astype(np.int64) + 1, 5)
    s = np.arange(count.max())[None, :, None] * spacing
    # combed out along the head first, then let go
    X = roots[:, None] - starts[:, None] * .004 + starts[:, None] * s
    X = _fall(X.astype(np.float64), count, 2, spacing, radius, field, firm, rounds, np.array(face, float))
    return [X[i, :c] for i, c in enumerate(count)]


def comb(field, roots, way, lengths, lift, spacing=.004):
    """Paths of short locks that follow the head. way(P): where hair at P is combed to;
    lift(share of the way): how high above the skin, per lock."""
    count = np.maximum(np.round(np.asarray(lengths) / spacing).astype(int) + 1, 6)
    look = lambda P: np.array([_look(field, *p) for p in P])
    P, out = roots.copy(), [roots.copy()]
    for j in range(1, count.max()):
        N = look(P)[:, 1:]
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
        d = way(P)
        d = d - .95 * (d * N).sum(1, keepdims=True) * N
        P = P + d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6) * spacing
        now = look(P)
        N = now[:, 1:] / np.maximum(np.linalg.norm(now[:, 1:], axis=1, keepdims=True), 1e-6)
        aim = lift(np.minimum(j / (count - 1), 1))
        P = P + N * np.clip(aim - now[:, 0], -.0025, .0035)[:, None]
        out.append(P)
    return [np.array(out)[:c, i] for i, c in enumerate(count)]


def smooth_line(line, sigma=1.2):
    """A little rounder, with the ends left where they are."""
    out = gaussian_filter1d(line, sigma, axis=0, mode='nearest')
    t = np.minimum(np.arange(len(line)), np.arange(len(line))[::-1])[:, None]
    return line + (out - line) * np.clip(t / 2, 0, 1)


def rings(line, count, bend=2.2):
    """`count` places along a line, closer together where it bends: indices with fractions."""
    d = np.diff(line, axis=0)
    long = np.linalg.norm(d, axis=1)
    t = d / np.maximum(long[:, None], 1e-9)
    turn = np.r_[0, np.arccos(np.clip((t[1:] * t[:-1]).sum(1), -1, 1)), 0]
    turn = gaussian_filter1d(turn, 1.5, mode='nearest')
    weight = long / long.mean() + bend * (turn[1:] + turn[:-1]) / max(turn.mean() * 2, .02) * .5
    at = np.r_[0, np.cumsum(weight)]
    return np.interp(np.linspace(0, at[-1], count), at, np.arange(len(line)))


def sample(line, at):
    i = np.clip(np.floor(at).astype(int), 0, len(line) - 2)
    f = (at - i).reshape((-1,) + (1,) * (line.ndim - 1))
    return line[i] * (1 - f) + line[i + 1] * f


def frames(line, out):
    """Per point of a line its direction, and the direction across that lies flat against `out`."""
    t = np.gradient(line, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    across = np.cross(out, t)
    for i in range(1, len(across)):  # where the rope points straight out, keep the last turn
        if np.linalg.norm(across[i]) < .3:
            across[i] = across[i - 1] - t[i] * (across[i - 1] @ t[i])
    across /= np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-9)
    return t, across


# Across a rope: places on a flat tube (sideways and outwards, in half widths) and in its picture.
PLACES = {6: np.array([[-1, 0], [-.52, .80], [.52, .80], [1, 0], [.52, -.80], [-.52, -.80]]), 4: np.array([[-1, 0], [0, .9], [1, 0], [0, -.9]])}
ACROSS = {6: np.array([0, .24, .76, 1, .76, .24]), 4: np.array([0, .5, 1, .5])}


def tube(line, out, half, flat, count, column, tile, end, tip=1., root=.3, sides=6, columns=4):
    """One rope as a flat tube.

    line: its path; out: the way it faces, per point; half: half the width of the sheet, metres;
    flat: thickness as a share of the width; column: which picture; tile: metres per picture;
    end: metres the last column covers, or None when one picture shows the whole rope;
    tip, root: shares of the width at the ends; sides: 6 or 4 corners round the tube.
    Returns positions (rings x corners x 3), uv, triangles, and per ring its share of the way down.
    """
    places, across_picture = PLACES[sides], ACROSS[sides]
    at = rings(line, count)
    lengths = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    s = np.interp(at, np.arange(len(line)), lengths)
    total = lengths[-1]
    if end:  # the last picture begins at a ring of its own, where the pattern has come full circle
        cut = total - end
        s = np.sort(np.r_[s[np.abs(s - cut) > .4 * end / 2], cut])
        at = np.interp(s, lengths, np.arange(len(line)))
    P, O = sample(line, at), sample(out, at)
    _, across = frames(P, O)
    t = np.gradient(P, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    front = np.cross(t, across)
    size = half * np.interp(s, [0, .005, .014], [root, .6 + .5 * root, 1]) * np.interp(s / total, [.4, 1], [1, tip])
    X = P[:, None] + (places[:, 0, None] * across[:, None] + places[:, 1, None] * flat * front[:, None]) * size[:, None, None]
    if end:
        i = int(np.argmin(np.abs(s - cut)))
        body, close = np.arange(i + 1), np.arange(i, len(s))
        pieces = [(body, column, (s[body] - cut) / tile + np.ceil(cut / tile)), (close, columns - 1, (s[close] - cut) / end * .985)]
    else:
        pieces = [(np.arange(len(s)), column, s / total * .985)]
    n, uv, starts = 0, [], []
    for ring, picture, v in pieces:
        u = np.tile((picture + across_picture) / columns, (len(ring), 1))
        uv.append(np.stack([u, np.repeat(v[:, None], sides, 1)], 2))
        starts.append(n + np.arange(len(ring) - 1))
        n += len(ring)
    ring = np.concatenate([p[0] for p in pieces])
    a, q = np.arange(sides), np.concatenate(starts)[:, None] * sides
    A, B = (q + a).ravel(), (q + (a + 1) % sides).ravel()
    F = np.r_[np.c_[A, B, A + sides], np.c_[B, B + sides, A + sides]]
    return X[ring], np.concatenate(uv), F, s[ring] / total


# ---------------------------------------------------------------- parting the scalp

ROW = .145  # radians between two cornrows


def row_width(g):
    """Rows draw together a little towards the nape."""
    return ROW * (1 - .12 * smoothstep(1.9, 3.2, g))


def around(P):
    """How far to the side of the head a point lies, and how far round from the face over the top (radians)."""
    d = P - SKULL
    g = np.arctan2(d[:, 1], d[:, 2])
    g = np.where(g < -1.2, g + 2 * np.pi, g)
    return np.arctan2(d[:, 0], np.hypot(d[:, 1], d[:, 2])), g


def rows(field, inside, each, spacing=.004):
    """Lines over the scalp from the hairline at the face back to the nape. inside(P): metres within the hairline."""
    out = []
    for i in range(each):
        g = np.arange(-.3, 4.3, .01)
        f = (i - (each - 1) / 2) * row_width(g)
        way = np.stack([np.sin(f), np.cos(f) * np.sin(g), np.cos(f) * np.cos(g)], 1)
        low, high = np.full(len(g), .03), np.full(len(g), .16)
        for _ in range(22):
            mid = (low + high) / 2
            under = np.array([_look(field, *p)[0] for p in SKULL + way * mid[:, None]]) < 0
            low, high = np.where(under, mid, low), np.where(under, high, mid)
        P = SKULL + way * low[:, None]
        there = np.where(inside(P) > .003)[0]
        stop = there[np.r_[np.where(np.diff(there) > 1)[0], len(there) - 1]]
        line = P[there[0]:stop[g[stop] > 1.6][0] + 1]
        at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
        s = np.linspace(0, at[-1], int(at[-1] / spacing) + 1)
        out.append(np.stack([np.interp(s, at, line[:, k]) for k in range(3)], 1))
    return out


def bricks(size, middle=0.):
    """Sections in rows across the head, each row shifted by half a section, parted down the middle at the front."""
    def section(P):
        f, g = around(P)
        r = np.linalg.norm(P - SKULL, axis=1)
        row = np.floor((g + .5) * .1 / size)
        x = f * r / size
        shift = np.where(row % 2 == 0, 0, .5)
        shift = np.where((g + .5) * .1 < middle, 0, shift)  # a clean parting from the forehead to the crown
        return np.stack([row, np.floor(x + shift)], 1)
    return section


def spread_out(points, most=1 << 30, closest=0., first=0):
    """Indices of points far from each other, one after the other, until there are `most` or they get `closest`."""
    out, far = [first], np.linalg.norm(points - points[first], axis=1)
    while len(out) < most and far.max() > closest:
        out.append(int(far.argmax()))
        far = np.minimum(far, np.linalg.norm(points - points[out[-1]], axis=1))
    return out


def free(size, points, rounds=30, seed=4):
    """Sections of about one size and any shape."""
    rng = np.random.default_rng(seed)
    centres = points[spread_out(points, closest=size * .72, first=rng.integers(len(points)))]
    for _ in range(rounds):
        own = cKDTree(centres).query(points)[1]
        n = np.maximum(np.bincount(own, minlength=len(centres)), 1)
        centres = np.stack([np.bincount(own, points[:, a], len(centres)) / n for a in range(3)], 1)
    tree = cKDTree(centres + rng.normal(0, size * .06, centres.shape))
    return lambda P: tree.query(P)[1][:, None]
