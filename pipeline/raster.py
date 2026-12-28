"""Tiny software renderer used to inspect pipeline results without a GPU."""
import numpy as np
from numba import njit
from PIL import Image

from common import vertex_normals


@njit(cache=True)
def _draw(S, F, C, UV, tex, has_tex, cut, zb, img, L):
    H, W = zb.shape
    for i in range(len(F)):
        a, b, c = F[i]
        x0, y0, x1, y1, x2, y2 = S[a, 0], S[a, 1], S[b, 0], S[b, 1], S[c, 0], S[c, 1]
        ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(ar) < 1e-9:
            continue
        for y in range(max(int(min(y0, y1, y2)), 0), min(int(max(y0, y1, y2)) + 2, H)):
            for x in range(max(int(min(x0, x1, x2)), 0), min(int(max(x0, x1, x2)) + 2, W)):
                w1 = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / ar
                w2 = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / ar
                w0 = 1 - w1 - w2
                if w0 < -1e-4 or w1 < -1e-4 or w2 < -1e-4:
                    continue
                z = w0 * S[a, 2] + w1 * S[b, 2] + w2 * S[c, 2]
                if z <= zb[y, x]:
                    continue
                col = C[a] * w0 + C[b] * w1 + C[c] * w2
                if has_tex:
                    u = w0 * UV[i, 0, 0] + w1 * UV[i, 1, 0] + w2 * UV[i, 2, 0]
                    v = w0 * UV[i, 0, 1] + w1 * UV[i, 1, 1] + w2 * UV[i, 2, 1]
                    t = tex[int((1 - v) * tex.shape[0]) % tex.shape[0], int(u * tex.shape[1]) % tex.shape[1]]
                    if t[3] < cut:
                        continue
                    col = col * t[:3]
                n = L[a] * w0 + L[b] * w1 + L[c] * w2
                zb[y, x] = z
                img[y, x] = col * n


def render(meshes, path=None, yaw=0.0, center=(0, .87, 0), span=1.85, size=(420, 820), bg=.93):
    """meshes: dicts with V, F and optional color (3,) or (V,3), uv (F,3,2), tex (H,W,4) floats.
    yaw in degrees; 0 looks at the face, 90 at the left side."""
    W, H = size
    a = np.radians(yaw)
    R = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]])
    zb = np.full((H, W), -1e9)
    img = np.full((H, W, 3), bg)
    s = H / span
    for m in meshes:
        V = (np.asarray(m['V'], float) - center) @ R.T
        F = np.asarray(m['F'], np.int64)
        N = vertex_normals(V, F)
        N = np.where(N[:, 2:] < 0, -N, N) if m.get('two', True) else N
        lit = .35 + .65 * np.clip(N @ np.array([.35, .45, .82]), 0, 1)
        S = np.c_[V[:, 0] * s + W / 2, H / 2 - V[:, 1] * s, V[:, 2]]
        col = np.broadcast_to(np.asarray(m.get('color', (.8, .62, .52)), float), V.shape).copy()
        tex = m.get('tex')
        uv = np.asarray(m['uv'], float) if tex is not None else np.zeros((1, 3, 2))
        _draw(S, F, col, uv, tex if tex is not None else np.zeros((1, 1, 4)), tex is not None,
              m.get('cut', .5), zb, img, lit)
    out = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    if path:
        out.save(path)
    return out


def strip(images, path):
    w = sum(i.width for i in images)
    o = Image.new('RGB', (w, max(i.height for i in images)), 'white')
    x = 0
    for i in images:
        o.paste(i, (x, 0))
        x += i.width
    o.save(path, quality=88)
    return o


def hidden(V, F, center, span, views=60, res=1000, eps=8e-4):
    """Vertices within span/2 of center that no outside camera can see (mouth, eye sockets)."""
    rng, c = np.random.default_rng(1), np.asarray(center)
    near = (np.abs(V - c) < span / 2).all(1)
    ft, seen, s = F, np.zeros(len(V), bool), res / (span * 1.75)
    one = np.ones_like(V)
    for _ in range(views):
        d = rng.normal(size=3)
        d /= np.linalg.norm(d)
        u = np.cross(d, [0, 1, .1])
        u /= np.linalg.norm(u)
        P = (V - c) @ np.array([u, np.cross(d, u), d]).T
        S = np.c_[P[:, :2] * s + res / 2, P[:, 2]]
        zb = np.full((res, res), -1e9)
        _draw(S, ft, one, np.zeros((1, 3, 2)), np.zeros((1, 1, 4)), False, .5, zb, np.zeros((res, res, 3)), one[:, 0])
        q = np.round(S[:, :2]).astype(int)
        ok = near & ((q > 1) & (q < res - 2)).all(1)
        front = np.stack([zb[np.clip(q[:, 1] + i, 0, res - 1), np.clip(q[:, 0] + j, 0, res - 1)]
                          for i in (-1, 0, 1) for j in (-1, 0, 1)]).min(0)
        seen |= ok & (P[:, 2] > front - eps)
    return near & ~seen
