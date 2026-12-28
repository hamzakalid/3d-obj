"""Packs the models and textures of the street things and plants for the game: python3 -I pack.py MODELS SURFACES OUT

MODELS: folder with plants/*.pak, street/*.pak, vehicles/bicycle.pak, tex/*.webp, slots.json, index.json; SURFACES: folder with surfaces.pak
and index.json (the rock). OUT gets things.pak (all models in one vertex layout), skins.webp (colour layers one below the other),
cutouts.webp (alpha of the two leaf layers), relief.webp (bumps of bark and rock) and credits.json.
The pictures of trees for the distance come from bake.mjs afterwards.

A vertex: position (int16, scaled), normal with the texture layer as fourth number, uv, tone (colour times shade, last: how much it sways),
stuff (roughness, metalness, share of the paint, light group), see materials.js.
"""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[5] / 'pipeline'))
from pak import read_pak, write_pak  # noqa: E402

MODELS, SURFACES, OUT = map(Path, sys.argv[1:4])
LAYERS = ['street', 'signs', 'bark', 'bark_pine', 'bark_palm', 'rock', 'leaves', 'leaves2']
RELIEF = ['bark', 'bark_pine', 'bark_palm', 'rock']  # the layers from 2 on
PLAIN = (.06, .53)  # a white spot in the layer of the signs, for parts without a picture
USED = {
    'plants': 'street_lime park_oak olive umbrella_pine cypress date_palm bush bougainvillea hedge lavender flowers grass_tuft dry_grass',
    'street': 'lamp_street lamp_lantern traffic_light bench cafe_table cafe_chair parasol bin bike_rack bus_stop planter kiosk stall stall_teal '
              'beach_umbrella lounger boat menu_board',
    'vehicles': 'bicycle',
}
slots = json.loads((MODELS / 'slots.json').read_text())
index = {i['id']: i for i in json.loads((MODELS / 'index.json').read_text())['items']}
out, meta = {}, {'layers': LAYERS, 'models': {}}


def write(name, level, pos, nor, uv, tone, stuff, solid, glass=None, **more):
    """One level of a model. glass: triangles that are seen through and drawn by themselves."""
    half = np.abs(pos).max()
    span = max(np.abs(uv).max(), 1e-6)
    key = f'{name}_{level}'
    tri = np.concatenate([solid, glass]) if glass is not None and len(glass) else solid
    out[key + '_p'] = np.round(pos / half * 32767).astype(np.int16)
    out[key + '_n'] = np.concatenate([np.round(nor * 127), more.pop('layer')[:, None]], 1).astype(np.int8)
    out[key + '_t'] = np.round(uv / span * 32767).astype(np.int16)
    out[key + '_c'], out[key + '_m'], out[key + '_i'] = tone.astype(np.uint8), stuff.astype(np.uint8), tri.astype(np.uint16)
    entry = meta['models'].setdefault(name, {'levels': {}, **more})
    entry['levels'][level] = {'scale': float(half) / 32767, 'uv': float(span) / 32767, 'solid': len(solid) * 3, 'glass': (len(tri) - len(solid)) * 3}


def read(kind, name, level):
    m, a = read_pak(MODELS / kind / f'{name}.pak')
    at = next((x for x in m['levels'] if x['name'] == level), None)
    if not at and level == 'mid' and kind != 'plants':
        return read(kind, name, 'far')
    if not at:
        return None
    get = lambda k: a[f'{level}_{k}'].astype(np.float32)  # noqa: E731
    pos, nor, uv = get('pos') * at['scale'] + np.array(at['at'], np.float32), get('nor') / 127, get('uv') * at['uvScale']
    tone, stuff, tri = get('col'), get('mat'), a[f'{level}_idx'].astype(int).reshape(-1, 3)
    layer, solid, glass = np.full(len(pos), 1.), [], []
    for part in at['parts']:
        s, own = slots[part['slot']], tri[part['start'] // 3:(part['start'] + part['count']) // 3]
        used = np.unique(own)
        if s['tex']:
            layer[used] = LAYERS.index(s['tex'])
        else:
            uv[used] = PLAIN
        (glass if s.get('blend') == 2 else solid).append(own)
    return dict(pos=pos, nor=nor, uv=uv, tone=tone, stuff=stuff, layer=layer, solid=np.concatenate(solid), glass=np.concatenate(glass) if glass else np.zeros((0, 3), int))


def part_of(m, keep):
    """The triangles whose corners are all in `keep`."""
    tri = m['solid'][np.all(keep[m['solid']], axis=1)]
    used, tri = np.unique(tri, return_inverse=True)
    return dict({k: m[k][used] for k in ('pos', 'nor', 'uv', 'tone', 'stuff', 'layer')}, solid=tri.reshape(-1, 3))


def moved(m, turn, by, size):
    c, s = np.cos(turn), np.sin(turn)
    r = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return dict(m, pos=m['pos'] @ r.T * size + by, nor=m['nor'] @ r.T)


def join(parts):
    made, start = {k: [] for k in ('pos', 'nor', 'uv', 'tone', 'stuff', 'layer', 'solid')}, 0
    for p in parts:
        for k in made:
            made[k].append(p[k] + start if k == 'solid' else p[k])
        start += len(p['pos'])
    return {k: np.concatenate(v) for k, v in made.items()}


def top_at(m, x, z, below):
    """Height of the highest surface under a point."""
    a, b, c = (m['pos'][m['solid'][:, k]] for k in range(3))
    d = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2])
    d = np.where(np.abs(d) < 1e-9, np.inf, d)
    u = ((b[:, 2] - c[:, 2]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (z - c[:, 2])) / d
    v = ((c[:, 2] - a[:, 2]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (z - c[:, 2])) / d
    y = u * a[:, 1] + v * b[:, 1] + (1 - u - v) * c[:, 1]
    y = y[(u > 1e-4) & (v > 1e-4) & (1 - u - v > 1e-4) & (y < below)]
    return float(y.max()) if len(y) else None


def tube(points, radius, tone, stuff, sides=8):
    """A bent rod."""
    points = np.array(points, float)
    along = np.gradient(points, axis=0)
    along /= np.linalg.norm(along, axis=1)[:, None]
    side = np.tile([1., 0, 0], (len(points), 1))
    up = np.cross(along, side)
    turn = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    ring = np.cos(turn)[None, :, None] * side[:, None] + np.sin(turn)[None, :, None] * up[:, None]
    n, tri = len(points), []
    for i in range(n - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            tri += [[a, b, b + sides], [a, b + sides, a + sides]]
    size = n * sides
    return dict(pos=(points[:, None] + ring * radius).reshape(-1, 3), nor=ring.reshape(-1, 3), uv=np.tile(PLAIN, (size, 1)), tone=np.tile(tone, (size, 1)), stuff=np.tile(stuff, (size, 1)), layer=np.ones(size), solid=np.array(tri))


def ball(times):
    t = (1 + 5 ** .5) / 2
    pos = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    tri = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    pos = [np.array(p) / np.linalg.norm(p) for p in pos]
    for _ in range(times):
        seen, fine = {}, []

        def between(a, b):
            k = (min(a, b), max(a, b))
            if k not in seen:
                m = pos[a] + pos[b]
                pos.append(m / np.linalg.norm(m))
                seen[k] = len(pos) - 1
            return seen[k]
        for a, b, c in tri:
            d, e, f = between(a, b), between(b, c), between(c, a)
            fine += [[a, d, f], [b, e, d], [c, f, e], [d, e, f]]
        tri = fine
    return np.array(pos), np.array(tri)


def bulbs(m, places, drop, sides):
    """Lamps that hang from the roof of a stall for the evening, each on its cord."""
    parts = [m]
    for x, z in places:
        top = top_at(m, x, z, 3)
        pos, tri = ball(1 if sides > 4 else 0)
        size = len(pos)
        parts.append(tube([[x, top - drop + .05, z], [x, top, z]], .006, [30, 30, 30, 0], [150, 0, 0, 0], sides))
        parts.append(dict(pos=pos * .05 + [x, top - drop, z], nor=pos, uv=np.tile(PLAIN, (size, 1)), tone=np.tile([255, 212, 150, 0], (size, 1)), stuff=np.tile([90, 0, 0, 5], (size, 1)), layer=np.ones(size), solid=tri))
    return join(parts)


def boards(m, high):
    """Floor boards for the boat, from side to side a little above the sea outside, which would show through its bottom."""
    a = m['pos'][m['solid']]
    zs, sides = np.linspace(-2.2, 2.2, 23), []
    crossing = []
    for i, j in ((0, 1), (1, 2), (2, 0)):
        p, q = a[:, i], a[:, j]
        t = (high - p[:, 1]) / np.where(np.abs(q[:, 1] - p[:, 1]) < 1e-9, np.inf, q[:, 1] - p[:, 1])
        crossing.append((np.where(((t > 0) & (t < 1))[:, None], p + (q - p) * t[:, None], np.nan)))
    crossing = np.stack(crossing, 1)
    for z in zs:
        wide = []
        for c in crossing:
            c = c[~np.isnan(c[:, 0])]
            if len(c) == 2 and min(c[:, 2]) <= z <= max(c[:, 2]) and abs(c[0, 2] - c[1, 2]) > 1e-6:
                x = c[0, 0] + (c[1, 0] - c[0, 0]) * (z - c[0, 2]) / (c[1, 2] - c[0, 2])
                if x > .02:
                    wide.append(x)
        sides.append(max(wide) - .015 if wide else 0)  # the outside; oars lie in it
    pos, uv, tone, tri = [], [], [], []
    for k, x in enumerate(np.arange(-.72, .72, .12)):
        dark = 150 + 60 * ((k * 7) % 5) / 5
        for i in range(len(zs) - 1):
            corners = []
            for z, half in ((zs[i], sides[i]), (zs[i + 1], sides[i + 1])):
                corners += [[np.clip(x + .004, -half, half), high, z], [np.clip(x + .116, -half, half), high, z]]
            if min(sides[i], sides[i + 1]) < .03 or corners[0][0] == corners[1][0] and corners[2][0] == corners[3][0]:
                continue
            n = len(pos)
            pos += corners
            uv += [[c[2] * .7 + k * .37, .03 + .07 * (c[0] - x) / .12] for c in corners]
            tone += [[dark, dark, dark, 0]] * 4
            tri += [[n, n + 2, n + 1], [n + 1, n + 2, n + 3]]
    size = len(pos)
    return dict(pos=np.array(pos), nor=np.tile([0., 1, 0], (size, 1)), uv=np.array(uv), tone=np.array(tone), stuff=np.tile([170, 0, 0, 0], (size, 1)), layer=np.zeros(size), solid=np.array(tri))


def thinned(m, one_of, grow):
    """Fewer and larger leaves for further away."""
    wood = part_of(m, m['layer'] < LAYERS.index('leaves'))
    quads = part_of(m, m['layer'] >= LAYERS.index('leaves'))
    n = len(quads['pos']) // 4 * 4
    keep = np.repeat(np.arange(n // 4) % one_of == 0, 4)
    middle = np.repeat(quads['pos'][:n].reshape(-1, 4, 3).mean(1), 4, 0)
    quads['pos'][:n] = middle + (quads['pos'][:n] - middle) * grow
    return join([wood, part_of(quads, np.concatenate([keep, np.zeros(len(quads['pos']) - n, bool)]))])


def reach(m):
    """How wide a crown is on the whole: half of its leaves lie further out, half further in; the same for nine tenths of them."""
    t = m['pos'][m['solid'][m['layer'][m['solid'][:, 0]] >= LAYERS.index('leaves')]]
    out, area = np.hypot(t[..., 0], t[..., 2]).max(1), np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1)
    order = np.argsort(out)
    share = np.cumsum(area[order]) / area.sum()
    return (out[order][np.searchsorted(share, .5)] + out[order][np.searchsorted(share, .9)]) / 2


def like(m, near):
    """The larger leaves of the middle step would make the crown wider and higher: moves them inwards until it is as wide and high as the near one."""
    leaf = np.flatnonzero(m['layer'] >= LAYERS.index('leaves'))
    leaf = leaf[:len(leaf) // 4 * 4]
    was = m['pos'][leaf].reshape(-1, 4, 3)
    at, middle, top = was.mean(1, keepdims=True), np.array([0, was[..., 1].mean(), 0]), near['pos'][:, 1].max()
    low, high = .2, 1
    for _ in range(18):
        k = (low + high) / 2
        now = middle + (at - middle) * [k, 1, k] + (was - at) * k ** .4
        m['pos'][leaf] = now.reshape(-1, 3)
        low, high = (k, high) if reach(m) < reach(near) else (low, k)
    over = m['pos'][leaf][:, 1].max() - top
    if over > 0:
        m['pos'][leaf, 1] -= over * np.clip((m['pos'][leaf, 1] - middle[1]) / (top + over - middle[1]), 0, 1)
    return m


# Middle of each seat, its front edge and how high a back may begin; the height is measured on the model.
RED = .0624  # in the picture the red stripes lie this far above the green ones
BULBS = {'stall': ([(-.72, .15), (.72, .15)], .3), 'stall_teal': ([(-.72, .15), (.72, .15)], .3), 'kiosk': ([(-.6, 1.25), (.6, 1.25)], .22)}
SEATS = {'bench': ([-.55, 0, .55], -.02, .24), 'cafe_chair': ([0], -.01, .2), 'bus_stop': ([-1.2, -.5, .2], -.36, .16), 'lounger': ([.1], .2, .25)}  # on the lounger from the side

for kind, names in USED.items():
    for name in names.split():
        levels = {level: read(kind, name, level) for level in ('near', 'mid')}
        about = {k: index[name][k] for k in ('paint', 'crown', 'trunk', 'lamp', 'waterline') if index[name].get(k) is not None}
        about['size'] = index[name]['size']
        if name in SEATS:
            xs, z, front = SEATS[name]
            tops = [max(t for t in (top_at(levels['near'], x + dx, z + dz, .56) for dx in (-.08, 0, .08) for dz in (-.06, 0, .06)) if t) for x in xs]
            about['seats'] = [[x, round(y - (.03 if name == 'lounger' else 0), 3), z] for x, y in zip(xs, tops)]  # cloth gives way
            about['front'] = front
        if kind == 'plants' and name not in ('hedge', 'date_palm') and (levels['near']['layer'] >= LAYERS.index('leaves')).any():
            levels['mid'] = like(levels['mid'], levels['near'])
        if name == 'hedge':
            levels['low'] = thinned(levels['mid'], 3, 1.7)
        for level, m in levels.items():
            if not m:
                continue
            if name == 'boat':
                m = join([m, boards(m, .3)])
            if name in ('kiosk', 'bus_stop'):  # signs shine less than lamps
                m['stuff'][m['stuff'][:, 3] == 5, 3] = 4
            if name in BULBS:
                m = dict(bulbs(m, *BULBS[name], 5 if level == 'near' else 3), glass=m.get('glass'))
            write(name, level, **m, **about)
            if name == 'beach_umbrella':
                write('beach_umbrella_red', level, **dict(m, uv=m['uv'] - np.array([0, RED]) * ((m['uv'][:, 1] > .31) & (m['uv'][:, 1] < .375))[:, None]), **about)
            if name == 'planter':  # the same pot with lavender
                pot = part_of(m, m['layer'] < LAYERS.index('leaves'))
                low = pot['pos'][np.abs(pot['pos'][:, [0, 2]]).max(1) < .05][:, 1].max() if level == 'near' else .5
                tufts = [moved(read('plants', 'lavender', level), k, [.17 * np.sin(k * 2.1), low - .02, .17 * np.cos(k * 2.1)], .82) for k in range(3)]
                write('planter_lavender', level, **join([pot, *tufts]), **about)
            if name == 'traffic_light':  # on the other side of the street walkers have to see it too
                flip = dict(m, pos=m['pos'] * [-1, 1, 1], nor=m['nor'] * [-1, 1, 1], solid=m['solid'][:, ::-1])
                write('traffic_light_right', level, **flip, **about)


# ---- a lantern on a bracket, for the walls of the old town: z = 0 is the wall, y = 0 the height of the bracket

def block(lo, hi, tone, stuff):
    pos, nor, tri = [], [], []
    for axis in range(3):
        for sign in (0, 1):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            for a, b in ((0, 0), (1, 0), (1, 1), (0, 1)):
                p = [0, 0, 0]
                p[axis], p[u], p[v] = (lo, hi)[sign][axis], (lo, hi)[a][u], (lo, hi)[b][v]
                n = [0, 0, 0]
                n[axis] = sign * 2 - 1
                pos.append(p)
                nor.append(n)
            k = len(pos) - 4
            tri += [[k, k + 1, k + 2], [k, k + 2, k + 3]] if sign else [[k, k + 2, k + 1], [k, k + 3, k + 2]]
    return dict(pos=np.array(pos, float), nor=np.array(nor, float), uv=np.tile(PLAIN, (24, 1)), tone=np.tile(tone, (24, 1)), stuff=np.tile(stuff, (24, 1)), layer=np.ones(24), solid=np.array(tri))


IRON, DULL = [14, 15, 16, 0], [122, 140, 0, 0]
arm = [[0, -.1 + .1 * np.sin(t), .02 + .5 * (1 - np.cos(t))] for t in np.linspace(0, np.pi / 2, 8)]
scroll = [[0, -.42 + .34 * np.sin(t), .02 + .4 * (1 - np.cos(t))] for t in np.linspace(.05, 1.35, 9)]
for level, sides in (('near', 8), ('mid', 5)):
    head = read('street', 'lamp_lantern', level)
    head = moved(part_of(head, head['pos'][:, 1] > (2.98 if level == 'near' else 2.9)), 0, [0, -3.0, .5], 1)
    write('lamp_wall', level, **join([head, tube(arm, .016, IRON, DULL, sides), tube([[0, -.02, .5], [0, .08, .5]], .016, IRON, DULL, sides), tube(scroll, .011, IRON, DULL, sides), block([-.055, -.5, 0], [.055, .04, .022], IRON, DULL)]), size=[.42, 1.45, .75], lamp=[0, .28, .5])


# ---- the ground around trees and bushes in paved places: earth in a frame of stone, level with the paving or raised and planted

def frame(half, bar, high, earth):
    stone, soil = dict(tone=[172, 166, 158, 0], stuff=[200, 0, 0, 0]), dict(tone=[92, 74, 58, 0], stuff=[240, 0, 0, 0])
    a, b = half, half - bar
    parts = [block(lo, hi, **stone) for lo, hi in (([-a, -.3, -a], [a, high, -b]), ([-a, -.3, b], [a, high, a]), ([-a, -.3, -b], [-b, high, b]), ([b, -.3, -b], [a, high, b]))]
    m = join([*parts, block([-b, -.3, -b], [b, earth, b], **soil)])
    flat = np.abs(m['nor']).argmax(1)
    m['uv'] = np.where((flat == 0)[:, None], m['pos'][:, [2, 1]], np.where((flat == 1)[:, None], m['pos'][:, [0, 2]], m['pos'][:, [0, 1]])) * .9
    m['layer'] = np.full(len(m['pos']), float(LAYERS.index('rock')))
    return m


for level in ('near', 'mid'):
    write('pit', level, **frame(.74, .09, .028, .014), size=[1.48, .06, 1.48])
    tufts = [moved(read('plants', 'lavender', level), k * 1.7, [.52 * np.sin(k * 1.257 + .4), .1, .52 * np.cos(k * 1.257 + .4)], .62) for k in range(5)]
    write('bed', level, **join([frame(.95, .13, .16, .115), *tufts]), size=[1.9, .6, 1.9])


# ---- boulders: a body cut by planes, its edges worn round, with bumps

def boulder(seed, times, size):
    rng = np.random.default_rng(seed)
    normals = rng.normal(size=(15, 3))
    normals = np.concatenate([normals, [[.1, 1, .05], [0, -1, 0]]])
    normals[:15, 1] = np.abs(normals[:15, 1]) + .25  # no wall leans over
    normals /= np.linalg.norm(normals, axis=1)[:, None]
    away = np.concatenate([rng.uniform(.62, 1.0, 15), [.72, .55]])
    waves = [(rng.normal(size=3) * f, rng.uniform(0, 6.28), g) for f, g in ((2.2, .05), (2.6, .05), (4.5, .026), (5.5, .022), (9, .011), (12, .008))]
    d, tri = ball(times)
    r = (np.maximum(d @ normals.T, 1e-3) / away) ** 13
    r = r.sum(1) ** (-1 / 13)
    r *= 1 + sum(g * np.sin(d @ w + p) for w, p, g in waves)
    pos = d * r[:, None] * size
    pos[:, 1] = np.where(pos[:, 1] < 0, pos[:, 1] * .7, pos[:, 1]) - .06 * size[1]  # it stands in the ground where it is widest
    side = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    nor = np.zeros_like(pos)
    for k in range(3):
        np.add.at(nor, tri[:, k], side)
    nor /= np.linalg.norm(nor, axis=1)[:, None]
    # Flat pictures from three sides; corners are doubled where the side changes.
    axis = np.abs(side).argmax(1)
    keys, inverse = np.unique(np.stack([tri.ravel(), np.repeat(axis, 3)], 1), axis=0, return_inverse=True)
    p, n, a = pos[keys[:, 0]], nor[keys[:, 0]], keys[:, 1]
    uv = np.where((a == 0)[:, None], p[:, [2, 1]], np.where((a == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]])) / 1.7
    high = np.clip(p[:, 1] / pos[:, 1].max(), 0, 1)
    shade = (.62 + .38 * np.clip(high * 3, 0, 1)) * (.92 + .1 * n[:, 1])
    tone = np.concatenate([np.clip(shade[:, None] * [226, 218, 205], 0, 255), np.zeros((len(p), 1))], 1)
    return dict(pos=p, nor=n, uv=uv, tone=tone, stuff=np.tile([215, 0, 0, 0], (len(p), 1)), layer=np.full(len(p), 5.), solid=inverse.reshape(-1, 3))


for i, (seed, size) in enumerate((([4, [.95, .8, .8]]), ([11, [1.05, .62, .75]]))):
    for level, times in (('near', 3), ('mid', 2)):
        m = boulder(seed, times, size)
        write(f'rock_{i}', level, **m, size=[round(float(v), 3) for v in np.ptp(m['pos'], 0)])

print(len(out), 'arrays', write_pak(OUT / 'things.pak', meta, out) // 1024, 'KB')
for name, m in meta['models'].items():
    print(name, {k: v['solid'] // 3 for k, v in m['levels'].items()}, m.get('seats', ''))


# ---- textures

def spread(img):
    """Leaves keep their colour a little beyond their edge, or far away a dark rim would mix in."""
    a = np.asarray(img.convert('RGBA')).astype(np.float32)
    colour, weight = a[..., :3] * (a[..., 3:] > 100), (a[..., 3:] > 100).astype(np.float32)
    mean = (colour * weight).sum((0, 1)) / weight.sum()
    done, known = colour.copy(), weight.copy()
    for step in (1, 1, 2, 3, 5, 8, 13, 21, 34):
        c, w = done * known, known.copy()
        for axis in (0, 1):
            c = c + np.roll(c, step, axis) + np.roll(c, -step, axis)
            w = w + np.roll(w, step, axis) + np.roll(w, -step, axis)
        done = np.where(known > 0, done, np.where(w > 0, c / np.maximum(w, 1e-6), 0))
        known = np.maximum(known, w > 0)
    return Image.fromarray(np.where(known > 0, done, mean).astype(np.uint8)), Image.fromarray(a[..., 3].astype(np.uint8))


pack = (SURFACES / 'surfaces.pak').read_bytes()
size, = struct.unpack('<I', pack[:4])
head, stone = json.loads(pack[4:4 + size]), next(m for m in json.loads((SURFACES / 'index.json').read_text()) if m['id'] == 'rock')


def surface(k, n):
    at, long = head['materials'][k]['blobs'][n]
    return Image.open(io.BytesIO(pack[4 + size + at:4 + size + at + long])).convert('RGB')


skins, cutouts, relief = Image.new('RGB', (1024, 1024 * len(LAYERS))), Image.new('L', (1024, 2048)), Image.new('RGB', (512, 512 * len(RELIEF)), (128, 128, 255))
for i, name in enumerate(LAYERS):
    img = surface(stone['layer'], 0) if name == 'rock' else Image.open(MODELS / 'tex' / f'{name}.webp')
    if name.startswith('leaves'):
        img, alpha = spread(img)
        cutouts.paste(alpha, (0, 1024 * (i - LAYERS.index('leaves'))))
    if name == 'bark_palm':  # softer: from a few steps away its pattern looked like a net
        a = np.asarray(img.convert('RGB')).astype(np.float32)
        img = Image.fromarray(np.clip((a * .42 + a.mean((0, 1)) * .58) * 1.4, 0, 255).astype(np.uint8))
    if name == 'signs':
        img = img.convert('RGB')
        img.paste((255, 255, 255), (0, 505, 1024, 625))  # number plates of the cars, not needed here
    skins.paste(img.convert('RGB').resize((1024, 1024), Image.LANCZOS), (0, 1024 * i))


def bumps(img, strong):
    """Slopes out of light and dark."""
    h = np.asarray(img.convert('L').resize((512, 512), Image.LANCZOS)).astype(np.float32) / 255
    x, y = np.roll(h, 1, 1) - np.roll(h, -1, 1), np.roll(h, 1, 0) - np.roll(h, -1, 0)
    n = np.stack([x * strong, -y * strong, np.ones_like(h)], -1)
    return Image.fromarray(((n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5) * 255).astype(np.uint8))


for i, name in enumerate(RELIEF):
    if name == 'rock':
        three = np.asarray(surface(stone['layer'], 1))[..., 0]
        x, y = three[:512], three[512:1024]
        z = np.sqrt(np.clip(1 - (x / 127.5 - 1) ** 2 - (y / 127.5 - 1) ** 2, 0, 1)) * 127.5 + 127.5
        img = Image.fromarray(np.stack([x, y, z], -1).astype(np.uint8))
    elif name == 'bark_palm':
        img = bumps(Image.open(MODELS / 'tex' / 'bark_palm.webp'), 3)
    else:
        img = Image.open(MODELS / 'tex' / f'{name}_n.webp').convert('RGB').resize((512, 512), Image.LANCZOS)
    relief.paste(img, (0, 512 * i))
skins.save(OUT / 'skins.webp', quality=84, method=6)
cutouts.save(OUT / 'cutouts.webp', quality=92, method=6)
relief.save(OUT / 'relief.webp', quality=88, method=6)
for f in sorted(OUT.iterdir()):
    print(f.name, f.stat().st_size // 1024, 'KB')

# ---- who made it

names = [n for group in USED.values() for n in group.split()]
credits, same = [], {}
for n in names:
    i = index[n]
    key = (i['author'], i['licence'], i['address'])
    if key in same:
        same[key]['title'] += ', ' + n.replace('_', ' ')
        continue
    same[key] = {'id': n, 'title': n.replace('_', ' '), 'author': i['author'], 'licence': i['licence'], 'address': i['address']}
    credits.append(same[key])
credits += [
    {'id': 'bark', 'title': 'bark_willow_02 and other bark photographs, by way of ez-tree 1.1.0', 'author': 'Poly Haven; ez-tree: Daniel Greenheck', 'licence': 'CC0-1.0 (ez-tree: MIT)', 'address': 'https://github.com/dgreenheck/ez-tree'},
    {'id': 'rock', 'title': stone['name'], 'author': stone['author'], 'licence': stone['licence'], 'address': stone['address']},
    {'id': 'lettering', 'title': 'Barlow Semi Condensed', 'author': 'The Barlow Project Authors', 'licence': 'OFL-1.1', 'address': 'https://github.com/jpt/barlow'},
    {'id': 'lettering-arabic', 'title': 'Noto Kufi Arabic', 'author': 'The Noto Project Authors', 'licence': 'OFL-1.1', 'address': 'https://github.com/notofonts/arabic'},
]
(OUT / 'credits.json').write_text(json.dumps(credits, indent=1, ensure_ascii=False))
