"""Clothes that are made from scratch: basics cut from the body, dresses, robes, hats.

    python pipeline/s27_wear_made.py [id ...]     builds all, or only the given items
    python pipeline/s27_wear_made.py --catalogue  only rewrites _made.json

made_items.py lists them; tailor.py has the scissors.
"""
import copy
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

import tailor
from bind import Host, save_bound
from common import OUT, SRC, Surface, dump_json, smoothstep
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
        v = np.where(np.abs(v) < 2e-5, 0, v)
        if ((v[self.F] < 0).any(1) & (v[self.F] > 0).any(1)).any():
            self.P, self.uv, self.F, _, *more = tailor.split(self.P, self.uv, self.F, v, *self.values.values())
            self.values = dict(zip(self.values, more))

    def tidy(self, cell=4e-4):
        """Joins what many cuts have left double, and drops the slivers between them."""
        _, first, spot = np.unique(np.round(self.P / cell).astype(int), axis=0, return_index=True, return_inverse=True)
        key = np.c_[spot.ravel(), np.round(self.uv / cell / 2).astype(int)]
        _, keep, at = np.unique(key, axis=0, return_index=True, return_inverse=True)
        self.P, self.uv, F = self.P[first][spot.ravel()][keep], self.uv[keep], at.ravel()[self.F]
        self.values = {k: v[keep] for k, v in self.values.items()}
        same = spot.ravel()[keep][F]
        self.F = F[(same[:, 0] != same[:, 1]) & (same[:, 1] != same[:, 2]) & (same[:, 2] != same[:, 0])]

    def faces(self, name, width):
        return self.values[name][self.F].mean(1) < width


def shirt(neck, sleeve=None, hem=.82, ease=.012, taper=.18, flare=0, wave=None, shoulder=.145, close=.006, cuff=0,
          cuff_width=.09, droop=0, straight=False, tight=0, bridge=14, belt=None, repeat=.05):
    """A shirt, dress or robe: shoulders and sleeves cut from the body, the rest hanging from the chest.

    sleeve: its length in metres down the arm, or None; close: distance from the skin at the shoulders; cuff: metres by
    which a sleeve stands wider off the arm at its end; straight: it widens evenly on the way; droop: more of that below
    the arm; tight: metres closer in the last inch (ribbed cuffs); belt: (from, to, thickness);
    repeat: metres after which a print starts anew."""
    trunk = ext & ~body.head & (~body.arms if sleeve is not None else True)
    level = np.where(np.abs(Y - CHEST) < .004, CHEST, Y)  # the cut goes through skin points close by, not just past them
    f, thick, cuffs = np.where(trunk, np.minimum(neck, level - CHEST), -1), np.full(len(V), close), np.full(len(V), FAR)
    if sleeve is None:
        holes = shoulder + (.215 - shoulder) * (NECK[1] + .02 - Y) / (NECK[1] + .02 - CHEST) - X
        holes = np.minimum(holes, (.25 - body.arm_share) * .12)
        f, cuffs = np.minimum(f, holes), np.where(trunk, holes, FAR)
    else:
        cuffs = np.where(body.arms, arm_field(sleeve), FAR)
        f = np.where(body.arms, np.minimum(neck, cuffs), f)
        thick = thick - np.where(cuffs < .06, tight * (1 - smoothstep(.035, .06, cuffs)), 0)
    P, uv, F, rims, (height, arms, necks, cuffs) = tailor.cut(body, f, thick, bridge, values=(level, body.arm_share, neck, cuffs))
    if cuff:
        P = open_sleeves(P, sleeve, cuff, cuff_width, droop, straight)
    middle = body.ext & ~body.arms
    share = (1 - smoothstep(CHEST + .02, CHEST + .15, P[:, 1])) * (1 - smoothstep(.15, .5, arms))
    centre = np.array([0, .025])
    P = tailor.loosen(body, P, share, middle, lambda y: np.tile(centre, (len(np.atleast_1d(y)), 1)),
                      at(ease, np.array([CHEST]))[0] if callable(ease) else ease, at(taper, CHEST))
    low = (np.abs(height - CHEST) < 1e-6) & (arms < .9)  # the elbow is as high as the chest
    P[low, 1] = CHEST
    hanging = low[rims].all(1)
    ring = tailor.ring_of(body, P, rims[hanging])
    upper = tailor.lip(P, uv * body.scale, F, rims[~hanging], necks, cuffs, np.full(len(P), FAR), arms - .5, np.zeros(len(P)),
                       depth=.014 if sleeve else .007)
    stops = () if belt is None else (belt[0] - .001, belt[0], belt[1], belt[1] + .001)
    y = heights(CHEST, hem, stops)
    lower = tailor.hang(body, y, P[ring], ease=at(ease, y), taper=at(taper, y), flare=at(flare, y), wave=wave,
                        bands=() if belt is None else (belt,), repeat=repeat)
    far = np.full(len(lower[0]), FAR)
    P, uv, F, necks, cuffs, hems, arms, hung = tailor.join([upper, (*lower, far, far, lower[0][:, 1] - hem, -far, far)])
    P = tailor.smooth(P, F, np.where((necks > .01) & (cuffs > .01) & (np.abs(P[:, 1] - CHEST) < .08), 1 - np.abs(P[:, 1] - CHEST) / .08, 0))
    waist = np.full(len(P), FAR) if belt is None else np.abs(P[:, 1] - (belt[0] + belt[1]) / 2)
    return Mesh(P, uv, F, neck=necks, sleeve=cuffs, hem=hems, belt=np.where(hems < FAR / 2, waist, FAR), arm=arms, hung=hung)


def open_sleeves(P, sleeve, cuff, cuff_width, droop, straight):
    """Moves sleeves away from the middle of the arm, by `cuff` metres at their end. straight: they widen evenly all the way
    down and span the hollow of the elbow, else they widen only near the cuff."""
    P, round_ = P.copy(), .12
    for side, sign in SIDES:
        shoulder, elbow, hand = (body.joint(f'{side}_{j}') for j in ('arm', 'elbow', 'hand'))
        bend = np.linalg.norm(elbow - shoulder)
        upper, lower = (elbow - shoulder) / bend, (hand - elbow) / np.linalg.norm(hand - elbow)
        on = np.where((np.sign(P[:, 0]) == sign) & ((P - shoulder) @ upper > 0) & (sign * (P - shoulder)[:, 0] > -.03))[0]
        Q = P[on]
        t = smoothstep(-.09, .09, (Q - elbow) @ (upper + lower) / np.linalg.norm(upper + lower))
        down = ((Q - shoulder) @ upper) * (1 - t) + (bend + (Q - elbow) @ lower) * t
        p = np.clip((down - bend) / round_ / 2 + .5, 0, 1)[:, None]  # the middle runs round the elbow in an arc
        past = (np.abs(down - bend) - round_).clip(0)[:, None]
        middle = elbow - upper * (round_ * (1 - p) ** 2 + past * (p == 0)) + lower * (round_ * p ** 2 + past * (p == 1))
        axis = upper * (1 - p) + lower * p
        axis /= np.linalg.norm(axis, axis=1, keepdims=True)
        left, away = np.clip((sleeve - down) / cuff_width, 0, 1)[:, None], down[:, None]
        wide = cuff * ((1 - left) ** 1.3 if straight else 1 - smoothstep(0, 1, left))
        d = Q - middle
        along = (d * axis).sum(1, keepdims=True) * axis
        d -= along
        r = np.linalg.norm(d, axis=1, keepdims=True)
        d /= r
        if straight:
            r += np.logaddexp(0, (.054 - r) / .006) * .006 * smoothstep(.04, .2, away)
        else:
            r += np.maximum(.036 - r, 0) * (1 - smoothstep(0, .1, sleeve - away))
        below = (np.hypot(d[:, 1:2], .4) - d[:, 1:2]) / 2  # without a crease at the height of the arm
        P[on] = middle + along + d * (r + wide * (1 + droop * below))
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
                 cuff=cuff, cuff_width=.4, droop=droop, straight=True, **more), {'skirt': True}


@shape
def skirt(waist=1.03, hem=.5, ease=.006, taper=1, flare=.18, fold=None, pleats=None, band=.032, columns=144, repeat=.05):
    """fold, pleats: (how many, how deep in metres at the hem)."""
    wave = None
    if fold:
        wave = (lambda a: tailor.folds(a, fold[0], 7)), ramp((hem, fold[1]), (.98, 0))
    if pleats:
        columns = pleats[0] * 8
        wave = (lambda a: tailor.pleats(a, pleats[0])), ramp((hem, pleats[1]), (.85, .012), (waist - band, .002), (waist - band + .001, 0))
    y = heights(waist, hem, (waist - band, waist - band - .001))
    P, uv, F = tailor.hang(body, y, None, ease=ease, taper=taper, flare=ramp((0, flare), (.86, flare), (.92, 0))(y), wave=wave,
                           bands=[(waist - band, waist, .003)], columns=columns, repeat=repeat)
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


def limb_axes():
    """Sideways and forward distance of the skin from the axis of the arm, or of leg and trunk, in metres."""
    out, fore = np.zeros(len(V)), np.zeros(len(V))
    for side, sign in SIDES:
        A, B, C = (body.joint(f'{side}_{j}') for j in ('arm', 'elbow', 'hand'))
        s, bend = body.sleeve(side), np.linalg.norm(B - A)
        upper = (s < bend)[:, None]
        way = np.where(upper, (B - A) / bend, (C - B) / np.linalg.norm(C - B))
        axis = np.where(upper, A + way * s[:, None], B + way * (s - bend)[:, None])
        up = np.stack([-way[:, 1], way[:, 0], 0 * s], -1) * sign
        on = body.arm[side]
        out[on], fore[on] = ((V - axis) * up).sum(1)[on], (V - axis)[on, 2]
    rest = ~body.arms
    y = [FOOT[1], KNEE[1], LEG[1], 1.3]
    out[rest] = (X - np.interp(Y, y, [abs(FOOT[0]), abs(KNEE[0]), abs(LEG[0]), 0]))[rest]
    fore[rest] = (Z - np.interp(Y, y, [FOOT[2] + .01, KNEE[2], LEG[2], .01]))[rest]
    return out, fore


@shape
def neon(neck='stand', sleeve=.505, hem=.09, close=.0028):
    """Skin-tight, with bright lines down the limbs, over the chest and around the joints."""
    collar, down = neckline(neck), np.max([np.where(body.arm[s], body.sleeve(s), 0) for s, _ in SIDES], 0)
    cuffs = np.where(body.arms, sleeve - down, FAR)
    out, fore = limb_axes()
    always, front = np.full(len(V), 1.), .2 - X
    lines = [(fore, .0042, out), ((Y - 1.13 - 1.3 * X) * .61, .0045, front),
             (np.where(body.arms, down - .2, FAR), .0042, always),
             (Y - .57 + FAR * body.arms, .0042, always)]
    values = np.sign(V[:, 0]) * (Y < body.crotch - .02), collar, cuffs, Y - hem, *(a for d, _, on in lines for a in (d, on))
    P, uv, F, rims, values = tailor.cut(body, np.where(ext & ~body.head, np.min([collar, cuffs, Y - hem], 0), -1), close, 10, values=values)
    P, uv, F, *values = tailor.lip(P, uv * body.scale, F, rims, *values, depth=.01, thick=.0015)
    m = Mesh(P, uv, F, **{str(k): a for k, a in enumerate(values)})
    for k, (_, wide, _) in enumerate(lines):
        for name, at_ in ((4 + 2 * k, -wide), (4 + 2 * k, wide), (5 + 2 * k, 0)):
            m.split(str(name), at_)
    for name in '123':
        m.split(name, .005)
    m.tidy()
    side, neck, sleeves, hems, *rest = m.values.values()
    light = np.min([np.where(on >= -1e-6, np.abs(d) - w - 5e-5, FAR) for d, on, (_, w, _) in zip(rest[::2], rest[1::2], lines)], 0)
    m.values = {'side': np.round(side), 'light': np.minimum(light, np.minimum(np.minimum(neck, sleeves), hems) - .005)}
    return m, {'legs': True}


@shape
def spacesuit(neck='stand', hem=.075, thick=.02):
    """A padded suit with gloves, a stiff collar, a panel on the chest and rings of folds at the joints."""
    collar, down = neckline(neck), np.max([np.where(body.arm[s], body.sleeve(s), 0) for s, _ in SIDES], 0)
    glove = np.where(body.arms, .5 - down, FAR)
    plate = np.where((Z > 0) & ~body.arms, both(X - .075, np.abs(Y - 1.245) - .055), FAR)
    leg = np.where(body.arms, FAR, Y)
    trunk = 1 + .5 * ~body.arms * smoothstep(.55, .75, Y)
    padding = trunk * thick * smoothstep(-.005, .05, glove) * (1 - .7 * (1 - smoothstep(.0, .06, collar))) * (.75 + .25 * smoothstep(.0, .1, Y - hem))
    padding = padding + .002
    for _ in range(3):
        padding = body.blur @ padding
    values = np.sign(V[:, 0]) * (Y < body.crotch - .02), collar, Y - hem, glove, plate, np.where(body.arms, down, -1), leg
    P, uv, F, rims, values = tailor.cut(body, np.where(ext & ~body.head, np.minimum(collar, Y - hem), -1), padding, 14, values=values)
    P, uv, F, side, neck, hems, glove, plate, arm, leg = tailor.lip(P, uv * body.scale, F, rims, *values, depth=.012, thick=.003)
    m = Mesh(P, uv, F, side=np.round(side), neck=neck, hem=hems, glove=glove, plate=plate, arm=arm, leg=leg)
    folds = (('arm', .2, .37), ('leg', .4, .56), ('arm', .035, .1))
    for name, a, b in folds:
        for w in np.arange(a, b + .001, .0085):
            m.split(name, w)
    for name, w in (('plate', 0), ('plate', -.004), ('glove', 0), ('glove', .012), ('neck', .024), ('neck', .03), ('hem', .02), ('arm', .139), ('arm', .161), ('leg', .651), ('leg', .679), ('leg', .995), ('leg', 1.025)):
        m.split(name, w)
    m.tidy()
    first, at_ = tailor.weld(m.P)
    n = tailor.vertex_normals(m.P[first], at_[m.F])
    n = (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9))[at_]
    v, rise = m.values, np.zeros(len(m.P))
    for name, a, b in folds:
        on = smoothstep(a - .001, a + .017, v[name]) * (1 - smoothstep(b - .017, b + .001, v[name]))
        rise += on * .0055 * np.cos(np.pi * (v[name] - a) / .017)
    rise += .007 * (1 - smoothstep(-.004, 0, v['plate'])) + .004 * (v['neck'] < .0241) + .005 * (np.abs(v['leg'] - 1.01) < .0151) + .004 * ((v['glove'] > -1e-6) & (v['glove'] < .0121))
    rise = rise[first][at_]
    m.P = m.P + n * rise[:, None]
    v['band'] = np.minimum(np.abs(v['arm'] - .15) - .011, np.abs(v['leg'] - .665) - .014) - 5e-5
    v['trim'] = np.min([v['glove'] - .012, v['plate'], v['neck'] - .024, np.abs(v['leg'] - 1.01) - .015], 0) - 5e-5
    return m, {'legs': True}


@shape
def cape(hem=.42, flare=.14, wide=.25, shoulder=.175, fold=(5, .035), gap=.016, columns=97, rows=46):
    """Closed with a brooch at the neck, over the shoulders and down behind the arms, which stay free. Seen from above,
    each column runs from the collar out to the shoulder and round to the back; from the side it is a string pulled taut
    over whatever skin lies below. wide: half the width at the hem, shoulder: how far out the edge passes."""
    centre = np.array([0, NECK[2] - .01])
    on = V[ext & ~body.head & (body.arm_share < .6) & (Y > .8) & (Y < NECK[1] + .052)]  # the shoulders, not the neck
    top = lambda z: np.interp(z, [-.07, .05], [NECK[1] + .078, NECK[1] + .016])  # the collar lies higher behind than in front
    neck = V[ext & (np.abs(Y - top(Z)) < .012) & (np.hypot(X, Z - centre[1]) < .09)]
    side, falls = np.linspace(-1, 1, columns), np.linspace(0, 1, rows)
    P = np.zeros((rows, columns, 3))
    for k, u in enumerate(side):
        v, sign, turn = abs(u), 1 if u > 0 else -1, np.pi * 1.06 * abs(u) ** .8  # 0 is behind; in front the two ends cross under the brooch
        out = np.array([np.sin(turn), -np.cos(turn)])
        start = centre + out * (np.quantile((neck[:, [0, 2]] * [sign, 1] - centre) @ out, .985) + .008)
        far = np.array([wide * v, -.62])
        bend = np.array([shoulder * 1.32 * v ** .7, .06 * v ** 2 - .12 * (1 - v ** 2)])
        s = np.linspace(0, 1, 200)[:, None]
        ground = (1 - s) ** 3 * start + 3 * s * (1 - s) ** 2 * bend + 3 * s ** 2 * (1 - s) * (far * [1, .3]) + s ** 3 * far
        long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ground, axis=0), axis=1))]
        away, spot = tailor.cKDTree(ground).query(on[:, [0, 2]] * [sign, 1])
        near = (away < .012) & (spot > 3)
        r, y = np.r_[0, long[spot[near]] + gap], np.r_[top(start[1]), on[near, 1] + gap * .7]
        lift = np.arange(0, 1.5, .01)  # directions of the string
        reach = np.max(np.sin(lift) * r[:, None] + np.cos(lift) * y[:, None], 0)
        path = [(0, y[0])]
        for i in range(len(lift) - 1):
            A = np.array([[np.sin(lift[i]), np.cos(lift[i])], [np.sin(lift[i + 1]), np.cos(lift[i + 1])]])
            p = np.linalg.solve(A, reach[i:i + 2])
            if p[0] > path[-1][0] + 1e-6:
                path.append(tuple(p))
        path.append((path[-1][0] + flare * (path[-1][1] - hem), hem))
        path = np.array(path)
        down = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        r, h = (np.interp(falls * down[-1], down, path[:, i]) for i in (0, 1))
        P[:, k] = np.c_[sign * np.interp(r, long, ground[:, 0]), h, np.interp(r, long, ground[:, 1])]
    P = ndi.gaussian_filter(P, (.8, 1.5, 0), mode='nearest')
    P[..., 2] -= fold[1] * smoothstep(.2, 1, falls)[:, None] * (tailor.folds(side * np.pi, fold[0], 11) + 1) * .5
    P[-1, :, 1], clasp = hem, P[1, 0]
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]
    uv = np.stack(np.broadcast_arrays(side[None] * .7, -along[:, None]), -1)
    i = (np.arange(rows - 1)[:, None] * columns + np.arange(columns - 1)).ravel()
    F = np.r_[np.c_[i, i + 1, i + columns], np.c_[i + 1, i + columns + 1, i + columns]]
    P, uv = P.reshape(-1, 3), uv.reshape(-1, 2)
    P, uv, F = tailor.lip(P, uv, F, tailor.edges(P, F), depth=.012, thick=.004)
    parts = [(P, uv, F, np.full(len(P), 1.0))]
    parts.append(ball(0, clasp[2] - HEAD_Z + .004, clasp[1] - .004, .015, -1))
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
def cowboy_hat(y=1.654, tall=.118, brim=.082, curl=.062):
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
def tricorn(y=1.654, tall=.09, brim=.1):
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
def crown(y=1.662, tall=.03, points=8, rise=.04):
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


def ball(turn, r, y, size, value, columns=10, rows=6):
    a, b = np.linspace(0, 2 * np.pi, columns + 1), np.linspace(0, np.pi, rows + 1)[:, None]
    P = np.stack(np.broadcast_arrays(np.sin(b) * np.sin(a), np.cos(b), np.sin(b) * np.cos(a)), -1) * size
    P = P + [r * np.sin(turn), y, HEAD_Z + r * np.cos(turn)]
    n = columns + 1
    i = (np.arange(rows)[:, None] * n + np.arange(columns)).ravel()
    F = np.r_[np.c_[i, i + n, i + 1], np.c_[i + 1, i + n, i + n + 1]]
    return P.reshape(-1, 3), np.zeros((n * (rows + 1), 2)), F, np.full(n * (rows + 1), float(value))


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
def beanie(front=1.64, back=1.585, fold=.05, tall=.024):
    turn, around, base, ring = slanting_ring(front, back, .004, 96)
    crown = V[body.head, 1].max() + tall
    a = np.linspace(-np.pi, 0, 7)[:, None]
    lower = np.r_[ring + .006 + .006 * np.cos(a)], np.r_[base + .006 * np.sin(a)]
    side = np.linspace(.12, 1, 6)[:, None]
    a = np.linspace(0, np.pi * .8, 6)[1:, None]
    t = np.linspace(.12, 1, 26)[:, None]
    # above the fold it stands off the head a little and closes in a round top
    dome = (ring + .008 + .006 * np.sin(np.pi * np.minimum(t * 1.6, 1))) * np.maximum(1 - t ** 2.7, 0) ** .5
    R = np.r_[lower[0], np.tile(ring + .012, (6, 1)), ring + .007 + .005 * np.cos(a), dome]
    H = np.r_[lower[1], base + (fold - .005) * side, base + fold - .005 + .005 * np.sin(a),
              base + fold - .012 + (crown - base - fold + .012) * (t - .12) / .88 + .012 * np.cos(np.pi * around) * -np.sin(np.pi * t)]
    return Mesh(*lathe(turn, R, H)), {'hat': True}


@shape
def pointed_hat(y=1.657, tall=.3, brim=.085, lean=.07, repeat=.05):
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
    around = cone[1][:, 0].max()
    cone[1][:, 0] *= max(np.round(around / repeat), 1) * repeat / around  # no star is cut in two at the seam
    bend = smoothstep(.25, 1, up).repeat(len(turn) + 1, 1).ravel()
    cone[0][:, 2] -= lean * bend ** 1.5
    cone[0][:, 0] += .35 * lean * bend ** 2
    cone[0][:, 1] -= .25 * lean * bend ** 2
    P, uv, F, band = tailor.join([(*under, np.full(len(under[0]), FAR)), (*cone, (tall * up).repeat(len(turn) + 1, 1).ravel())])
    first = np.arange(len(turn) + 1)
    P, uv, F, band = tailor.lip(P, uv, F, np.c_[first[:-1], first[1:]], band, depth=.006, thick=.003)
    return Mesh(P, uv, F, band=band), {'hat': True}


@shape
def turban(front=1.647, back=1.592, tall=.052, wide=.016, layers=6, thick=.0045):
    """Cloth wound around the head. The folds climb from both sides to the forehead, where those of one side lie
    between those of the other."""
    turn, around, base, ring = slanting_ring(front, back, .004, 168)
    crown = V[body.head, 1].max() + tall
    t = np.linspace(0, 1, 84)[:, None]
    wound = 0
    for side in (1, -1):
        share = smoothstep(-.12, .12, side * np.sin(turn))
        for k in range(layers):
            fold = (k + .75 + side * .25 * (1 - smoothstep(.45, 1, around))) / (layers + .9) - .24 * smoothstep(.03, .62, around)
            depth = (fold - t) / .016
            wound = wound + share * thick * (smoothstep(-.4, .4, depth) + .55 * np.exp(-((depth - 1) / 1.1) ** 2))
    R = (ring + .001 + wide * np.sin(np.pi * t * .9) + wound * smoothstep(-.01, .03, t)) * np.maximum(1 - t ** 2.5, 0) ** .52
    H = base + (crown - base) * t ** .93 + wound * .5 * t
    return Mesh(*lathe(turn, np.r_[ring[None] - .003, R], np.r_[base[None] + .02, H])), {'hat': True}


@shape
def bucket_hat(front=1.655, back=1.625, tall=.014, brim=.05):
    turn, _, base, ring = slanting_ring(front, back, .008, 96)
    crown = V[body.head, 1].max() + tall
    t = np.linspace(1, 0, 11)[:, None]
    wave = .003 * np.sin(3 * turn + 1) + .002 * np.sin(5 * turn)
    seam = .0004 * np.cos(t * 2 * np.pi * 5)  # rows of stitches
    under = lathe(turn, ring + brim * .86 * t, base - brim * .6 * t ** 1.15 + wave * t ** 2 + seam)
    up = np.linspace(0, 1, 9)[:, None]
    a = np.linspace(0, np.pi / 2, 5)[1:, None]
    top = ring * .86
    R = np.r_[ring - (ring - top) * up ** 1.6, top - .012 + .012 * np.cos(a), (top - .012) * np.array([.85, .6, .3, 0])[:, None]]
    H = np.r_[base + (crown - .012 - base) * up, crown - .012 + .012 * np.sin(a) * np.ones_like(turn), crown + np.array([.002, .004, .005, .005])[:, None] * np.ones_like(turn)]
    dome = lathe(turn, R, H)
    P, uv, F, band = tailor.join([(*under, np.full(len(under[0]), FAR)), (*dome, dome[0][:, 1] - np.interp(np.arctan2(dome[0][:, 0], dome[0][:, 2] - HEAD_Z), turn, base, period=2 * np.pi))])
    first = np.arange(len(turn) + 1)
    P, uv, F, band = tailor.lip(P, uv, F, np.c_[first[:-1], first[1:]], band, depth=.006, thick=.0025)
    return Mesh(P, uv, F, band=band), {'hat': True}


@shape
def santa_hat(front=1.648, back=1.6, fur=.042, long=.345):
    """A soft cone that falls over to one side, a border of fur and a bobble."""
    turn, _, base, ring = slanting_ring(front, back, .006, 96)
    a = np.linspace(-np.pi * .95, np.pi * .95, 15)[:, None]
    rough = np.random.default_rng(5)
    tuft = ndi.gaussian_filter(rough.normal(size=(15, len(turn))), .8, mode='wrap') * .0042
    border = lathe(turn, ring + .004 + (.011 + tuft) * np.cos(a), base + fur / 2 + (fur / 2 + tuft) * np.sin(a))
    u = np.linspace(0, 1, 56)[:, None]
    bend = np.radians(174) * smoothstep(.15, .53, u)
    step = long * np.diff(u, axis=0, prepend=0)
    way = np.cumsum(np.c_[np.sin(bend) * .8 * step, np.cos(bend) * step, -np.sin(bend) * .6 * step], 0)
    creases = ndi.gaussian_filter(rough.normal(size=(56, len(turn))), (1.6, 9), mode=('nearest', 'wrap')) * .02 * smoothstep(.12, .35, u) * (1 - smoothstep(.9, 1, u))
    r = (ring + .002) * np.maximum(1 - u, 0) ** 1.15 + .016 * smoothstep(0, .5, u) + creases
    out, up = r[..., None] * np.stack([np.sin(turn), np.zeros_like(turn), np.cos(turn)], -1), np.stack([np.sin(bend) * .8, np.cos(bend), -np.sin(bend) * .6], -1)
    side = np.array([.8, 0, -.6])
    lean = (out @ side)[..., None]  # each ring stands at right angles to the way the cone goes
    out = out - lean * side + lean * (np.cos(bend)[..., None] * side - np.sin(bend)[..., None] * [0, 1, 0])
    cone = lathe(turn, r, u * long * np.ones_like(turn))
    P = out + way[:, None] + [0, 0, HEAD_Z]
    P[..., 1] += (base + fur * .6) * (1 - smoothstep(0, .3, u)) + (base.mean() + fur * .6) * smoothstep(0, .3, u)
    P = np.concatenate([P, P[:, :1]], 1).reshape(-1, 3)
    bobble, b_uv, b_F, _ = ball(0, 0, 0, 1, 0, 24, 16)
    n = bobble - [0, 0, HEAD_Z]
    lumps = ndi.gaussian_filter(rough.normal(size=(17, 25)), .7, mode='wrap')
    lumps[:, -1], lumps[[0, -1]] = lumps[:, 0], 0
    tip = P.reshape(56, -1, 3)[-1].mean(0)
    bobble = n * (.026 + .0022 * lumps.ravel()[:, None]) + tip + up[-1, 0] * .016
    P, uv, F, white = tailor.join([(P, cone[1], cone[2], np.full(len(P), FAR)), (*border, np.full(len(border[0]), -1.)), (bobble, n[:, :2] * .04, b_F, np.full(len(n), -1.))])
    return Mesh(P, uv, F, white=white), {'hat': True}


@shape
def visor(y=1.605, tall=.042, wide=.086, deep=.1, back=.012):
    """A curved shield in front of the eyes with a bright edge above and below, on two arms."""
    s = np.linspace(-1.03, 1.03, 55)
    x, z = wide * np.sin(s), .052 + deep * np.cos(s) ** .8
    nose = np.exp(-(x / .017) ** 2)
    low, high = y - tall / 2 + .017 * nose, y + tall / 2 - .003 * np.cos(2.6 * s)
    parts = []

    def shield(out, thick, a, b, rows, value):
        """Both sides and the edges of a curved plate between the heights a and b."""
        t = np.linspace(0, 1, rows)[:, None]
        n = np.stack([np.sin(s), np.zeros_like(s), np.cos(s) * wide / deep], -1)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        line = np.stack([x, np.zeros_like(x), z], -1)
        faces = [line + n * k for k in (out, out - thick)]
        rowsP = np.concatenate([faces[0] + np.stack([0 * x, h, 0 * x], -1) for h in (a + (b - a) * t)]
                               + [faces[1] + np.stack([0 * x, h, 0 * x], -1) for h in (b + (a - b) * t)] + [faces[0] + np.stack([0 * x, a, 0 * x], -1)])
        m, k = len(rowsP) // len(s), len(s)
        i = (np.arange(m - 1)[:, None] * k + np.arange(k - 1)).ravel()
        F = np.r_[np.c_[i, i + 1, i + k], np.c_[i + 1, i + k + 1, i + k]]
        ends = [[r * k + e for r in range(m - 1)] for e in (0, k - 1)]
        F = np.r_[F, [[e[0], e[j], e[j + 1]] for e in ends for j in range(1, len(e) - 1)]]
        parts.append((rowsP, np.zeros((len(rowsP), 2)), F, np.full(len(rowsP), float(value))))
    shield(0, .0022, low, high, 6, FAR)
    shield(.0014, .005, low - .0035, low + .0012, 2, -1)
    shield(.0014, .005, high - .0012, high + .0035, 2, -1)
    for side in (1, -1):
        t = np.linspace(0, 1, 9)[:, None]
        a = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]) * [.0016, 1]
        end = np.array([x[-1], z[-1]])
        cx = end[0] + (wide * .925 - end[0]) * smoothstep(0, .4, t) + .0035 * np.sin(np.pi * t) - .001 * t
        cz, half = end[1] + .004 + (back - end[1] - .004) * t, .008 * (1 - t) ** 2 + .0045
        P = np.stack([cx + a[:, 0], y - .006 * t ** 3 + half * a[:, 1], np.broadcast_to(cz, (9, 5))], -1) * [side, 1, 1]
        i = (np.arange(8)[:, None] * 5 + np.arange(4)).ravel()
        F = np.r_[np.c_[i, i + 1, i + 5], np.c_[i + 1, i + 6, i + 5], [[0, 1, 2], [0, 2, 3], [40, 41, 42], [40, 42, 43]]]
        parts.append((P.reshape(-1, 3), np.zeros((45, 2)), F, np.full(45, FAR)))
    P, uv, F, light = tailor.join(parts)
    return Mesh(P, uv, F, light=light), {'glasses': True}


def tube(path, r, columns=8):
    """A round wire along a path that never runs straight up."""
    path = np.asarray(path, float)
    way = np.gradient(path, axis=0)
    if np.allclose(path[0], path[-1]):
        way[0] = way[-1] = path[1] - path[-2]
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    side = np.cross(way, np.array([0, 0, 1.]) if np.ptp(path[:, 2]) < .02 else np.array([0, 1., 0]))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    a = np.linspace(0, 2 * np.pi, columns + 1)[:, None]
    P = path[:, None] + r * (np.cos(a) * side[:, None] + np.sin(a) * np.cross(way, side)[:, None])
    i = (np.arange(len(path) - 1)[:, None] * (columns + 1) + np.arange(columns)).ravel()
    F = np.r_[np.c_[i, i + 1, i + columns + 1], np.c_[i + 1, i + columns + 2, i + columns + 1]]
    return P.reshape(-1, 3), np.zeros((P.shape[0] * P.shape[1], 2)), F


@shape
def round_glasses(y=1.598, r=.0245, apart=.0345, front=.139, wire=.0011):
    """Two round lenses in thin wire, a curved bridge and arms that bend down behind the ears."""
    parts = []

    def flat(x):
        return front - 1.1 * np.abs(x) ** 2  # both lenses lean back a little towards the temples
    a = np.linspace(0, 2 * np.pi, 49)
    for side in (1, -1):
        ring = np.stack([side * (apart + r * np.cos(a)), y + r * np.sin(a), flat(apart + r * np.cos(a))], -1)
        parts.append((*tube(ring, wire), FAR))
        k = np.arange(48)
        for z, turn in ((.0006, 1), (-.0006, -1)):  # front and back of the lens
            P = np.r_[ring + [0, 0, z], [[side * apart, y, flat(apart) + z + .0012]]]
            F = np.c_[k, k + 1, 0 * k + 49][:, ::turn * side]
            parts.append((P, np.zeros((50, 2)), F, -1))
        arm = np.array([[apart + r, y + .006, flat(apart + r)], [.0665, y + .008, .131], [.0735, y + .009, .1], [.0785, y + .012, .06],
                        [.0805, y + .012, .034], [.081, y + .006, .02], [.0805, y - .008, .013], [.079, y - .02, .012]])
        t = np.linspace(0, len(arm) - 1, 40)
        fine = np.stack([ndi.gaussian_filter1d(np.interp(t, np.arange(len(arm)), arm[:, c]), 1.5, mode='nearest') for c in range(3)], -1)
        parts.append((*tube(fine * [side, 1, 1], wire), FAR))
    x = np.linspace(-1, 1, 17)
    inner = apart - r
    parts.append((*tube(np.stack([x * inner, y + .006 + .0045 * (1 - x ** 2), flat(x * inner) + .003 * (1 - x ** 2)], -1), wire), FAR))
    P, uv, F, lenses = tailor.join([(P, uv, F, np.full(len(P), float(v))) for P, uv, F, v in parts])
    return Mesh(P, uv, F, lenses=lenses), {'glasses': True}


# --- hoods and masks cut from the head --------------------------------------------------

def smooth_head(over=.009):
    """The body with the ears laid flat below one smooth bulge, for tight hoods."""
    soft = body.host.gnm.group('ears') > .02
    for _ in range(2):
        soft |= (body.host.adj @ soft.astype(float)) > 0
    soft &= ext
    A, P = body.host.adj[soft], V.copy()
    share = 1 / np.asarray(A.sum(1))
    for _ in range(1500):  # as a skin of soap would close the hole
        P[soft] = share * (A @ P)
    rise = soft.astype(float)
    for _ in range(10):
        rise = np.where(soft, body.blur @ rise, 0)
    P[:, 0] += np.sign(P[:, 0]) * over * rise
    out = copy.copy(body)
    out.V = P
    tri = body.F[ext[body.F].all(1)]
    n = np.zeros_like(P)
    cross = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
    for k in range(3):
        np.add.at(n, tri[:, k], cross)
    for _ in range(3):
        n = body.host.adj @ n + n
    out.N = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    return out


def egg(x, y, wide, high, power=2.4):
    """Metres outside an oval, roughly."""
    return ((np.abs(x / wide) ** power + np.abs(y / high) ** power) ** (1 / power) - 1) * np.minimum(wide, high)


def both(a, b, r=.02):
    """Where a and b are below 0 (metres outside), with corners rounded by r."""
    return np.minimum(np.maximum(a, b), -r) + np.hypot(np.maximum(a + r, 0), np.maximum(b + r, 0))


def around_face():
    """Metres sideways from the middle of the face, measured along the head."""
    return np.arctan2(X, Z - .02) * .088


def eye_holes(wide, high, tilt=.12):
    eye = V[body.host.gnm.group('left_eye')].mean(0)
    x, y = X - np.abs(eye[0]), Y - eye[1]
    return egg(x * np.cos(tilt) + y * np.sin(tilt), y * np.cos(tilt) - x * np.sin(tilt), wide, high, 2)


def horn(at, way, r, long, flat=1.0, bend=(0, 0, 0), front=(0, 0, 1), columns=20, rows=14):
    """A pointed cone from the point `at` towards `way`; flat: its depth as a share of its width, seen from the `front`."""
    way = np.array(way) / np.linalg.norm(way)
    side = np.cross(front, way)
    side /= np.linalg.norm(side)
    u, a = np.linspace(0, 1, rows)[:, None, None], np.linspace(0, 2 * np.pi, columns + 1)[:, None]
    wide = r * (1 - u) ** .8 * (np.cos(a) * side + np.sin(a) * flat * np.cross(way, side))
    P = np.array(at) + way * long * u + np.array(bend) * u ** 2 + wide
    i = (np.arange(rows - 1)[:, None] * (columns + 1) + np.arange(columns)).ravel()
    F = np.r_[np.c_[i, i + 1, i + columns + 1], np.c_[i + 1, i + columns + 2, i + columns + 1]]
    uv = np.stack(np.broadcast_arrays(a[None, :, 0] * r, u[..., 0] * long), -1)
    return P.reshape(-1, 3), uv.reshape(-1, 2), F


def pull_on(field, offset, bridge, horns=()):
    head = smooth_head()
    P, uv, F, rims, _ = tailor.cut(head, np.where(body.head | (Y > 1.4) & ext, field, -1), offset, bridge)
    P, uv, F, value = tailor.lip(P, uv * body.scale, F, rims, np.full(len(P), FAR), depth=0, thick=.0022)
    parts, skin = [(P, uv, F, value)], Surface(head.V, body.F[ext[body.F].all(1)])
    for h, h_uv, h_F in horns:  # they start on the head, not in it, where the app would push them out
        q, f, w, _ = skin.query(h, k=16)
        n = np.einsum('ij,ijk->ik', w, head.N[skin.F[f]])
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        low = ((h - q) * n).sum(1) < offset
        parts.append((np.where(low[:, None], q + n * (offset - .001), h), h_uv, h_F[~low[h_F].all(1)], np.full(len(h), -1.)))
    return tailor.join(parts)


@shape
def hood(neck=1.476, slope=.4, peak=.03):
    """A tight hood that leaves the face free, with a point on the forehead."""
    top = .096 - peak * np.maximum(1 - X / .02, 0)
    face = egg(around_face(), Y - 1.572, .081, np.where(Y > 1.572, top, .094))
    P, uv, F, _ = pull_on(np.minimum(Y - neck + slope * Z, np.where(Z > 0, face, FAR)), .003, 14)
    return Mesh(P, uv, F), {'mask': True}


@shape
def devil(neck=1.476, slope=.4):
    """A tight hood down to the cheeks with holes for the eyes and two short horns."""
    around = around_face()
    low = 1.565 - .01 * smoothstep(.01, .03, around) + .012 * smoothstep(.04, .085, around)
    mouth = both(both(Y - low, around - .084 - .1 * (1.56 - Y)), 1.476 - Y, .012)
    f = np.min([Y - neck + slope * Z, np.where(Z > 0, mouth, FAR), np.where(Z > .05, eye_holes(.021, .0115), FAR)], 0)
    horns = [horn((s * .046, 1.672, .062), (s * .35, .9, .3), .0125, .045, bend=(0, .012, .004)) for s in (1, -1)]
    P, uv, F, value = pull_on(f, .0028, 6, horns)
    return Mesh(P, uv, F, horns=value), {'mask': True}


@shape
def cat():
    """Half a mask with slanting eye holes and two ears."""
    around = around_face()
    low = 1.565 + .009 * smoothstep(.006, .02, around) + .3 * np.maximum(around - .03, 0)
    high = 1.645 + .032 * np.exp(-((around - .054) / .021) ** 4)  # up to the roots of the ears
    f = np.min([-both(both(low - Y, Y - high, .012), around - .095, .03), np.where(Z > 0, FAR, -1), eye_holes(.0215, .0125, .25)], 0)
    ears = [horn((s * .048, 1.632, .092), (s * .22, 1, -.16), .027, .084, .3, front=(s * .6, 0, .8)) for s in (1, -1)]
    P, uv, F, value = pull_on(f, .0035, 6, ears)
    return Mesh(P, uv, F, horns=value), {'mask': 'half'}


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
        if fabrics[k] == 'glass':
            groups[-1]['opacity'] = item['opacity']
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
    def flat(P, uv, on, back, hung, split=True):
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
            if split:
                turn += 2 * np.pi * (((turn < -2) & back[here]).astype(int) - ((turn > 2) & ~back[here]))
            out[here] = np.c_[turn * .06, along]
        return out
    corner = F.ravel()
    on, hung = np.repeat(on, 3), np.repeat(hung, 3)
    middle = np.repeat(P[F].mean(1), 3, 0)
    n = np.repeat(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])[:, 2], 3)
    whole = flat(middle, uv[corner], on, np.zeros(len(on), bool), hung, split=False)
    back = np.where(on, whole[:, 0] > 0, n < 0)
    pairs, inv = np.unique(np.c_[corner, on, back, hung], axis=0, return_inverse=True)
    v = pairs[:, 0]
    return v, flat(P[v], uv[v], pairs[:, 1] > 0, pairs[:, 2] > 0, pairs[:, 3] > 0), inv.reshape(-1, 3)


# --- items -------------------------------------------------------------------------------

def side_of_sleeve(P, cut=None):
    """1 for the left sleeve, -1 for the right one, 0 for the rest. cut: positive for what was cut from the skin of the
    arms; the end of a wide sleeve may be closer to the hips."""
    _, i = tailor.cKDTree(V[ext]).query(P, k=4)
    arm = (body.arm_share[ext][i] > .5).mean(1) >= .5
    if cut is not None:
        arm |= cut > .3
    return np.where(arm, np.sign(P[:, 0]), 0).astype(int)


def build(item):
    how = dict(item['cut'])
    if 'print' in item:
        how['repeat'] = item['tile']  # or flowers are cut in two where the cloth closes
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
    elif kind.get('glasses'):
        links, hides = tailor.glasses_links(body.host, P), None
    elif kind.get('mask'):
        links, hides = tailor.on_face(body, P, F, m.values.get('horns')), None if kind['mask'] == 'half' else tailor.under_mask(body, P, F)
    else:
        sleeve = side_of_sleeve(P, m.values.get('arm')) if kind.get('sleeves', True) else np.zeros(len(P), int)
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
