"""Paints the trunk of a date palm: the stubs of old leaves, one row above the other in a spiral, each a little different, with fibres between
them. python3 bark_palm.py COLOUR.webp BUMPS.webp (1024 and 512 pixels, both repeat)."""
import sys

import numpy as np
from PIL import Image, ImageFilter

N, ACROSS, ROWS = 1024, 6, 12
rng = np.random.default_rng(11)


def noise(nx, ny):
    """Soft noise that repeats, nx by ny grains."""
    a = rng.random((ny, nx)).astype(np.float32)
    wide = np.asarray(Image.fromarray(np.tile(a, (3, 3))).resize((3 * N, 3 * N), Image.BICUBIC))
    return wide[N:2 * N, N:2 * N]


y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N
x = x + (noise(9, 9) - .5) * .03 + (noise(40, 30) - .5) * .01
y = y + (noise(9, 9) - .5) * .022 + (noise(60, 30) - .5) * .006
high, tint, lip = np.full((N, N), -1., np.float32), np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
many = rng.random((ROWS, ACROSS, 5))
for row in range(ROWS):
    for k in range(ACROSS):
        r = many[row, k]
        cx, cy = (k + (row % 2) / 2 + (r[0] - .5) * .16) / ACROSS, (row + .5 + (r[1] - .5) * .3) / ROWS
        dx, dy = (x - cx + .5) % 1 - .5, (y - cy + .5) % 1 - .5
        u, v = dx * ACROSS * (1.02 + .22 * r[2]), dy * ROWS / 1.75  # v runs down the trunk
        # Broad below, narrow above; the upper end was cut off and stands out.
        side = np.abs(u) / (.56 + .16 * np.clip(v, -.5, .5)); end = np.abs(v + .06 * np.cos(u * 6)) / .56
        inside = 1 - np.maximum(side ** 2.4 + end ** 2.6, 0)
        h = np.where(inside > 0, .25 + .55 * np.clip(inside, 0, 1) ** .45 - .62 * v + .18 * (r[3] - .5), -1)
        mine = h > high
        high = np.where(mine, h, high); tint = np.where(mine, r[4], tint); lip = np.where(mine, np.clip((-v - .22) * 4, 0, 1) * np.clip(inside * 3, 0, 1), lip)
gap = high < -.5
fibre = noise(150, 12) * .6 + noise(300, 30) * .4
fine = noise(90, 90) * .5 + noise(260, 200) * .5
high = np.where(gap, -.12 + .1 * fibre, high * .62) + .1 * (fibre - .5) + .05 * (fine - .5)


def blur(a, r):
    wide = np.tile(a, (3, 3)); lo, hi = wide.min(), wide.max()
    out = np.asarray(Image.fromarray(((wide - lo) / (hi - lo) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
    return (out * (hi - lo) + lo)[N:2 * N, N:2 * N]


hollow = np.clip((blur(high, 14) - high) * 2.2, 0, 1)  # what lies deeper than its surroundings gets less light
old = noise(5, 5)
brown, grey, cut = np.array([122, 98, 74.]), np.array([146, 133, 116.]), np.array([171, 148, 116.])
mix = np.clip(.15 + .5 * tint + .5 * (old - .5), 0, 1)[..., None]
c = brown * (1 - mix) + grey * mix
c = c * (1 - .45 * lip[..., None]) + cut * .45 * lip[..., None]
c = c * (.8 + .26 * fibre + .2 * (fine - .5))[..., None] * (1 - .62 * hollow)[..., None] * np.where(gap, .72, 1)[..., None]
c, high = c[::-1], high[::-1]  # on the trunk the picture runs from below upwards
Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).save(sys.argv[1], quality=90, method=6)

h = np.asarray(Image.fromarray(blur(high, 1.6)).resize((512, 512), Image.BICUBIC))
sx, sy = np.roll(h, 1, 1) - np.roll(h, -1, 1), np.roll(h, 1, 0) - np.roll(h, -1, 0)
n = np.stack([sx * 5, -sy * 5, np.ones_like(h)], -1)
Image.fromarray(((n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5) * 255).astype(np.uint8)).save(sys.argv[2], quality=92, method=6)
