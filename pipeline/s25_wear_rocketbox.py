"""Clothes taken from the Microsoft Rocketbox avatars, as separate garments for GNM bodies.

    python s25_wear_rocketbox.py [id or avatar ...]      (everything when none is given)

Writes public/data/wear/rb_*.pak and _rocketbox.json. What to take from which avatar is
listed in rocketbox_items.py.
"""
import os
import sys
from functools import lru_cache
from multiprocessing import Pool

for library in ('NUMBA', 'OPENBLAS', 'OMP'):  # the items are what runs side by side
    os.environ[library + '_NUM_THREADS'] = '1'

import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

from bind import Host, attach, save_bound, top
from common import OUT, Surface, dump_json, smoothstep, vertex_normals
from garments import buried, close_gaps, dyed, fill_holes, first_hit, hidden_skin, neighbours
from pak import read_pak
from rocketbox import (ARM, BONES, FOOT, HAND, LEG, MAP, REGION, RIGHT, TORSO, Atlas, Avatar, Fit, Outfit, draw_uv,
                       even_out, lab, lift_shadows, solid, spread, unpack, webp, weld)
from rocketbox_items import AVATARS, ITEMS

# Metres between skin and cloth, so that layers start out in the right order.
GAP = {1: .004, 1.5: .003, 2: .006, 2.5: .009, 3: .008, 3.1: .009, 4: .011, 4.5: .015, 5: .015, 7: .008, 8: .005}
CROTCH = .66  # of the lowest trousers
WAIST = .62  # share of the height up to which trousers go below a jacket
HANGS_FROM = {'loose': CROTCH, 'coat': CROTCH + .14, 'skirt': CROTCH + .04}  # and lower, between the legs
HIDING = {  # how hidden_skin() looks at each kind
    'close': {},
    'loose': {'reach': .12},
    'coat': {'reach': .12, 'rim': .05, 'slack': 0},
    'skirt': {'reach': .45, 'rim': .03},
    'shoe': {'reach': .06, 'rim': .012, 'slack': .6},
    'hat': {'reach': .09, 'rim': .012, 'slack': .5},
}
SAMPLES = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [3, 3, .6], [.6, 3, 3], [3, .6, 3]])
SAMPLES = SAMPLES / SAMPLES.sum(1, keepdims=True)


@lru_cache(None)
def host():
    return Host()


@lru_cache(None)
def fit(sex):
    return Fit(host(), sex)


@lru_cache(3)
def avatar(name):
    return Avatar(name)


@lru_cache(4)
def outfit(name, part):
    return Outfit(avatar(name), part, **(AVATARS.get(name, {}) if part == 'body' else {'skin': ()}))


def look_up(im, at):
    h, w = im.shape[:2]
    return im[np.clip((at[..., 1] * h).astype(int), 0, h - 1), np.clip((at[..., 0] * w).astype(int), 0, w - 1)]


class Piece:
    """Triangles that share one texture, carried onto the fitting body. `uv` is per corner."""

    def __init__(self, name, part, pick, closed=False):
        o, f = outfit(name, part), fit(avatar(name).sex)
        chosen = pick(o)
        used, inv = np.unique(o.part['F'][chosen], return_inverse=True)
        self.F, self.uv, self.island = inv.reshape(-1, 3), o.part['uv'][o.part['F'][chosen]], o.island[chosen]
        first, inv = weld(o.part['V'][used])  # seams stay closed
        _, once = np.unique(np.sort(inv[self.F], 1), axis=0, return_index=True)  # cloth is drawn from both sides anyway
        self.F, self.uv, self.island = self.F[once], self.uv[once], self.island[once]
        W = o.part['W'][used][first]
        self.P = f(o.part['V'][used][first], W)[inv]
        self.zone, self.W = REGION[W.argmax(1)][inv], W[inv]
        self.label = o.label[self.island] if part == 'body' else np.full(len(self.F), 'hat' if 'head' in part else part)
        if closed:
            i = np.unique(self.F[self.label == 'shoes'])
            shoe, share = (x[inv[i]] for x in f.shoes(o.part['V'][used][first], W))
            self.P[i] += (shoe - self.P[i]) * share[:, None]
        self.rgba, self.bare, self.texel, self.blend = o.rgba, o.bare, o.texel, o.part['blend']

    def twin(self, side):
        """Keeps one side of the body, 1 or -1, and gives the other its mirror image."""
        keep, n = (self.P[self.F][..., 0] * side > 0).all(1), len(self.P)
        self.P = np.r_[self.P, self.P * [-1, 1, 1]]
        self.zone = np.r_[self.zone, (self.zone + RIGHT) % (2 * RIGHT)]
        self.F = np.r_[self.F[keep], self.F[keep][:, ::-1] + n]
        self.uv = np.r_[self.uv[keep], self.uv[keep][:, ::-1]]
        self.island, self.label = (np.r_[x[keep], x[keep]] for x in (self.island, self.label))

    def clear(self):
        """Share of each triangle that shows skin or nothing."""
        at = np.einsum('sk,tkc->tsc', SAMPLES, self.uv)
        return (look_up(self.bare, at) | (self.blend & (look_up(self.rgba[..., 3], at) < .4))).mean(1)


def is_closed(item):
    return item.get('closed', item['kind'] == 'shoe' or item['slot'] == 'full')


def pieces(item):
    name, out = item['src'], []
    if 'take' in item:
        out.append(Piece(name, 'body', lambda o: np.isin(o.label[o.island], item['take'].split()) & ~np.isin(o.island, item.get('drop', ())),
                         is_closed(item)))
    if 'twin' in item:
        out[0].twin(item['twin'])
    if 'borrow' in item:  # fills a hole that another garment used to hide
        source, lo, hi = item['borrow']
        extra = Piece(source, 'body', lambda o: (o.label[o.island] == 'top') & (
            (o.part['V'][o.part['F']] > lo) & (o.part['V'][o.part['F']] < hi)).all((1, 2)))
        before = cKDTree(extra.P)
        extra.P, extra.F, extra.uv, own = split_long(extra.P, extra.F, extra.uv, .02)
        extra.zone = extra.zone[before.query(extra.P)[1]]
        extra.island, extra.label = extra.island[own], extra.label[own]
        around = Surface(out[0].P, out[0].F)
        q, f, _, _ = around.query(extra.P, k=24)
        away = extra.P - q
        height = (away * around.N[f]).sum(1)
        open_ = np.linalg.norm(away - height[:, None] * around.N[f], axis=1) > .003
        # what lies under the garment goes just below it, and takes the rest along
        d, k = cKDTree(extra.P[~open_]).query(extra.P, k=12)
        w = 1 / (d + .003) ** 2
        first, at = weld(extra.P)
        sink = (height[~open_][k] * w).sum(1) / w.sum(1) + .004
        extra.P -= vertex_normals(extra.P[first], solid(at[extra.F]))[at] * sink[:, None]
        for _ in range(3):  # reaches well under the rest
            open_[extra.F[open_[extra.F].any(1)]] = True
        keep = open_[extra.F].any(1)
        extra.F, extra.uv, extra.island, extra.label = (x[keep] for x in (extra.F, extra.uv, extra.island, extra.label))
        beside = cKDTree(extra.P[extra.F].mean(1)).query(out[0].P[out[0].F].mean(1))[0] < .05
        shade = [look_up(p.rgba, uv.mean(1))[:, :3].mean(0) for p, uv in ((out[0], out[0].uv[beside]), (extra, extra.uv))]
        extra.rgba = np.clip(extra.rgba * np.r_[shade[0] / shade[1], 1], 0, 1)
        out.append(extra)
    for part, islands in dict(item.get('parts', {})).items():
        out.append(Piece(name, part, lambda o: np.isin(o.island, islands) if islands else np.ones(len(o.island), bool)))
    if 'hat' in item:
        def worn(o):
            if item['hat'] is not True:
                return np.isin(o.island, item['hat'])
            y = np.bincount(o.island, o.part['V'][o.part['F'], 1].mean(1)) / np.bincount(o.island)
            keep = y > (1.69 if o.avatar.sex == 'male' else 1.6)
            keep[0] = False  # the head itself
            return keep[o.island]
        out.append(Piece(name, next(k for k in avatar(name).parts if 'head' in k), worn))
    return out


def plain_patch(piece, uv, scale, island, label, cloth=None):
    """Middle of a place in the texture where the cloth is plain and as usual, its half width in metres, and
    the triangle there. cloth: look only on this island."""
    h, w = piece.texel.shape
    small = np.asarray(Image.fromarray((piece.rgba[..., :3] * 255).astype(np.uint8)).resize((w, h), Image.BOX), np.float32) / 255
    names, many = np.unique(label, return_counts=True)
    t = np.where(label == names[many.argmax()] if cloth is None else island == cloth)[0]
    centre = uv[t].mean(1)
    usual = np.median(look_up(small, centre), 0)
    for half in (.05, .035, .022, .012):
        best = None
        for k in np.random.default_rng(0).permutation(len(t))[:700]:
            r = max(2, int(half * scale * w))
            x, y = (centre[k] * (w, h)).astype(int)
            box = slice(max(y - r, 0), y + r + 1), slice(max(x - r, 0), x + r + 1)
            if (piece.texel[box] != island[t[k]]).any() or piece.bare[box].any():
                continue
            seen = small[box].reshape(-1, 3)
            bad = np.abs(seen.mean(0) - usual).sum() + 2 * seen.std(0).sum()
            if best is None or bad < best[0]:
                best = bad, centre[k], half, t[k]
        if best:
            return best[1:]
    raise ValueError('no plain cloth')


def lengthen(P, F, uv, body, to, piece, island, label, cloth=None):
    """Continues a garment along the body, up or down to height `to`, with plain cloth: for
    trousers that ended under a shirt and shirts that ended in trousers. Returns new parts, the new
    triangles first, and the triangle whose place in the texture each one has."""
    up = to > P[F][..., 1].mean()
    at = weld(P, 1e-4)[1]
    corners = np.concatenate([np.c_[np.arange(len(F)), np.full(len(F), a), np.full(len(F), (a + 1) % 3)] for a in range(3)])
    E = F[corners[:, 0][:, None], corners[:, 1:]]
    _, inv, count = np.unique(np.sort(at[E], 1), axis=0, return_inverse=True, return_counts=True)
    y, middle = P[E][..., 1], np.abs(P[E][..., 0]).max(1) < .27
    edge = P[P[:, 1].argmax() if up else (P[:, 1] + 9 * (np.abs(P[:, 0]) > .27)).argmin(), 1]
    rim = np.where((count[inv.ravel()] == 1) & middle & (np.abs(y - edge).max(1) < .14))[0]
    if not len(rim) or abs(to - edge) < .02 or (to > edge) != up:
        return P, F, uv, np.arange(len(F))
    size = np.linalg.norm(P[F[:, 0]] - P[F[:, 1]], axis=1)
    scale = np.median(np.linalg.norm(uv[:, 0] - uv[:, 1], axis=1) / np.maximum(size, 1e-6))
    centre, half, source = plain_patch(piece, uv, scale, island, label, cloth)
    strip, faces, sheet, n = [P], [], [], len(P)
    quad = np.array([[1, 0, 2], [1, 2, 3]])
    for e in rim:
        ends = P[E[e]]
        width, tall = min(np.linalg.norm(ends[0] - ends[1]), 2 * half), min(abs(to - ends[:, 1].mean()), 2 * half)
        rows = [ends * [1, 1 - s, 1] + [0, to * s, 0] for s in (0, 1 / 3, 2 / 3, 1)]
        cloth = [centre + scale * np.array([[-width / 2, s * tall], [width / 2, s * tall]]) for s in (-1 / 2, -1 / 6, 1 / 6, 1 / 2)]
        for s in range(3):
            strip.append(np.r_[rows[s], rows[s + 1]])
            faces.append(quad + n)
            sheet.append(np.r_[cloth[s], cloth[s + 1]][quad])
            n += 4
    Q = np.concatenate(strip)
    fresh = np.zeros(len(Q), bool)
    fresh[len(P):] = np.abs(Q[len(P):, 1] - edge) > 1e-6
    place = np.round(Q / 1e-5).astype(int) @ [1, 7919, 104729]
    fresh[len(P):] &= ~np.isin(place[len(P):], place[:len(P)])
    if cloth is not None:  # below a buttoned front the two halves meet
        Q[fresh & (np.abs(Q[:, 0]) < .012), 0] = 0
    q, f, _, _ = body.query(Q, k=16)
    Q[fresh] = q[fresh] + body.N[f][fresh] * .006
    owner = np.r_[np.full(2 * len(faces), source), np.arange(len(F))]
    return Q, np.concatenate([*faces, F]), np.concatenate([*sheet, uv]), owner


def split_long(P, F, uv, longest):
    """Halves edges longer than `longest`, rounding the surface. Also returns each triangle's origin."""
    origin = np.arange(len(F))
    for _ in range(4):
        first, at = weld(P, 1e-5)
        N = vertex_normals(P[first], solid(at[F]))[at]
        E = np.stack([F, np.roll(F, -1, 1)], 2)
        code = np.sort(at[E], 2) @ [len(P), 1]
        long = np.isin(code, code[np.linalg.norm(P[E[..., 0]] - P[E[..., 1]], axis=2) > longest])
        if not long.any():
            break
        middle, points, faces, cloth, own = {}, [], [], [], []
        for t, (f, halve) in enumerate(zip(F, long)):
            ring, new = [], []
            for k in range(3):
                a, b = f[k], f[(k + 1) % 3]
                ring.append((a, uv[t, k]))
                if halve[k]:
                    key = (min(a, b), max(a, b))
                    if key not in middle:
                        middle[key] = len(P) + len(points)
                        m = (P[a] + P[b]) / 2
                        bulge = .35 * (((P[a] - m) @ N[a]) * N[a] + ((P[b] - m) @ N[b]) * N[b])
                        size, most = np.linalg.norm(bulge), .1 * np.linalg.norm(P[a] - P[b])
                        points.append(m + bulge * min(1, most / max(size, 1e-9)))
                    new.append(len(ring))
                    ring.append((middle[key], (uv[t, k] + uv[t, (k + 1) % 3]) / 2))
            if len(new) == 0:
                tris = [(0, 1, 2)]
            elif len(new) == 1:
                i = new[0]
                tris = [(i, (i + 1) % 4, (i + 2) % 4), (i, (i + 2) % 4, (i + 3) % 4)]
            elif len(new) == 2:
                i = next(j for j in new if (j + 2) % 5 in new)
                tris = [(i, (i + 1) % 5, (i + 2) % 5), (i, (i + 2) % 5, (i + 3) % 5), (i, (i + 3) % 5, (i + 4) % 5)]
            else:
                tris = [(5, 0, 1), (1, 2, 3), (3, 4, 5), (1, 3, 5)]
            for tri in tris:
                faces.append([ring[i][0] for i in tri])
                cloth.append([ring[i][1] for i in tri])
                own.append(origin[t])
        P, F, uv, origin = np.r_[P, points], np.array(faces), np.array(cloth), np.array(own)
    return P, F, uv, origin


def from_hex(h):
    return np.array([int(h[k:k + 2], 16) for k in (1, 3, 5)]) / 255


def region_mask(rgb, cloth, label, island, at, item):
    """One channel per region: every texel goes to the closest colour among the regions of its label or island
    and place on the body (at)."""
    regions, within = item['regions'], item.get('within', {})
    islands = [list(p) if p and not isinstance(p, str) else [] for _, _, p in regions]
    claimed = np.isin(island, sum(islands, []))
    small = ndi.gaussian_filter(rgb, (1.5, 1.5, 0))
    L = lab(small) * (.6, 1, 1)
    best, pick = np.full(cloth.shape, np.inf), np.full(cloth.shape, -1)
    for i, (name, colours, parts) in enumerate(regions):
        here = np.isin(island, islands[i]) if islands[i] else ~claimed
        if isinstance(parts, str):
            here &= np.isin(label, parts.split())
        if name in within:
            lo, hi = within[name]
            here &= ((at >= lo) & (at <= hi)).all(-1)
        if colours is None:
            colours = [np.median(small[here & cloth], 0)]
        else:
            colours = [from_hex(h) for h in colours.split()]
        for c in colours:
            d = np.where(here, np.linalg.norm(L - lab(c) * (.6, 1, 1), axis=-1), np.inf)
            closer = d < best
            best[closer], pick[closer] = d[closer], i
    i, j = ndi.distance_transform_edt(~cloth, return_distances=False, return_indices=True)
    pick = pick[i, j]  # or the region beside it would tint the seams
    out, found = np.zeros(rgb.shape, np.float32), []
    for channel, i in enumerate(i for i, r in enumerate(regions) if r[0]):
        m = ndi.median_filter((pick == i).astype(np.uint8), item.get('blot', 7)).astype(np.float32)
        inside = rgb[cloth & (m > 0)]
        linear = np.where(inside > .04045, ((inside + .055) / 1.055) ** 2.4, inside / 12.92).mean(0)
        drawn = np.where(linear > .0031308, 1.055 * linear ** (1 / 2.4) - .055, linear * 12.92)
        found.append({'name': regions[i][0], 'color': '#%02x%02x%02x' % tuple(np.round(drawn * 255).astype(int))})
        out[..., channel] = ndi.gaussian_filter(m, .8)
    return out, found


def clear_seams(rgb, mask, cloth, by):
    """Where two regions meet, their colours have run into each other for `by` texels: there each region gets the
    colour it has further in, so that nothing of a red jacket stays along the stripes of one that is turned white."""
    out, some = rgb.copy(), np.dstack([mask, 1 - mask.sum(-1)]).argmax(-1)
    for region in np.unique(some[cloth]):
        here = (some == region) & cloth
        deep = ndi.distance_transform_edt(some == region)
        core = here & ((deep > by) | (deep >= ndi.maximum_filter(deep, 2 * by + 1)))
        i, j = ndi.distance_transform_edt(~core, return_distances=False, return_indices=True)
        edge = here & (deep <= by)
        out[edge] = rgb[i, j][edge]
    near = ndi.gaussian_filter(out, (.8, .8, 0))
    return np.where((np.abs(out - rgb).max(-1) > 0)[..., None], near, rgb)


def without_print(rgb, box, far, tint=False, only=None):
    """Paints over letters: whatever is further than `far` from the usual colour inside the box (left, top, right, bottom).
    tint: whatever differs in tint only, so that black and white lines stay; only: and leans to this colour."""
    x0, y0, x1, y1 = box
    out = rgb.copy()
    part = out[y0:y1, x0:x1]
    seen = part - part.mean(-1, keepdims=True) if tint else part
    ink = np.linalg.norm(seen - np.median(seen.reshape(-1, 3), 0), axis=-1) > far / 255
    stays = ink & (seen @ (from_hex(only) - from_hex(only).mean()) <= 0) if only else np.zeros_like(ink)
    ink = ndi.binary_dilation(ink, iterations=2)
    at = ndi.distance_transform_edt(ink, return_distances=False, return_indices=True)
    kept = part[stays]
    part[ink] = part[tuple(at)][ink]
    for _ in range(60):
        part[ink] = ndi.uniform_filter(part, (3, 3, 1))[ink]
    part[stays] = kept
    return out


def without_spikes(P, made, F, far):
    """Puts points back in line that stand `far` further out from the points around them than in the cloth as `made`."""
    first, at = weld(made, 1e-4)
    a, b = np.concatenate([at[F], np.roll(at[F], 1, 1)]).ravel(), np.concatenate([np.roll(at[F], 1, 1), at[F]]).ravel()
    near = coo_matrix((np.ones(len(a)), (a, b)), (len(first), len(first))).tocsr()
    near.data[:] = 1
    near = near.multiply(1 / np.maximum(near.sum(1), 1)).tocsr()
    Q, own = P[first], made[first] - near @ made[first]
    for _ in range(3):
        line = near @ Q + own
        out = np.linalg.norm(Q - line, axis=1) > far
        Q[out] = line[out]
    return Q[at]


def zones(zone, kind):
    """What each part of a garment may follow: sleeves only their arm, trouser legs only their leg."""
    h = host()
    name = np.array(h.gnm.names)[h.joint_of]

    def both(*parts):
        return {s: np.array([n.startswith(s) and any(k in n for k in parts) for n in name]) for s in ('left', 'right')}
    arm, leg = both('arm', 'elbow', 'hand'), both('leg', 'knee', 'foot', 'toe')
    arms = arm['left'] | arm['right']
    if kind == 'hat':
        return [(np.ones(len(zone), bool), h.ext & (name == 'head'))]
    out, rest = [], np.ones(len(zone), bool)
    for side, add in (('left', 0), ('right', RIGHT)):
        sleeve = np.isin(zone, (ARM + add, HAND + add))
        out.append((sleeve, h.ext & (arm[side] | (name == side + '_shoulder'))))
        rest &= ~sleeve
        if kind != 'skirt':
            limb = np.isin(zone, (LEG + add, FOOT + add))
            out.append((limb, h.ext & ~arms & ~leg['right' if side == 'left' else 'left']))
            rest &= ~limb
    out.append((rest, h.ext & ~arms & ~(h.gnm.group('ears') > 0)))  # hoods and scarves lie flat over ears
    return [z for z in out if z[0].any()]


BINDING = {  # how loosely cloth follows the skin
    'close': dict(loose=(.006, .05), smooth=6, skin_smooth=4),
    'loose': dict(loose=(.002, .03), smooth=16, skin_smooth=14, spacing=.035, k=12, fade=True),
    'coat': dict(loose=(.002, .03), smooth=16, skin_smooth=14, spacing=.035, k=12, fade=True),
    'skirt': dict(loose=(.002, .025), smooth=24, skin_smooth=45, spacing=.05, k=16, fade=True),
    'shoe': dict(loose=(-1, 0), smooth=30, skin_smooth=6),
    'hat': dict(loose=(-1, 0), smooth=40, skin_smooth=0),
}


NEXT_TO = {TORSO: (TORSO, LEG, LEG + RIGHT), LEG: (LEG, TORSO), LEG + RIGHT: (LEG + RIGHT, TORSO)}


def cover(P, F, zone, N, reach, tilts=((0, 0),)):
    """The triangle that covers each point, or -1 if it shows straight on or tilted sideways. It must belong
    to the same part of the body or the next: an arm that hangs in front of it hides nothing for long."""
    out = np.full(len(P), -1)
    side = np.cross(N, [.3, .9, .3])
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    up = np.cross(N, side)
    for z in np.unique(zone):
        own, over = np.where(zone == z)[0], np.where(np.isin(zone[F], NEXT_TO.get(z, z)).all(1))[0]
        for a, b in tilts:
            if not (len(own) and len(over)):
                break
            d = (N * .8 + side * a + up * b)[own]
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            hit = first_hit(P[own] + d * .0015, d, np.full(len(d), reach), P, F[over])[1]
            out[own] = np.where(hit >= 0, over[hit], -1)
            own = own[hit >= 0]
    return out


def outward(P, F, body, kind):
    """The way from the body through the cloth at each vertex. What hangs around both legs lies around their middle."""
    N = body.N[body.query(P, k=16)[1]]
    w = np.where(hanging(P, F, kind) & (np.abs(P[:, 0]) < .3), 1 - smoothstep(CROTCH, CROTCH + .1, P[:, 1]), 0)
    if w.any():
        around = np.c_[P[:, 0] / .25 ** 2, np.zeros(len(P)), (P[:, 2] - np.median(P[w > 0, 2])) / .18 ** 2]
        around /= np.linalg.norm(around, axis=1, keepdims=True) + 1e-9
        N = N + (around - N) * w[:, None]
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)


def outer_cloth(P, F, zone, N, patch, rim, skirt=False):
    """Triangles to keep: without the turned-in edges of hems and openings, and without shirts deep
    below a coat. Nobody sees them, and on some bodies they would poke through. `N`: outward(), `patch`: the
    piece of cloth each triangle belongs to, `rim`: metres that stay beyond the edge of what covers it, per triangle.
    The hem of a `skirt` may be turned in far and slanting."""
    first, at = weld(P)
    Q, T = P[first], solid(at[F])
    out = cover(Q, T, zone[first], N[first], .05, [(0, 0), (.6, 0), (-.6, 0), (0, .6), (0, -.6)]) >= 0
    e = np.sort(np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], 1)
    L = coo_matrix((np.linalg.norm(Q[e[:, 0]] - Q[e[:, 1]], axis=1) + 1e-9, e.T), (len(Q), len(Q))).tocsr()
    far = dijkstra(L.maximum(L.T), indices=np.where(~out)[0], min_only=True, limit=.2)
    at_sample = np.einsum('sk,tkc->tsc', SAMPLES, P[F]).reshape(-1, 3)
    n = np.repeat(N[F].mean(1), len(SAMPLES), 0)
    lid = first_hit(at_sample + n * .0005, n, np.full(len(n), .08), P, F)[0].reshape(len(F), -1)
    way = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    hem = skirt & (P[F][..., 1].max(1) < CROTCH + .1)
    inward = (way * n[::len(SAMPLES)]).sum(1) < np.where(hem, -.05, -.5) * np.linalg.norm(way, axis=1)
    turned = inward & ((lid < np.where(hem, .08, .02)[:, None]).mean(1) > .3)
    facing = np.bincount(patch, turned) > .6 * np.bincount(patch)  # goes as a whole, or its edge would look torn
    return ~((far[at[F]] > rim[:, None]).all(1) & (lid < .05).all(1)) & ~(turned | (inward & facing[patch]))


def beneath(P, over, i, body, by=.004):
    """Moves the vertices i in until they lie below the cloth `over` wherever that covers them."""
    q, t, _, _ = body.query(P[i], k=16)
    N = body.N[t]
    high = ((P[i] - q) * N).sum(1)
    lid = first_hit(P[i] - N * (high - .001)[:, None], N, np.maximum(high, 0) + .03, P, over)[0] + .001
    P = P.copy()
    P[i] -= N * np.where(np.isfinite(lid), np.maximum(high - np.maximum(lid - by, .001), 0), 0)[:, None]
    return P


def folded(P, F, zone, item):
    """Triangles of a hood, whose folds show their inside wherever one looks."""
    return (P[F][..., 1].min(1) > item.get('hood', 9)) & (zone[F] % RIGHT == TORSO).any(1)


def tied(P, F, zone):
    """F, and links between cloth that lies close together, so that linings go where the cloth over them goes."""
    first, at = weld(P)
    _, k = cKDTree(P[first]).query(P[first], k=7, distance_upper_bound=.02)
    k[k == len(first)] = np.where(k == len(first))[0]
    k = np.where(zone[first][k] == zone[first][:, None], k, np.arange(len(first))[:, None])
    return np.r_[F, first[np.concatenate([k[:, [0, i, i + 1]] for i in (1, 3, 5)])]]


def follow(links, over, corners, share):
    """Cloth under other cloth hangs on the points of the body which that hangs on: no other body can part them."""
    out = dict(links)
    for index, weight, n in (('bindIndex', 'bindWeight', len(host().gnm.V)), ('skinIndex', 'skinWeight', len(host().bones))):
        k = links[index].shape[1]
        rows = np.arange(len(links[index]) + 1) * k
        M = csr_matrix((links[weight].ravel() / 65535, links[index].ravel().astype(int), rows), (len(rows) - 1, n))
        taken = csr_matrix((share.ravel(), corners.ravel(), np.arange(len(corners) + 1) * 3), (len(corners), M.shape[0])) @ M
        i, w = top(taken, k)
        out[index], out[weight] = links[index].copy(), links[weight].copy()
        out[index][over], out[weight][over] = i, w
    return out


def coarse(weight):
    """8 bits are plenty and pack far better."""
    q = np.round(weight / 257).astype(np.int64)
    q[:, 0] += 255 - q.sum(1)
    return (q * 257).astype(np.uint16)


def to_average(P, F, body, skin, zone, kind):
    """Links, and positions on the average body from which the app rebuilds P on `body` exactly."""
    h, z, tie = host(), zones(zone, kind), tied(P, F, zone)
    first, at = weld(P)
    T, N = solid(at[F]), outward(P, F, skin, kind)[first]
    lid = cover(P[first], T, zone[first], N, .03)[at]
    over = np.where(lid >= 0)[0]
    corners = first[T[lid[over]]]
    share = 1 / (np.linalg.norm(P[corners] - P[over][:, None], axis=2) + .001)
    share /= share.sum(1, keepdims=True)
    D, Q = body - h.gnm.V, P
    for how in (BINDING['close'], BINDING[kind], BINDING[kind]):
        links = attach(h, Q, tie, zones=z, **how)
        for _ in range(2 if len(over) else 0):  # there may be three layers
            links = follow(links, over, corners, share)
        links |= {k: coarse(links[k]) for k in ('bindWeight', 'skinWeight')}
        Q = P - np.einsum('vk,vkc->vc', links['bindWeight'] / 65535, D[links['bindIndex'].astype(int)])
    return Q, links


def stiff(P, links, kind):
    """Hats move with the head alone; shoes bend only at the ball of the foot, shafts go with the shin."""
    h = host()
    W = np.zeros((len(P), len(h.bones)))
    if kind == 'hat':
        W[:, h.bones.index('head')] = 1
    else:
        shaft = smoothstep(.1, .17, P[:, 1])
        for side, here in (('left', P[:, 0] > 0), ('right', P[:, 0] <= 0)):
            foot, toe = (h.gnm.joint(f'{side}_{b}') * [1, 0, 1] for b in ('foot', 'toe_base'))
            bend = smoothstep(-.012, .03, (P - toe) @ ((toe - foot) / np.linalg.norm(toe - foot)))
            W[here, h.bones.index(f'{side}_toe_base')] = (bend * (1 - shaft))[here]
            W[here, h.bones.index(f'{side}_foot')] = ((1 - bend) * (1 - shaft))[here]
        np.add.at(W, (np.arange(len(P))[:, None], links['skinIndex']), links['skinWeight'] / 65535 * shaft[:, None])
    i, w = top(csr_matrix(W), 4)
    return links | {'skinIndex': i.astype(np.uint8), 'skinWeight': w}


def hanging(P, F, kind):
    """Vertices of cloth that goes from one leg to the other: skirts, robes, long coats, but not the trousers
    below them."""
    first, at = weld(P)
    if kind not in HANGS_FROM:
        return np.zeros(len(P), bool)
    if kind == 'loose':
        F = F[P[F][..., 1].max(1) < CROTCH]
    e = np.r_[at[F[:, :2]], at[F[:, 1:]]]
    piece = connected_components(coo_matrix((np.ones(len(e)), e.T), (len(first),) * 2), directed=False)[1][at]
    x, y = P[F][..., 0], P[F][..., 1]
    across = (x.min(1) < .01) & (x.max(1) > -.01) & (y.max(1) < HANGS_FROM[kind])
    out = np.isin(piece, piece[F[across, 0]])
    if kind == 'skirt':
        out |= P[:, 1] < CROTCH
    elif kind == 'loose' and out.any():
        out |= P[:, 1] >= CROTCH
    return out


def swing(P, links, where):
    """Hanging cloth goes with both thighs and shins, evenly from one side to the other. With the weights
    of the legs themselves it would tear at the middle with every step."""
    h = host()
    W = np.zeros((len(P), len(h.bones)))
    np.add.at(W, (np.arange(len(P))[:, None], links['skinIndex']), links['skinWeight'] / 65535)
    hip, knee, foot = (h.gnm.joint('left_' + j) for j in ('leg', 'knee', 'foot'))
    y = P[:, 1]
    sleeve = smoothstep(.27, .37, np.abs(P[:, 0]))
    low = (1 - smoothstep(CROTCH - .02, CROTCH + .15, y)) * (1 - sleeve)
    shin = low * (1 - smoothstep(knee[1] - .18, knee[1] + .14, y))
    half = np.interp(y, [foot[1], knee[1], hip[1]], [foot[0], knee[0], hip[0]])
    left = smoothstep(-half, half, P[:, 0])
    legs = [i for i, b in enumerate(h.bones) if any(k in b for k in ('_leg', 'knee', 'foot', 'toe'))]
    arms = [i for i, b in enumerate(h.bones) if any(k in b for k in ('arm', 'elbow', 'hand'))]
    swung = np.maximum(W[:, legs].sum(1), low)
    # Never less than the leg just below it, or that would come through.
    body = np.where(h.ext & (np.asarray(h.W[:, arms].sum(1)).ravel() < .1))[0]
    d, near = cKDTree(h.gnm.V[body]).query(P, k=12)
    under = (np.asarray(h.W[body][:, legs].sum(1)).ravel()[near] / (d + .01)).sum(1) / (1 / (d + .01)).sum(1)
    swung = np.maximum(swung, under * (1 - sleeve))
    rest = 1 - W[:, legs].sum(1)
    W[:, legs] = 0
    W *= ((1 - swung) / np.maximum(rest, 1e-6))[:, None]
    thigh = np.maximum(swung - shin, 0)
    for side, share in (('left', left), ('right', 1 - left)):
        W[:, h.bones.index(side + '_leg')] = thigh * share
        W[:, h.bones.index(side + '_knee')] = shin * share
    i, w = top(csr_matrix(W), 4, fade=True)
    index, weight = links['skinIndex'].copy(), links['skinWeight'].copy()
    index[where], weight[where] = i[where], coarse(w[where])
    return links | {'skinIndex': index, 'skinWeight': weight}


def flared(P, tunic, by):
    """Room for the steps of somebody in tunic and trousers: the hem of the tunic stands `by` metres further from the
    legs, in front and behind, and the trousers are slimmer where it covers them."""
    out, y, skirt = P.copy(), P[:, 1], tunic & (np.abs(P[:, 0]) < .3)
    hem = y[skirt].min()
    out[skirt, 2] += np.sign(P[skirt, 2]) * by * (1 - smoothstep(hem, CROTCH + .05, y[skirt]))
    joints = np.array([host().gnm.joint('left_' + j) for j in ('foot', 'knee', 'leg')])
    x, z = (np.interp(y, joints[:, 1], joints[:, k]) for k in (0, 2))
    slim = ~tunic * .35 * smoothstep(hem - .15, hem + .02, y) * (1 - smoothstep(CROTCH + .02, CROTCH + .1, y))
    out[:, 0] -= (P[:, 0] - np.sign(P[:, 0]) * x) * slim
    out[:, 2] -= (P[:, 2] - z) * slim
    return out


def beside_arms(P, links, where):
    """A shawl over back and chest stays there when the arms swing, or they would draw it through the body."""
    h = host()
    arms = [i for i, b in enumerate(h.bones) if any(k in b for k in ('_arm', 'elbow', 'hand'))]
    W = np.zeros((len(P), len(h.bones)))
    np.add.at(W, (np.arange(len(P))[:, None], links['skinIndex']), links['skinWeight'] / 65535)
    back = np.where(h.ext & (np.asarray(h.W[:, arms].sum(1)).ravel() < .02))[0]
    far, near = cKDTree(h.gnm.V[back]).query(P, k=80)
    trunk = np.stack([(np.asarray(h.W[back][:, b].todense()).ravel()[near] / (far + .03)).sum(1) for b in range(len(h.bones))], 1)
    trunk /= trunk.sum(1, keepdims=True)
    less = where * W[:, arms].sum(1) * (1 - smoothstep(.17, .33, np.abs(P[:, 0]))) * (1 - smoothstep(1.2, 1.4, P[:, 1]))
    keep = 1 - less / np.maximum(W[:, arms].sum(1), 1e-6)
    W[:, arms] *= keep[:, None]
    W += trunk * less[:, None]
    near, w = neighbours(P[where], .04)  # its folds stay on top of each other
    W[where] = np.einsum('nk,nkb->nb', np.squeeze(w), W[where][near])
    i, w = top(csr_matrix(W), 4, fade=True)
    index, weight = links['skinIndex'].copy(), links['skinWeight'].copy()
    index[less > 0], weight[less > 0] = i[less > 0], coarse(w[less > 0])
    return links | {'skinIndex': index, 'skinWeight': weight}


def as_made(P, links, W, where):
    """The weights its maker gave the cloth: for capes that span from the arms to the legs. What hangs down in front keeps
    the weights of a skirt, or it would stand off like a board as soon as somebody sits down."""
    h = host()
    to = csr_matrix((np.ones(len(BONES)), (np.arange(len(BONES)), [h.bones.index(MAP[b]) for b in BONES])),
                    (len(BONES), len(h.bones)))
    made, skirt = (csr_matrix(W) @ to).toarray(), np.zeros((len(P), len(h.bones)))
    np.add.at(skirt, (np.arange(len(P))[:, None], links['skinIndex']), links['skinWeight'] / 65535)
    arms = [i for i, b in enumerate(h.bones) if any(k in b for k in ('arm', 'elbow', 'hand'))]
    lap = (1 - smoothstep(CROTCH - .02, CROTCH + .2, P[:, 1])) * smoothstep(-.06, .04, P[:, 2]) * (1 - smoothstep(.1, .5, made[:, arms].sum(1)))
    i, w = top(csr_matrix(made + (skirt - made) * lap[:, None]), 4, fade=True)
    index, weight = links['skinIndex'].copy(), links['skinWeight'].copy()
    index[where], weight[where] = i[where], coarse(w[where])
    return links | {'skinIndex': index, 'skinWeight': weight}


def part(*names):
    """Skin that belongs to these joints, on both sides."""
    h = host()
    return h.ext & np.isin(h.joint_of, [i for i, n in enumerate(h.gnm.names) if n.split('_', 1)[-1] in names])


def legs():
    return part('hips', 'leg', 'knee', 'foot') & (host().gnm.V[:, 1] < host().gnm.joint('left_leg')[1])


def under_skirt(low):
    """Legs that a skirt hides, also while it swings. `low`: its lower part."""
    V = host().gnm.V

    def sector(x, z):
        return ((np.arctan2(x, z) / np.pi + 1) * 8).astype(int) % 16
    at = sector(low[:, 0], low[:, 2])
    hem = np.interp(np.arange(16), np.unique(at), [low[at == t, 1].min() for t in np.unique(at)], period=16)
    inner = np.abs(V[:, 0]) < .1  # thighs swing past each other in front and behind
    hem = np.minimum(hem, low[:, 1].min() + .12)[sector(np.where(inner, 0, V[:, 0]), V[:, 2])]
    return legs() & (V[:, 1] > hem + np.interp(hem, [.1, .45, .65], [.13, .035, 0]))


def certainly_hidden(P, F, closed, kind):
    """Feet in closed shoes, and legs behind a skirt or coat (where they face each other they meet no cloth)."""
    h, out = host(), np.zeros(len(host().gnm.V), bool)
    V = h.gnm.V
    if closed:
        out |= part('foot', 'toe_base') & ((V[:, 2] > h.gnm.joint('left_foot')[2] + .035) | (V[:, 1] < .055))
    if kind == 'skirt':
        out |= legs() & (V[:, 1] > np.percentile(P[:, 1], 2))
    if kind == 'coat':
        leg = np.where(legs())[0]
        ahead = np.where(h.N[leg, 2] > 0, 1., -1.)[:, None] * [0, 0, 1]
        out[leg] |= first_hit(V[leg], ahead, .3, P, F)[1] >= 0
    return out


def shirt_below(P, F, uv, shirt):
    """The shirt that a jacket brings along: its triangles, and its part of the picture. `shirt`: where the picture
    has its colours. Slivers of it on the jacket do not count; buttons, beads and hems of the shirt do, and
    small triangles between them in the opening that lie on both, and any that little but the shirt holds."""
    share = (look_up(shirt, np.einsum('sk,tkc->tsc', SAMPLES, uv[F])) > .5).mean(1)
    T, middle = weld(P)[1][F], P[F].mean(1)
    size = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1) / 2
    in_front = (np.abs(middle[:, 0]) < .1) & (middle[:, 2] > 0)
    own = share == 1
    own |= (share > .3) & (size < 6e-4) & in_front & (middle[:, 1] > 1.2) & np.isin(T, T[own]).all(1)
    _, side = np.unique(np.sort(T[:, [[0, 1], [1, 2], [2, 0]]], 2).reshape(-1, 2), axis=0, return_inverse=True)
    side = side.reshape(-1, 3)
    on = lambda of: np.bincount(side[of].ravel(), minlength=side.max() + 1)[side]
    for _ in range(3):
        own |= ((on(own) > 0).sum(1) > 1) & ((on(~own) > 1).sum(1) < 2) & ~in_front  # in an armhole it would move with the arm

    def patches(of):
        part = np.where(of)[0]
        E = np.concatenate([T[part][:, [0, 1]], T[part][:, [1, 2]]])
        _, name = connected_components(coo_matrix((np.ones(len(E)), E.T), (T.max() + 1,) * 2))
        name = name[T[part, 0]]
        return [part[name == n] for n in np.unique(name)]
    slivers = [t for t in patches(own) if size[t].sum() < .0022 and not in_front[t].all()]
    for t in slivers:
        own[t] = False
    beside = np.isin(T, T[own]).any(1)
    bits = [t for t in patches(~own) if size[t].sum() < .012 and (beside[t].any() or (in_front[t] & (middle[t, 1] > 1.35)).all())
            and not .08 < abs(middle[t, 0].mean()) < .3]  # in the opening or at a cuff
    for t in bits:
        own[t] = True
    drawn = [ndi.binary_dilation(draw_uv(uv, F[t], shirt.shape[::-1], np.zeros(len(t))) == 0, iterations=n) if len(t) else np.zeros(shirt.shape, bool)
             for t, n in ((np.where(own)[0], 8), (np.concatenate([[], *bits]).astype(int), 2))]
    return own, np.maximum(shirt * drawn[0], drawn[1])


def build(item):
    h, sex, kind = host(), avatar(item['src']).sex, item['kind']
    f = fit(sex)
    tall = f.body[:, 1].max()
    P, F, UV, sheet, island, label, zone, n = [], [], [], [], [], [], [], 0
    parts = pieces(item)
    for s, p in enumerate(parts):
        keep = p.clear() < .99
        V, T, uv, own = p.P, p.F[keep], p.uv[keep], np.where(keep)[0]
        if item.get('reach') and s == 0:
            V, T, uv, more = lengthen(V, T, uv, f.skin, item['reach'] * tall, p, p.island[own], p.label[own],
                                      item.get('strip'))
            own = own[more]
        low = p.label[own] == 'bottom'
        if s == 0 and low.any() and not low.all() and not item.get('tucked'):  # jackets ride up on other bodies
            i, t = np.unique(T[low], return_inverse=True)
            Q, t, cloth, more = lengthen(V[i], t.reshape(-1, 3), uv[low], f.skin, WAIST * tall, p, p.island[own][low], p.label[own][low])
            T, uv, own = np.r_[T[~low], t + len(V)], np.r_[uv[~low], cloth], np.r_[own[~low], own[low][more]]
            V = np.r_[V, Q]
        isl, lab_ = p.island[own], p.label[own]
        P.append(V)
        F.append(T + n)
        UV.append(uv)
        sheet.append(np.full(len(T), s))
        island.append(isl)
        label.append(lab_)
        n += len(V)
    known = np.concatenate([p.P for p in parts]), np.concatenate([p.zone for p in parts])
    P, F, sheet, island, label = map(np.concatenate, (P, F, sheet, island, label))

    # texture
    sheets = [(UV[s], island[sheet == s], np.array(p.rgba.shape[1::-1])) for s, p in enumerate(parts)]
    atlas = Atlas(sheets, item.get('px', 1024))
    uv = np.concatenate([atlas.uv(s) for s in range(len(parts))])
    drawn = [draw_uv(UV[s].reshape(-1, 2), np.arange(UV[s].size // 2).reshape(-1, 3), p.texel.shape[::-1],
                     np.where(sheet == s)[0]) for s, p in enumerate(parts)]
    used = [t >= 0 for t in drawn]
    rgba, inside = atlas.draw([p.rgba for p in parts], used)
    bare = atlas.draw([np.float32(p.bare & (p.texel >= 0))[..., None] for p in parts], used)[0][..., 0]
    see = atlas.draw([p.rgba[..., 3:] if p.blend else np.ones_like(p.rgba[..., 3:]) for p in parts], used)[0][..., 0]
    drawn = atlas.draw([np.float32(np.maximum(t, 0))[..., None] for t in drawn], used, order=0)[0][..., 0].astype(int)
    middle = P[F].mean(1)
    middle[:, 0] = np.abs(middle[:, 0])
    texels = label[drawn], np.where(sheet == 0, island, -1)[drawn], middle[drawn]
    blur, soft = [ndi.gaussian_filter(np.float32(x), item.get('soft', 1)) for x in (bare * inside, inside)]
    alpha = np.minimum(1 - blur / np.maximum(soft, .01), see)
    cut = .5 if (alpha[inside] < .5).any() else 0
    firmly = ndi.binary_erosion(inside, iterations=2)  # the outermost texels are mixed with what lies beside them
    cloth = (firmly | (inside & ~ndi.binary_dilation(firmly, iterations=4))) & (bare < .05) & (see > .3)
    rgb = spread(rgba[..., :3], cloth)
    if 'grey' in item:
        rgb = np.where(np.isin(texels[1], item['grey'])[..., None], rgb.mean(-1, keepdims=True), rgb)
    if item.get('even'):
        rgb = spread(even_out(rgb, cloth), cloth)
    if item.get('shadows'):
        plain = region_mask(rgb, cloth, *texels, item)[0][..., 0] > .5
        rgb = np.where(cloth[..., None], lift_shadows(rgb, cloth & plain), rgb)
    if 'fill' in item:
        rgb = spread(ndi.grey_closing(rgb, (item['fill'], item['fill'], 1)), cloth)
    for *box, far in item.get('names', ()):
        rgb = without_print(rgb, box, far)
    for *box, far in item.get('marks', ()):
        rgb = without_print(rgb, box, far, tint=True, only=item.get('ink'))
    for x0, y0, x1, y1, dx, dy in item.get('patch', ()):
        rgb[y0:y1, x0:x1] = rgb[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
    mask, regions = region_mask(rgb, cloth, *texels, item)
    if 'dye' in item:
        rgb, mask, regions = dyed(rgb, cloth, mask, regions, item['dye'])
    if 'seams' in item:
        rgb = spread(clear_seams(rgb, mask, cloth, item['seams']), cloth)
    images = [webp(rgb, alpha if cut else None, item.get('quality', 84))]
    images.append(webp(mask[::2, ::2], quality=60))

    # shape
    if kind not in ('hat', 'shoe'):
        P, F, uv, own = split_long(P, F, uv, item.get('fine', .055))
        label, island, sheet = label[own], island[own], sheet[own]
    zone = known[1][cKDTree(known[0]).query(P)[1]]
    if 'cape' in item:
        _, t, share, _ = Surface(parts[0].P, parts[0].F).query(P, k=16)
        made = np.einsum('vk,vkb->vb', share, parts[0].W[parts[0].F[t]])
        cape = np.isin(np.arange(len(P)), F[label == item['cape']])
        front = cape & (P[:, 1] < 1.1)
        x, y, z = P[front].T
        middle = smoothstep(-.06, .04, z) * (1 - smoothstep(.25, .42, np.abs(x)))
        P[front, 1] += item['front'] * (1.1 - y) / (1.1 - y.min()) * middle
    closed = is_closed(item)
    if 'grow' in item:
        for side in (P[:, 0] > 0, P[:, 0] <= 0):
            middle = (P[side].min(0) + P[side].max(0)) / 2 * [1, 0, 1]
            P[side] = (P[side] - middle) * [item['grow'], 1, item['grow']] + middle
    if 'heel' in item:
        P[:, 2] += item['heel'] * np.clip((-.03 - P[:, 2]) / (-.03 - P[:, 2].min()), 0, 1)
    if 'tilt' in item:
        middle, a = P.mean(0), np.radians(item['tilt'])
        P = (P - middle) @ [[1, 0, 0], [0, np.cos(a), np.sin(a)], [0, -np.sin(a), np.cos(a)]] + middle
    if 'rise' in item:
        P[:, 1] += item['rise']
    if 'snug' in item:
        q, t, _, _ = f.skin.query(P, k=16)
        pull = f.skin.N[t] * np.clip(((P - q) * f.skin.N[t]).sum(1) - .01, 0, .1)[:, None] * item['snug']
        near, w = neighbours(P, .05)
        P = P - (pull[near] * w).sum(1) * np.isin(zone, (TORSO, LEG, LEG + RIGHT))[:, None]
    if 'longer' in item:
        trunk, waist = zone % RIGHT == TORSO, WAIST * tall
        P[trunk, 1] -= item['longer'] * np.clip((waist - P[trunk, 1]) / (waist - P[trunk, 1].min()), 0, 1)
    if 'higher' in item:
        P[:, 1] += item['higher'] * np.clip((P[:, 1] - CROTCH) / (P[:, 1].max() - CROTCH), 0, 1)
    if kind not in ('hat', 'shoe'):  # lids of sleeves and trouser legs would drag the hems along
        hips = (label == 'bottom') & (P[F][..., 1].min(1) > CROTCH)
        keep = (zone[F] % RIGHT == TORSO).any(1) | hips | ~buried(f.dressed, P, F)
        F, uv, label, island, sheet = F[keep], uv[keep], label[keep], island[keep], sheet[keep]
    firm = f.body[:, 1] > (.09 if 'shoes' in label else -1)  # soles stay on the floor
    lifted = f.lift(P, F, [(part, skin & firm) for part, skin in zones(zone, kind)], item['gap'] if 'gap' in item else GAP[item['layer']])
    if closed:
        i = np.unique(F[label == 'shoes'])
        lifted[i] = P[i] + (lifted[i] - P[i]) * smoothstep(.1, .16, P[i, 1])[:, None]
    P = without_spikes(lifted, P, F, item['calm']) if 'calm' in item else lifted
    if 'lap' in item:
        shawl = np.isin(np.arange(len(P)), F[np.isin(label, ('hat', 'opacity'))])
        _, t, _, _ = f.skin.query(P, k=16)
        P = P + f.skin.N[t] * (item['lap'] * shawl * (1 - smoothstep(1.2, 1.45, P[:, 1])))[:, None]
    if 'straps' in item:
        q, t, _, _ = f.skin.query(P, k=16)
        off = np.clip(((P - q) * f.skin.N[t]).sum(1) - .002, 0, .03) * smoothstep(item['straps'] - .05, item['straps'], P[:, 1])
        P = P - f.skin.N[t] * off[:, None]
    if kind not in ('hat', 'shoe'):
        if kind != 'skirt' and (label == 'bottom').any() and not item.get('tucked'):  # a waistband would poke through the jacket
            P = beneath(P, F[label == 'top'], np.unique(F[label == 'bottom']), f.skin)
        rim = np.where(label == 'bottom', .05, .015)  # one can look below the hem of a jacket
        keep = outer_cloth(P, F, zone, outward(P, F, f.skin, kind), island + 1000 * sheet, rim, kind == 'skirt') | folded(P, F, zone, item)
        F, uv, label = F[keep], uv[keep], label[keep]
    fabric = item['fabric'] if isinstance(item['fabric'], dict) else {}
    cloth_of = np.array([fabric.get(x, fabric.get('', 'cotton')) if fabric else item['fabric'] for x in label])
    order = np.argsort(cloth_of, kind='stable')
    F, uv, cloth_of = F[order], uv[order], cloth_of[order]
    key = np.c_[F.ravel(), np.round(uv.reshape(-1, 2) * 8192).astype(np.int64)]
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    of = F.ravel()[first]
    P, zone, uv, F = P[of], zone[of], uv.reshape(-1, 2)[first], inv.reshape(-1, 3)
    tall_boot = kind == 'shoe' and P[:, 1].max() > .2
    P, links = to_average(P, F, f.body, f.skin, zone, 'close' if tall_boot else kind)
    if kind in ('hat', 'shoe'):
        links = stiff(P, links, kind)
    else:
        low = hanging(P, F, kind)
        if 'flare' in item:
            P = flared(P, low, item['flare'])
        links = swing(P, links, low)
        if 'cape' in item:
            links = as_made(P, links, made[of], cape[of])
        if 'lap' in item:
            links = beside_arms(P, links, shawl[of])
    if kind != 'hat' and (kind != 'shoe' or tall_boot):
        # a narrow toe cap runs through the foot, but is no lining
        keep = ~buried(h, P, F) | (zone[F] % RIGHT == FOOT).all(1) | folded(P, F, zone, item)
        F, cloth_of = F[keep], cloth_of[keep]

    opaque = look_up(alpha, np.einsum('sk,tkc->tsc', SAMPLES, uv[F])) > .5
    solid_cloth = F[opaque.mean(1) > .5]
    look = HIDING[kind] | ({'rim': item['rim']} if 'rim' in item else {})
    hides = hidden_skin(h, P, solid_cloth, also=certainly_hidden(P, solid_cloth, closed, kind), **look)
    more = {}
    if item.get('own'):
        names = [r['name'] for r in regions]
        channels = [names.index(name) if name else 3 for name in item['own']]
        own, shirt = shirt_below(P, F, uv, np.dstack([mask, 1 - mask.sum(-1)])[..., channels].sum(-1))
        shirt = ndi.gaussian_filter(np.float32(shirt), 1.5)
        P = close_gaps(P, F[~own], .0045, (P[:, 1] > 1.46) & (np.abs(P[:, 0]) < .12) & (P[:, 2] < .05))
        fill, place, colour = fill_holes(P, F[~own], .2)
        P, uv, links = np.r_[P, P[place]], np.r_[uv, uv[colour]], {k: np.r_[v, v[place]] for k, v in links.items()}
        F, own, opaque = np.r_[F, fill], np.r_[own, np.zeros(len(fill), bool)], np.r_[opaque, np.ones((len(fill), opaque.shape[1]), bool)]
        cloth_of = np.r_[cloth_of, np.full(len(fill), cloth_of[-1])]
        jacket = F[(opaque.mean(1) > .5) & ~own]
        open_ = hidden_skin(h, P, jacket, also=certainly_hidden(P, jacket, closed, kind), **look)
        more = {'own': np.packbits(own, bitorder='little'), 'open': np.packbits(open_ & hides, bitorder='little')}
        images.append(webp(np.repeat(shirt[::2, ::2, None], 3, 2), quality=60))
    if kind == 'shoe':  # nothing shows below the sole
        hides |= h.ext & (h.gnm.V[:, 1] < .04) & (h.N[:, 1] < -.3)
    if kind == 'skirt':
        hides = np.where(legs(), under_skirt(P[hanging(P, F, kind)]), hides)
    groups = []
    for name in dict.fromkeys(cloth_of):
        t = np.where(cloth_of == name)[0]
        groups.append({'start': int(t[0]) * 3, 'count': len(t) * 3, 'image': 0,
                       'cut': cut, 'sides': item.get('sides', 2), 'fabric': str(name)})
    meta = {'id': item['id'], 'layer': item['layer'], 'hair': item.get('hair', 'keep'), 'groups': groups,
            'mask': 1, 'regions': regions}
    if more:
        meta['own'] = 2
    if kind in ('hat', 'shoe') and not tall_boot:
        meta['rigid'] = True
    path = OUT / 'wear' / f"{item['id']}.pak"
    size = save_bound(path, meta, np.round(P * 2 ** 14) / 2 ** 14, uv, F, links | more, hides, images)
    print(f"{item['id']:26s} {len(F):5d} triangles {atlas.width}x{atlas.height} {size / 1000:.0f} kB "
          f"(images {' '.join('%.0f' % (len(i[0]) / 1000) for i in images)}) "
          f"{' '.join(r['name'] + r['color'] for r in regions)}", flush=True)


def build_all(items):
    for item in items:
        build(item)


def catalogue():
    out = []
    for i in ITEMS:
        path = OUT / 'wear' / f"{i['id']}.pak"
        if path.exists():
            out.append({k: i[k] for k in ('id', 'name', 'slot', 'layer', 'keywords')} | {
                'gender': i.get('gender', 'any'), 'regions': read_pak(path)[0]['regions'], 'style': i['style'],
                **({'hood': True} if i.get('hair') == 'hide' else {}), **({'shirt': True} if 'own' in i and not i.get('low') else {}), **({'open': True} if i.get('open') else {}),
                'source': 'Microsoft Rocketbox', 'author': 'Microsoft', 'license': 'MIT',
                'url': 'https://github.com/microsoft/Microsoft-Rocketbox'})
    dump_json(OUT / 'wear' / '_rocketbox.json', out)
    print(len(out), 'items, %.1f MB' % (sum((OUT / 'wear' / f"{e['id']}.pak").stat().st_size for e in out) / 1e6))


if __name__ == '__main__':
    unpack()
    wanted = [i for i in ITEMS if not sys.argv[1:] or i['id'] in sys.argv[1:] or i['src'] in sys.argv[1:]]
    for sex in {avatar(i['src']).sex for i in wanted}:
        fit(sex)
    by_avatar = [[i for i in wanted if i['src'] == name] for name in dict.fromkeys(i['src'] for i in wanted)]
    with Pool(3) as pool:
        pool.map(build_all, by_avatar, chunksize=1)
    catalogue()
