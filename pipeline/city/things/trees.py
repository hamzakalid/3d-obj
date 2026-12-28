"""Puts the pictures of bake.mjs together: python3 -I trees.py FOLDER OUT writes OUT/trees.webp, eight kinds side by side and four views below
each other, three times: colours, normals, and how much of each pixel is covered."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

FOLDER, OUT = map(Path, sys.argv[1:3])
KINDS, CELL = ['street_lime', 'park_oak', 'olive', 'umbrella_pine', 'cypress', 'date_palm', 'bush', 'bougainvillea'], 256


def small(a):
    n = a.shape[0] // CELL
    return a.reshape(CELL, n, CELL, n, -1).mean((1, 3))


def spread(colour, weight):
    """Fills the gaps with the colours around them."""
    known = (weight > .25).astype(np.float32)
    colour = np.where(known > 0, colour / np.maximum(weight, 1e-3), 0)
    mean = (colour * known).sum((0, 1)) / max(known.sum(), 1)
    for step in (1, 1, 2, 3, 5, 8, 13, 21, 34, 55):
        c, w = colour * known, known.copy()
        for axis in (0, 1):
            c = c + np.roll(c, step, axis) + np.roll(c, -step, axis)
            w = w + np.roll(w, step, axis) + np.roll(w, -step, axis)
        colour = np.where(known > 0, colour, c / np.maximum(w, 1e-6))
        known = np.maximum(known, w > 0)
    return np.where(known > 0, colour, mean)


sheets = [np.zeros((CELL * 4, CELL * 8, 3), np.float32) for _ in range(3)]
for i, kind in enumerate(KINDS):
    for row in range(4):
        read = lambda what: np.asarray(Image.open(FOLDER / f'{kind}-{row}-{what}.png').convert('RGB')).astype(np.float32)  # noqa: B023, E731
        cover = (read('there')[..., :1] > 127).astype(np.float32)
        place = np.s_[row * CELL:(row + 1) * CELL, i * CELL:(i + 1) * CELL]
        weight = small(cover)
        # means of colours are taken of the light, not of the numbers
        sheets[0][place] = 255 * (spread(small((read('color') / 255) ** 2.2 * cover), weight) ** (1 / 2.2))
        n = spread(small((read('normal') / 127.5 - 1) * cover), weight)
        sheets[1][place] = (n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-3) * .5 + .5) * 255
        edge = np.ones((CELL, CELL, 1), np.float32)
        edge[:2] = edge[-2:] = edge[:, :2] = edge[:, -2:] = 0
        sheets[2][place] = weight * 255 * edge
Image.fromarray(np.clip(np.concatenate(sheets), 0, 255).astype(np.uint8)).save(OUT / 'trees.webp', quality=88, method=6)
print((OUT / 'trees.webp').stat().st_size // 1024, 'KB')
