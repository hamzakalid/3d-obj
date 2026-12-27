"""Step 0: exact vertex map from the stand-alone GNM Head model to GNM Body.

Both share a head topology but number the skin differently. Vertices are seeded
by their (identical) expression basis and the map is grown over shared quads.
Writes cache/head_to_body.npy: body vertex index for each head-model vertex.
"""
from collections import deque

import numpy as np
from scipy.spatial import cKDTree

from common import CACHE, SRC, Gnm

gnm = Gnm()
h = np.load(SRC / 'gnm' / 'gnm_head.npz')
HQ, BQ = h['quads'], gnm.d['quads']
idx = np.where(gnm.group('head'))[0]
rng = np.random.default_rng(0)
P = rng.standard_normal((383 * 3, 24)) / 24


def descr(E):
    return E.transpose(1, 0, 2).reshape(E.shape[1], -1) @ P


Dh, Db = descr(h['expression_basis']), descr(gnm.d['expression_basis'][:, idx])
mag = np.linalg.norm(Dh, axis=1)
dist, nn = cKDTree(Db).query(Dh, k=2)
seed = (dist[:, 0] < 1e-6) & (dist[:, 1] > 1e-4) & (mag > 1e-3)
M = np.full(len(Dh), -1)
M[seed] = idx[nn[seed, 0]]
print('seeds', seed.sum(), 'of', len(M))

edge = {}
for q, quad in enumerate(BQ):
    for k in range(4):
        edge[(quad[k], quad[(k + 1) % 4])] = (q, k)
hedge = {}
for q, quad in enumerate(HQ):
    for k in range(4):
        hedge[(quad[k], quad[(k + 1) % 4])] = (q, k)
clash, done, todo = 0, np.zeros(len(HQ), bool), deque(range(len(HQ)))
stall = 0
while todo and stall <= len(todo):
    q = todo.popleft()
    quad = HQ[q]
    hit = next((k for k in range(4) if M[quad[k]] >= 0 and M[quad[(k + 1) % 4]] >= 0
                and (M[quad[k]], M[quad[(k + 1) % 4]]) in edge), None)
    if hit is None:
        todo.append(q)
        stall += 1
        continue
    stall = 0
    bq, bk = edge[(M[quad[hit]], M[quad[(hit + 1) % 4]])]
    for o in range(4):
        a, b = quad[(hit + o) % 4], BQ[bq][(bk + o) % 4]
        if M[a] < 0:
            M[a] = b
        elif M[a] != b:
            clash += 1
# Eyes and teeth never move with expressions, so they get no seeds; those parts
# keep the same relative order in both files, which the quad check below proves.
rest = M < 0
M[rest] = idx[rest]
print('filled by order', rest.sum(), 'lowest', np.where(rest)[0].min() if rest.any() else None)
bodyquads = {tuple(sorted(q)) for q in BQ}
missing = sum(tuple(sorted(M[q])) not in bodyquads for q in HQ)
print('head quads absent from body', missing)
print('unmapped', (M < 0).sum(), 'clashes', clash, 'unique', len(np.unique(M)) == len(M))
err = np.abs(h['expression_basis'] - gnm.d['expression_basis'][:, M]).max()
print('expression basis difference after mapping: %.2e' % err)
assert clash == 0 and missing == 0 and len(np.unique(M)) == len(M) and (M >= 0).all() and err < 1e-4
np.save(CACHE / 'head_to_body.npy', M)
