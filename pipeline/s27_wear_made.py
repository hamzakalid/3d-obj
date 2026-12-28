"""Clothes that are made from scratch: basics cut from the body, dresses, robes, hats.

    python pipeline/s27_wear_made.py [id ...]     builds all, or only the given items
    python pipeline/s27_wear_made.py --catalogue  only rewrites _made.json

made_items.py lists them; tailor.py has the scissors.
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

import tailor
from bind import Host, save_bound
from common import OUT, SRC, dump_json, smoothstep
from garments import hidden_skin, shrink, webp
from made_items import ITEMS
from tailor import Body

FORGE = SRC / 'humanforge' / 'assets' / 'human' / 'textures'
FOLDER = OUT / 'wear'
CHEST = 1.215  # just below the armpits: from here tops and dresses hang
FAR = 9.0

body = Body(Host())
V, N, ext = body.V, body.N, body.ext
X, Y, Z = np.abs(V[:, 0]), V[:, 1], V[:, 2]
NECK, LEG, KNEE, FOOT = (body.joint(j) for j in ('neck', 'left_leg', 'left_knee', 'left_foot'))
SIDES = ('left', 1), ('right', -1)


# --- cuts ------------------------------------------------------------------------------

def neckline(kind, deep=.1, wide=.08):
    """Metres below the neckline: crew, boat, stand, high (up the neck), v or scoop, deep and wide in metres."""
    high, dip, climb = {'crew': (.045, .4, 6), 'high': (.098, .3, 0), 'stand': (.075, .25, 0), 'boat': (.03, .3, 2)}.get(kind, (.03, .3, 5))
    hole = NECK[1] + high - dip * (Z - NECK[2] + .06) + climb * X ** 2 - Y
    if kind == 'v':
        k = deep / wide
        wedge = (X * k - (Y - (1.375 - deep))) / np.hypot(1, k)
        hole = np.where(Z > 0, np.minimum(hole, wedge), hole)
    elif kind == 'scoop':
        middle = 1.40
        egg = (np.hypot(X / wide, (Y - middle) / deep) - 1) * min(wide, deep)
        hole = np.where(Z > 0, np.minimum(hole, np.where(Y > middle, X - wide, egg)), hole)
    return hole


def arm_field(length):
    """Metres from the cuff of a sleeve that runs `length` metres down the arm."""
    return np.max([np.where(body.arm[s], length - body.sleeve(s), -1) for s, _ in SIDES], 0)


def heights(high, low, stops=(), fine=.02, coarse=.045):
    """Heights from high to low, close together at first, and exactly at the stops."""
    y = [high]
    while y[-1] > low + 1e-6:
        y.append(max(low, y[-1] - np.interp(y[-1], [.7, .95], [coarse, fine])))
    if len(y) > 2 and y[-2] - y[-1] < fine * .5:
        del y[-2]
    y = np.array(y)
    if len(stops):
        y = np.r_[y[np.abs(y[:, None] - np.array(stops)).min(1) > .006], stops]
    return np.sort(y[(y <= high) & (y >= low)])[::-1]


def ramp(*points):
    """A quantity given at some heights: (height, value), ..."""
    p = sorted(points)
    return lambda y: np.interp(y, [a for a, _ in p], [b for _, b in p])


def at(value, y):
    return value(y) if callable(value) else value


class Mesh:
    """P, uv, F and values per vertex: metres from the edges that may carry a trim."""

    def __init__(self, P, uv, F, **values):
        self.P, self.uv, self.F, self.values = P, uv, F, values

    def split(self, name, width):
        """Cuts the faces `width` metres from an edge, so that a trim can start there."""
        v = self.values[name] - width
        if (v < 0).any() and (v > 0).any():
            self.P, self.uv, self.F, _, *more = tailor.split(self.P, self.uv, self.F, v, *self.values.values())
            self.values = dict(zip(self.values, more))

    def faces(self, name, width):
        return self.values[name][self.F].mean(1) < width


def shirt(neck, sleeve=None, hem=.82, ease=.012, taper=.18, flare=0, wave=None, shoulder=.145, close=.006, cuff=0,
          cuff_width=.09, droop=0, tight=0, bridge=14, belt=None, blouse=0):
    """A shirt, dress or robe: shoulders and sleeves cut from the body, the rest hanging from the chest.

    sleeve: its length in metres down the arm, or None; close: distance from the skin at the shoulders; cuff: metres by
    which a sleeve stands wider off the arm at its end; droop: more of that below the arm; tight: metres closer in the last
    inch (ribbed cuffs); belt: (from, to, thickness); blouse: metres of extra width above a tight hem or belt."""
    trunk = ext & ~body.head & (~body.arms if sleeve is not None else True)
    f, thick, cuffs = np.where(trunk, np.minimum(neck, Y - CHEST), -1), np.full(len(V), close), np.full(len(V), FAR)
    if sleeve is None:
        holes = shoulder + (.215 - shoulder) * (NECK[1] + .02 - Y) / (NECK[1] + .02 - CHEST) - X
        holes = np.minimum(holes, (.42 - body.arm_share) * .12)
        f, cuffs = np.minimum(f, holes), np.where(trunk, holes, FAR)
    else:
        cuffs = np.where(body.arms, arm_field(sleeve), FAR)
        f = np.where(body.arms, np.minimum(neck, cuffs), f)
        thick = thick - np.where(cuffs < .06, tight * (1 - smoothstep(.035, .06, cuffs)), 0)
    P, uv, F, rims, (height, arms, necks, cuffs) = tailor.cut(body, f, thick, bridge, values=(Y, body.arm_share, neck, cuffs))
    if cuff:
        P = open_sleeves(P, sleeve - cuffs, cuff * (1 - smoothstep(0, cuff_width, cuffs)), 1 - smoothstep(0, .1, cuffs), droop)
    middle = body.ext & ~body.arms
    share = (1 - smoothstep(CHEST + .02, CHEST + .15, P[:, 1])) * (1 - smoothstep(.15, .5, arms))
    centre = np.array([0, .025])
    P = tailor.loosen(body, P, share, middle, lambda y: np.tile(centre, (len(np.atleast_1d(y)), 1)),
                      at(ease, np.array([CHEST]))[0] if callable(ease) else ease, at(taper, CHEST))
    low = np.abs(height - CHEST) < 1e-6
    P[low, 1] = CHEST
    hanging = low[rims].all(1)
    ring = tailor.ring_of(body, P, rims[hanging])
    upper = tailor.lip(P, uv * body.scale, F, rims[~hanging], necks, cuffs, np.full(len(P), FAR), arms - .5, np.zeros(len(P)),
                       depth=.014 if sleeve else .007)
    stops = () if belt is None else (belt[0] - .001, belt[0], belt[1], belt[1] + .001)
    y = heights(CHEST, hem, stops)
    lower = tailor.hang(body, y, P[ring], ease=at(ease, y), taper=at(taper, y), flare=at(flare, y), wave=wave,
                        bands=() if belt is None else (belt,))
    far = np.full(len(lower[0]), FAR)
    P, uv, F, necks, cuffs, hems, arms, hung = tailor.join([upper, (*lower, far, far, lower[0][:, 1] - hem, -far, far)])
    P = tailor.smooth(P, F, np.where((necks > .01) & (cuffs > .01) & (np.abs(P[:, 1] - CHEST) < .08), 1 - np.abs(P[:, 1] - CHEST) / .08, 0))
    waist = np.full(len(P), FAR) if belt is None else np.abs(P[:, 1] - (belt[0] + belt[1]) / 2)
    return Mesh(P, uv, F, neck=necks, sleeve=cuffs, hem=hems, belt=np.where(hems < FAR / 2, waist, FAR), arm=arms, hung=hung)


def open_sleeves(P, down, wide, round_, droop):
    """Moves sleeves away from the middle of the arm. down: metres down the arm, wide: metres to move, round_: how much
    of the arm's own outline is forgotten, 0 to 1."""
    P = P.copy()
    for side, sign in SIDES:
        shoulder, elbow, hand = (body.joint(f'{side}_{j}') for j in ('arm', 'elbow', 'hand'))
        on = np.where((wide > 0) & (np.sign(P[:, 0]) == sign))[0]
        bend = np.linalg.norm(elbow - shoulder)
        s = down[on][:, None]
        upper, lower = (elbow - shoulder) / bend, (hand - elbow) / np.linalg.norm(hand - elbow)
        middle = np.where(s < bend, shoulder + upper * s, elbow + lower * (s - bend))
        axis = np.where(s < bend, upper, lower)
        d = P[on] - middle
        along = (d * axis).sum(1, keepdims=True) * axis
        d -= along
        r = np.linalg.norm(d, axis=1, keepdims=True)
        d /= r
        r += np.maximum(.036 - r, 0) * round_[on][:, None]
        P[on] = middle + along + d * (r + wide[on][:, None] * (1 + droop * np.clip(-d[:, 1:2], 0, 1)))
    return P


SHAPES = {}


def shape(f):
    SHAPES[f.__name__] = f
    return f


@shape
def tee(sleeve=.17, hem=.82, neck='crew', deep=.1, wide=.08, cuff=.012, fold=(8, .004), **more):
    wave = (lambda a: tailor.folds(a, fold[0], 9)), ramp((hem, fold[1]), (1.15, 0))
    return shirt(neckline(neck, deep, wide), sleeve, hem, cuff=cuff, wave=wave, **more), {}


@shape
def dress(neck='crew', deep=.1, wide=.08, sleeve=None, hem=.5, ease=.006, taper=.75, flare=.12, fold=None, **more):
    """fold: (waves around the hem, their depth there in metres)."""
    wave = None
    if fold:
        wave = (lambda a: tailor.folds(a, fold[0], 3)), ramp((hem, fold[1]), (.98, 0))
    return shirt(neckline(neck, deep, wide), sleeve, hem, ease, taper, ramp((0, flare), (.9, flare), (1.0, 0)), wave, **more), {'skirt': True}


@shape
def robe(neck='crew', deep=.1, wide=.08, sleeve=.5, hem=.1, ease=.02, taper=.04, flare=.07, cuff=.05, droop=.6, fold=(9, .025), **more):
    wave = (lambda a: tailor.folds(a, fold[0], 5)), ramp((hem, fold[1]), (.95, 0))
    return shirt(neckline(neck, deep, wide), sleeve, hem, ease, taper, ramp((0, flare), (.95, flare), (1.1, 0)), wave,
                 cuff=cuff, cuff_width=.4, droop=droop, **more), {'skirt': True}


@shape
def skirt(waist=1.03, hem=.5, ease=.006, taper=1, flare=.18, fold=None, pleats=None, band=.032, columns=144):
    """fold, pleats: (how many, how deep in metres at the hem)."""
    wave = None
    if fold:
        wave = (lambda a: tailor.folds(a, fold[0], 7)), ramp((hem, fold[1]), (.98, 0))
    if pleats:
        columns = pleats[0] * 8
        wave = (lambda a: tailor.pleats(a, pleats[0])), ramp((hem, pleats[1]), (.85, .012), (waist - band, .002), (waist - band + .001, 0))
    y = heights(waist, hem, (waist - band, waist - band - .001))
    P, uv, F = tailor.hang(body, y, None, ease=ease, taper=taper, flare=ramp((0, flare), (.86, flare), (.92, 0))(y), wave=wave,
                           bands=[(waist - band, waist, .003)], columns=columns)
    return Mesh(P, uv, F, hem=P[:, 1] - hem), {'skirt': True, 'sleeves': False}


@shape
def trousers(waist=1.03, hem=.085, ease=.012, taper=.09, seat=.008, band=.035, gather=0):
    """Loose legs that fall straight; gather: metres by which a ribbed cuff draws the leg in."""
    on = ext & ~body.arms & (Y < 1.2)
    P, uv, F, rims, (left,) = tailor.cut(body, np.where(on, np.minimum(waist - Y, Y - hem), -1), .004, 14, values=(V[:, 0],))
    fork = body.crotch
    middle = np.array([0, .02])
    P = tailor.loosen(body, P, smoothstep(fork - .04, fork + .05, P[:, 1]), ext & ~body.arms,
                      lambda y: np.tile(middle, (len(np.atleast_1d(y)), 1)), ramp((fork, seat + .004), (.95, seat), (waist, .002)), 1)
    for side, sign in SIDES:
        def centre(y):
            y = np.atleast_1d(y)
            x, z = (np.interp(y, [FOOT[1], LEG[1]], [FOOT[k], LEG[k]]) for k in (0, 2))
            return np.c_[sign * x, z]
        here = (sign * P[:, 0] > 0) * (1 - smoothstep(fork - .05, fork + .03, P[:, 1]))
        P = tailor.loosen(body, P, here, body.leg[side], centre, ease, taper)
        if gather:
            c = centre(P[:, 1])
            k = 1 - (here > 0) * gather * (1 - smoothstep(hem + .045, hem + .11, P[:, 1])) / np.maximum(np.linalg.norm(P[:, [0, 2]] - c, axis=1), .02)
            P[:, [0, 2]] = c + (P[:, [0, 2]] - c) * k[:, None]
    P = tailor.smooth(P, F, 1 - smoothstep(.05, .1, np.abs(P[:, 1] - fork + .01)), 30)
    low = P[:, 1] < fork
    P[low, 0] = np.sign(left[low]) * np.maximum(np.abs(P[low, 0]), .003)
    side = np.where(P[:, 1] < fork - .02, np.sign(left), 0)
    P, uv, F, side, hems, waists = tailor.lip(P, uv * body.scale, F, rims, side, P[:, 1] - hem, waist - P[:, 1])

    def joint(P, k):
        return np.interp(P[:, 1], [FOOT[1], KNEE[1], LEG[1]], [FOOT[k], KNEE[k], LEG[k]])
    m = Mesh(P, uv, F, hem=hems, waist=waists, side=side, seam=P[:, 2] - joint(P, 2))
    m.split('seam', 0)  # the line down the outside of the legs
    m.values['seam'] = np.where(np.abs(m.P[:, 0]) > joint(m.P, 0), np.abs(m.values['seam']), FAR)
    return m, {'sleeves': False, 'legs': True}


@shape
def bodysuit(neck='stand', sleeve=.5, hem=.1, waist=1.0, close=.0025):
    """Skin-tight, with room for briefs, gloves and a belt in other colours."""
    collar, cuffs = neckline(neck), np.where(body.arms, arm_field(sleeve), FAR)
    briefs = np.maximum(Y - waist, body.crotch + .015 + .8 * np.maximum(X - .03, 0) - Y)
    values = np.sign(V[:, 0]) * (Y < body.crotch - .02), collar, cuffs, Y - hem, np.where(body.arms, FAR, briefs), np.abs(Y - waist) + FAR * body.arms
    P, uv, F, rims, values = tailor.cut(body, np.where(ext & ~body.head, np.min([collar, cuffs, Y - hem], 0), -1), close, 10, values=values)
    P, uv, F, side, *values = tailor.lip(P, uv * body.scale, F, rims, *values, depth=.01, thick=.0015)
    return Mesh(P, uv, F, side=np.round(side), **dict(zip(('neck', 'sleeve', 'hem', 'briefs', 'belt'), values))), {'legs': True}


@shape
def cape(hem=.42, flare=.2, fold=(9, .05), gap=.028, columns=121, rows=46):
    """Closed with a brooch at the neck, open in front, falling behind the arms: columns that run taut from the neck over
    the shoulder and then drop."""
    centre = np.array([0, NECK[2] - .01])
    on = V[ext & ~body.head & (~body.arms | (np.max([body.sleeve(s) for s, _ in SIDES], 0) < .1)) & (Y > .8)]
    away, around = np.linalg.norm(on[:, [0, 2]] - centre, axis=1), np.arctan2(on[:, 0], centre[1] - on[:, 2])  # 0 is behind
    turns = np.linspace(-np.pi, np.pi, 73)
    top = NECK[1] + .035
    collar, high = [], []
    for t in turns:
        near = (np.cos(around - t) > .96) & (np.abs(on[:, 1] - top) < .02)
        collar.append(np.quantile(away[near], .9))
    collar = ndi.gaussian_filter1d(collar, 2, mode='wrap') + .012
    falls = np.linspace(0, 1, rows)
    R, H = np.zeros((rows, 73)), np.zeros((rows, 73))
    for k, t in enumerate(turns):
        near = np.cos(around - t) > .97
        r, y = away[near] * np.cos(around[near] - t) + gap, on[near, 1] + gap * .6
        lift = np.arange(0, 1.5, .01)  # directions of a string that is pulled tight over the shoulder
        reach = np.max(np.sin(lift) * r[:, None] + np.cos(lift) * y[:, None], 0)
        path = [(collar[k], top)]
        for i in range(len(lift) - 1):
            A = np.array([[np.sin(lift[i]), np.cos(lift[i])], [np.sin(lift[i + 1]), np.cos(lift[i + 1])]])
            p = np.linalg.solve(A, reach[i:i + 2])
            if p[0] > path[-1][0] and p[1] < path[-1][1]:
                path.append(tuple(p))
        path.append((path[-1][0] + flare * (path[-1][1] - hem), hem))
        path = np.array(path)
        long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        R[:, k], H[:, k] = (np.interp(falls * long[-1], long, path[:, i]) for i in (0, 1))
    R, H = (ndi.gaussian_filter(np.concatenate([a[:, -13:-1], a, a[:, 1:13]], 1), (.8, 1.6), mode='nearest')[:, 12:-12] for a in (R, H))
    H[-1] = hem
    side = np.linspace(-1, 1, columns)
    opening = np.interp(falls, [0, .04, .16, .4, 1], [3.08, 3.02, 2.45, 2.0, 1.9])
    opening = ndi.gaussian_filter1d(opening, 1.5, mode='nearest')
    turn = opening[:, None] * side
    r, h = (np.stack([np.interp(turn[i], turns, a[i]) for i in range(rows)]) for a in (R, H))
    r = r + fold[1] * smoothstep(.12, 1, falls)[:, None] * (tailor.folds(turn, fold[0], 11) + 1) * .5
    P = np.stack([r * np.sin(turn), h, centre[1] - r * np.cos(turn)], -1)
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]
    uv = np.stack(np.broadcast_arrays(side[None] * .7, -along[:, None]), -1)
    i = (np.arange(rows - 1)[:, None] * columns + np.arange(columns - 1)).ravel()
    F = np.r_[np.c_[i, i + 1, i + columns], np.c_[i + 1, i + columns + 1, i + columns]]
    P, uv = P.reshape(-1, 3), uv.reshape(-1, 2)
    P, uv, F = tailor.lip(P, uv, F, tailor.edges(P, F), depth=.012, thick=.004)
    parts = [(P, uv, F, np.full(len(P), 1.0))]
    front = np.interp(np.pi, turns, R[1])
    parts.append(ball(0, centre[1] + front - HEAD_Z + .004, H[1, 0], .015, -1))
    P, uv, F, gold = tailor.join(parts)
    return Mesh(P, uv, F, gold=gold), {'skirt': True, 'sleeves': False}


# --- hats: surfaces of height and angle around the outline of the head -----------------------

def head_ring(y, more, columns=96, tilt=0):
    """Angles and radii of a taut loop around the head at height y, `more` metres away from it."""
    turn = np.linspace(0, 2 * np.pi, columns, endpoint=False)
    R = body.outline(np.array([y]), turn, body.head & ~(body.host.gnm.group('ears') > .1), (0, HEAD_Z))[0]
    for _ in range(4):
        R = (np.roll(R, 1) + 2 * R + np.roll(R, -1)) / 4
    return turn, R + more


HEAD_Z = V[body.head & (Y > 1.62), 2].mean()


def lathe(turn, R, H, scale=1.0, close=False):
    """Rows of radii R and heights H (rows x angles) as a mesh; `close`: the last row ends in one point."""
    P = np.stack([R * np.sin(turn), H, HEAD_Z + R * np.cos(turn)], -1)
    P = np.concatenate([P, P[:, :1]], 1)
    rows, n = P.shape[:2]
    v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[0], axis=0), axis=1))]
    uv = np.stack(np.broadcast_arrays(u[None], v[:, None]), -1) * scale
    a = (np.arange(rows - 1)[:, None] * n + np.arange(n - 1)).ravel()
    F = np.r_[np.c_[a, a + 1, a + n], np.c_[a + 1, a + n + 1, a + n]]
    return P.reshape(-1, 3), uv.reshape(-1, 2), F


@shape
def cowboy_hat(y=1.664, tall=.118, brim=.082, curl=.062):
    turn, R0 = head_ring(y, .009)
    side, front = np.sin(turn) ** 2, np.cos(turn)
    t = np.linspace(1, 0, 9)[:, None]
    wide = brim * (1 + .18 * front ** 2)
    under = lathe(turn, R0 + wide * t * (1 - .16 * side * t), y + curl * side * t ** 2.2 - .014 * front ** 2 * t ** 1.5)
    up = np.linspace(0, 1, 15)[:, None]
    pinch = np.exp(-((np.abs((turn + np.pi) % (2 * np.pi) - np.pi) - .55) / .35) ** 2)
    R = R0 * (1 - .14 * up ** 1.5) - pinch * .022 * smoothstep(.35, 1, up)
    R = np.r_[R, R[-1] * np.array([.96, .86, .7, .5, .27, .0])[:, None]]
    H = np.r_[y + tall * up * np.ones_like(turn), y + tall + np.array([.006, .009, .008, .004, .0, -.002])[:, None] * np.ones_like(turn)]
    x = R * np.sin(turn)
    crease = np.exp(-(x / .024) ** 2) * np.r_[np.zeros((15, 1)), np.array([.3, .8, 1, 1, 1, 1])[:, None]]
    H = H - .032 * crease - .012 * smoothstep(.6, 1, np.r_[up, np.ones((6, 1))]) * np.cos(turn) * (R / R0) * -1
    dome = lathe(turn, R, H)
    P, uv, F, band = tailor.join([(*under, np.full(len(under[0]), FAR)), (*dome, dome[0][:, 1] - y)])
    first = np.arange(len(turn) + 1)
    rims = np.c_[first[:-1], first[1:]]
    P, uv, F, band = tailor.lip(P, uv, F, rims, band, depth=.006, thick=.003)
    return Mesh(P, uv, F, band=band), {'hat': True}


@shape
def tricorn(y=1.664, tall=.085, brim=.1):
    """The brim is folded up on three sides; the corners point forwards and to both sides of the back."""
    turn, R0 = head_ring(y, .009)
    side = .5 - .5 * np.cos(3 * turn)  # 0 at the corners, 1 in the middle of the sides
    t = np.linspace(0, 1, 13)[:, None]
    wide, lift = brim * (1 + .35 * (1 - side) ** 2 - .12 * side), np.radians(14 + 72 * side ** .7)
    slope = lift * smoothstep(.12, .5, t)
    step = wide / 12
    R = R0 + np.r_[np.zeros((1, len(turn))), np.cumsum(np.cos((slope[1:] + slope[:-1]) / 2) * step, 0)]
    H = y + np.r_[np.zeros((1, len(turn))), np.cumsum(np.sin((slope[1:] + slope[:-1]) / 2) * step, 0)]
    under = lathe(turn, R[::-1], H[::-1])
    up = np.linspace(0, np.pi / 2, 12)[:, None]
    dome = lathe(turn, R0 * np.cos(up) ** .55, y + tall * np.sin(up) * np.ones_like(turn))
    edge = wide * (1 - t[::-1])
    edge = np.concatenate([edge, edge[:, :1]], 1).ravel()
    P, uv, F, edge = tailor.join([(*under, edge), (*dome, np.full(len(dome[0]), FAR))])
    first = np.arange(len(turn) + 1)
    P, uv, F, edge = tailor.lip(P, uv, F, np.c_[first[:-1], first[1:]], edge, depth=.012, thick=.003)
    return Mesh(P, uv, F, edge=edge), {'hat': True}


@shape
def crown(y=1.668, tall=.03, points=8, rise=.04):
    turn, R0 = head_ring(y, .012, points * 12)
    wave = np.abs(np.cos(turn * points / 2)) ** 1.6
    top = tall + rise * wave
    up = np.linspace(0, 1, 7)[:, None]
    R, H = R0 + .012 * up * top / (tall + rise), y + top * up
    out = lathe(turn, R, H)
    inner = lathe(turn, R[::-1] - .0025, H[::-1])
    parts = [(*out, np.full(len(out[0]), FAR)), (*inner, np.full(len(inner[0]), FAR))]
    for h in (y + .001, y + tall - .004):  # raised rims
        a = np.linspace(0, 2 * np.pi, 9)[:, None]
        r = R0 + .012 * (h - y) / (tall + rise)
        ring = lathe(turn, r + .0028 * np.cos(a), h - .0028 * np.sin(a) * np.ones_like(turn))
        parts.append((*ring, np.full(len(ring[0]), FAR)))
    for k in range(points):
        a = turn[k * 12]
        parts.append(ball(a, np.interp(a, turn, R[-1]) - .001, y + tall + rise + .003, .0052, 1))
        for b, size in ((a, .0062), (turn[k * 12 + 6], .0044)):
            parts.append(ball(b, np.interp(b, turn, R0) + .0015, y + tall * .5, size, -1))
    P, uv, F, gem = tailor.join(parts)
    return Mesh(P, uv, F, gem=gem), {'hat': True}


def ball(turn, r, y, size, value):
    a, b = np.linspace(0, 2 * np.pi, 11), np.linspace(0, np.pi, 7)[:, None]
    P = np.stack(np.broadcast_arrays(np.sin(b) * np.sin(a), np.cos(b), np.sin(b) * np.cos(a)), -1) * size
    P = P + [r * np.sin(turn), y, HEAD_Z + r * np.cos(turn)]
    i = (np.arange(6)[:, None] * 11 + np.arange(10)).ravel()
    F = np.r_[np.c_[i, i + 11, i + 1], np.c_[i + 1, i + 11, i + 12]]
    return P.reshape(-1, 3), np.zeros((77, 2)), F, np.full(77, float(value))


@shape
def bandana(front=1.675, back=1.585, offset=.007):
    slope = (front - back) / .2
    f = np.where(body.head, Y - front + (Z < 9) * slope * (HEAD_Z + .1 - Z), -1)
    ears = body.host.gnm.group('ears') > .05
    P, uv, F, rims, _ = tailor.cut(body, np.where(ears, -1, f), offset, 26)
    P, uv, F = tailor.lip(P, uv * body.scale, F, rims, thick=.002)
    parts = [(P, uv, F)]
    knot = np.array([0, back + .035, V[body.head & (np.abs(V[:, 0]) < .02) & (np.abs(Y - back - .03) < .01), 2].min() - offset - .006])
    for x, drop, turn in ((-.012, .11, -.35), (.014, .09, .3), (0, .0, 0)):
        parts.append(ribbon(knot, x, drop, turn) if drop else lump(knot))
    P, uv, F = tailor.join(parts)
    return Mesh(P, uv, F), {'hat': True}


def ribbon(knot, x, drop, turn):
    t, w = np.linspace(0, 1, 9)[:, None], np.linspace(-1, 1, 7)
    width = .006 + .022 * np.sin(np.pi * np.minimum(t * .75, 1)) ** .8
    P = np.stack(np.broadcast_arrays(x + turn * t * .12 + w * width, -drop * t - .004 * w * turn, -.004 - .016 * t + .006 * np.cos(w * 3) * t), -1) + knot
    i = (np.arange(8)[:, None] * 7 + np.arange(6)).ravel()
    return P.reshape(-1, 3), np.stack(np.broadcast_arrays(w * .02, t * drop), -1).reshape(-1, 2), np.r_[np.c_[i, i + 1, i + 7], np.c_[i + 1, i + 8, i + 7]]


def lump(knot):
    P, _, F, _ = ball(0, 0, 0, 1, 0)
    return (P - [0, 0, HEAD_Z]) * [.017, .013, .011] + knot, P[:, :2] * .02, F


def slanting_ring(front, back, more, columns):
    """Angles, how far around (0 in front, 1 behind), heights and radii of a taut loop that is lower at the back."""
    turn = np.linspace(0, 2 * np.pi, columns, endpoint=False)
    around = np.abs((turn + np.pi) % (2 * np.pi) - np.pi) / np.pi
    base = back + (front - back) * np.cos(around * np.pi / 2) ** 2
    steps = np.linspace(base.min(), base.max(), 6)
    low = np.array([head_ring(h, more, columns)[1] for h in steps])
    return turn, around, base, np.array([np.interp(b, steps, low[:, k]) for k, b in enumerate(base)])


@shape
def beanie(front=1.655, back=1.592, fold=.055, tall=.02):
    turn, _, base, ring = slanting_ring(front, back, .004, 96)
    crown = V[body.head, 1].max() + tall
    a = np.linspace(-np.pi, 0, 7)[:, None]
    lower = np.r_[ring + .006 + .006 * np.cos(a)], np.r_[base + .006 * np.sin(a)]
    side = np.linspace(.12, 1, 6)[:, None]
    a = np.linspace(0, np.pi * .8, 6)[1:, None]
    t = np.linspace(.16, 1, 22)[:, None]
    dome = np.maximum(1 - t ** 2.5, 0) ** .5
    R = np.r_[lower[0], np.tile(ring + .012, (6, 1)), ring + .007 + .005 * np.cos(a), (ring + .009) * dome]
    H = np.r_[lower[1], base + (fold - .005) * side, base + fold - .005 + .005 * np.sin(a),
              base + fold - .012 + (crown - base - fold + .012) * (t - .16) / .84]
    return Mesh(*lathe(turn, R, H)), {'hat': True}


@shape
def pointed_hat(y=1.668, tall=.3, brim=.085, lean=.07):
    """A tall cone with soft creases that leans back, on a wide brim."""
    turn, R0 = head_ring(y, .009)
    t = np.linspace(1, 0, 9)[:, None]
    wave = .010 * np.sin(2 * turn + .5) + .006 * np.sin(3 * turn)
    under = lathe(turn, R0 + brim * t, y + (wave - .018) * t ** 1.5)
    up = np.linspace(0, 1, 40)[:, None]
    crease = .007 * np.sin(up * 34 + 1.6 * np.sin(turn + .6)) * smoothstep(.1, .3, up) * (1 - smoothstep(.85, 1, up))
    R = R0 * (1 - up) ** (1 + .25 * (1 - up)) + crease + .004 * (1 - up ** 6)
    R[-1] = 0
    cone = lathe(turn, R, y + tall * up * np.ones_like(turn))
    bend = smoothstep(.25, 1, up).repeat(len(turn) + 1, 1).ravel()
    cone[0][:, 2] -= lean * bend ** 1.5
    cone[0][:, 0] += .35 * lean * bend ** 2
    cone[0][:, 1] -= .25 * lean * bend ** 2
    P, uv, F, band = tailor.join([(*under, np.full(len(under[0]), FAR)), (*cone, (tall * up).repeat(len(turn) + 1, 1).ravel())])
    first = np.arange(len(turn) + 1)
    P, uv, F, band = tailor.lip(P, uv, F, np.c_[first[:-1], first[1:]], band, depth=.006, thick=.003)
    return Mesh(P, uv, F, band=band), {'hat': True}


@shape
def turban(front=1.652, back=1.60, tall=.04, wide=.025, layers=6):
    """Cloth wound around the head in slanting layers that cross over the forehead."""
    turn, around, base, ring = slanting_ring(front, back, .004, 180)
    crown = V[body.head, 1].max() + tall
    t = np.linspace(0, 1, 80)[:, None]
    lap = t * layers - smoothstep(0, 1, around) * 2.4
    ridge = .0075 * np.abs(np.sin(np.pi * lap)) ** .55 * smoothstep(0, .06, t) * (1 - smoothstep(.8, 1, t))
    rise = np.sin(t * np.pi / 2)
    R = (ring + wide * smoothstep(0, .25, t) + ridge) * np.cos(t * np.pi / 2) ** .62
    H = base + (crown - base) * rise ** 1.15 + ridge * rise
    return Mesh(*lathe(turn, np.r_[ring[None] - .003, R], np.r_[base[None] + .02, H])), {'hat': True}


# --- cloth -------------------------------------------------------------------------------

def rgb(color):
    return np.array([int(color[k:k + 2], 16) for k in (1, 3, 5)], float)


def relief(height, depth):
    """Normal map of a height field that repeats."""
    dx, dy = (np.roll(height, -1, a) - np.roll(height, 1, a) for a in (1, 0))
    n = np.stack([-dx * depth, dy * depth, np.ones_like(height)], -1)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(np.round(n * 127.5 + 127.5).astype(np.uint8))


def noise(size, blur, seed):
    f = np.fft.fft2(np.random.default_rng(seed).normal(size=(size, size)))
    k = np.fft.fftfreq(size)
    out = np.fft.ifft2(f * np.exp(-(k[:, None] ** 2 + k ** 2) * (blur * np.pi) ** 2 * 2)).real
    return out / out.std()


def threads(name):
    """Lightness (mean 1) and relief of a repeating piece of cloth."""
    if name in ('jersey', 'cotton', 'crepe', 'satin'):
        light = np.asarray(Image.open(FORGE / f'fabric-{name}.webp').convert('RGB').resize((256, 256), Image.LANCZOS), np.float32).mean(-1)
        return light / light.mean(), shrink(Image.open(FORGE / f'fabric-{name}_n.webp').convert('RGB'), 256)
    x, y = np.meshgrid(np.arange(256) / 256, np.arange(256) / 256)
    grain = noise(256, 1, 1)
    if name == 'rib':
        h = np.abs(np.sin(np.pi * x * 12)) ** .6
        return 1 + .16 * (h - h.mean()) + .02 * grain, relief(h + .06 * grain, 2.2)
    if name == 'knit':  # rows of stitches, each a V
        u, v = x * 12 % 1, y * 16
        h = np.abs(np.cos(np.pi * (v + np.abs(u - .5) * 1.1))) ** .8 * np.sin(np.pi * u) ** .5 * (.55 + .45 * np.minimum(1, np.abs(u - .5) * 9))
        return 1 + .3 * (h - h.mean()) + .025 * grain, relief(h + .08 * grain, 1.6)
    if name == 'felt':
        h = noise(256, 1.2, 2) + .8 * noise(256, 5, 3)
        return 1 + .035 * h, relief(h * .12, 1.2)
    if name == 'metal':
        h = noise(256, 9, 4)
        return 1 + .03 * h, relief(h * .05, 1)
    raise KeyError(name)


def weave(item):
    """Pictures and drawing groups of an item: per region its colour picture and mask, and the reliefs."""
    names, images, groups = item.get('weaves') or [item['weave']] * len(item['regions']), [], []
    fabrics, reliefs = item.get('fabrics') or [item['fabric']] * len(item['regions']), {}
    for k, (_, color) in enumerate(item['regions']):
        light, bump = threads(names[k])
        out = np.clip(light[..., None] * rgb(color), 0, 255)
        mask = np.zeros((*light.shape, 3), np.uint8)
        mask[..., k] = 255
        if 'print' in item and k == 0:
            on = PRINTS[item['print'][0]](len(light), *item['print'][1:])[..., None]
            other = item['print_region']
            out = out * (1 - on) + np.clip(light[..., None] * rgb(item['regions'][other][1]), 0, 255) * on
            mask = np.zeros_like(mask)
            mask[..., [0]], mask[..., [other]] = 255 * (1 - on), 255 * on
        else:
            mask = mask[:4, :4]
        if names[k] not in reliefs:
            reliefs[names[k]] = len(images)
            images.append(webp(bump, 80))
        groups.append({'image': len(images), 'mask': len(images) + 1, 'cut': 0, 'normal': reliefs[names[k]], 'fabric': fabrics[k], 'sides': 2})
        images += [webp(Image.fromarray(out.astype(np.uint8)), 82), webp(Image.fromarray(mask), lossless=True)]
    return images, groups


def stripes(n, count, share):
    y = np.arange(n) / n * count % 1
    return np.tile((y < share).astype(float)[:, None], (1, n))


def scatter(n, count, r, least, most, apart):
    """Places that keep off each other on a tile that repeats: (offsets of all texels in x and y, size)."""
    x, y = np.meshgrid(np.arange(n), np.arange(n))
    spots = []
    for _ in range(4000):
        p, size = r.uniform(0, n, 2), r.uniform(least, most) * n
        if len(spots) < count and all(np.hypot(*((p - q + n / 2) % n - n / 2)) > apart * (size + s) for q, s in spots):
            spots.append((p, size))
    for (cx, cy), size in spots:
        yield (x - cx + n / 2) % n - n / 2, (y - cy + n / 2) % n - n / 2, size


def flowers(n, count, seed):
    r, out = np.random.default_rng(seed), np.zeros((n, n))
    for dx, dy, size in scatter(n, count, r, .02, .075, 1.12):
        turn, away = np.arctan2(dy, dx) + r.uniform(0, 7), np.hypot(dx, dy)
        if size > .042 * n:
            petals = size * (.5 + .5 * np.abs(np.cos(2.5 * turn)) ** .7)
            shape = np.minimum(petals - away, away - .2 * size)
        else:
            shape = size * np.abs(np.cos(turn)) ** 2.2 - away  # two leaves
        out = np.maximum(out, np.clip(shape + .5, 0, 1))
    return out


def stars(n, count, seed):
    r, out = np.random.default_rng(seed), np.zeros((n, n))
    for dx, dy, size in scatter(n, count, r, .045, .1, 1.5):
        a = np.abs((np.arctan2(dx, -dy) + r.uniform(-.3, .3)) % (2 * np.pi / 5) - np.pi / 5)
        edge = size * np.sin(.314) / np.sin(np.pi - .314 - (np.pi / 5 - a))
        out = np.maximum(out, np.clip(edge - np.hypot(dx, dy) + .5, 0, 1))
    return out


PRINTS = {'stripes': stripes, 'stars': stars, 'flowers': flowers}


def level_uv(P, uv, F, on, hung):
    """uvs in metres for prints: level around trunk and sleeves, and evenly spread. on, hung: which faces are
    sleeves, and which hang below the chest."""
    def flat(P, uv, on, back, hung):
        out = np.c_[np.where(hung, uv[:, 0], np.where(back, -P[:, 0], P[:, 0])), CHEST - P[:, 1]]
        for side, sign in SIDES:
            A, E, H = (body.joint(f'{side}_{b}') for b in ('arm', 'elbow', 'hand'))
            a, b = (E - A) / np.linalg.norm(E - A), (H - E) / np.linalg.norm(H - E)
            here = on & (np.sign(P[:, 0]) == sign)
            Q = P[here]
            t = smoothstep(-.07, .07, (Q - E) @ (a + b) / np.linalg.norm(a + b))
            along = ((Q - A) @ a) * (1 - t) + (np.linalg.norm(E - A) + (Q - E) @ b) * t
            axis = A + np.minimum(along, .27)[:, None] * a + np.maximum(along - .27, 0)[:, None] * b
            up = np.cross([0, 0, 1], a)
            turn = np.arctan2((Q - axis)[:, 2], (Q - axis) @ up)  # splits below the arm
            turn += 2 * np.pi * (((turn < -2) & back[here]).astype(int) - ((turn > 2) & ~back[here]))
            out[here] = np.c_[turn * .06, along]
        return out
    corner = F.ravel()
    on, hung = np.repeat(on, 3), np.repeat(hung, 3)
    middle = np.repeat(P[F].mean(1), 3, 0)
    n = np.repeat(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])[:, 2], 3)
    whole = flat(middle, uv[corner], on, np.zeros(len(on), bool), hung)
    back = np.where(on, whole[:, 0] > 0, n < 0)
    pairs, inv = np.unique(np.c_[corner, on, back, hung], axis=0, return_inverse=True)
    v = pairs[:, 0]
    return v, flat(P[v], uv[v], pairs[:, 1] > 0, pairs[:, 2] > 0, pairs[:, 3] > 0), inv.reshape(-1, 3)


# --- items -------------------------------------------------------------------------------

def side_of_sleeve(P):
    """1 for the left sleeve, -1 for the right one, 0 for the rest."""
    _, i = tailor.cKDTree(V[ext]).query(P, k=4)
    arm = (body.arm_share[ext][i] > .5).mean(1) >= .5
    return np.where(arm, np.sign(P[:, 0]), 0).astype(int)


def build(item):
    how = dict(item['cut'])
    m, kind = SHAPES[how.pop('shape')](**how)
    for name, width, *_ in (*item.get('trims', ()), *([('arm', 0)] if 'print' in item and 'arm' in m.values else ())):
        m.split(name, width)
    P, uv, F = m.P, m.uv, m.F
    region = np.zeros(len(F), int)
    for name, width, k in item.get('trims', ()):
        region[m.faces(name, width)] = k
    skirt = kind.get('skirt', False)
    if kind.get('hat'):
        links = tailor.on_head(body, P)
        hides = tailor.under_hat(body, P, F) if item.get('hides', True) else None
    else:
        sleeve = side_of_sleeve(P) if kind.get('sleeves', True) else np.zeros(len(P), int)
        legs = m.values['side'].round().astype(int) if kind.get('legs') else None
        first, same = tailor.weld(P)
        P = tailor.clear(body, P, F, item.get('gap', .003), sleeve, skirt, legs)[first][same]
        links = tailor.bind(body, P, F, sleeve, skirt, legs)
        if skirt:
            links = tailor.swing(body, P, links, item.get('swing', 1 - 1.6 * how.get('flare', 0)))
        hides = hidden_skin(body.host, P, F, **({'reach': .8, 'rim': .03, 'skirt': True} if skirt else {'reach': .1}))
    if 'print' in item and 'hung' in m.values:
        on = ~m.faces('arm', 0) if 'arm' in m.values else np.zeros(len(F), bool)
        v, uv, F = level_uv(P, uv, F, on, ~m.faces('hung', 1))
        P, links = P[v], {k: a[v] for k, a in links.items()}
    images, looks = weave(item)
    order = np.argsort(region, kind='stable')
    groups = [{'start': int(3 * (region < k).sum()), 'count': int(3 * (region == k).sum()), **look}
              for k, look in enumerate(looks) if (region == k).any()]
    for k in ('bindWeight', 'skinWeight'):  # 8 bits are plenty and pack far better
        q = np.round(links[k] / 257).astype(np.int64)
        q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)
        links[k] = (q * 257).astype(np.uint16)
    meta = {'id': item['id'], 'layer': item['layer'], 'groups': groups, 'mask': looks[0]['mask'],
            'regions': [{'name': n, 'color': c} for n, c in item['regions']]}
    meta |= {k: item[k] for k in ('hair', 'rigid') if k in item}
    grid = 2 ** 14
    size = save_bound(FOLDER / f"{item['id']}.pak", meta, np.round(P * grid) / grid, np.round(uv / item['tile'] * 4096) / 4096,
                      F[order], links, hides, images)
    print(f"{item['id']}: {len(P)} vertices, {len(F)} triangles, {size / 1e3:.0f} kB, {0 if hides is None else hides.sum()} hidden", flush=True)


def catalogue():
    out = [{'id': i['id'], 'name': i['name'], 'slot': i['slot'], 'layer': i['layer'], 'keywords': i['words'],
            'gender': i.get('gender', 'any'), 'regions': [{'name': n, 'color': c} for n, c in i['regions']], 'style': i['style'],
            'source': 'Made on the GNM body', 'author': 'This project, weaves from HumanForge', 'license': 'Apache-2.0 and CC0-1.0',
            'url': 'https://github.com/abdulrehman043/humanforge'} for i in ITEMS]
    dump_json(FOLDER / '_made.json', out)
    print(len(out), 'items')


on = body.tri[(np.abs(V[body.vmap[body.tri]][..., 1] - 1.1) < .3).all(1) & (X[body.vmap[body.tri]] < .25).all(1)]
e1, e2 = body.uv[on[:, 1]] - body.uv[on[:, 0]], body.uv[on[:, 2]] - body.uv[on[:, 0]]
Q = V[body.vmap]
body.scale = np.sqrt(np.linalg.norm(np.cross(Q[on[:, 1]] - Q[on[:, 0]], Q[on[:, 2]] - Q[on[:, 0]]), axis=1).sum()
                     / np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum())  # metres per uv unit

if __name__ == '__main__':
    chosen = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--catalogue' not in sys.argv:
        for item in ITEMS:
            if not chosen or item['id'] in chosen:
                build(item)
    if not chosen or '--catalogue' in sys.argv:
        catalogue()
