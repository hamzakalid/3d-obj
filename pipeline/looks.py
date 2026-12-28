"""Face shapes made of GNM's own directions: brow movements and closed lips for expressions,
a complete blink, and the strong features behind words like "ugly".

Everything is asked for as a target (move this, hold that) and answered with the likeliest
mix of GNM's directions, which is what keeps lids, lips and nostrils from folding.
"""
import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from common import smoothstep


class Face:
    """Millimetre coordinates and named regions of the average face, for writing down targets."""

    def __init__(self, gnm):
        self.gnm, self.V = gnm, gnm.V * 1000
        self.X, self.Y, self.Z = self.V.T
        self.AX, self.side = np.abs(self.X), np.sign(self.X)
        self.skin = gnm.group('skin_exterior')
        self.eyes = [gnm.group('left_eye'), gnm.group('right_eye')]

    def ball(self, centre, radius, both=False):
        """1 at a point, falling off smoothly over `radius` (mm per axis); `both`: on the other side too."""
        def one(c):
            return np.exp(-(((self.V - c) / radius) ** 2).sum(1))
        c = np.array(centre, float)
        return np.maximum(one(c), one(c * [-1, 1, 1])) if both else one(c)

    def near(self, group, soft):
        """1 in a region of GNM, falling off over `soft` mm around it."""
        d = cKDTree(self.V[self.gnm.group(group)]).query(self.V)[0]
        return np.exp(-(d / soft) ** 2)

    def move(self, weight, x=0, y=0, z=0):
        return np.stack([np.broadcast_to(weight * np.asarray(q, float), len(self.V)) for q in (x, y, z)], 1)


def lid_edges(gnm):
    """For each eye the skin vertices along the front edge of the lids, inner to outer corner: upper, lower."""
    V = gnm.V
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


def teeth_of(gnm, jaw):
    """The teeth of one jaw ('upper' or 'lower') as lists of vertices, from right to left."""
    at = gnm.group('teeth') & gnm.group(f'{jaw}_teeth_and_gums')
    f = gnm.F[at[gnm.F].all(1)]
    e, n = np.r_[f[:, :2], f[:, 1:]], len(gnm.V)
    piece = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1]
    teeth = [np.where((piece == k) & at)[0] for k in np.unique(piece[at])]
    middle = [gnm.V[t].mean(0) for t in teeth]
    return [teeth[i] for i in np.argsort([np.arctan2(x, z - .09) for x, _, z in middle])]


def closed_rows(gnm, drop={'upper': .0016, 'lower': .0007}, overlap=.00012, square=.78):
    """Vertices with teeth as they stand in most mouths. GNM's stand apart and edge to edge, so that a smile shows
    dark lines between them. Here each one is a little squarer and wide enough to touch its neighbours,
    and they stand `drop` metres lower: the upper row over the edges of the other, which lips mostly hide."""
    V, F = gnm.V.copy(), gnm.F
    for jaw in ('upper', 'lower'):
        teeth, part = teeth_of(gnm, jaw), gnm.group(f'{jaw}_teeth_and_gums')
        middle = np.array([gnm.V[t].mean(0) for t in teeth])
        way = np.gradient(middle, axis=0) * [1, 0, 1]
        way /= np.linalg.norm(way, axis=1)[:, None]
        reach = [(gnm.V[t] - m) @ w for t, m, w in zip(teeth, middle, way)]
        # the space to each neighbour, half of which either takes
        room = [max(0, np.linalg.norm(middle[i + 1] - middle[i]) - reach[i].max() + reach[i + 1].min()) / 2 for i in range(len(teeth) - 1)]
        move = np.zeros_like(V)
        for i, (t, w, s) in enumerate(zip(teeth, way, reach)):
            left, right = s.min(), s.max()
            to = np.where(s < 0, left - overlap - (room[i - 1] if i else 0), right + overlap + (room[i] if i < len(room) else 0))
            share = s / np.where(s < 0, left, right)
            move[t] = (to * share ** square - s)[:, None] * w
        # gums go along with the necks of the teeth
        gum, fixed = part & ~gnm.group('teeth'), np.zeros(len(V), bool)
        fixed[np.concatenate(teeth)] = True
        f = F[part[F].all(1)]
        e = np.r_[f[:, :2], f[:, 1:], f[:, ::2]]
        e = np.unique(np.r_[e, e[:, ::-1]], axis=0)
        links = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(V), len(V))).tocsr()
        mean = diags(1 / np.maximum(np.asarray(links.sum(1)).ravel(), 1)) @ links
        for _ in range(12):
            move[gum] = .9 * (mean @ move)[gum]
        V += move
        V[part, 1] -= drop[jaw]
    tongue = gnm.group('tongue')
    V[tongue] = V[tongue] * [.92, 1, 1] - [0, drop['upper'], 0]  # clear of the row above it
    return V


def solve(basis, wants, ridge=1., start=None):
    """The smallest coefficients whose shape meets `wants`: [(vertices, displacement, weight)], in the
    basis' units. `start`: coefficients to stay close to instead of zero."""
    n = len(basis)
    M, r = np.eye(n) * ridge, np.zeros(n)
    start = np.zeros(n) if start is None else start
    for at, want, weight in wants:
        A = basis[:, at].reshape(n, -1)
        w = weight / A.shape[1] ** .5
        M += w ** 2 * (A @ A.T)
        r += w ** 2 * (A @ (np.broadcast_to(want, (A.shape[1] // 3, 3)).ravel() - start @ A))
    return start + np.linalg.solve(M, r)


class Movements:
    """New expression coefficients from GNM's 383."""

    def __init__(self, gnm):
        self.f = f = Face(gnm)
        self.B = gnm.d['expression_basis'].astype(np.float64) * 1000
        names = np.array([str(n) for n in gnm.d['expression_names']])
        self.eye = np.char.startswith(names, 'left_eye') | np.char.startswith(names, 'right_eye')
        self.low = np.char.startswith(names, 'lower_face')
        self.lids = lid_edges(gnm)
        self.brow = np.where(f.skin & (f.AX < 64) & (f.Y > 1613) & (f.Y < 1634) & (f.Z > 85))[0]
        # where the lips touch: pairs of upper and lower lip vertices
        up, low = (np.where(gnm.group(n) & (f.AX < 21))[0] for n in ('upper_lip', 'lower_lip'))
        d, k = cKDTree(f.V[low]).query(f.V[up])
        self.lips = up[d < 1.2], low[k[d < 1.2]]

    def brows(self, inner, middle, outer, draw=0., lids=0., below=0.):
        """Lifts (mm) of the inner end, middle and outer end of both brows; `draw` pulls them together, `lids` opens the eyes, `below` lifts the lower lids."""
        f, at = self.f, self.brow
        lift = np.interp(f.AX[at], [12, 36, 60], [inner, middle, outer])
        together = -f.side[at] * draw * np.interp(f.AX[at], [4, 14, 45], [.3, 1, .1])
        want = np.stack([together, lift, np.zeros(len(at))], 1)
        rims = [(np.r_[u], [0, lids, 0], 3.) for u, _ in self.lids] + [(np.r_[l], [0, below, 0], 3.) for _, l in self.lids]
        c = np.zeros(len(self.B))
        c[self.eye] = solve(self.B[self.eye], [(at, want, 5.), *rims], .25)
        return c

    def smile(self, up, out):
        """The corners of the closed mouth lifted by `up` and drawn outwards by `out` mm, the middle left where it is."""
        f, group = self.f, self.f.gnm.group
        lips = np.where(group('upper_lip') | group('lower_lip'))[0]
        rise = smoothstep(9, 25, f.AX[lips])
        want = np.stack([f.side[lips] * out * rise, up * rise, -.35 * out * rise], 1)
        a, b = self.lips
        B, c = self.B[self.low], np.zeros(len(self.B))
        still = np.where(f.skin & (f.Y < 1512) & (f.Y > 1480) & (f.Z > 90))[0]
        parted = np.arange(B.shape[1], B.shape[1] + len(a))
        c[self.low] = solve(np.concatenate([B, B[:, a] - B[:, b]], 1), [(lips, want, 6.), (still, 0, 2.), (parted, 0, 10.)], .3)
        return c

    def sealed(self, c):
        """The same expression with the lips together."""
        up, low = self.lips
        gap = self.B[:, up] - self.B[:, low]
        out = c.copy()
        out[self.low] = solve(gap[self.low], [(slice(None), [0, 0, 0], 12.)], .3, c[self.low])
        return out

    def closed(self, D):
        """Displacements D (mm) of the face, with GNM's lips brought together where D parts them."""
        up, low = self.lips
        c = solve((self.B[:, up] - self.B[:, low])[self.low], [(slice(None), D[low] - D[up], 12.)], .3)
        return D + np.tensordot(c, self.B[self.low], 1)

    def blink(self, c):
        """GNM's wink on both sides, carried on until the lids really meet, clear of the eyeballs."""
        f, wants = self.f, []
        now = lambda c, at: f.V[at] + np.tensordot(c, self.B[:, at], 1)
        for (upper, lower), eye in zip(self.lids, f.eyes):
            s = np.sign(f.X[upper].mean())
            rest = now(c, lower)
            order = np.argsort(rest[:, 0] * s)
            meet = np.stack([np.interp(now(c, upper)[:, 0] * s, rest[order, 0] * s, rest[order, k]) for k in range(3)], 1)
            t = np.linspace(0, 1, len(upper))
            meet[:, 1] -= .7 * np.sin(np.pi * t) ** .5  # the upper lid goes a little over the lower one
            meet[:, 2] += .25
            goal = np.stack([now(c, upper)[:, 0], meet[:, 1], np.maximum(meet[:, 2], now(c, upper)[:, 2])], 1)
            wants += [(upper, goal - f.V[upper], 14.), (lower, rest - f.V[lower], 10.)]
        full = np.zeros(len(self.B))
        full[self.eye] = solve(self.B[self.eye], wants, .25, c[self.eye])
        return full


class Strong:
    """Strong and uneven features. Most are the nearest thing to a target that GNM's own head
    directions can do; what GNM never does (it is nearly symmetrical) is a slow bend of the
    space around the face, eyeballs and teeth included."""

    def __init__(self, gnm, basis, spread):
        """basis: head directions (n, vertices, 3) in metres; spread: their covariance within one ancestry and sex."""
        self.f, self.basis = Face(gnm), basis * 1000
        w, U = np.linalg.eigh(spread)
        self.prior = U @ np.diag(1 / np.maximum(w, 1e-3)) @ U.T
        self.at = np.where(np.abs(basis).max((0, 2)) > 1e-7)[0]
        head = gnm.W[:, [gnm.names.index('head'), *(i for i, n in enumerate(gnm.names) if 'eye' in n)]].sum(1)
        self.on_head = smoothstep(.02, .3, head)

    def fit(self, target, loose=.03):
        """GNM's answer to a target; the prior keeps it a likely head, still water is held still."""
        size = np.linalg.norm(target[self.at], axis=1)
        w = np.sqrt(.3 + .7 * np.minimum(1, 3 * size / size.max())) * self.f.skin[self.at]
        A = self.basis[:, self.at]
        Aw = (A * w[:, None]).reshape(len(A), -1)
        c = np.linalg.solve(Aw @ Aw.T + loose * .02 * len(self.at) * self.prior, Aw @ (target[self.at] * w[:, None]).ravel())
        out = np.zeros_like(target)
        out[self.at] = np.tensordot(c, A, 1)
        f, group = self.f, self.f.gnm.group  # jaws and tongue go with the skin in front of them
        for parts, low, high in ((('upper_teeth_and_gums',), 1532, 1545), (('lower_teeth_and_gums', 'tongue'), 1514, 1534)):
            front = f.skin & (f.AX < 20) & (f.Y > low) & (f.Y < high) & (f.Z > 118)
            for part in parts:
                out[group(part)] = out[front].mean(0) * [0, 1, 1]
        return out

    def ears(self, turn, grow):
        f, ear = self.f, self.f.gnm.group('ears')
        F = f.gnm.F
        edge = F[ear[F].any(1) & ~ear[F].all(1)]
        away = cKDTree(f.V[np.unique(edge[ear[edge]])]).query(f.V)[0] * ear
        a, x, z = np.radians(turn) * smoothstep(0, 11, away), f.AX - 73, f.Z - 45
        g = grow * smoothstep(0, 8, away)
        return np.stack([f.side * (x * np.cos(a) - z * np.sin(a) - x) * ear + f.side * g * (f.AX - 74) * .8,
                         g * (f.Y - 1572), (x * np.sin(a) + z * np.cos(a) - z) * ear + g * (f.Z - 42)], 1)

    def shapes(self):
        """name -> displacements (mm) at full strength; most also make sense the other way round."""
        f, fit = self.f, self.fit
        X, Y, Z, AX, S = f.X, f.Y, f.Z, f.AX, f.side
        nose = f.near('nose_region', 7) * smoothstep(1609, 1597, Y)
        front = smoothstep(112, 138, Z)

        def eye(side, x, y):
            q = np.sqrt((((f.V - [31 * side, 1604, 118]) / [24, 17, 60]) ** 2).sum(1))
            return f.move(1 - smoothstep(.62, 1.6, q), x, y)

        def turned(centre, radius, degrees, shift):
            w, a = f.ball(centre, radius), np.radians(degrees)
            x, y = X - centre[0], Y - centre[1]
            return f.move(w, x * (np.cos(a) - 1) - y * np.sin(a) + shift, x * np.sin(a) + y * (np.cos(a) - 1))

        def grown(centre, radius, much):
            d = f.V - centre
            return d * much * (1 - smoothstep(.55, 1.9, np.linalg.norm(d / radius, axis=1)))[:, None]

        bend = np.sin(np.clip((1606 - Y) / 46, 0, 1.15) * np.pi * 1.2)
        out = {
            'nose_long': fit(f.move(nose, 0, -7 * smoothstep(1600, 1560, Y), 6 * smoothstep(1602, 1572, Y))),
            'nose_broad': fit(f.move(nose, .42 * X * smoothstep(1598, 1566, Y), 0, 2 * smoothstep(1590, 1565, Y))),
            'nose_hump': f.move(f.ball((0, 1588, 146), (12, 11, 30)), 0, 0, 5.5) + f.move(f.ball((0, 1564, 155), (18, 11, 22)), 0, -3.5, 0),
            'nose_tip': f.move(f.ball((0, 1569, 152), (15, 11, 20)), .22 * X, .16 * (Y - 1569), 3.2),
            'nose_bent': f.move(np.exp(-(X / 21) ** 2) * front * smoothstep(1548, 1560, Y), 6.5 * bend),
            'ears_out': fit(self.ears(40, 0)),
            'ears_big': fit(self.ears(0, .5)),
            'jaw_wide': fit(f.move(f.ball((62, 1520, 55), (22, 24, 45), True), 10 * S, -3, 2)),
            'chin_big': fit(f.move(f.ball((0, 1494, 128), (26, 20, 30)), .3 * X, -7, 10)),
            'chin_long': fit(f.move(f.ball((0, 1486, 125), (24, 17, 40)), -.12 * X, -14, 3)),
            'brow_heavy': f.move(f.ball((0, 1621, 136), (56, 11, 34)) * smoothstep(66, 44, AX), 0, -1.6, 4.6),
            'cheek_bones': f.move(f.ball((55, 1577, 97), (17, 13, 32), True), 5.5 * S, 0, 4),
            'cheek_left': f.move(f.ball((43, 1552, 110), (17, 17, 32)), 5, -1, 5.5),
            'cheek_right': f.move(f.ball((-43, 1552, 110), (17, 17, 32)), -5, -1, 5.5),
            'forehead': fit(f.move(f.ball((0, 1650, 115), (50, 24, 60)), 0, 0, 11)),
            'eyes_near': fit(eye(1, -4.5, 0) + eye(-1, 4.5, 0)),
            'eyes_uneven': eye(1, .8, -4) + eye(-1, 0, 1.4),
            'eyes_big': grown((31, 1604, 118), (21, 15, 40), (.1, .13, .06)) + grown((-31, 1604, 118), (21, 15, 40), (.1, .13, .06)),
            'lips_full': grown((0, 1532, 138), (30, 13, 40), (0, .22, .1)),
            'mouth_wide': fit(f.move(f.ball((24, 1527, 128), (13, 10, 25), True), 7 * S, 0, 0)),
            'mouth_tilted': turned((0, 1527, 140), (40, 24, 60), 9, 3),
            'lip_low': f.move(f.ball((0, 1520, 142), (25, 8, 24)) * f.skin, 0, -1.6, 3.6)}
        return {n: d * self.on_head[:, None] for n, d in out.items()}
