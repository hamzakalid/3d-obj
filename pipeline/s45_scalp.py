"""Where head hair grows on GNM Body -> public/data/hair/scalp.pak.

The hairline is drawn once on the average body as a curve round the head: height
against the angle round the skull. Every scalp vertex then knows how far inside
or outside that line it lies, which is all src/engine/strands.js needs to grow
strands on any head. Also marks the outer skin, for collisions.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree

from common import OUT, Gnm
from pak import write_pak

SKULL = np.array([0, 1.6, .0405])  # the axis angles are measured round
# (degrees from straight ahead, metres above the floor), left and right alike:
# a slight peak, temples, a short sideburn, over and behind the ear, the nape.
LINE = [(0, 1.6630), (7, 1.6650), (24, 1.6655), (36, 1.6655), (45, 1.6620), (53, 1.6540), (60, 1.6420),
        (65, 1.6270), (69, 1.6080), (72.5, 1.5920), (76, 1.5870), (79.5, 1.5880), (82, 1.5970), (85, 1.6085),
        (90, 1.6120), (97, 1.6125), (103, 1.6085), (108, 1.5980), (112, 1.5840), (118, 1.5680), (126, 1.5570),
        (138, 1.5490), (155, 1.5455), (180, 1.5440)]
MARGIN = .012

gnm = Gnm()
V, outer = gnm.V, gnm.group('skin_exterior')
line = PchipInterpolator(*np.array(LINE).T)


def angle(P):
    return np.degrees(np.arctan2(np.abs(P[:, 0]), P[:, 2] - SKULL[2]))


head = outer & (gnm.W[:, gnm.names.index('head')] > .5) & (V[:, 1] > 1.53) & ~gnm.group('ears')
above = V[:, 1] - line(angle(V))

# Points on the skin along the line: where it crosses the mesh's edges.
F = gnm.F[head[gnm.F].all(1)]
e = np.unique(np.sort(np.r_[F[:, :2], F[:, 1:], F[:, ::2]], 1), axis=0)
e = e[(above[e[:, 0]] > 0) != (above[e[:, 1]] > 0)]
cross = []
for s in np.linspace(0, 1, 41):
    P = V[e[:, 0]] * (1 - s) + V[e[:, 1]] * s
    cross.append((P, np.abs(P[:, 1] - line(angle(P)))))
best = np.argmin([c[1] for c in cross], 0)
rim = np.stack([c[0] for c in cross])[best, np.arange(len(e))]
far = cKDTree(rim).query(V)[0] * np.sign(above)

keep = head & (far > -MARGIN)
F = F[keep[F].any(1)]
used = np.unique(F)
local = np.zeros(len(V), np.int64)
local[used] = np.arange(len(used))
size = write_pak(OUT / 'hair' / 'scalp.pak', {'edgeUnit': 1e-5}, {
    'vertex': used.astype(np.uint16),
    'index': local[F].astype(np.uint16),
    'edge': np.round(np.clip(far[used], -.05, .05) / 1e-5).astype(np.int16),
    'outer': np.packbits(outer, bitorder='little'),
})
inside = far[used] > 0
print(f'{len(used)} vertices, {inside.sum()} with hair, {len(F)} triangles, {size / 1e3:.0f} kB')
