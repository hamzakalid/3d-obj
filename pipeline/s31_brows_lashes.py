"""Brows and lashes -> public/data/hair/brows-*.pak, lashes-*.pak and _makehuman.json.

Brows are drawn hair by hair on copies of GNM's own skin triangles, so they lie on the brow
bone of every face and move with it. Lashes are fans of cards along the edges of the lids,
with a fine shadow line where their roots stand.
"""
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
from scipy.sparse import csr_matrix

from bind import Host, save_bound, top
from common import OUT, dump_json, smoothstep
from hair_items import ITEMS
from looks import lid_edges
from pak import read_pak
from s30_hair import skin_links, webp

LOW, HIGH, REACH = 1.6085, 1.6405, .0665  # the strip of forehead brows are drawn on (m), and how far out it goes
WIDE, TALL = 768, 336  # picture of one brow


class Forehead:
    """The skin over both eyes, unrolled: millimetres from the middle, and up from LOW."""

    def __init__(self, host):
        self.host, V = host, host.gnm.V
        meta, a = read_pak(OUT / 'body.pak')
        tri = a['vmap'].astype(np.int64)[a['index'].astype(np.int64)[:meta['groups'][0]['count'] // 3]]
        x, y, z = V[tri].transpose(2, 0, 1)
        self.tri = tri[(z > .09).all(1) & (y > LOW - .004).any(1) & (y < HIGH + .004).any(1) & (np.abs(x) < REACH + .004).any(1)]
        line = host.ext & (V[:, 2] > .08) & (np.abs(V[:, 1] - 1.622) < .003) & (V[:, 0] > -.004) & (V[:, 0] < .075)
        order = np.argsort(V[line, 0])
        across = np.linspace(0, .07, 71)
        depth = gaussian_filter(np.interp(across, V[line, 0][order], V[line, 2][order]), 2)
        self.across, self.along = across, np.r_[0, np.cumsum(np.hypot(np.diff(across), np.diff(depth)))]
        self.length = self.at(REACH)

    def at(self, x):
        """Distance along the skin from the middle of the face to `x`, both in metres."""
        return np.interp(x, self.across, self.along)

    def patch(self, pictures):
        """Skin triangles that show anything of the two pictures (left side of the face first)."""
        V, P, uv, F, vertex = self.host.gnm.V, [], [], [], []
        for half, (side, alpha) in enumerate(zip((1, -1), pictures)):
            h, w = alpha.shape
            s = np.sign(V[:, 0]) * side * self.at(np.abs(V[:, 0])) / self.length
            v = (HIGH - V[:, 1]) / (HIGH - LOW)
            seen = [f for f in self.tri if (s[f] >= 0).any() and s[f].min() < 1 and v[f].min() < 1 and v[f].max() > 0
                    and alpha[max(0, int(v[f].min() * h)):int(v[f].max() * h) + 1, max(0, int(s[f].min() * w)):int(s[f].max() * w) + 1].max(initial=0) > .02]
            used, f = np.unique(np.array(seen), return_inverse=True)
            F.append(f.reshape(-1, 3) + sum(map(len, vertex)))
            vertex.append(used)
            P.append(V[used] + self.host.N[used] * .0002)
            # a hair's breadth is kept clear between the halves
            uv.append(np.c_[np.clip(s[used], 0, 1), (np.clip(v[used], .004, .996) + half) / 2])
        return np.concatenate(P), np.concatenate(uv), np.concatenate(F), np.concatenate(vertex)


def line(t, start, peak, tail, rise, fall):
    """Height of a brow's middle line, t millimetres outwards. The three points are (x, y)."""
    (x0, y0), (x1, y1), (x2, y2) = start, peak, tail
    a, b = np.clip((x1 - t) / (x1 - x0), 0, 1.2), np.clip((t - x1) / (x2 - x1), 0, 1.2)
    return y1 - (y1 - y0) * a ** rise - (y1 - y2) * b ** fall


def draw_brow(front, seed, start, peak, tail, width, rise=1.5, fall=1.6, hairs=860, long=6.0, thick=.105, lift=62, mess=5, tint=.8, soft=0., across=False):
    """Light and alpha of one brow.

    start, peak, tail: its middle line in mm (outwards from the middle of the face, up from y = 1.6 m);
    width: mm at those points; rise, fall: 1 = straight sides, 2 = round; lift: degrees the hairs
    stand up at the inner end; tint: shadow between the hairs; across: it goes on over the nose.
    """
    k, rng = 2, np.random.default_rng(seed)
    scale = WIDE / (front.length * 1000)
    points = [(front.at(x / 1000) * 1000, y) for x, y in (start, peak, tail)]
    (x0, _), (x1, _), (x2, _) = points
    middle = lambda x: line(x, *points, rise, fall)
    broad = lambda x: np.interp(x, [x0, x0 + .3 * (x1 - x0), x1, x2], [width[0] * .82, width[0], width[1], width[2]])
    pixel = lambda x, y: np.stack([x * scale, (HIGH * 1000 - 1600 - y) / ((HIGH - LOW) * 1000) * TALL], -1) * k
    L, A = Image.new('L', (WIDE * k, TALL * k), 130), Image.new('L', (WIDE * k, TALL * k))
    dl, da = ImageDraw.Draw(L), ImageDraw.Draw(A)
    n = 0
    while n < hairs:
        x = rng.uniform(x0 if not across else 0, x2)
        t = (x - x0) / (x2 - x0)
        q = rng.uniform(-1, 1)
        w = broad(max(x, x0))
        # sparser at the inner end, the edges and the tip
        keep = (.35 + .65 * smoothstep(-.02, .16, t)) * (1 - .45 * abs(q) ** 3) * (1 - .35 * smoothstep(.85, 1, t))
        if across and t < 0:
            keep = .5 * (1 - .3 * abs(q)) * (.5 + .5 * smoothstep(0, x0, x))
        if rng.random() > keep * w / max(width):
            continue
        n += 1
        slope = np.degrees(np.arctan2(middle(x + .5) - middle(x - .5), 1))
        up = lift * (1 - smoothstep(-.02, .42, t))  # brushed up near the nose, along the brow further out
        turn = np.radians(slope + up - q * (16 - 6 * t) + rng.normal(0, mess))
        own = long * rng.uniform(.6, 1.1) * (1 - .35 * smoothstep(.55, 1, t)) * min(1, .45 + w / 9)
        y = middle(max(x, x0 - 6)) + q * w / 2 - .3 * own * np.sin(turn - np.radians(slope))
        s = np.linspace(0, 1, 6)
        bend = -np.radians(rng.uniform(4, 16) + .25 * up) * s  # hairs curl over towards the outside
        step = own / 5 * np.stack([np.cos(turn + bend), np.sin(turn + bend)], -1)
        pts = pixel(*(np.array([x, y]) + np.r_[[[0, 0]], np.cumsum(step[1:], 0)]).T)
        tone, w0 = rng.uniform(.42, .76), thick * rng.uniform(.75, 1.2) * scale * k
        for i in range(5):
            seg = [tuple(pts[i]), tuple(pts[i + 1])]
            dl.line(seg, fill=int(255 * tone * (.86 + .14 * s[i])), width=max(1, round(w0 * (1.15 - .7 * s[i]))) + 1)
            da.line(seg, fill=int(255 * (1 - .5 * s[i + 1])), width=max(1, round(w0 * (1.15 - .7 * s[i]))))
    small = lambda im: np.asarray(im.resize((WIDE, TALL), Image.LANCZOS)).astype(np.float32) / 255
    light, alpha = small(L), small(A)
    if soft:
        alpha = (1 - soft) * alpha + soft * gaussian_filter(alpha, 3)
    shade = np.clip(gaussian_filter(alpha, 6) * 1.9, 0, 1)
    return light, 1 - (1 - np.clip(alpha, 0, 1)) * (1 - tint * shade)


BROWS = [
    # id; inner end, highest point and tail (mm), width there, and how the hairs grow
    ('natural', dict(start=(12.5, 22.2), peak=(43, 26.2), tail=(59.5, 19.6), width=(6.6, 5.8, 1.8))),
    ('arched', dict(start=(13, 22.6), peak=(44, 29.4), tail=(60, 20.8), width=(5.6, 4.6, 1.1), rise=1.35, fall=1.45, hairs=780, long=5.4, mess=4)),
    ('angled', dict(start=(13, 22), peak=(46, 28.6), tail=(60.5, 20.2), width=(6, 5.4, 1.2), rise=1.08, fall=1.12, hairs=800, long=5.4, mess=4)),
    ('straight', dict(start=(12.5, 23.6), peak=(38, 24.9), tail=(59, 20.6), width=(5.8, 5.6, 2), rise=1.3, fall=2, hairs=800, long=5.6)),
    ('flat', dict(start=(12.5, 21.6), peak=(41, 23.4), tail=(58.5, 18.8), width=(7.6, 7.4, 4), rise=1.3, fall=2.1, hairs=1050, long=6)),
    ('pencil', dict(start=(14, 24.4), peak=(43, 30.2), tail=(60, 22.2), width=(1.8, 1.7, .8), rise=1.7, fall=1.6, hairs=420, long=4.2, lift=26, mess=3, tint=.7)),
    ('thin', dict(start=(13.5, 24), peak=(42, 27.2), tail=(59.5, 21), width=(3.3, 3, 1), rise=1.4, fall=1.7, hairs=560, long=4.8, lift=45, mess=4)),
    ('soft', dict(start=(12, 22.2), peak=(43, 26.6), tail=(60, 19.8), width=(8.2, 7, 2.4), hairs=760, long=6, thick=.09, tint=.72, soft=.35)),
    ('bushy', dict(start=(10, 21), peak=(43, 24.4), tail=(61, 18), width=(10.4, 9.8, 5.4), hairs=1500, long=8.6, lift=56, mess=15, thick=.105)),
    ('feathered', dict(start=(12, 22.6), peak=(44, 27), tail=(60, 20.4), width=(8.6, 6.6, 1.8), hairs=760, long=7.6, lift=78, mess=4, tint=.7)),
    ('fine', dict(start=(13.5, 23.2), peak=(42, 28.6), tail=(60, 20.8), width=(3.2, 2.8, .9), rise=1.9, fall=1.9, hairs=560, long=4.6, lift=40, mess=3.5)),
    ('thick', dict(start=(11.5, 22), peak=(43, 26), tail=(60, 19.4), width=(9, 7.8, 2.6), hairs=1250, long=6.8, mess=6)),
    ('joined', dict(start=(10, 20.8), peak=(42, 23.8), tail=(61, 18), width=(9.2, 9, 4), hairs=1500, long=7.4, mess=12, across=True)),
]


def build_brows(host, front, id, options):
    halves = [draw_brow(front, seed, **options) for seed in (len(id), len(id) + 40)]
    light, alpha = (np.concatenate(x) for x in zip(*halves))
    P, uv, F, vertex = front.patch([a for _, a in halves])
    meta = {'id': id, 'kind': 'brows', 'followFace': True,
            'groups': [{'start': 0, 'count': int(F.size), 'image': 0, 'cut': .5, 'gloss': .2, 'soft': True}]}
    save(meta, P, uv, F, skin_links(host, vertex, 1), webp(light, alpha, 55))


LASHES = [
    # id; length on the upper and lower lid (mm), number there, thickness (mm), how far they
    # curl up (degrees) and how dark the line at their roots is
    ('short', dict(lengths=(6.5, 3.2), counts=(90, 44), thick=.15, curl=60, root=(.5, .12))),
    ('natural', dict(lengths=(8.6, 4.2), counts=(110, 54), thick=.2, curl=84, root=(.78, .25))),
    ('full', dict(lengths=(10, 5), counts=(130, 64), thick=.25, curl=94, root=(.95, .4))),
    ('dramatic', dict(lengths=(12.5, 6.2), counts=(118, 60), thick=.32, curl=104, root=(1, .55))),
]
FAN, STRIP = 128, 32  # picture rows of one fan of lashes and of one root line


def lash_picture(counts, thick, root, seed=3):
    """Tapered lashes side by side, roots at the top: upper lid, lower lid, then the line at each one's roots."""
    w, h, k, long_lid = 1024, FAN, 2, 34
    rng, bands = np.random.default_rng(seed), []
    for count in counts:
        im = Image.new('L', (w * k, h * k))
        draw = ImageDraw.Draw(im)
        for x in (np.arange(count) + rng.uniform(-.4, .4, count)) / count:
            clump, own = rng.normal(0, .006), rng.uniform(.62, .97)
            lean = .03 * (x - .35)
            s = np.linspace(0, 1, 9)
            at = np.c_[(x + clump * s + lean * s ** 2) * w, s * own * h] * k
            for i in range(8):
                draw.line([tuple(at[i]), tuple(at[i + 1])], fill=255, width=max(1, round(thick / long_lid * w * k * (1 - s[i]) ** .6)))
        fine = np.asarray(im.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255
        bands.append(np.clip(fine, 0, 1) ** .62)  # hairs thinner than a pixel still have to read as dark
    x, y = np.meshgrid(np.linspace(0, 1, w), np.linspace(0, 1, STRIP))
    for dark in root:
        reach = np.interp(x, [0, .25, .8, 1], [.3, .6, 1, .7])  # broader towards the outer corner
        bands.append(dark * (1 - smoothstep(.25, 1, y / reach)) * smoothstep(0, .12, x) * (1 - smoothstep(.95, 1, x)))
    alpha = np.concatenate(bands)
    return np.full_like(alpha, .3), alpha


def build_lashes(host, id, lengths, counts, thick, curl, root):
    V, gnm = host.gnm.V, host.gnm
    columns, rows, height = 25, 6, 2 * (FAN + STRIP)
    P, uv, F, blink, bi, bw = [], [], [], [], [], []

    def sheet(points, shut, u, v, rim, i, f):
        n = len(points)
        q = (np.arange(n - 1)[:, None] * columns + np.arange(columns - 1)).ravel() + sum(map(len, P))
        F.append(np.r_[np.c_[q, q + 1, q + columns], np.c_[q + 1, q + columns + 1, q + columns]])
        P.append(points.reshape(-1, 3))
        blink.append(shut.reshape(-1, 3))
        uv.append(np.stack(np.meshgrid(u, v / height), 2).reshape(-1, 2))
        a, b = np.zeros((columns, 8), np.int64), np.zeros((columns, 8))
        a[:, :2], b[:, :2] = np.c_[rim[i], rim[i + 1]], np.c_[1 - f, f]
        a[:, 2:] = a[:, :1]
        bi.append(np.tile(a, (n, 1)))
        bw.append(np.tile(b, (n, 1)))

    for lids in lid_edges(gnm):
        ball = V[gnm.group('left_eye' if V[lids[0], 0].mean() > 0 else 'right_eye')].mean(0)
        for lower, rim in enumerate(lids):
            sign, at = (-1 if lower else 1), np.r_[0, np.cumsum(np.linalg.norm(np.diff(V[rim], axis=0), axis=1))]

            def along(t):
                i = np.clip(np.searchsorted(at, t * at[-1]) - 1, 0, len(rim) - 2)
                f = (t * at[-1] - at[i]) / (at[i + 1] - at[i])
                return i, f, V[rim[i]] * (1 - f)[:, None] + V[rim[i + 1]] * f[:, None]

            t = np.linspace(.3 if lower else .1, .985, columns)
            i, f, foot = along(t)
            out = (foot - ball) * [1.25, .3 if lower else .15, 1]
            out /= np.linalg.norm(out, axis=1, keepdims=True)
            size = lengths[lower] / 1000 * np.interp(t, [.1, .3, .7, .9, 1], [.5, .8, 1, .97, .75])
            s = np.linspace(0, 1, rows)
            angle = sign * np.radians((14 if lower else -14) + curl * (.5 if lower else 1) * s)
            step = np.c_[np.cos(angle), np.sin(angle)][1:] / (rows - 1)
            shape = np.r_[[[0, 0]], np.cumsum(step, axis=0)]  # forward and up, for a lash of length 1

            def lash(shape):
                return (shape[:, 0, None, None] * out + shape[:, 1, None, None] * np.array([0, 1, 0])) * size[:, None]

            open_, c, q = lash(shape), np.cos(-1.15), np.sin(-1.15)  # closed lids point their lashes down
            shut = lash(np.c_[shape[:, 0] * c - shape[:, 1] * q, shape[:, 0] * q + shape[:, 1] * c])
            sheet(foot + out * .0002 + open_, (shut - open_) * (not lower), np.linspace(.002, .998, columns), 1 + s * (FAN - 2) + lower * FAN, rim, i, f)

            t = np.linspace(.04, .99, columns)
            i, f, foot = along(t)
            N = host.N[rim[i]] * (1 - f)[:, None] + host.N[rim[i + 1]] * f[:, None]
            up = np.array([0., sign, 0]) - N * (N[:, 1:2] * sign)
            up /= np.linalg.norm(up, axis=1, keepdims=True)
            s = np.array([-.15, .4, 1])[:, None, None]
            band = foot + N * .00018 + up * s * (.0009 if lower else .0013)
            sheet(band, np.zeros_like(band), t, 2 * FAN + lower * STRIP + np.array([1, .4 * STRIP, STRIP - 1]), rim, i, f)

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
    save(meta, P, uv, F, links, webp(*lash_picture(counts, thick, root)))


def save(meta, P, uv, F, links, *pictures):
    size = save_bound(OUT / 'hair' / f"{meta['id']}.pak", meta, P, uv, F, links, None, pictures)
    print(f"{meta['id']:20} {len(P):5} vertices {len(F):5} triangles {size / 1e3:4.0f} kB")


if __name__ == '__main__':
    host, only = Host(), sys.argv[1:]
    front = Forehead(host)
    for kind, styles, build in (('brows', BROWS, lambda *a: build_brows(host, front, *a)), ('lashes', LASHES, lambda id, o: build_lashes(host, id, **o))):
        for name, options in styles:
            if not only or f'{kind}-{name}' in only:
                build(f'{kind}-{name}', options)
    dump_json(OUT / 'hair' / '_makehuman.json', ITEMS)
