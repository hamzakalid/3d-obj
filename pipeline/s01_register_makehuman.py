"""Step 1: lay the MakeHuman base mesh (hm08) over the GNM Body template.

Everything made for MakeHuman (clothes, hair, brows, skins, shape targets) then
fits GNM. Method: joint + face landmarks drive a smooth warp, then non-rigid ICP
pulls the skin onto the GNM surface. Writes cache/hm08_on_gnm.npz.
"""
import json

import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix, diags, identity
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

from common import (CACHE, HM_BODY, MH2GNM, MPFB, SRC, Gnm, Surface, load_hm08, rbf,
                    triangulate, vertex_normals)
from raster import hidden

gnm = Gnm()
V0, T, F, _ = load_hm08()
body_tri = triangulate(F, lambda i: all(c[0] < HM_BODY for c in F[i]))
rig = json.load(open(MPFB / 'rigs/standard/rig.mixamo.json'))['bones']
wts = json.load(open(MPFB / 'rigs/standard/weights.mixamo.json'))['weights']


def strat(p):
    if 'vertex_indices' in p:
        return V0[p['vertex_indices']].mean(0)
    if 'vertex_index' in p:
        return V0[p['vertex_index']]
    groups = json.load(open(MPFB / 'mesh_metadata/basemesh_vertex_groups.json'))
    a, b = groups[p['cube_name']][0]
    return V0[a:b + 1].mean(0)


# --- landmarks ---------------------------------------------------------------
src, dst, tag = [], [], []


def pin(a, b, t):
    src.append(a), dst.append(b), tag.append(t)


for bone, joint in MH2GNM.items():
    pin(strat(rig['mixamorig:' + bone]['head']), gnm.joint(joint), joint)
for side, g in (('Left', 'left'), ('Right', 'right')):
    for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'):
        pin(strat(rig[f'mixamorig:{side}Hand{f}3']['tail']), gnm.joint(f'{g}_hand_{f.lower()}_4'), f'{g}_{f}_tip')
sgn = {'left': 1, 'right': -1}
pin(V0[14598:14670].mean(0), gnm.joint('left_eye'), 'left_eye')
pin(V0[14670:14742].mean(0), gnm.joint('right_eye'), 'right_eye')

spec = np.loadtxt(SRC / 'gnm-repo/gnm/shape/data/landmarks/head_sparse_68.txt')
g68 = (gnm.V[np.load(CACHE / 'head_to_body.npy')][spec[:, 0::2].astype(int)] * spec[:, 1::2, None]).sum(1)

# MakeHuman lips come from its painted UV mask; eyelids from the lash helper strips.
mask = np.asarray(Image.open(SRC / 'vrm-avatar-maker/web/assets/masks/mask_lips.png').convert('L')) / 255.0
uv_of = np.full((len(V0), 2), np.nan)
for f in F:
    for v, t in f:
        if v < HM_BODY:
            uv_of[v] = T[t]
ok = ~np.isnan(uv_of[:, 0])
px = np.zeros(len(V0))
px[ok] = mask[np.clip(((1 - uv_of[ok, 1]) * mask.shape[0]).astype(int), 0, mask.shape[0] - 1),
              np.clip((uv_of[ok, 0] * mask.shape[1]).astype(int), 0, mask.shape[1] - 1)]
lips = np.where(px > 0.5)[0]
N0 = vertex_normals(V0, body_tri)
lips = lips[N0[lips, 2] > 0.0]
L = V0[lips]
pin(L[L[:, 0].argmax()], g68[54], 'mouth_l')
pin(L[L[:, 0].argmin()], g68[48], 'mouth_r')
mid = L[np.abs(L[:, 0]) < 0.003]
pin(mid[mid[:, 1].argmax()], g68[51], 'lip_top')
pin(mid[mid[:, 1].argmin()], g68[57], 'lip_bottom')
eye_y, mouth_y = V0[14598:14742, 1].mean(), mid[:, 1].mean()
face = np.where((np.abs(V0[:HM_BODY, 0]) < 0.004) & (V0[:HM_BODY, 1] > mouth_y) & (V0[:HM_BODY, 1] < eye_y))[0]
pin(V0[face[V0[face, 2].argmax()]], g68[30], 'nose_tip')
for a, b, s in ((14742, 14867, 1), (14867, 14992, -1)):
    E = V0[a:b]
    E = E[E[:, 2] < np.percentile(E[:, 2], 60)]
    inner, outer = E[(E[:, 0] * s).argmin()], E[(E[:, 0] * s).argmax()]
    pin(inner, g68[42 if s > 0 else 39], 'eye_inner')
    pin(outer, g68[45 if s > 0 else 36], 'eye_outer')


def chin(V, N, my):
    c = np.where((np.abs(V[:, 0]) < 0.006) & (V[:, 1] < my - 0.02) & (V[:, 1] > my - 0.08) & (N[:, 2] > 0.2))[0]
    return V[c[np.abs(N[c, 1] + 0.6).argmin()]]


Ng = vertex_normals(gnm.V, gnm.F)
pin(chin(V0[:HM_BODY], N0[:HM_BODY], mouth_y), chin(gnm.V, Ng, g68[60:68, 1].mean()), 'chin')
ext = gnm.group('skin_exterior')
pin(V0[V0[:HM_BODY, 1].argmax()], gnm.V[ext][gnm.V[ext][:, 1].argmax()], 'crown')
for s in (1, -1):  # ears: outermost point of the head
    h = np.where((V0[:HM_BODY, 1] > mouth_y - 0.02))[0]
    e = gnm.group('ears') & (gnm.V[:, 0] * s > 0)
    pin(V0[h[(V0[h, 0] * s).argmax()]], gnm.V[e][(gnm.V[e][:, 0] * s).argmax()], 'ear')
    toes = lambda V: V[(V[:, 1] < 0.05) & (V[:, 0] * s > 0)]
    a, b = toes(V0[:HM_BODY]), toes(gnm.V[ext])
    pin(a[a[:, 2].argmax()], b[b[:, 2].argmax()], 'toe_tip')
    pin(a[a[:, 2].argmin()], b[b[:, 2].argmin()], 'heel')
src, dst = np.array(src), np.array(dst)
print('landmark offsets before warp (mm): mean %.0f max %.0f' % (
    1000 * np.linalg.norm(src - dst, axis=1).mean(), 1000 * np.linalg.norm(src - dst, axis=1).max()))
warp = rbf(src, dst, reg=2e-3)
X = warp(V0)

# --- region labels so fingers, arms, legs and torso never cross-match ----------
REG = {}
for n in gnm.names:
    if 'hand_' in n:
        REG[n] = n.rsplit('_', 1)[0]
    elif any(k in n for k in ('arm', 'elbow')) or n.endswith('_hand'):
        REG[n] = n.split('_')[0] + '_arm'
    elif any(k in n for k in ('leg', 'knee', 'foot', 'toe')):
        REG[n] = n.split('_')[0] + '_leg'
    elif n in ('head', 'left_eye', 'right_eye'):
        REG[n] = 'head'
    else:
        REG[n] = 'torso'
regs = sorted(set(REG.values()))
compat = np.eye(len(regs), dtype=bool)


def allow(a, b):
    compat[regs.index(a), regs.index(b)] = compat[regs.index(b), regs.index(a)] = True


for s in ('left', 'right'):
    allow('torso', s + '_arm'), allow('torso', s + '_leg')
    for f in ('thumb', 'index', 'middle', 'ring', 'pinky'):
        allow(s + '_arm', f'{s}_hand_{f}')
allow('torso', 'head')
reg_of_joint = np.array([regs.index(REG[n]) for n in gnm.names])
gl = reg_of_joint[gnm.W.argmax(1)]
hw = np.zeros((len(V0), 64))
for bone, pairs in wts.items():
    j = MH2GNM.get(bone.replace('mixamorig:', ''))
    if j:
        for i, w in pairs:
            hw[int(i), gnm.names.index(j)] += w
hl = reg_of_joint[hw.argmax(1)]

skin = np.where(ext[gnm.F].all(1))[0]
Fs = gnm.F[skin]
surf = Surface(gnm.V, Fs, labels=np.array([np.bincount(r).argmax() for r in gl[Fs]]))

# --- non-rigid ICP on the body skin -------------------------------------------
edges = np.unique(np.sort(np.r_[body_tri[:, [0, 1]], body_tri[:, [1, 2]], body_tri[:, [2, 0]]], 1), axis=0)
m = len(edges)
E = coo_matrix((np.r_[np.ones(m), -np.ones(m)], (np.r_[np.arange(m), np.arange(m)],
                                                  np.r_[edges[:, 0], edges[:, 1]])), (m, HM_BODY)).tocsr()
Lap = E.T @ diags(1.0 / np.maximum(np.asarray(abs(E).sum(0)).ravel()[edges].mean(1), 1)) @ E
bi = Lap.T @ Lap
# Mouth cavity, eye sockets and nostrils have no partner on the outside of GNM:
# they follow their surroundings instead of being pulled onto the face.
hid = hidden(V0[:HM_BODY], body_tri, (0, 1.52, .05), .36)
inner_edges = edges[hid[edges].all(1)]
comp = connected_components(coo_matrix((np.ones(len(inner_edges)), inner_edges.T), (HM_BODY, HM_BODY)))[1]
size = np.bincount(comp[hid], minlength=HM_BODY)
inner = hid & (size[comp] > 15)
print('inner (mouth, eye sockets) vertices:', inner.sum())
Y = X[:HM_BODY].copy()
for stiff, dot, far, its in ((40, .3, .05, 6), (10, .4, .04, 6), (3, .5, .03, 8), (1, .5, .02, 8), (.3, .55, .015, 10), (.1, .6, .012, 12)):
    for _ in range(its):
        N = vertex_normals(Y, body_tri)
        Q, face, _, dist = surf.query(Y, k=32, normals=N, min_dot=dot, labels=hl[:HM_BODY], compat=compat)
        w = ((face >= 0) & (dist < far) & ~inner).astype(float)
        A = diags(w + .05 * inner) + stiff * bi + 0.02 * stiff * Lap + 1e-6 * identity(HM_BODY)
        B = w[:, None] * np.where(w[:, None] > 0, Q - Y, 0)
        Y += splu(A.tocsc()).solve(B)
    d = dist[w > 0] * 1000
    print(f'stiff {stiff:5}: matched {w.mean():.2f}, mean {d.mean():.2f} mm, p99 {np.percentile(d, 99):.1f} mm')

# --- carry helper vertices (tights, skirt, hair guides...) along ----------------
H = X.copy()
H[:HM_BODY] = Y
res = Y - X[:HM_BODY]
tree = cKDTree(X[:HM_BODY])
dist, idx = tree.query(X[HM_BODY:], k=40)
w = 1.0 / (dist + 0.004) ** 2
# keep each helper on its own side/limb by preferring matching regions
w *= np.where(compat[hl[HM_BODY:][:, None], hl[idx]], 1.0, 1e-3)
H[HM_BODY:] = X[HM_BODY:] + (res[idx] * (w / w.sum(1, keepdims=True))[..., None]).sum(1)
np.savez_compressed(CACHE / 'hm08_on_gnm.npz', rest=V0, on_gnm=H, tri=body_tri, region=hl, inner=inner)

# How well does the reverse direction fit: is every bit of GNM skin covered?
back = Surface(Y, body_tri[~inner[body_tri].any(1)])
_, f2, _, d2 = back.query(gnm.V[ext], k=16)
print('GNM skin -> MakeHuman: mean %.2f mm, p95 %.1f, p99 %.1f, max %.1f' % (
    *(1000 * np.array([d2.mean(), *np.percentile(d2, (95, 99))])), 1000 * d2.max()))
