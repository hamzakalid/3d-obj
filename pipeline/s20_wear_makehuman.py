"""Clothes from the CC0 MakeHuman community and from HumanForge, tied to the GNM body.

    python pipeline/s20_wear_makehuman.py [id ...]     builds all, or only the given items
    python pipeline/s20_wear_makehuman.py --catalogue  only rewrites _makehuman.json

wear_items.py lists the items and says how each one is cut, fitted and coloured.
"""
import gzip
import json
import struct
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import binary_dilation, gaussian_filter, gaussian_filter1d, map_coordinates
from scipy.sparse import coo_matrix, csr_matrix, diags
from scipy.spatial import cKDTree

import shape
from bind import Host, attach, save_bound, top, weld
from common import CACHE, HM_BODY, OUT, SRC, Surface, dump_json, smoothstep, vertex_normals
from garments import (buried, carry, carve, clear_body, close_slits, compact, crop_uv, cut_off, decimate, dyed, flood, hexcolor,
                      hidden_skin, keep_height, lengthen, paint_parts, pieces, refine, shrink, soften, webp)
from pak import read_pak
from tailor import edges, glasses_links, smooth
from wear_items import ITEMS

AVATAR = SRC / 'vrm-avatar-maker' / 'web' / 'assets'
FORGE = SRC / 'humanforge' / 'assets' / 'human'
FOLDER = OUT / 'wear'
REPO = {'avatar': 'https://github.com/ffunch/vrm-avatar-maker', 'forge': 'https://github.com/abdulrehman043/humanforge',
        'body': 'https://github.com/abdulrehman043/humanforge'}

reg = np.load(CACHE / 'hm08_on_gnm.npz')
REGION = reg['region']
host = Host()
V, N = host.gnm.V, host.N
NAMES = host.gnm.names


def joints(*words):
    return [i for i, n in enumerate(NAMES) if any(w in n for w in words)]


ARMS = np.isin(host.joint_of, joints('_arm', 'elbow', 'hand'))
LEGS = {s: np.isin(host.joint_of, [i for i in joints('leg', 'knee', 'foot', 'toe') if NAMES[i].startswith(s)])
        for s in ('left', 'right')}
ARM_LABELS = np.unique(REGION[:HM_BODY][np.abs(reg['on_gnm'][:HM_BODY, 0]) > .4])


def level():
    """The MakeHuman body laid on GNM, made symmetric and with rings around the trunk kept level.

    The registration lets the middle of the trunk slide a few centimetres further down than its
    sides, which bodies never show but hems do. The slide is evened out here. GNM's shoulders also
    rise more steeply to the neck: the nape goes up with them, so that collars do not dip there.
    """
    rest, laid = reg['rest'], reg['on_gnm']
    laid = (laid + laid[cKDTree(rest).query(rest * [-1, 1, 1])[1]] * [-1, 1, 1]) / 2
    H = laid.copy()
    x, y = np.abs(rest[:, 0]), rest[:, 1]
    trunk = (1 - smoothstep(.15, .21, x)) * smoothstep(.55, .75, y) * (1 - smoothstep(1.43, 1.5, y))
    trunk[:HM_BODY] *= ~reg['inner']
    trunk[HM_BODY:] = 0
    tri = reg['tri'][(reg['tri'] < HM_BODY).all(1)]
    e = np.r_[tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]
    A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(H),) * 2).tocsr()
    A = A.maximum(A.T)
    slide, w = (H[:, 1] - y) * trunk, trunk.copy()
    for _ in range(90):
        slide, w = A @ slide, A @ w
        total = np.maximum(w.max(), 1e-9)
        slide, w = slide / total, w / total
    slide = np.where(w > 1e-6, slide / np.maximum(w, 1e-6), H[:, 1] - y)
    move = (y + slide - H[:, 1]) * trunk
    at = np.where(np.abs(move) > 1e-4)[0]
    surface = Surface(V, host.F[(host.ext & ~ARMS)[host.F].all(1)])
    for _ in range(4):
        H[at, 1] += move[at] / 4
        H[at] = surface.query(H[at])[0]
    step, count = H - laid, np.maximum(np.asarray(A.sum(1)), 1)
    for _ in range(12):
        step = .4 * step + .6 * (A @ step) / count
    nape = smoothstep(1.28, 1.39, y) * (1 - smoothstep(1.43, 1.5, y)) * (rest[:, 2] < 0)
    step[:, 1] += .03 * nape * np.maximum(1 - (x / .075) ** 2, 0)
    on = np.where((trunk[:HM_BODY] > 0) & ~reg['inner'])[0]
    step[on] = surface.query((laid + step)[on])[0] - laid[on]
    # The helper shapes that loose clothes hang on follow the skin below them.
    skin, loose = np.where(trunk[:HM_BODY] * ~reg['inner'] >= 0)[0], np.arange(HM_BODY, len(H))
    d, i = cKDTree(laid[skin]).query(laid[loose], k=12)
    w = 1 / (d ** 2 + 1e-4)
    step[loose] = (step[skin][i] * w[..., None]).sum(1) / w.sum(1, keepdims=True)
    return laid + step


MH = level()


# --- sources ------------------------------------------------------------------

def on_body(H, refs, weights, offsets, scale):
    s = np.array([abs(H[a, k] - H[b, k]) / d for k, (a, b, d) in enumerate(scale)])
    return (H[refs] * weights[..., None]).sum(1) + offsets * s


CLOTH = 'tight', 'loose', 'skirt', 'drape'  # the other kinds of fit are rigid things
SKIN = np.r_[~reg['inner'], np.zeros(len(MH) - HM_BODY, bool)]


def smooth_normals(V, F, rounds=4):
    N = vertex_normals(V, F)
    e = np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]
    A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(V),) * 2).tocsr()
    for _ in range(rounds):
        N = N + A @ N
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    return N


def wrap(P, skirt):
    """Takes a garment off the MakeHuman body and puts it on GNM, with the same folds and the same room below it."""
    rest, tri, whole = reg['rest'], reg['tri'][SKIN[reg['tri']].all(1)], np.ones(len(P), bool)
    skin = host.F[host.ext[host.F].all(1)]
    Q = carry(P, rest, MH, spacing=.011, k=40, near=.01, zones=[(whole, SKIN)])
    R = keep_height(Q, (P, rest, tri, smooth_normals(rest, tri)), (V, skin, smooth_normals(V, skin)))
    if skirt:  # below the hips it hangs, and knows nothing of the shape of single legs
        hang = (1 - smoothstep(.76, .92, P[:, 1])) * (np.abs(P[:, 0]) < .42)
        R += hang[:, None] * (carry(P, rest, MH, spacing=.03, k=90, near=.1, zones=[(whole, SKIN)]) - R)
    return R


def from_avatar(name, kind):
    j = json.load(open(AVATAR / 'items' / f'{name}.json'))
    raw = gzip.open(AVATAR / 'items' / f'{name}.bin.gz').read()
    a = {k: np.frombuffer(raw, '<u4' if t == 'I' else '<f4', n, o) for k, (o, n, t) in j['layout'].items()}
    refs, w, src = a['refs'].reshape(-1, 3), a['weights'].reshape(-1, 3), a['source']
    links = refs, w, a['offsets'].reshape(-1, 3), [j['scale'][c] for c in 'xyz']
    P = wrap(on_body(reg['rest'], *links)[src], kind == 'skirt') if kind in CLOTH else on_body(MH, *links)[src]
    bump = FORGE / 'textures' / f'clothes-{name}_n.webp'
    return dict(P=P, uv=a['uv'].reshape(-1, 2) * [1, -1] + [0, 1], F=a['indices'].reshape(-1, 3).astype(np.int64),
                ref=refs[src][np.arange(len(src)), w[src].argmax(1)],
                image=Image.open(AVATAR / 'textures' / j['texture']), bump=Image.open(bump) if bump.exists() else None)


def read_glb(path):
    """Attributes and triangles of a single-mesh quantised GLB, plus the node that scales it."""
    b = gzip.open(path).read()
    size = struct.unpack('<I', b[12:16])[0]
    g, blob = json.loads(b[20:20 + size]), b[28 + size:]
    kinds = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}

    def read(i):
        a = g['accessors'][i]
        v, dt, n = g['bufferViews'][a['bufferView']], np.dtype(kinds[a['componentType']]), int(a['type'][-1:]) \
            if a['type'] != 'SCALAR' else 1
        step = v.get('byteStride') or dt.itemsize * n
        at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        x = np.lib.stride_tricks.as_strided(
            np.frombuffer(blob, np.uint8, (a['count'] - 1) * step + dt.itemsize * n, at),
            (a['count'], dt.itemsize * n), (step, 1)).copy().view(dt).reshape(a['count'], n)
        return x / np.iinfo(dt).max if a.get('normalized') else x

    p = g['meshes'][0]['primitives'][0]
    return {k: read(i) for k, i in p['attributes'].items()}, read(p['indices']).reshape(-1, 3).astype(np.int64)


def female_form():
    """The MakeHuman body HumanForge's own garments were modelled on: the average young woman."""
    def target(name):
        d = np.zeros((len(MH), 3))
        for line in gzip.open(shape.TARGETS / f'{name}.target.gz', 'rt'):
            p = line.split()
            if len(p) == 4 and p[0].isdigit():
                d[int(p[0])] = [float(x) * .1 for x in p[1:]]
        return d
    return reg['rest'] + np.mean([target(f'{r}-female-young') for r in ('african', 'asian', 'caucasian')], 0) \
        + target('universal-female-young-averagemuscle-averageweight')


def from_forge(name, kind):
    m = next(p for p in json.load(open(FORGE / 'manifest.json'))['proxies'] if p['id'] == name)
    a, F = read_glb(FORGE / m['file'])
    refs, w = a['_REFS'].astype(int), a['_REFW']
    out = dict(uv=a['TEXCOORD_0'].astype(float), F=F, ref=refs[np.arange(len(refs)), w.argmax(1)],
               image=Image.open(FORGE / m['texture']),
               bump=Image.open(FORGE / m['normalTexture']) if 'normalTexture' in m else None)
    if m.get('generated'):
        form = female_form()
        P = (form[refs] * w[..., None]).sum(1) + a['_OFFS']
        arm_skin, x = np.isin(REGION, ARM_LABELS), np.abs(form[:, 0])
        part = pieces(P, F)
        out['sleeve'] = sleeve = np.isin(part, [k for k in range(part.max() + 1) if np.abs(P[part == k, 0]).mean() > .2])
        out['P'] = carry(P, form, MH, zones=[
            (sleeve, SKIN & (arm_skin | (x > .08) & (form[:, 1] > 1.15))), (~sleeve, SKIN & ~(arm_skin & (x > .28)))])
    else:
        links = refs, w, a['_OFFS'], m['scale']
        out['P'] = wrap(on_body(reg['rest'], *links), kind == 'skirt') if kind in CLOTH else on_body(MH, *links)
    return out


# --- garments cut out of the body itself -------------------------------------------

def cap(tilt, front):
    """Head above a plane that is `front` metres above the eyes and drops towards the neck."""
    eye = V[host.gnm.group('left_eye')].mean(0)
    return np.where(np.isin(host.joint_of, joints('head')) & host.ext,
                    V[:, 1] - (eye[1] + front - tilt * (eye[2] - V[:, 2])), -1)


def along(side, a, b):
    """Metres from joint a in the direction of joint b."""
    A, B = host.gnm.joint(f'{side}_{a}'), host.gnm.joint(f'{side}_{b}')
    return (V - A) @ (B - A) / np.linalg.norm(B - A)


def field(name):
    """Where a garment cut from the body sits: positive inside, roughly in metres from its edge.
    Also the distance from the edges that may stand open (hems and cuffs, not collars)."""
    share = np.asarray(host.gnm.W[:, joints('_arm', 'elbow', 'hand')].sum(1)).ravel()
    arm = host.ext & (share > .5)
    x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]
    hips, neck = host.gnm.joint('hips')[1], host.gnm.joint('neck')
    waist, body = hips + .06, host.ext & ~np.isin(host.joint_of, joints('head'))
    crotch = V[LEGS['left'] & (x < .03)][:, 1].max()
    f, hem = np.full(len(V), -1.), np.full(len(V), 1.)
    if name in ('vest', 'long_sleeves', 'roll_neck'):
        # Necklines dip at the front and climb over the shoulders.
        high, dip, climb = {'vest': (.03, .55, 8), 'roll_neck': (.098, .3, 0)}.get(name, (.05, .38, 6))
        hem = y - hips + .06
        f = np.minimum(hem, neck[1] + high - dip * (z - neck[2] + .06) + climb * x ** 2 - y)
        if name == 'vest':
            f = np.minimum(f, .145 + .34 * (neck[1] + .02 - y) - x)
        else:
            for s in ('left', 'right'):
                length = np.linalg.norm(host.gnm.joint(f'{s}_hand') - host.gnm.joint(f'{s}_elbow'))
                mine = arm & ((V[:, 0] > 0) == (s == 'left'))
                hem = np.where(mine, .95 * length - along(s, 'elbow', 'hand'), hem)
                f = np.where(mine, hem, f)
        f = np.where(body, f, -1)
    elif name in ('boxers', 'tights', 'leggings', 'cycling'):
        low = {'boxers': crotch - .1, 'cycling': crotch - .27, 'leggings': .115, 'tights': -1}[name]
        hem = np.where(y > crotch + .02, 1, y - low)
        f = np.where(body & ~arm, np.minimum(waist - y, y - low), -1)
    elif name in ('socks', 'knee_socks'):
        f = np.where(LEGS['left'] | LEGS['right'], {'socks': .2, 'knee_socks': .44}[name] - V[:, 1], -1)
    elif name == 'gloves':
        for s in ('left', 'right'):
            mine = arm & (np.sign(V[:, 0]) == (1 if s == 'left' else -1))
            f = np.where(mine, along(s, 'hand', 'hand_middle_1') + .035, f)
    elif name == 'skullcap':
        f = hem = cap(.3, .075)
    elif name == 'headband':
        f = hem = np.minimum(cap(.25, .055), .045 - cap(.25, .055))
    return f, hem


def from_body(name, tile, offset, rim=.0004, relax=0, flare=None):
    """tile: metres per repeat of the weave; flare: (extra offset, width) of a change towards the hems
    (negative: they hug the skin)."""
    meta, a = read_pak(OUT / 'body.pak')
    g = next(g for g in meta['groups'] if g['name'] == 'skin')
    tri = a['index'][g['start']:g['start'] + g['count']].reshape(-1, 3).astype(np.int64)
    vmap, uv = a['vmap'].astype(np.int64), a['uv'].astype(float)
    uv = uv / 65535 if uv.max() > 2 else uv
    f, hem = field(name)
    # metres per uv unit where the garment sits, so that weaves keep their real size
    on = tri[(f[vmap[tri]] > 0).all(1)]
    area = np.linalg.norm(np.cross(V[vmap[on[:, 1]]] - V[vmap[on[:, 0]]], V[vmap[on[:, 2]]] - V[vmap[on[:, 0]]]), axis=1)
    e1, e2 = uv[on[:, 1]] - uv[on[:, 0]], uv[on[:, 2]] - uv[on[:, 0]]
    scale = np.sqrt(area.sum() / np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum())
    thick, hides = np.full(len(V), offset), f > .006
    if flare:
        thick += flare[0] * (1 - smoothstep(0, flare[1], hem))
    P, uv, F, M = carve(host, vmap, uv, tri, f, thick, scale / tile, rim, relax)
    si, sw = top(M @ host.W, 4)
    if relax > 50:  # knitwear spans the navel and the spine of every body
        trunk = host.ext & ~ARMS
        wide = attach(host, P, F, loose=(-1, 0), smooth=20, zones=[(np.ones(len(P), bool), trunk)])
        rows = np.repeat(np.arange(len(P)), wide['bindIndex'].shape[1])
        wide = csr_matrix((wide['bindWeight'].ravel() / 65535, (rows, wide['bindIndex'].ravel())), M.shape)
        t = (M @ trunk) * smoothstep(.02, .07, M @ f) * (1 - smoothstep(.12, .16, np.abs(P[:, 0])))
        M = diags(1 - t) @ M + diags(t) @ wide
    bi, bw = top(M, 8)
    return dict(P=P, uv=uv, F=F, hides=host.ext & hides, links={
        'bindIndex': bi.astype(np.uint16), 'bindWeight': bw, 'skinIndex': si.astype(np.uint8), 'skinWeight': sw})


# --- fit ------------------------------------------------------------------------

X, Y = np.abs(V[:, 0]), V[:, 1]
SHOULDERS = host.ext & ((X < .28) & ARMS | ~ARMS)  # trunk, head, legs and the top of the arms
SLEEVES = host.ext & (ARMS | (X > .08) & (Y > 1.15) & (Y < 1.5))
EARS = host.gnm.group('ears') > .1  # cloth lies flat over them
OUTSIDE = host.ext & ~ARMS & ~((Y < .84) & (N[:, 0] * np.sign(V[:, 0]) < .1))  # all but the insides of the legs


def zones(P, m, legs):
    """Which skin each part of a garment follows. `legs`: apart | together | None (drapes)"""
    if 'sleeve' in m:
        return [(m['sleeve'], SLEEVES), (~m['sleeve'], SHOULDERS if legs == 'apart' else SHOULDERS & (OUTSIDE | ARMS))]
    if legs is None:
        return [(np.ones(len(P), bool), SHOULDERS & ~EARS)]
    # Close to the skin, cloth follows what it touches; further out, sleeves only follow arms
    # and trouser legs their own leg.
    _, _, _, d = Surface(V, host.F).query(P, k=16)
    shoulder = (P[:, 1] > host.gnm.joint('left_arm')[1] - .04) & (np.abs(P[:, 0]) < .24)
    loose, arm, left = (d > .012) & ~shoulder, np.isin(REGION[m['ref']], ARM_LABELS), P[:, 0] > 0
    low = ~arm & (P[:, 1] < host.gnm.joint('left_leg')[1])
    if legs == 'together':
        out = [(~loose & ~low, host.ext), (loose & arm, host.ext & ARMS), (loose & ~arm | low, OUTSIDE)]
    else:
        out = [(~loose, host.ext), (loose & arm, host.ext & ARMS), (loose & ~arm & ~low, host.ext & ~ARMS)] + [
            (loose & low & side, host.ext & ~ARMS & ~LEGS[other]) for side, other in ((left, 'right'), (~left, 'left'))]
    return [z for z in out if z[0].any()]


def bone_links(columns):
    """{bone name: weight per vertex} as skinIndex and skinWeight."""
    W = np.zeros((len(next(iter(columns.values()))), len(host.bones)))
    for bone, w in columns.items():
        W[:, host.bones.index(bone)] = w
    i, w = top(csr_matrix(W / W.sum(1, keepdims=True)), 4)
    return {'skinIndex': i.astype(np.uint8), 'skinWeight': w}


def skirt_links(P, links):
    """Below the hips a skirt swings with both thighs, evenly from one side to the other, and follows the shins a
    little. Copied from the legs themselves, its weights would tear at the middle with every step."""
    hip, knee = host.gnm.joint('left_leg')[1], host.gnm.joint('left_knee')[1]
    left, arms = smoothstep(-.07, .07, P[:, 0]), np.isin(host.bones, [b for b in host.bones if any(
        w in b for w in ('_arm', 'elbow', 'hand', 'shoulder'))])
    W = np.zeros((len(P), len(host.bones)))
    np.add.at(W, (np.arange(len(P))[:, None], links['skinIndex']), links['skinWeight'] / 65535)
    low = (1 - smoothstep(hip - .15, hip + .03, P[:, 1])) * (W[:, arms].sum(1) < .3)
    shin = .85 * (1 - smoothstep(knee - .15, knee + .1, P[:, 1]))
    W *= 1 - low[:, None]
    for side, share in (('left', left), ('right', 1 - left)):
        W[:, host.bones.index(f'{side}_leg')] += low * share * (1 - shin)
        W[:, host.bones.index(f'{side}_knee')] += low * share * shin
    i, w = top(csr_matrix(W), 4)
    return {**links, 'skinIndex': i.astype(np.uint8), 'skinWeight': w}


def shoe_links(P, F):
    """Shoes keep their shape: they bend only at the ball of the foot; shafts go with the shin."""
    left = P[:, 0] > 0
    z = [(left, LEGS['left'] & host.ext), (~left, LEGS['right'] & host.ext)]
    links = attach(host, P, F, loose=(-1, 0), smooth=30, skin_smooth=6, zones=z)
    columns = {}
    for s, side in (('left', left), ('right', ~left)):
        foot, toe, tip = (host.gnm.joint(f'{s}_{b}') for b in ('foot', 'toe_base', 'knee'))
        d = (toe - foot) * [1, 0, 1]
        t = (P - toe) @ (d / np.linalg.norm(d))
        bend = smoothstep(-.012, .03, t) * side
        columns[f'{s}_toe_base'], columns[f'{s}_foot'] = bend, side - bend
    rigid = bone_links(columns)
    shaft = smoothstep(.1, .17, P[:, 1])[:, None]
    W = np.zeros((len(P), len(host.bones)))
    r = np.arange(len(P))[:, None]
    np.add.at(W, (r, rigid['skinIndex']), rigid['skinWeight'] * (1 - shaft))
    np.add.at(W, (r, links['skinIndex']), links['skinWeight'] * shaft)
    i, w = top(csr_matrix(W / W.sum(1, keepdims=True)), 4)
    return {**links, 'skinIndex': i.astype(np.uint8), 'skinWeight': w}


def fit(item, m):
    """Lifts the garment off the skin, ties it to the body and finds the skin it hides."""
    P, F, kind = m['P'], m['F'], item.get('fit', 'tight')
    gap, deep = item.get('gap', .004), .012 if 'sleeve' in m else .035
    if kind == 'body':
        return P, m['links'], m['hides']
    if kind == 'glasses':
        return P, glasses_links(host, P), None
    if kind == 'hat':
        head = host.ext & np.isin(host.joint_of, joints('head'))
        P = clear_body(host, P, F, gap, [(np.ones(len(P), bool), head)])
        links = attach(host, P, F, loose=(-1, 0), smooth=40, zones=[(np.ones(len(P), bool), head)])
        links |= bone_links({'head': np.ones(len(P))})
        return P, links, hidden_skin(host, P, F, reach=.09, rim=.012, slack=.5)
    if kind == 'shoe':
        left = P[:, 0] > 0
        z = [(left, LEGS['left'] & host.ext), (~left, LEGS['right'] & host.ext)]
        P = clear_body(host, P, F, gap, z)
        return P, shoe_links(P, F), hidden_skin(host, P, F, reach=.06, rim=.012, slack=.6)
    if 'straight' in item:
        P = hang_straight(P, (np.abs(P[:, 0]) < .3) & ~np.isin(REGION[m['ref']], ARM_LABELS), item['straight'])
    if 'iron' in item:
        lo, hi = item['iron']
        P = smooth(P, F, np.prod(smoothstep(0, .025, np.minimum(P - lo, hi - P)), 1), 60)
    if kind == 'drape':
        P = clear_body(host, P, F, gap, zones(P, m, None), deep, spread=30)
        links = attach(host, P, F, loose=(.002, .03), smooth=20, skin_smooth=20, zones=zones(P, m, None), spacing=.035, k=12)
        return P, links, hidden_skin(host, P, F, reach=.12, rim=.045)
    legs = 'together' if kind == 'skirt' else 'apart'
    P = clear_body(host, P, F, gap, zones(P, m, legs), deep)
    z = zones(P, m, legs)
    if kind == 'skirt':
        links = attach(host, P, F, loose=(.002, .025), smooth=24, skin_smooth=45, zones=z, spacing=.05, k=16)
        return P, skirt_links(P, links), hidden_skin(host, P, F, reach=.8, rim=.03, skirt=True)
    if 'over' in item:
        for lift in item.get('lift', [()]):
            P = lay_over(P, F, m['part'], item['over'], *lift)
    if kind == 'loose':
        links = attach(host, P, F, loose=(.004, .04), smooth=14, skin_smooth=10, zones=z)
        return P, links, hidden_skin(host, P, F, reach=.12)
    return P, attach(host, P, F, zones=z), hidden_skin(host, P, F)


# --- colours ---------------------------------------------------------------------

def lab(rgb):
    c = np.asarray(rgb, np.float32) / 255
    c = np.where(c > .04045, ((c + .055) / 1.055) ** 2.4, c / 12.92)
    x = c @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]], np.float32) / [.9505, 1, 1.089]
    f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def region_masks(item, rgb, part, used):
    """One soft mask per recolourable region, and each region's colour as drawn."""
    specs, masks, found = item.get('regions', []), [], []
    likes = [(k, c) for k, r in enumerate(specs) for c in r.get('like', [])] + [(-1, c) for c in item.get('keep_colors', [])]
    if likes:
        px = lab(rgb)
        d = np.stack([np.linalg.norm((px - lab(c)) * [.6, 1, 1], axis=-1) for _, c in likes])
        best = np.array([k for k, _ in likes])[d.argmin(0)]
        best = np.asarray(Image.fromarray((best + 1).astype(np.uint8)).filter(ImageFilter.ModeFilter(5))).astype(int) - 1
    for k, r in enumerate(specs):
        m = np.isin(part, r['parts']) if 'parts' in r else np.ones(part.shape, bool)
        if 'like' in r:
            m &= best == k
        masks.append(m)
        inside = rgb[m & used] / 255.
        linear = np.where(inside > .04045, ((inside + .055) / 1.055) ** 2.4, inside / 12.92).mean(0)
        found.append(hexcolor(255 * np.where(linear > .0031308, 1.055 * linear ** (1 / 2.4) - .055, linear * 12.92)))
    return masks, found


def relief(rgb, strength):
    """A normal map guessed from the texture's own light and dark (knits, coarse weaves)."""
    g = gaussian_filter(rgb.astype(np.float32).mean(-1), .7)
    g = (g - gaussian_filter(g, 12)) / 255 * strength
    dy, dx = np.gradient(g)
    n = np.stack([-dx, dy, np.full_like(g, .25)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return Image.fromarray((n * 127.5 + 127.5).astype(np.uint8))


def cloth_tile(item, name):
    """A small repeating weave in the item's colour, its normal map and an all-white mask."""
    base = np.asarray(Image.open(FORGE / 'textures' / f'fabric-{name}.webp').convert('RGB'), np.float32).mean(-1)
    c = np.array([int(item['color'][k:k + 2], 16) for k in (1, 3, 5)])
    rgb = np.clip((base / base.mean())[..., None] * c, 0, 255).astype(np.uint8)
    bump = Image.open(FORGE / 'textures' / f'fabric-{name}_n.webp').convert('RGB')
    white = Image.fromarray(np.full((4, 4, 3), (255, 0, 0), np.uint8))
    return ([webp(shrink(Image.fromarray(rgb), 256), 80), webp(white, lossless=True), webp(shrink(bump, 256), 80)],
            {'image': 0, 'cut': 0, 'normal': 2}, 1, [{'name': item.get('region', 'cloth'), 'color': item['color']}])


def erase(image, spots):
    """Paints over brand marks: in each box (as fractions of the image) all pixels darker than given."""
    rgb = np.asarray(image.convert('RGB'))
    h, w = rgb.shape[:2]
    bad = np.zeros((h, w), bool)
    for x0, y0, x1, y1, dark in spots:
        box = slice(int(y0 * h), int(y1 * h)), slice(int(x0 * w), int(x1 * w))
        bad[box] = rgb[box].max(-1) < dark
    bad = binary_dilation(bad, iterations=4)
    filled = Image.fromarray(flood(rgb, ~bad)).filter(ImageFilter.GaussianBlur(3))
    return Image.fromarray(np.where(bad[..., None], np.asarray(filled), rgb))


def painted(item, m):
    """Crops and shrinks the garment's own texture, and bakes its region mask."""
    uv, image = crop_uv(m['uv'], m['F'], m['image'])
    image = shrink(image, item.get('px', 1024))
    cut = image.mode in ('RGBA', 'LA', 'P') and item.get('cut')
    rgba = np.asarray(image.convert('RGBA'))
    part, used = paint_parts(uv, m['F'], m['part'], image.size)
    solid = used & (rgba[..., 3] > 128) if cut else used
    rgb = flood(rgba[..., :3], solid)
    if 'light' in item:
        rgb = np.round(255 * (rgb / 255) ** item['light']).astype(np.uint8)
    masks, colors = region_masks(item, rgb, part, solid)
    if 'dye' in item:
        soft = np.dstack([gaussian_filter(np.float32(k), 1) for k in masks])
        regions = [{'name': r['name'], 'color': c} for r, c in zip(item['regions'], colors)]
        rgb, _, regions = dyed(np.float32(rgb) / 255, solid, soft, regions, item['dye'])
        rgb, colors = np.uint8(255 * np.clip(rgb, 0, 1) + .5), [r['color'] for r in regions]
    if cut:
        images = [webp(Image.fromarray(np.dstack([rgb, rgba[..., 3]])), 82)]
    else:
        images = [webp(Image.fromarray(rgb), 80)]
    group, mask = {'image': 0, 'cut': .5 if cut else 0}, None
    if masks:
        sheet = np.zeros((*part.shape, 3), np.uint8)
        for k, r in enumerate(masks):
            sheet[..., k] = soften(r)
        mask = len(images)
        images.append(webp(shrink(Image.fromarray(sheet), 512), 60))
    if item.get('relief'):
        group['normal'] = len(images)
        images.append(webp(shrink(relief(rgb, item['relief']), 512), 74))
    elif m.get('bump') is not None:
        group['normal'] = len(images)
        images.append(webp(shrink(crop_uv(m['uv'], m['F'], m['bump'].convert('RGB'))[1], 512), 74))
    m['uv'] = uv
    return images, group, mask, [{'name': r['name'], 'color': c} for r, c in zip(item.get('regions', []), colors)]


def swatches(item, m):
    """Flat colours by mesh part (glasses): a tiny image with one square per colour."""
    n, s = len(item['swatches']), 8
    sheet, mask = np.zeros((s, s * n, 3), np.uint8), np.zeros((s, s * n, 3), np.uint8)
    regions = []
    for k, (name, color, parts) in enumerate(item['swatches']):
        sheet[:, k * s:(k + 1) * s] = [int(color[i:i + 2], 16) for i in (1, 3, 5)]
        m['uv'][np.isin(m['part'], parts)] = [(k + .5) / n, .5]
        if name:
            mask[:, k * s:(k + 1) * s, len(regions)] = 255
            regions.append({'name': name, 'color': color})
    return ([webp(Image.fromarray(sheet), lossless=True), webp(Image.fromarray(mask), lossless=True)],
            {'image': 0, 'cut': 0}, 1, regions)


# --- putting an item together --------------------------------------------------------

def level_hem(P, goal, top, turn=None):
    """Draws the cloth around the trunk out, from the height `top` down, until its hem lies level at the height `goal`.
    turn: only so many degrees to each side of the front."""
    on = (np.abs(P[:, 0]) < .24) & (P[:, 1] < top)
    at, step = np.arctan2(P[:, 0], P[:, 2] - .02), np.pi / 36
    turns = np.arange(-np.pi, np.pi, step)
    low = np.array([P[on & (np.cos(at - t) > np.cos(step)), 1].min(initial=top - .01) for t in turns])
    low = gaussian_filter1d(low, 1.5, mode='wrap')
    aim = goal if turn is None else goal + (low - goal) * smoothstep(np.radians(turn - 25), np.radians(turn), np.abs(turns))
    long = (top - aim) / (top - low)
    Q = P.copy()
    Q[on, 1] = top - (top - P[on, 1]) * np.interp(at[on], turns, long, period=2 * np.pi)
    skin = host.F[host.ext[host.F].all(1)]
    body = V, skin, smooth_normals(V, skin)
    P = P.copy()
    P[on] = keep_height(Q[on], (P[on], *body), body)
    return P


def raise_collar(P, part, collar, tie, up):
    """Draws a collar out up the throat: its upper edge rises, the lower one stays. What it is sewn to follows, and the tie in one piece."""
    band, bow = part == collar, np.isin(part, tie)
    x, y, z = P[band].T
    at, turns = np.arctan2(x, z - .02), np.arange(-np.pi, np.pi, np.pi / 36)
    near = np.cos(at - turns[:, None]) > np.cos(np.pi / 36)
    ends = np.array([[y[n].min(), y[n].max()] for n in near]).T
    low, high, even = (np.interp(at, turns, e, period=2 * np.pi) for e in (*ends, gaussian_filter1d(ends[1], 3, mode='wrap')))
    share, deep = np.clip((y - low) / (high - low), 0, 1), .014 * smoothstep(.3, .6, np.abs(at))  # at the sides one looks in beside the jacket
    rise = share * (even + up - high) - (1 - share) * deep
    skin = host.F[host.ext[host.F].all(1)]
    body = V, skin, smooth_normals(V, skin)
    Q = keep_height(P[band] + [0, 1, 0] * rise[:, None], (P[band], *body), body, rounds=6)
    P, move, (far, k) = P.copy(), Q - P[band], cKDTree(P[band]).query(P)
    sewn = ~band & ~bow & (P[:, 1] > 1.3)
    P[sewn] += (move[k] * ((1 - smoothstep(0, .02, far)) * (1 - smoothstep(.04, .06, np.abs(P[:, 0]))))[:, None])[sewn]
    P[bow] += move[k[bow]].mean(0)
    P[band] = Q
    return P


def hang_straight(P, trunk, top, lean=.05):
    """Below the height `top` a jacket falls straight from the chest and the shoulder blades: it does not follow the waist in.
    All layers of cloth at one spot (pockets, lining) move together."""
    axis = np.array([0, .02])
    out = P[:, [0, 2]] - axis
    far, at = np.linalg.norm(out, axis=1), np.arctan2(out[:, 0], out[:, 1])
    low = P[trunk, 1].min()
    turns, rows = 60, int((top + .06 - low) / .015) + 1
    i, j = ((at + np.pi) / (2 * np.pi) * turns).astype(int) % turns, ((top + .06 - P[:, 1]) / .015).astype(int)
    own = trunk & (j >= 0)
    R = np.full((turns, rows), -np.inf)
    np.maximum.at(R, (i[own], j[own]), far[own])
    seen = np.isfinite(R)
    R = np.where(seen, R, 0)
    share = gaussian_filter(np.float64(seen), 1.2, mode=('wrap', 'nearest'))
    R = gaussian_filter(R, 1.2, mode=('wrap', 'nearest')) / np.maximum(share, 1e-6)
    drop = np.arange(rows) * .015 * lean
    straight = np.maximum.accumulate(np.where(share > .05, R, 0) + drop, 1) - drop
    push = gaussian_filter(np.where(share > .05, straight - R, 0), 1.5, mode=('wrap', 'nearest'))
    x, y = (at + np.pi) / (2 * np.pi) * turns - .5, (top + .06 - P[:, 1]) / .015 - .5
    move = map_coordinates(push, [x, y], order=1, mode='grid-wrap') * smoothstep(0, .06, top + .03 - P[:, 1]) * own
    move *= smoothstep(.01, .06, cKDTree(P[~trunk]).query(P)[0])  # the armholes stay closed
    P = P.copy()
    P[:, [0, 2]] += out / np.maximum(far, 1e-6)[:, None] * move[:, None]
    return P


def lay_over(P, F, part, over, gap=.003, start=-1, end=0):
    """Lifts belts, buckles and bibs (the pieces `over`) clear of the cloth they lie on, keeping their own thickness:
    in full above the height `end`, not at all below `start`."""
    P, on = P.copy(), np.isin(part, over)
    share = smoothstep(start, end, P[on][:, 1:2])
    under = F[~on[F[:, 0]]]
    cloth = Surface(P, under)
    N_under = smooth_normals(P, under)
    near = cKDTree(P[on]).query_ball_point(P[on], .03)
    for _ in range(3):
        Q, f, b, _ = cloth.query(P[on])
        n = np.einsum('ij,ijk->ik', b, N_under[under[f]])
        S, g, c, _ = Surface(host.gnm.V, host.F).query(P[on])
        n *= np.sign((n * np.einsum('ij,ijk->ik', c, host.N[host.F[g]])).sum(1, keepdims=True))
        need = np.where(np.linalg.norm(P[on] - Q, axis=1) < .05, np.clip(gap - ((P[on] - Q) * n).sum(1), 0, .04), 0)
        need = np.array([need[k].max() for k in near])
        P[on] += n * share * np.array([need[k].mean() for k in near])[:, None]
    return P


def along_arm(P, start, end):
    """Metres from one joint of the arm on the same side of the body towards the next."""
    out = np.empty(len(P))
    for side, mine in (('left', P[:, 0] >= 0), ('right', P[:, 0] < 0)):
        a, b = (host.gnm.joint(f'{side}_{j}') for j in (start, end))
        out[mine] = (P[mine] - a) @ (b - a) / np.linalg.norm(b - a)
    return out


def off_the_arms(P, F, width):
    """How far each point is from being cut when a strip of this width comes off the hem of a drape over the arms."""
    first, at = weld(P)
    e = np.sort(np.r_[at[F][:, [0, 1]], at[F][:, [1, 2]], at[F][:, [2, 0]]], 1)
    e, n = np.unique(e, axis=0, return_counts=True)
    a, b = P[first][e[n == 1]].transpose(1, 0, 2)
    hem = np.concatenate([a + (b - a) * t for t in np.linspace(0, 1, 5)])
    hem = hem[(np.abs(hem[:, 0]) > .1) & (hem[:, 1] < 1.45)]
    return cKDTree(hem).query(P)[0] - width * smoothstep(1.12, 1.25, P[:, 1]) * smoothstep(.1, .16, np.abs(P[:, 0]))


def even_rim(P, F, rounds=60):
    """Takes the nicks out of a cut edge below the shoulders, and out of the cloth beside it."""
    first, at = weld(P)
    e = at[edges(P, F)]
    A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(first),) * 2).tocsr()
    Q, n = P[first], np.asarray(A.sum(1)).ravel()
    share = ((n == 2) * smoothstep(1.42, 1.38, Q[:, 1]))[:, None]
    A = A.multiply(1 / np.maximum(n, 1)[:, None]).tocsr()
    for _ in range(rounds):
        Q = Q + share * .5 * (A @ Q - Q)
    near = cKDTree(P[first][n > 0]).query(P)[0]
    return smooth(Q[at], F, (1 - smoothstep(0, .03, near)) * (n[at] == 0), 6)


def mirrored(P, uv, F, *extra):
    """The wearer's right half on both sides."""
    P, uv, F, *extra = cut_off(P, uv, F, -P[:, 0], *extra)
    return np.r_[P, P * [-1, 1, 1]], np.r_[uv, uv], np.r_[F, F[:, ::-1] + len(P)], *(np.r_[e, e] for e in extra)


def build(item):
    source, name = item['src'].split(':')
    if source == 'body':
        m = from_body(name, **item['carve'])
        m['ref'] = m['part'] = np.zeros(len(m['P']), int)
    else:
        m = {'avatar': from_avatar, 'forge': from_forge}[source](name, item.get('fit', 'tight'))
        P, uv, F = m['P'], m['uv'].copy(), m['F']
        if 'erase' in item:
            m['image'] = erase(m['image'], item['erase'])
        # What each vertex carries along through cutting and splitting.
        ref = np.c_[m['ref'], m.get('sleeve', m['ref'])]
        part = pieces(np.c_[P, uv], F) if item.get('islands') else pieces(P, F)
        if 'parts' in item:
            F = F[np.isin(part[F[:, 0]], item['parts'])]
        if 'above' in item:
            P, uv, F, ref, part = cut_off(P, uv, F, P[:, 1] - item['above'], ref, part)
        P, uv, F, ref, part = compact(P, uv, F, ref, part)
        if item.get('mirror'):
            P, uv, F, ref, part = mirrored(P, uv, F, ref, part)
        if 'back' in item:
            line, share = item['back']
            P[:, 2] -= np.maximum(P[:, 2] - line, 0) * share * smoothstep(1.5, 1.57, P[:, 1])
        if 'zip' in item:
            P = close_slits(P, F, item['zip'], (P[:, 1] < 1.35) | (P[:, 1] > 1.668))  # the front, and above the brow
        if 'short' in item:
            P, uv, F, ref, part = cut_off(P, uv, F, off_the_arms(P, F, item['short']), ref, part)
        if 'cuffs' in item:
            P, uv, F, ref, part = cut_off(P, uv, F, item['cuffs'] - along_arm(P, 'elbow', 'hand'), ref, part)
        if 'hem' in item:
            P = level_hem(P, *item['hem'])
        if 'collar' in item:
            P = raise_collar(P, part, *item['collar'])
        if 'zip' in item:
            P = even_rim(P, F)
        if 'tuck' in item:
            P, uv, F, ref, part = lengthen(P, uv, F, host, item['tuck'], ref, part)
        P, uv, F, ref, part = decimate(P, uv, F, item.get('triangles', 9000), ref, part)
        P, uv, F, ref, part = refine(P, uv, F, .042, ref, part)
        m |= dict(P=P, uv=uv, F=F, ref=ref[:, 0], part=part) | ({'sleeve': ref[:, 1] > 0} if 'sleeve' in m else {})
    P, links, hides = fit(item, m)
    if item.get('fit', 'tight') in ('tight', 'loose', 'skirt', 'drape'):
        m['F'] = m['F'][~buried(host, P, m['F'])]
    F = m['F']
    # Outward winding: most faces of each part should look away from the body.
    out = np.einsum('vk,vki->vi', links['bindWeight'] / 65535., N[links['bindIndex']])
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    facing = (n * out[F].mean(1)).sum(1)
    for k in np.unique(m['part']):
        s = m['part'][F[:, 0]] == k
        if facing[s].sum() < 0:
            F[s] = F[s][:, ::-1]
    if 'front' in item:  # belts keep their front only: a rim this thin would bend the shading of the whole belt
        n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        F = F[((n * out[F].mean(1)).sum(1) > .3) | ~np.isin(m['part'][F[:, 0]], item['front'])]
    images, group, mask, regions = cloth_tile(item, item['weave']) if 'weave' in item else \
        swatches(item, m) if 'swatches' in item else painted(item, m)
    group |= {'fabric': item['fabric']} | ({'sides': 2} if item.get('sides', 1) == 2 else {})
    lens = np.isin(m['part'][F[:, 0]], item.get('lens', []))
    F = np.r_[F[~lens], F[lens]]
    groups = [{'start': 0, 'count': int((~lens).sum() * 3), **group}]
    if lens.any():
        groups.append({'start': groups[0]['count'], 'count': int(lens.sum() * 3), **group, 'fabric': 'glass',
                       'opacity': item['opacity']})
    for k in ('bindWeight', 'skinWeight'):  # 8 bits are plenty and pack far better
        q = np.round(links[k] / 257).astype(np.int64)
        q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)
        links[k] = (q * 257).astype(np.uint16)
    meta = {'id': item['id'], 'layer': item['layer'], 'groups': groups, 'regions': regions}
    if mask is not None:
        meta['mask'] = mask
    for k in ('hair', 'rigid'):
        if k in item:
            meta[k] = item[k]
    grid = 2 ** 14
    size = save_bound(FOLDER / f"{item['id']}.pak", meta, np.round(P * grid) / grid, np.round(m['uv'] * grid) / grid, F,
                      links, hides, images)
    print(f"{item['id']}: {len(P)} vertices, {len(F)} triangles, {size / 1e3:.0f} kB, "
          f"{0 if hides is None else hides.sum()} hidden, {[r['name'] + r['color'] for r in regions]}", flush=True)


def catalogue():
    out = []
    for i in ITEMS:
        meta, _ = read_pak(FOLDER / f"{i['id']}.pak")
        source = i['src'].split(':')[0]
        out.append({'id': i['id'], 'name': i['name'], 'slot': i['slot'], 'layer': i['layer'], 'keywords': i['words'],
                    'gender': i.get('gender', 'any'), 'regions': meta['regions'], 'style': i['style'],
                    **({'hood': True} if i.get('hair') == 'hide' else {}),
                    'source': {'avatar': 'MakeHuman community', 'forge': 'MakeHuman community via HumanForge',
                               'body': 'Cut from the GNM body, weave from HumanForge'}[source],
                    'author': i.get('author', 'MakeHuman team'),
                    'license': 'Apache-2.0 and CC0-1.0' if source == 'body' else 'CC0-1.0', 'url': REPO[source]})
    dump_json(FOLDER / '_makehuman.json', out)
    print(len(out), 'items')


if __name__ == '__main__':
    chosen = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--catalogue' not in sys.argv:
        for item in ITEMS:
            if not chosen or item['id'] in chosen:
                build(item)
    if not chosen or '--catalogue' in sys.argv:
        catalogue()
