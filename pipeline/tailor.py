"""Clothes made from scratch on the average GNM body.

cut() carves the part that lies on the skin (yokes, sleeves, socks) out of the body itself;
hang() lets a tube of cloth fall from its lower edge, or from a waistband: it is drawn taut
around the body, falls straight from the widest place above and may widen or fold; loosen() does
the same to cloth that already lies on the body. lip() turns edges in, bind() ties it all to the body.
"""

import numpy as np
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import ConvexHull, cKDTree

from bind import attach, top, weld
from common import OUT, smoothstep, vertex_normals
from garments import clear_body, clip, first_hit, hidden_skin
from pak import read_pak

LIMBS = {'arm': ('_arm', 'elbow', 'hand'), 'leg': ('leg', 'knee', 'foot', 'toe')}


class Body:
    """The average body, its limbs and its outline."""

    def __init__(self, host):
        self.host, self.V, self.N, self.F, self.ext = host, host.gnm.V, host.N, host.F, host.ext
        names = host.gnm.names
        own = {(side, limb): [i for i, n in enumerate(names) if n.startswith(side) and any(w in n for w in words)]
               for limb, words in LIMBS.items() for side in ('left', 'right')}
        share = {k: np.asarray(host.gnm.W[:, i].sum(1)).ravel() for k, i in own.items()}
        self.arm_share = share['left', 'arm'] + share['right', 'arm']
        self.arm = {s: self.ext & (share[s, 'arm'] > .5) for s in ('left', 'right')}
        self.arms = self.arm['left'] | self.arm['right']
        self.leg = {s: self.ext & np.isin(host.joint_of, own[s, 'leg']) for s in ('left', 'right')}
        self.legs = self.leg['left'] | self.leg['right']
        self.head = self.ext & (host.joint_of == names.index('head'))
        self.crotch = self.V[self.leg['left'] & (np.abs(self.V[:, 0]) < .03), 1].max()
        d, i = cKDTree(self.V[self.ext]).query(self.V, k=48, distance_upper_bound=.045)
        near = np.isfinite(d)
        w = np.where(near, np.exp(-(np.where(near, d, 0) / .025) ** 2), 0) + 1e-12
        rows = np.repeat(np.arange(len(self.V)), 48)
        at = np.where(self.ext)[0][np.where(near, i, 0)]
        self.blur = csr_matrix(((w / w.sum(1, keepdims=True)).ravel(), (rows, at.ravel())), (len(self.V),) * 2)
        meta, a = read_pak(OUT / 'body.pak')
        g = next(g for g in meta['groups'] if g['name'] == 'skin')
        self.tri = a['index'][g['start']:g['start'] + g['count']].reshape(-1, 3).astype(np.int64)
        self.vmap, uv = a['vmap'].astype(np.int64), a['uv'].astype(float)
        self.uv = uv / 65535 if uv.max() > 2 else uv

    def joint(self, name):
        return self.host.gnm.joint(name)

    def along(self, side, a, b):
        """Metres from joint a in the direction of joint b."""
        A, B = self.joint(f'{side}_{a}'), self.joint(f'{side}_{b}')
        return (self.V - A) @ (B - A) / np.linalg.norm(B - A)

    def sleeve(self, side):
        """Metres down the arm from the shoulder joint, along both of its bones."""
        upper = self.along(side, 'arm', 'elbow')
        bend = np.linalg.norm(self.joint(f'{side}_elbow') - self.joint(f'{side}_arm'))
        lower = self.along(side, 'elbow', 'hand')
        return np.where(lower > 0, bend + lower, np.minimum(upper, bend))

    def bridged(self, inside, rounds):
        """How far cloth stands off the skin where it spans hollows: navel, spine, between the breasts."""
        S, on = self.V.copy(), inside[:, None]
        for _ in range(rounds):
            S = S + on * (self.blur @ S - S) * .7
        lift = np.maximum(((S - self.V) * self.N).sum(1), 0)
        for _ in range(2):
            lift = self.blur @ lift
        return lift

    def outline(self, y, turn, mask, centre):
        """Radius of a taut loop around the body at heights y and angles `turn`: heights x angles.
        centre: (x, z), or one per height."""
        F = self.F[mask[self.F].all(1)]
        a = np.linspace(0, 2 * np.pi, 240, endpoint=False)
        d = np.c_[np.sin(a), 0 * a, np.cos(a)]
        out = np.zeros((len(y), len(turn)))
        for k, (h, (x, z)) in enumerate(zip(y, np.broadcast_to(centre, (len(y), 2)))):
            t, j = first_hit([x, h, z] + d * .5, -d, np.full(len(d), .5), self.V, F)
            P = (d * (.5 - np.where(j < 0, 0, t))[:, None])[j >= 0][:, [0, 2]]
            if len(P) < 8:
                out[k] = out[k - 1]
                continue
            hull = ConvexHull(P)
            n, off = hull.equations[:, :2], -hull.equations[:, 2]
            ray = np.c_[np.sin(turn), np.cos(turn)] @ n.T
            out[k] = np.where(ray > 1e-6, off / np.maximum(ray, 1e-6), np.inf).min(1)
        return out


def cut(body, field, offset, bridge=8, inside=None, values=()):
    """The skin where field (metres from the edge, per GNM vertex) > 0, moved out by `offset`.
    values: arrays over the GNM vertices to bring along. Returns P, uv, F, the open edges and the values."""
    i, j, s, F, rims = clip(body.tri, field[body.vmap])
    corner = np.where(s > 1 - 1e-9, body.vmap[j], -1 - np.arange(len(s)))[F]  # where field is 0 at a corner, faces shrink to nothing
    F = F[(corner != np.roll(corner, 1, 1)).all(1)]
    lift = body.bridged(field > (-.03 if inside is None else inside), bridge) if bridge else 0
    a, b, t = body.vmap[i], body.vmap[j], s[:, None]
    out = body.V + body.N * np.broadcast_to(offset + lift, len(body.V))[:, None]
    return (out[a] * (1 - t) + out[b] * t, body.uv[i] * (1 - t) + body.uv[j] * t, F, rims,
            [v[a] * (1 - s) + v[b] * s for v in values])


def edges(P, F):
    """Open edges of a mesh whose uv seams are closed ones."""
    at = weld(P)[1]
    e = np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]
    k = np.sort(at[e], 1)
    _, inv, n = np.unique(k, axis=0, return_inverse=True, return_counts=True)
    return e[(n[inv.ravel()] == 1) & (k[:, 0] != k[:, 1])]


def lip(P, uv, F, rims, *values, depth=.014, thick=.003):
    """Turns open edges in, `depth` metres deep and `thick` below the cloth, so that it does not look like paper.
    Returns P, uv, F and the values (which the inside takes from the edge)."""
    first, at = weld(P)
    Q, FQ = P[first], at[F]
    n = vertex_normals(Q, FQ)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    r = at[rims]
    face = {frozenset(f[[a, b]]): f[c] for f in FQ for a, b, c in ((0, 1, 2), (1, 2, 0), (2, 0, 1))}
    third = Q[[face[frozenset(e)] for e in r]]
    along = Q[r[:, 1]] - Q[r[:, 0]]
    long = np.linalg.norm(along, axis=1, keepdims=True)
    side = np.cross(n[r[:, 0]] + n[r[:, 1]], along)
    side *= np.sign((side * (third - Q[r[:, 0]])).sum(1, keepdims=True)) / np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    inward = np.zeros((len(Q), 3))
    for a in (0, 1):
        np.add.at(inward, r[:, a], side * long)
    inward -= n * (inward * n).sum(1, keepdims=True)
    inward /= np.maximum(np.linalg.norm(inward, axis=1, keepdims=True), 1e-9)
    edge, k = np.unique(rims, return_inverse=True)
    k, m = k.reshape(-1, 2), len(edge)
    i = at[edge]
    a, b = len(P) + k, len(P) + m + k
    P = np.r_[P, Q[i] - n[i] * .0004, Q[i] - n[i] * thick + inward[i] * depth]
    e = rims
    new = np.r_[np.c_[e[:, 1], e[:, 0], a[:, 0]], np.c_[e[:, 1], a[:, 0], a[:, 1]],
                np.c_[a[:, 1], a[:, 0], b[:, 0]], np.c_[a[:, 1], b[:, 0], b[:, 1]]]
    return (P, np.r_[uv, uv[edge], uv[edge] + [0, depth]], np.r_[F, new], *(np.r_[v, v[edge], v[edge]] for v in values))


def split(P, uv, F, value, *more):
    """Cuts all faces along value = 0. Returns P, uv, F, whether each face has value < 0, and `more` per vertex."""
    new = []
    for sign in (1, -1):
        f = sign * value
        if (f[F] > 0).any():
            i, j, s, faces, _ = clip(F, np.where(f == 0, 1e-9, f))
            t = s[:, None]
            new.append((P[i] * (1 - t) + P[j] * t, uv[i] * (1 - t) + uv[j] * t, faces, sign < 0,
                        [m[i] * (1 - s) + m[j] * s for m in more]))
    n = np.cumsum([0] + [len(p[0]) for p in new])
    return (np.concatenate([p[0] for p in new]), np.concatenate([p[1] for p in new]),
            np.concatenate([p[2] + k for p, k in zip(new, n)]), np.concatenate([np.full(len(p[2]), p[3]) for p in new]),
            *(np.concatenate(m) for m in zip(*(p[4] for p in new))))


def loosen(body, P, share, mask, centre, ease, taper, flare=0, step=.02):
    """Moves points out to a taut loop around the body plus `ease`, by `share` (0 to 1, per point).
    centre: function of height giving (x, z). What fall() knows of taper and flare holds from the top down."""
    on = np.where(share > 0)[0]
    y = np.arange(P[on, 1].max() + step, P[on, 1].min() - step, -step)
    grid = np.linspace(0, 2 * np.pi, 121)
    R = fall(body.outline(y, grid, mask, centre(y)), y, *(v(y) if callable(v) else v for v in (ease, taper, flare)))
    c = centre(P[on, 1])
    d = P[on][:, [0, 2]] - c
    r = np.linalg.norm(d, axis=1)
    a, b = np.arctan2(d[:, 0], d[:, 1]) % (2 * np.pi) / grid[1], (y[0] - P[on, 1]) / step
    i, j = np.minimum(a.astype(int), 119), np.minimum(b.astype(int), len(y) - 2)
    u, v = a - i, b - j
    goal = (R[j, i] * (1 - u) + R[j, i + 1] * u) * (1 - v) + (R[j + 1, i] * (1 - u) + R[j + 1, i + 1] * u) * v
    k = 1 + share[on] * np.maximum(goal / np.maximum(r, 1e-6) - 1, 0)
    P = P.copy()
    P[on, 0], P[on, 2] = c[:, 0] + d[:, 0] * k, c[:, 1] + d[:, 1] * k
    return P


def loops(P, rims):
    """Open edges joined into closed rings of vertices (one per place, whatever the uv seams)."""
    first, at = weld(P)
    e = at[rims]
    e = np.unique(np.sort(e[e[:, 0] != e[:, 1]], 1), axis=0)
    used, k = np.unique(e, return_inverse=True)
    k = k.reshape(-1, 2)
    part = connected_components(coo_matrix((np.ones(len(k)), k.T), (len(used),) * 2), directed=False)[1]
    out = []
    for c in range(part.max() + 1):
        links = {}
        for p, q in k[part[k[:, 0]] == c]:
            links.setdefault(p, []).append(q)
            links.setdefault(q, []).append(p)
        ring = [next(iter(links))]
        while True:
            step = [n for n in links[ring[-1]] if n not in ring[-2:]]
            if not step or step[0] == ring[0]:
                break
            ring.append(step[0])
        out.append(first[used[ring]])
    return out


def folds(turn, count, seed):
    """Uneven waves around a skirt, from -1 to 1."""
    r = np.random.default_rng(seed)
    warp = turn + .12 * np.sin(turn * 2 + r.uniform(0, 6)) + .07 * np.sin(turn * 3 + r.uniform(0, 6))
    return (.62 * np.cos(warp * count) + .38 * np.cos(warp * (count + 3) + 1.3)) * (1 + .25 * np.sin(turn * 2 + r.uniform(0, 6)))


def pleats(turn, count, seed=0):
    """Sharp knife pleats."""
    x = turn * count / (2 * np.pi) % 1
    return np.where(x < .75, x / .75, (1 - x) / .25) * 2 - 1


def fall(outline, y, ease, taper, flare):
    """Radii of hanging cloth from those of a taut one, top row first. It comes back in by at most
    `taper` metres per metre of height and widens by at least `flare` (both may differ by height)."""
    ease, taper, flare = (np.broadcast_to(np.asarray(v, float), len(y)) for v in (ease, taper, flare))
    out = outline + ease[:, None]
    for k in range(1, len(y)):
        d = y[k - 1] - y[k]
        out[k] = np.maximum(out[k], out[k - 1] - taper[k] * d)
        if flare[k]:
            out[k] = np.maximum(out[k], out[k - 1] + flare[k] * d)
    return out


def hang(body, y, start=None, mask=None, centre=(0, .025), ease=.008, taper=.2, flare=0, wave=None, columns=132,
         join=.05, hem=.008, bands=(), repeat=.05):
    """A tube of cloth with rows at heights y (falling). start: ring of points it hangs from, else y[0]
    is a free upper edge. wave: (function of angle, amplitude per height). bands: [(from, to, thickness)],
    belts and waistbands that stand out. repeat: metres after which a print starts anew. Returns P, uv in metres and F;
    the first ring keeps the order of `start`."""
    mask = body.ext & ~body.arms if mask is None else mask
    y = np.asarray(y, float)
    if start is None:
        turn0 = np.linspace(0, 2 * np.pi, columns, endpoint=False)
    else:
        turn0 = np.unwrap(np.arctan2(start[:, 0] - centre[0], start[:, 2] - centre[1]))
        if turn0[-1] < turn0[0]:
            raise ValueError('the ring must run from front to left')
    even = turn0[0] + np.linspace(0, 2 * np.pi, len(turn0), endpoint=False)
    even += (turn0 - even).mean()
    grid = np.linspace(0, 2 * np.pi, 180, endpoint=False)
    R = body.outline(y, grid, mask, centre)
    if start is not None:
        there = np.linalg.norm(start[:, [0, 2]] - centre, axis=1)
        turns = np.argsort(turn0 % (2 * np.pi))
        R[0] = np.interp(grid, turn0[turns] % (2 * np.pi), there[turns], period=2 * np.pi) - np.broadcast_to(ease, len(y))[0]
    R = fall(R, y, ease, taper, flare)
    for _ in range(3):  # smooth from height to height and around
        R[1:-1] = np.maximum(R[1:-1], (R[:-2] + 2 * R[1:-1] + R[2:]) / 4)
        R = (np.roll(R, 1, 1) + 2 * R + np.roll(R, -1, 1)) / 4
    P = np.zeros((len(y), len(turn0), 3))
    for k, h in enumerate(y):
        s = 1 if start is None else smoothstep(0, .14, y[0] - h)
        turn = turn0 + (even - turn0) * s
        r = np.interp(turn % (2 * np.pi), np.r_[grid, 2 * np.pi], np.r_[R[k], R[k, 0]])
        if wave:
            r = r + wave[1](h) * (wave[0](turn) + 1) * .5
        r = r + sum(thick for a, b, thick in bands if a - 1e-6 < h < b + 1e-6)
        P[k] = np.c_[centre[0] + r * np.sin(turn), np.full(len(turn), h), centre[1] + r * np.cos(turn)]
    if start is not None:
        P += (start - P[0]) * (1 - smoothstep(0, join, y[0] - y))[:, None, None]
    if hem:  # turned in; the edge itself is double, so that each side keeps its own direction
        d = (P[-1] - [centre[0], y[-1], centre[1]]) * [1, 0, 1]
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        P = np.r_[P, (P[-1] - d * .0004)[None], (P[-1] - d * .0015 + [0, hem, 0])[None]]
    rows, n = P.shape[:2]
    size = np.linalg.norm(np.roll(P, -1, 1) - P, axis=2)
    k = len(y) // 2  # prints are neither squeezed at the waist nor stretched at the hem too much
    u = np.r_[0, np.cumsum(size[k])] * max(np.round(size[k].sum() / repeat), 1) * repeat / size[k].sum()
    v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]
    P = np.concatenate([P, P[:, :1]], 1)
    uv = np.stack(np.broadcast_arrays(u[None], v[:, None]), -1)
    a = (np.arange(rows - 1)[:, None] * (n + 1) + np.arange(n)).ravel()
    F = np.r_[np.c_[a, a + n + 1, a + 1], np.c_[a + 1, a + n + 1, a + n + 2]]
    return P.reshape(-1, 3), uv.reshape(-1, 2), F


def smooth(P, F, share, rounds=12):
    """Evens out creases where share (0 to 1, per point) says so."""
    first, at = weld(P)
    Q, FQ, share = P[first], at[F], share[first][:, None]
    e = np.r_[FQ[:, [0, 1]], FQ[:, [1, 2]], FQ[:, [2, 0]]]
    e = e[e[:, 0] != e[:, 1]]
    A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(Q),) * 2).tocsr()
    A = A.multiply(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]).tocsr()
    for _ in range(rounds):
        for step in (.6, -.61):  # out and back, which keeps the size
            Q = Q + share * step * (A @ Q - Q)
    return Q[at]


def ring_of(body, P, rims, centre=(0, .025)):
    """The open edge around `centre`, starting at the front and running to the left side."""
    best = None
    for ring in loops(P, rims):
        Q = P[ring]
        if best is None or np.linalg.norm(Q[:, [0, 2]].mean(0) - centre) < np.linalg.norm(P[best][:, [0, 2]].mean(0) - centre):
            best = ring
    a = np.arctan2(P[best, 0] - centre[0], P[best, 2] - centre[1])
    if (np.diff(np.unwrap(a)) < 0).mean() > .5:
        best, a = best[::-1], a[::-1]
    k = np.abs(a).argmin()
    return np.roll(best, -k)


def join(parts):
    """[(P, uv, F, value per vertex, ...), ...] as one mesh."""
    n = np.cumsum([0] + [len(p[0]) for p in parts])
    return (np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts]),
            np.concatenate([p[2] + k for p, k in zip(parts, n)]), *(np.concatenate(m) for m in zip(*(p[3:] for p in parts))))


def mix(links, other, share, k=16):
    """Blends the body vertices two sets of links follow; share: how much of the second."""
    rows = np.arange(len(share) + 1)

    def matrix(l):
        n = l['bindIndex'].shape[1]
        return csr_matrix((l['bindWeight'].ravel() / 65535, l['bindIndex'].ravel().astype(int), rows * n), (len(share), 40000))
    M = matrix(links).multiply((1 - share)[:, None]) + matrix(other).multiply(share[:, None])
    i, w = top(M.tocsr(), k)
    return {**links, 'bindIndex': i.astype(np.uint16), 'bindWeight': w}


def zones(body, P, sleeve=None, skirt=False, legs=None):
    """Which cloth lies on which skin. sleeve: 1 left, -1 right, 0 neither, per vertex; legs: the same for trouser
    legs; skirt: hangs below the hips, so that the insides of the legs do not count."""
    b, out, rest = body, [], np.ones(len(P), bool)
    for side, sign, other in (('left', 1, 'right'), ('right', -1, 'left')):
        if sleeve is not None:
            out.append((sleeve == sign, b.arm[side] | b.ext & (np.abs(b.V[:, 0]) > .1) & (b.V[:, 1] > 1.2)))
            rest &= sleeve != sign
        if legs is not None:
            out.append((legs == sign, b.ext & ~b.arms & ~b.leg[other]))
            rest &= legs != sign
    trunk = b.ext & (~b.arms | (b.V[:, 1] > 1.3)) & ~(b.host.gnm.group('ears') > .1)
    if skirt:
        trunk &= ~((b.V[:, 1] < b.crotch + .04) & (b.N[:, 0] * np.sign(b.V[:, 0]) < .1))
    return [z for z in (*out, (rest, trunk)) if z[0].any()]


def bind(body, P, F, sleeve=None, skirt=False, legs=None, spacing=.032, k=12, smooth=8):
    """Ties cloth to the skin as a smooth whole: it takes on the size of what lies below it, not its every dent."""
    how = dict(loose=(-1, 0), zones=zones(body, P, sleeve, skirt, legs), spacing=spacing, k=k, fade=True)
    links = attach(body.host, P, F, smooth=smooth, skin_smooth=smooth, **how)
    if skirt:  # what hangs from the hips is as wide as the hips ask for
        hips = body.joint('hips')[1] - .04
        low = np.minimum(P[:, 1], hips)
        Q = np.c_[P[:, 0], hips + (low - hips) * .1, P[:, 2]]
        high = attach(body.host, Q, F, smooth=0, skin_smooth=0, **how)
        links = mix(links, high, .55 * smoothstep(0, .2, hips - P[:, 1]) * smoothstep(0, .5, P[:, 1] + .1), k)
    return links


def clear(body, P, F, gap, sleeve=None, skirt=False, legs=None):
    """Lifts cloth that dips closer than `gap` to the skin."""
    return clear_body(body.host, P, F, gap, zones(body, P, sleeve, skirt, legs))


def on_head(body, P):
    """Hats grow with the head but keep their shape."""
    head = body.head & ~(body.host.gnm.group('ears') > .1)
    links = attach(body.host, P, np.zeros((0, 3), int), loose=(-1, 0), smooth=0, skin_smooth=0, zones=[(np.ones(len(P), bool), head)],
                   spacing=.06)
    return {**links, **with_head(body.host, len(P))}


def with_head(host, count):
    """Bones for things that move with the head and nothing else."""
    index, weight = np.zeros((count, 4), np.uint8), np.zeros((count, 4), np.uint16)
    index[:], weight[:, 0] = host.bones.index('head'), 65535
    return {'skinIndex': index, 'skinWeight': weight}


def glasses_links(host, P):
    """Hangs glasses on the nose bridge, temples and ears: they widen with the face but never warp."""
    skin = np.where(host.ext & (host.joint_of == host.gnm.names.index('head')))[0]
    front, back = P[:, 2].max(), P[:, 2].min()
    rim = P[P[:, 2] > front - .02]
    half, y = rim[:, 0].max(), np.median(rim[:, 1])
    tree = cKDTree(host.gnm.V[skin])

    def spot(*p):
        return skin[tree.query(p, k=2)[1]]
    nose = spot(0, y, front - .015)
    temple = [spot(s * half, y, front - .03) for s in (1, -1)]
    ear = [spot(s * half, y, back + .02) for s in (1, -1)]
    side = np.where(P[:, 0] > 0, 0, 1)
    a = np.clip(np.abs(P[:, 0]) / half, 0, 1)
    b = smoothstep(front - .03, back + .02, P[:, 2]) * (a > .8)
    bi, bw = np.zeros((len(P), 8), np.int64), np.zeros((len(P), 8))
    bi[:, 0:2], bw[:, 0:2] = nose, ((1 - a) * (1 - b))[:, None] / 2
    bi[:, 2:4], bw[:, 2:4] = np.array(temple)[side], (a * (1 - b))[:, None] / 2
    bi[:, 4:6], bw[:, 4:6] = np.array(ear)[side], b[:, None] / 2
    bi[:, 6:] = bi[:, :1]
    q = np.round(bw * 65535).astype(np.int64)
    q[np.arange(len(P)), q.argmax(1)] += 65535 - q.sum(1)
    return {'bindIndex': bi.astype(np.uint16), 'bindWeight': q.astype(np.uint16),
            **with_head(host, len(P))}


def on_face(body, P, F, horns=None):
    """Masks and tight hoods follow the skin, except that of the ears. horns: below 0 where parts keep their shape."""
    zones = [(np.ones(len(P), bool), body.ext & ~(body.host.gnm.group('ears') > .1))]
    links = {**attach(body.host, P, F, smooth=10, zones=zones), **with_head(body.host, len(P))}
    if horns is not None:
        stiff = on_head(body, P)
        links = {k: np.where((horns < 0)[:, None], stiff[k], a) for k, a in links.items()}
    return links


def under_mask(body, P, F):
    return hidden_skin(body.host, P, F, rim=.03, also=body.host.gnm.group('ears') > .1)


def under_hat(body, P, F):
    return hidden_skin(body.host, P, F, reach=.09, rim=.012, slack=.5)


def swing(body, P, links, share=1):
    """Below the hips a skirt swings with both thighs, evenly from one side to the other, and follows the
    shins. Copied from the legs themselves, its weights would tear at the middle with every step.
    share: how much a side goes along with its own leg; the rest is shared by both. More than these four bones would be cut
    off somewhere, which shows as a slit."""
    bones = body.host.bones
    hip, knee = body.joint('left_leg')[1], body.joint('left_knee')[1]
    left = .5 + (smoothstep(-.18, .18, P[:, 0]) - .5) * share
    arms = np.isin(bones, [b for b in bones if any(w in b for w in ('_arm', 'elbow', 'hand', 'shoulder'))])
    W = np.zeros((len(P), len(bones)))
    np.add.at(W, (np.arange(len(P))[:, None], links['skinIndex']), links['skinWeight'] / 65535)
    low = (1 - smoothstep(hip - .15, hip + .03, P[:, 1])) * (W[:, arms].sum(1) < .3)
    # in front, cloth falls from the knees of somebody who sits, maybe with crossed shins; behind, it goes along with
    # the calf that is lifted with every step
    front = smoothstep(-.12, .12, P[:, 2])
    shin = (.85 + .1 * front) * (1 - smoothstep(knee - .12, knee + .1, P[:, 1]))
    W *= 1 - low[:, None]
    for side, part in (('left', left), ('right', 1 - left)):
        W[:, bones.index(f'{side}_leg')] += low * part * (1 - shin)
        W[:, bones.index(f'{side}_knee')] += low * (part + (.5 - part) * .5 * front) * shin
    i, w = top(csr_matrix(W), 4, fade=True)
    return {**links, 'skinIndex': i.astype(np.uint8), 'skinWeight': w}
