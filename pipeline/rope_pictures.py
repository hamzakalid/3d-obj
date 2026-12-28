"""Pictures of braids, twists, locs, ringlets and loose locks: lightness, alpha and relief of a rope seen
from the front. ropes.py lays them on flat tubes, front and back.

A picture is four ropes side by side, each as wide as the sheet it is laid on. The first
three repeat down the picture; the fourth is the end of a rope.
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, gaussian_filter1d

COLUMNS = 4
PITCH = {'braid': 1.9, 'twist': 1.8, 'loc': 1.9, 'curl': 1.7}  # length of one full turn, in widths of the sheet


def _fibres(rng, across, along, stretch):
    """Hairs running along a strand: noise drawn out lengthwise, repeating at its end. Unit spread."""
    x = gaussian_filter(rng.normal(size=(along, across)), (stretch, .7), mode='wrap')
    x += .7 * gaussian_filter(rng.normal(size=(along, across)), (stretch * 1.5, across / 14), mode='wrap') * across / 14
    return x / x.std()


def _strands(rng, centre, depth, radius, w, h, lumps=0.):
    """Draws round strands over each other.

    centre, depth, radius: strands x h arrays in half widths of the sheet, per row of the picture.
    Returns lightness of the hairs, relief (half widths) and cover.
    """
    k = len(centre)
    x = (np.arange(w) + .5) / w * 2 - 1
    slope = np.gradient(centre, 2 / w, axis=1)  # sheet pixels are square
    height, light = np.full((h, w), -9.), np.zeros((h, w))
    rows = np.arange(h)
    for i in range(k):
        q = (x - centre[i][:, None]) / (radius[i] * np.sqrt(1 + slope[i] ** 2))[:, None]
        if lumps:
            q = q * (1 + lumps * gaussian_filter(rng.normal(size=(h, w)), (w / 9, w / 6), mode='wrap') * w / 9)
        inside = np.abs(q) < 1
        z = depth[i][:, None] + radius[i][:, None] * np.sqrt(np.clip(1 - q * q, 0, 1))
        on = inside & (z > height)
        hairs = _fibres(rng, 64, h, w / 3)
        # the hairs turn a little round their strand as they go down it
        at = np.clip(((q + 1) * 31.5 + 5 * np.sin(rows / h * 2 * np.pi * 3 + i)[:, None]), 0, 63).astype(int)
        tone = hairs[rows[:, None], at]
        height, light = np.where(on, z, height), np.where(on, tone, light)
    return light, height, height > -8


def _shade(light, height, cover, contrast):
    """Lightness: dark in the hollows between strands, a little light on their backs."""
    solid = np.where(cover, height, np.where(cover, height, 0))
    n = np.maximum(gaussian_filter(cover.astype(float), 2.2, mode='wrap'), 1e-3)
    low = solid - gaussian_filter(solid * cover, 2.2, mode='wrap') / n
    wide = np.maximum(gaussian_filter(cover.astype(float), 7, mode='wrap'), 1e-3)
    hollow = solid - gaussian_filter(solid * cover, 7, mode='wrap') / wide
    out = np.exp(contrast * np.clip(light, -2.2, 2) + 1.1 * np.clip(low, -.3, .1) + 1.3 * np.clip(hollow, -.45, .18) - .1)
    fill = gaussian_filter(out * cover, 3, mode='wrap') / np.maximum(gaussian_filter(cover.astype(float), 3, mode='wrap'), 1e-3)
    return np.where(cover, out, np.where(fill > .02, fill, .8))


def _strays(rng, cover, count, size=(.15, .5), wrap=True):
    """Alpha of single hairs that have come loose at the edges of what is covered."""
    (h, w), k = cover.shape, 3
    x = np.arange(w)
    left = np.where(cover.any(1), np.where(cover, x, w).min(1), w / 2)
    right = np.where(cover.any(1), np.where(cover, x, 0).max(1), w / 2)
    im = Image.new('L', (w * k, h * k))
    draw = ImageDraw.Draw(im)
    for _ in range(count):
        y, long, side = rng.uniform(0, h), rng.uniform(*size) * w, rng.choice([-1, 1])
        s = np.linspace(0, 1, 9)
        start = (right if side > 0 else left)[int(y)] - side * rng.uniform(1, 5)
        out = w * (rng.uniform(.04, .16) * np.sin(s * np.pi * rng.uniform(.5, 1)) + rng.uniform(-.12, .12) * s * (1 - s))
        pts = np.c_[start + side * out, y + s * long] * k
        for shift in (0, -h * k) if wrap else (0,):
            draw.line([(a, b + shift) for a, b in pts], fill=int(rng.uniform(90, 200)), width=k - (rng.random() < .5))
    return np.asarray(im.resize((w, h), Image.LANCZOS)).astype(float) / 255


def _column(kind, rng, w, h, turns, end):
    """One rope: lightness, alpha, relief."""
    t = np.arange(h) / h
    turn = 2 * np.pi * turns * t + rng.uniform(0, .4) * np.sin(2 * np.pi * t) * (not end)
    thin = np.interp(t, [0, .55, .8, 1], [1, .93, .7, .35]) if end else np.ones(h)
    uneven = 1 + .035 * gaussian_filter1d(rng.normal(size=h), w / 3, mode='wrap') * np.sqrt(w)
    if kind == 'braid':
        phase = turn + 2 * np.pi / 3 * np.arange(3)[:, None]
        c, d, r = .46 * np.sin(phase), .3 * np.cos(2 * phase), .40
        contrast, loose, lumps = .1, .12, 0
    elif kind == 'twist':
        phase = turn + np.pi * np.arange(2)[:, None]
        c, d, r = .36 * np.sin(phase), .4 * np.cos(phase), .5
        contrast, loose, lumps = .12, .2, .1
    elif kind == 'curl':  # a band of hair wound round an empty middle
        phase = turn + np.linspace(0, 1.5, 6)[:, None]
        c, d, r = .66 * np.sin(phase), .62 * np.cos(phase), .2
        contrast, loose, lumps = .13, .12, .15
    elif kind == 'loc':
        c = .05 * np.sin(turn + 1)[None] + .035 * gaussian_filter1d(rng.normal(size=(1, h)), w / 4, mode='wrap') * np.sqrt(w)
        d, r, contrast, loose, lumps = np.zeros((1, h)), .72, .2, .3, .3
        uneven = 1 + .06 * gaussian_filter1d(rng.normal(size=h), w / 4, mode='wrap') * np.sqrt(w)
    c, d, r = c * thin, d * thin, np.broadcast_to(r * thin * uneven, c.shape)
    light, height, cover = _strands(rng, c, d, r, w, h, lumps)
    if kind == 'loc':  # matted: hairs cross each other every way
        mat = gaussian_filter(rng.normal(size=(h, w)), (3.2, 1), mode='wrap')
        a, b = np.mgrid[:h, :w]
        swirl = 6 * gaussian_filter(rng.normal(size=(h, w)), w / 7, mode='wrap') * w / 7
        mat = mat[(a + 0) % h, (b + swirl + .5 * np.sin(a / h * 2 * np.pi * turns) * 6).astype(int) % w]
        light = .5 * light + .8 * mat / mat.std()
        bumps = gaussian_filter(rng.normal(size=(h, w)), (w / 14, w / 12), mode='wrap') * w / 13
        height = height + .10 * bumps
    out = _shade(light, height, cover, contrast)
    alpha = gaussian_filter(cover.astype(float), .6, mode='wrap')
    reach = np.abs(c).max() + r.max()
    stray = _strays(rng, cover, int(loose * h), wrap=not end)
    if end:
        if kind == 'braid':  # below the last crossing the hair hangs open
            free = np.clip((t - .62) / .1, 0, 1)[:, None]
            brush = _fibres(rng, w, h, 60)
            x = np.abs((np.arange(w) + .5) / w * 2 - 1)[None]
            tuft = np.clip(1.5 - 1.2 * x / .42 - 2.2 * np.clip((t[:, None] - .8) / .2, 0, 1) * (1 + .5 * brush), 0, 1)
            alpha = alpha * (1 - free) + tuft * free
            out = out * (1 - free) + np.exp(.13 * brush - .12) * free
            height = np.where(cover, height, 0) * (1 - free) + .3 * (1 - x) * free
        else:
            round_off = np.clip((1 - t) / .06, 0, 1)[:, None] ** .5
            x = np.abs((np.arange(w) + .5) / w * 2 - 1)[None]
            alpha *= np.clip((round_off * (reach * thin[:, None] + .2) - x) * 12, 0, 1) * (t[:, None] < .985)
        stray *= np.clip((.6 - t) / .3, 0, 1)[:, None]
        alpha[t > .98] = 0  # nothing shows from the other end of the picture
    return out, np.maximum(alpha, stray * .9), np.where(cover, height, height[cover].min() if cover.any() else 0)


def rope(kind, w=88, turns=4, seed=5):
    """Pictures of ropes: (lightness, alpha, relief), each h x 4w. Relief is in half widths."""
    rng, h = np.random.default_rng(seed), int(round(turns * PITCH[kind] * w))
    cols = [_column(kind, rng, w, h, turns, False) for _ in range(COLUMNS - 1)]
    cols.append(_column(kind, rng, w, h, turns, True))
    light, alpha, height = (np.concatenate([c[i] for c in cols], 1) for i in range(3))
    body = alpha > .6
    return light * .8 / light[body].mean(), alpha, height


def locks(w=112, h=448, hairs=300, seed=5, wave=0.):
    """Pictures of four flat locks of loose hair, each from root to tip: lightness, alpha, relief.
    wave: how far the lock sways from side to side, in half widths, about once every two widths."""
    rng, k, cols = np.random.default_rng(seed), 3, []
    for _ in range(COLUMNS):
        A, L, Z = (Image.new('F', (w * k, h * k)) for _ in range(3))
        da, dl, dz = (ImageDraw.Draw(i) for i in (A, L, Z))
        t = np.linspace(0, 1, 64 if wave else 24)
        phase, clumps = rng.uniform(0, 6, 5), rng.uniform(-.75, .75, 5)
        sway = wave * np.sin(np.cumsum(1 + .3 * np.sin(5 * t + phase[1])) / len(t) * h / w * np.pi + phase[2]) * np.clip(t * 4, 0, 1)
        for j in range(hairs):
            x = np.clip(rng.normal(0, .5), -.93, .93)
            clump = clumps[np.abs(clumps - x).argmin()]
            end = 1.02 - (.3 * abs(x) + rng.uniform(0, .52 - .3 * abs(x))) * 448 / h
            own = x + (clump - x) * .75 * t ** 2 + .05 * np.sin(4 * t + phase[0] + 2 * clump) + .03 * np.sin(9 * t + rng.uniform(0, 6)) * t
            own = own * (1 - wave) + np.interp(t + rng.normal(0, .012) * (wave > 0), t, sway)
            first = rng.uniform(0, .11) * 448 / h  # no straight line across the roots
            pts = [tuple(p) for p in np.c_[(own * .5 + .5) * w, (first + t * (end - first)) * h] * k]
            tone, depth = np.clip(rng.normal(.8, .1), .5, 1), j / hairs
            wide = rng.integers(2, 7)
            for i in range(len(pts) - 1):  # thinner towards the tip
                size = max(1, int(round(wide * (1 - .75 * t[i]))))
                da.line(pts[i:i + 2], fill=1., width=size)
                dl.line(pts[i:i + 2], fill=float(tone * (.78 + .22 * depth) * (.86 + .14 * t[i])), width=size)
                dz.line(pts[i:i + 2], fill=float(.25 * depth + .12 * rng.random()), width=size)
        a, l, z = (np.array(i.resize((w, h), Image.BOX)) for i in (A, L, Z))
        a[-6:] = 0
        near = np.maximum(gaussian_filter(a, 4), .02)
        cols.append((np.where(a > .15, l / np.maximum(a, .15), gaussian_filter(l, 4) / near), a, z))
    light, alpha, height = (np.concatenate([c[i] for c in cols], 1) for i in range(3))
    return light * .8 / light[alpha > .6].mean(), alpha, gaussian_filter(height, (3, 1))


def ringlets(w=96, h=560, turn=84, seed=5):
    """Pictures of four locks of curly hair, each from root to tip: lightness, alpha, relief.
    A lock is a few curls of many fine hairs wound round nothing, one full turn every `turn` pixels or so."""
    rng, k, cols = np.random.default_rng(seed), 3, []
    for _ in range(COLUMNS):
        n = max(int(h / turn * 14), 40)
        t, pieces = np.linspace(0, 1, n), []
        grown = np.clip(t * h / turn / 1.3, 0, 1) ** .8  # straight as it leaves the head
        for middle in np.linspace(-.5, .5, 3)[rng.permutation(3)] + rng.uniform(-.08, .08, 3):
            size, long, hand = rng.uniform(.24, .37), turn * rng.uniform(.75, 1.35), rng.choice([-1, 1])
            wander = np.interp(t, np.linspace(0, 1, 7), rng.uniform(-.09, .09, 7))
            speed = 1 + np.interp(t, np.linspace(0, 1, 6), rng.uniform(-.25, .25, 6))
            way = np.cumsum(speed) / n * 2 * np.pi * h / long + rng.uniform(0, 6)
            last, back = rng.uniform(.8, 1), rng.uniform(0, .25)
            for _ in range(46):
                late, wide, off = rng.normal(0, .36), size * (1 + rng.normal(0, .16)), rng.normal(0, .035)
                if rng.random() < .2:  # a few go their own way
                    late, off = late + rng.uniform(-1.2, 1.2), off + rng.uniform(-.12, .12)
                q = way + late + .3 * np.sin(5 * t + rng.uniform(0, 6))
                end = last - rng.uniform(0, .13) ** 1.2
                thin = np.interp(t, [0, end - .25, end], [1, 1, .55])
                x = middle * (.75 + .25 * grown) + wander + off + (1 - grown) * rng.normal(0, .13) + hand * wide * thin * grown * np.sin(q)
                z = np.cos(q) * grown
                pts, tone = np.c_[(np.clip(x * .93, -.98, .98) * .5 + .5) * w, t * h] * k, np.clip(rng.normal(.8, .13), .45, 1)
                for i in range(int(end * (n - 1))):
                    pieces.append((z[i] - back, pts[i], pts[i + 1], tone * (.62 + .38 * (z[i] * .5 + .5)), wide * z[i], rng.integers(1, 4)))
        A, L, Z = (Image.new('F', (w * k, h * k)) for _ in range(3))
        da, dl, dz = (ImageDraw.Draw(i) for i in (A, L, Z))
        for z, a, b, tone, high, size in sorted(pieces, key=lambda p: p[0]):
            line = [tuple(a), tuple(b)]
            da.line(line, fill=1., width=int(size))
            dl.line(line, fill=float(tone), width=int(size))
            dz.line(line, fill=float(high), width=int(size))
        a, l, z = (np.array(i.resize((w, h), Image.BOX)) for i in (A, L, Z))
        a[-6:] = 0
        near = np.maximum(gaussian_filter(a, 4), .02)
        cols.append((np.where(a > .15, l / np.maximum(a, .15), gaussian_filter(l, 4) / near), np.clip(a * 1.25, 0, 1), z))
    light, alpha, height = (np.concatenate([c[i] for c in cols], 1) for i in range(3))
    return light * .8 / light[alpha > .6].mean(), alpha, gaussian_filter(height, (1, 1))


def normal_map(height, w, strength=1.):
    """Relief in half widths -> tangent space normals (y up, as glTF wants), as 0..1 colours."""
    z = gaussian_filter(height, 1, mode='wrap') * w / 2 * strength
    gx, gy = np.gradient(z, axis=1), np.gradient(z, axis=0)
    n = np.stack([-gx, gy, np.ones_like(z)], 2)
    return n / np.linalg.norm(n, axis=2, keepdims=True) * .5 + .5
