"""Geometry and texture steps for garments that already lie on the average GNM body."""
import io
from ctypes import c_float, c_size_t

import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene
from meshoptimizer import simplify_with_attributes
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

from bind import thin, weld
from common import Surface, smoothstep, vertex_normals


def first_hit(O, D, reach, P, F):
    """Distance to and index of the first triangle met from O along D (inf, -1 if none within reach)."""
    scene = EmbreeScene()
    TriangleMesh(scene, P[F].astype(np.float32))
    r = scene.run(O.astype(np.float32), D.astype(np.float32), dists=np.full(len(O), reach, np.float32), output=1)
    return np.where(r['primID'] >= 0, r['tfar'], np.inf), r['primID']


def pieces(P, F):
    """Connected component number of every vertex, largest component first."""
    first, inv = weld(P)
    e = np.r_[inv[F][:, [0, 1]], inv[F][:, [1, 2]]]
    n = len(first)
    c = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)))[1][inv]
    order = np.argsort(-np.bincount(c[F[:, 0]], minlength=c.max() + 1))
    rank = np.empty(len(order), int)
    rank[order] = np.arange(len(order))
    return rank[c]


def compact(P, uv, F, *extra):
    """Drops unused vertices."""
    used, inv = np.unique(F, return_inverse=True)
    return P[used], uv[used], inv.reshape(-1, 3), *(None if e is None else e[used] for e in extra)


def decimate(P, uv, F, triangles, *extra):
    if len(F) <= triangles:
        return P, uv, F, *extra
    N = vertex_normals(P, F)
    attrs = np.c_[N * .5, uv / max(np.ptp(uv, 0).max(), 1e-6)].astype(np.float32)
    out = np.zeros(F.size, np.uint32)
    n = simplify_with_attributes(out, F.astype(np.uint32).ravel(), np.ascontiguousarray(P, np.float32), attrs,
                                 np.full(attrs.shape[1], .02, np.float32), index_count=c_size_t(F.size),
                                 vertex_count=c_size_t(len(P)), vertex_positions_stride=c_size_t(12),
                                 vertex_attributes_stride=c_size_t(attrs.shape[1] * 4),
                                 attribute_count=c_size_t(attrs.shape[1]),
                                 target_index_count=c_size_t(triangles * 3), target_error=c_float(.5))
    return compact(P, uv, out[:n].reshape(-1, 3).astype(np.int64), *extra)


def close_slits(P, F, width, where):
    """Joins open edges that face each other across less than `width`. where: mask over P"""
    _, first, inv = np.unique(np.round(P, 5), axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    e = np.sort(inv[np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]], axis=1)
    e, n = np.unique(e, axis=0, return_counts=True)
    rim, Q = np.unique(e[n == 1]), P[first].copy()
    rim = rim[where[first][rim]]
    linked = {tuple(x) for x in e}
    pairs = [(a, b) for a, b in (rim[list(p)] for p in cKDTree(Q[rim]).query_pairs(width))
             if (min(a, b), max(a, b)) not in linked]
    pairs.sort(key=lambda p: np.linalg.norm(Q[p[0]] - Q[p[1]]))
    done = set()
    for a, b in pairs:
        if a not in done and b not in done:
            Q[a] = Q[b] = (Q[a] + Q[b]) / 2
            done |= {a, b}
    return Q[inv]


def open_edges(T):
    """Which edges (corner by corner, as in np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]) belong to one triangle only."""
    e = np.sort(np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], 1)
    _, at, n = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    return (n[at.ravel()] == 1) & (e[:, 0] != e[:, 1])


def close_gaps(P, F, reach, where):
    """Moves points of open edges onto another open edge that runs past within `reach`: for cloth made of pieces
    that only nearly meet, where one could look through. where: mask over P"""
    first, inv = weld(P)
    Q, T = P[first].copy(), inv[F]
    e = np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]][open_edges(T)]
    beside = {}
    for a, b in e.tolist():
        beside.setdefault(a, {a}).add(b)
        beside.setdefault(b, {b}).add(a)
    for _ in range(2):
        for v in (v for v in beside if where[first[v]]):
            A, d = Q[e[:, 0]], Q[e[:, 1]] - Q[e[:, 0]]
            at = A + np.clip(((Q[v] - A) * d).sum(1) / np.maximum((d * d).sum(1), 1e-12), 0, 1)[:, None] * d
            far = np.where(np.isin(e, list(beside[v])).any(1), np.inf, np.linalg.norm(at - Q[v], axis=1))
            if far.min() < reach:
                Q[v] = at[far.argmin()]
    return Q[inv]


def fill_holes(P, F, around):
    """Triangles for holes that measure less than `around` along their edge. They get points of their own, all in
    the colour of one: returns the triangles, and whose place and whose colour the new points take."""
    T = weld(P)[1][F]
    lone = open_edges(T)
    e, own = (np.r_[x[:, [0, 1]], x[:, [1, 2]], x[:, [2, 0]]][lone] for x in (T, F))
    known, after, left = {tuple(sorted(t)) for t in T.tolist()}, {}, set(range(len(e)))
    for i, a in enumerate(e[:, 0].tolist()):
        after.setdefault(a, []).append(i)
    faces, place, colour, n = [], [], [], len(P)
    for i in range(len(e)):
        path, seen = [i] if i in left else [], {}
        while path:  # along the open edges, until a point comes up again
            seen[e[path[-1], 0]] = len(path) - 1
            if e[path[-1], 1] in seen:
                loop = path[seen[e[path[-1], 1]]:]
                left -= set(loop)
                v = own[loop, 0]
                if (np.linalg.norm(P[own[loop, 1]] - P[v], axis=1).sum() < around
                        and not (len(v) == 3 and tuple(sorted(e[loop, 0].tolist())) in known)):
                    faces += [[n, n + k + 1, n + k] for k in range(1, len(v) - 1)]
                    place += v.tolist()
                    colour += [v[0]] * len(v)
                    n += len(v)
                break
            path += [j for j in after.get(e[path[-1], 1], []) if j in left][:1] or [None]
            if path[-1] is None:
                break
    return np.array(faces, int).reshape(-1, 3), np.array(place, int), np.array(colour, int)


def lengthen(P, uv, F, host, length, *extra):
    """Runs the lowest hem of a top further down along the skin, so that it stays tucked in."""
    first, inv = weld(P)
    e = np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]
    key = np.sort(inv[e], 1)
    _, at, n = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    e = e[n[at] == 1]
    hem = (np.abs(P[e][..., 0]) < .25).all(1) & (P[e][..., 1] < P[np.abs(P[:, 0]) < .25, 1].min() + .12).all(1)
    e = e[hem]
    top, a = np.unique(e, return_inverse=True)
    a = a.reshape(-1, 2)
    skin = Surface(host.gnm.V, host.F)
    rows, steps = [top], np.arange(1, 5) / 4
    Q = P[top].copy()
    faces = []
    for t in steps:
        Q = Q - [0, length / 4, 0]
        S, f, b, _ = skin.query(Q)
        n = np.einsum('ij,ijk->ik', b, host.N[host.F[f]])
        Q = S + n / np.linalg.norm(n, axis=1, keepdims=True) * .0035
        new = len(P) + np.arange(len(top))
        P, uv = np.r_[P, Q], np.r_[uv, uv[top]]
        extra = [np.r_[x, x[top]] for x in extra]
        up = rows[-1]
        faces += [np.c_[up[a[:, 1]], up[a[:, 0]], new[a[:, 0]]], np.c_[up[a[:, 1]], new[a[:, 0]], new[a[:, 1]]]]
        rows.append(new)
    return P, uv, np.r_[F, *faces], *extra


def refine(P, uv, F, limit, *extra):
    """Splits edges longer than `limit`, rounding the surface a little on the way (Phong tessellation)."""
    for _ in range(4):
        e = np.sort(np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], 1)
        key, at = np.unique(e, axis=0, return_inverse=True)
        a, b = key.T
        long = np.linalg.norm(P[a] - P[b], axis=1) > limit
        if not long.any():
            break
        first, inv = weld(P)
        N = vertex_normals(P[first], inv[F])[inv]
        a, b = a[long], b[long]
        a, b = np.where(inv[a] < inv[b], (a, b), (b, a))  # the same on both sides of a seam
        mid = (P[a] + P[b]) / 2
        lift = sum(((P[i] - mid) * N[i]).sum(1)[:, None] * N[i] for i in (a, b)) / 2
        new = np.full(len(key), -1)
        new[long] = len(P) + np.arange(long.sum())
        m = new[at.reshape(3, -1)].T
        P = np.r_[P, mid + .6 * lift * ((N[a] * N[b]).sum(1) > .5)[:, None]]
        uv = np.r_[uv, (uv[a] + uv[b]) / 2]
        extra = [np.r_[x, x[a]] for x in extra]
        out = []
        for t, n in zip(F.tolist(), m.tolist()):
            cut = [k for k in range(3) if n[k] >= 0]
            if not cut:
                out.append(t)
            elif len(cut) == 3:
                out += [[t[0], n[0], n[2]], [n[0], t[1], n[1]], [n[2], n[1], t[2]], n]
            else:  # turn the triangle so that its uncut edge comes last (one cut: the first is cut)
                k = cut[0] if len(cut) == 1 else (3 - sum(cut) + 1) % 3
                (p, q, r), (u, v, _) = t[k:] + t[:k], n[k:] + n[:k]
                out += [[p, u, r], [u, q, r]] if len(cut) == 1 else [[u, q, v], [p, u, v], [p, v, r]]
        F = np.array(out)
    return P, uv, F, *extra


def neighbours(P, reach=.03, k=24):
    """Indices and weights that average a value per vertex over all cloth nearby, whatever layer it is."""
    d, i = cKDTree(P).query(P, k=np.arange(1, min(k, len(P)) + 1), distance_upper_bound=reach)
    near = np.isfinite(d)
    w = np.where(near, np.exp(-(np.where(near, d, 0) / reach * 2) ** 2), 0)
    return np.where(near, i, 0), (w / w.sum(1, keepdims=True))[..., None]


def clear_body(host, P, F, gap, zones=None, deep=.035, above=.05, fade=(.02, .1), spread=6, rounds=6):
    """Lifts cloth that dips closer than `gap` to the skin, or up to `deep` below it. All layers of a garment at one
    spot move together, whatever they touch, so linings and collars keep their order and shape."""
    V, N, P = host.gnm.V, host.N, P.copy()
    zones = [z for z in zones or [(np.ones(len(P), bool), host.ext)] if z[0].any()]
    blur = host.adj.multiply(1 / np.maximum(np.asarray(host.adj.sum(1)).ravel(), 1)[:, None]).tocsr()
    for _ in range(4):
        N = blur @ N
    N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    ties = [neighbours(P[part]) for part, _ in zones]
    skin = np.any([mask for _, mask in zones], 0) & host.ext
    for step in range(rounds):
        need = np.zeros(len(V))
        spots = []
        for part, mask in zones:
            s = np.where(part)[0]
            tri = host.F[mask[host.F].all(1)]
            Q, f, b, _ = Surface(V, tri).query(P[s], k=16)
            n = np.einsum('ij,ijk->ik', b, N[tri[f]])
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
            h = ((P[s] - Q) * n).sum(1)
            close = np.linalg.norm(P[s] - Q, axis=1) < deep + gap  # not cloth between the legs, far beside the skin
            lack = np.where(close & (h > -deep), np.maximum(gap - h, 0), 0)
            for k in range(3):
                np.maximum.at(need, tri[f][:, k], np.where(b[:, k] > .15, lack, 0))
            spots.append((s, tri[f], b, n, h))
        # What counts is the outermost cloth over each bit of skin: linings and seam edges that end
        # inside the body, below cloth that covers it well, are left alone.
        near = np.where(skin & (cKDTree(P).query(V)[0] < above + .02))[0]
        t, j = first_hit(V[near] + N[near] * above, -N[near], above + deep, P, F)
        lack = np.where(j >= 0, gap - (above - t), 0)
        need[near[(j >= 0) & (lack <= 0)]] = 0
        need[near] = np.maximum(need[near], lack)
        if need.max() < 3e-4:
            break
        for _ in range(spread):
            need = np.maximum(need, blur @ need)
        for (s, c, b, n, h), (i, w) in zip(spots, ties):
            push = n * ((need[c] * b).sum(1) * (1 - smoothstep(*fade, h)))[:, None]
            P[s] += (push[i] * w).sum(1)
    return P


def buried(host, P, F, deep=.06):
    """Triangles that run through the skin without being cloth over it: the lids of sleeves, folded-in hems, linings.
    The app would push them off the skin, and the cloth around them with them."""
    spots = np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [0, .5, .5], [.5, 0, .5], [1 / 3, 1 / 3, 1 / 3]])
    at = np.einsum('sk,tkc->tsc', spots, P[F])
    Q, f, b, _ = Surface(host.gnm.V, host.F).query(at.reshape(-1, 3), k=16)
    N = np.einsum('ij,ijk->ik', b, host.N[host.F[f]])
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    h = ((at.reshape(-1, 3) - Q) * N).sum(1).reshape(len(F), -1)
    dips = ((h < -.004) & (h > -deep)).any(1)
    n, away = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), N.reshape(len(F), -1, 3)[:, :3].mean(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    away /= np.linalg.norm(away, axis=1, keepdims=True) + 1e-12
    over = first_hit(at[:, -1] + away * .001, away, np.full(len(F), .08), P, F)[1] >= 0
    return dips & (over | (np.abs((n * away).sum(1)) < .6))


def carry(P, start, end, spacing=.02, k=60, near=.02, zones=None):
    """Moves points that lie around `start` (n x 3) to the matching place around `end`:
    a smooth blend of local turns, shifts and scales. Anchors closer than `near` count about
    the same. zones: [(mask over P, mask over start)]."""
    out = P.copy()
    for part, mask in zones or [(np.ones(len(P), bool), np.ones(len(start), bool))]:
        at = np.where(mask)[0]
        at = at[thin(start[at], spacing)]
        d, i = cKDTree(start[at]).query(P[part], k=k)
        w = (1 / (d ** 2 + near ** 2) - 1 / (d[:, -1:] ** 2 + near ** 2)) ** 2 + 1e-9
        w /= w.sum(1, keepdims=True)
        A, B = start[at][i], end[at][i]
        a, b = (w[..., None] * A).sum(1), (w[..., None] * B).sum(1)
        A, B = A - a[:, None], B - b[:, None]
        U, S, Vt = np.linalg.svd(np.einsum('ni,nij,nik->njk', w, B, A))
        flip = np.ones_like(S)
        flip[:, 2] = np.sign(np.linalg.det(U @ Vt))
        R = (U * flip[:, None]) @ Vt
        s = (S * flip).sum(1) / (w * (A ** 2).sum(2)).sum(1)
        out[part] = b + s[:, None] * np.einsum('nij,nj->ni', R, P[part] - a)
    return out


def keep_height(P, before, after, rounds=2):
    """Moves P so that it is as far from the skin as before. before, after: (points, V, F, N)."""
    def height(P, V, F, N):
        Q, f, b, _ = Surface(V, F).query(P, k=16)
        n = np.einsum('ij,ijk->ik', b, N[F[f]])
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        return ((P - Q) * n).sum(1), n
    aim, _ = height(*before)
    i, w = neighbours(P, .035, 32)
    for _ in range(rounds):
        h, n = height(P, *after)
        push = n * (np.clip(aim - h, -.03, .03) * (1 - smoothstep(.03, .08, aim)))[:, None]
        P = P + (push[i] * w).sum(1)
    return P


def clip(tri, f):
    """Cuts a mesh along f = 0 and keeps f > 0. New vertex k sits between old vertices i[k]
    and j[k], at share s[k] of j. Returns i, j, s, faces and the cut's edges."""
    keys, faces, rims = {}, [], []
    for t in tri[(f[tri] > 0).any(1)]:
        poly, cut = [], []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            i, j = t[a], t[b]
            if f[i] > 0:
                poly.append(keys.setdefault((i, i), len(keys)))
            if (f[i] > 0) != (f[j] > 0):
                poly.append(keys.setdefault((min(i, j), max(i, j)), len(keys)))
                cut.append((poly[-1], f[i] > 0))
        faces += [[poly[0], poly[k], poly[k + 1]] for k in range(1, len(poly) - 1)]
        if cut:
            rims.append([c[0] for c in sorted(cut, key=lambda c: not c[1])])
    i, j = np.array(list(keys), int).T
    s = np.where(i == j, 0, f[i] / np.where(i == j, 1, f[i] - f[j]))
    return i, j, s, np.array(faces), np.array(rims, int).reshape(-1, 2)


def cut_off(P, uv, F, f, *extra):
    """clip() applied to a textured mesh. `extra` arrays take the value of the nearer end."""
    i, j, s, faces, _ = clip(F, f)
    t = s[:, None]
    return P[i] * (1 - t) + P[j] * t, uv[i] * (1 - t) + uv[j] * t, faces, *(
        None if e is None else np.where((s < .5).reshape((-1,) + (1,) * (e.ndim - 1)), e[i], e[j]) for e in extra)


def carve(host, vmap, uv, tri, field, offset, tile=1.0, rim=0.0, relax=0):
    """Cuts a skin-tight garment out of the body where field (per GNM vertex) > 0.

    vmap, uv, tri: the body's uv-split mesh. A strip runs from the edge down to `rim` metres
    above the skin. `offset` and `rim` may differ per GNM vertex. `relax` rounds of smoothing
    bridge hollows. Returns P, uv, F and a sparse matrix (new vertices x GNM vertices) that
    ties them to the body.
    """
    V, N = host.gnm.V, host.N
    lift, offset, rim = np.zeros(len(V)), np.full(len(V), offset), np.full(len(V), rim)
    if relax:
        blur = host.adj.multiply(1 / np.maximum(np.asarray(host.adj.sum(1)).ravel(), 1)[:, None]).tocsr()
        S, inside = V.copy(), (field > 0)[:, None]
        for _ in range(relax):
            S = S + inside * (blur @ S - S) * .6
        lift = np.maximum(((S - V) * N).sum(1), 0)
        for _ in range(4):
            lift = blur @ lift
        rim = np.where(rim > .002, rim + lift, rim)
    i, j, s, faces, rims = clip(tri, field[vmap])
    edge = np.unique(rims)
    low = np.full(len(i), -1)
    low[edge] = len(i) + np.arange(len(edge))
    a, b = rims.T
    faces = np.r_[faces, np.c_[b, a, low[a]], np.c_[b, low[a], low[b]]]
    i, j, s = np.r_[i, i[edge]], np.r_[j, j[edge]], np.r_[s, s[edge]]
    n = len(i)
    M = coo_matrix((np.r_[1 - s, s], (np.r_[np.arange(n), np.arange(n)], np.r_[vmap[i], vmap[j]])),
                   (n, len(V))).tocsr()
    high = (np.arange(n) < n - len(edge))[:, None]
    P = np.where(high, M @ (V + N * (offset + lift)[:, None]), M @ (V + N * rim[:, None]))
    return P, (uv[i] * (1 - s)[:, None] + uv[j] * s[:, None]) * tile, faces, M


# --- textures -----------------------------------------------------------------

def crop_uv(uv, F, image, pad=.012):
    """Cuts an image down to the part a mesh uses. Returns new uvs and image."""
    if uv.min() < -.05 or uv.max() > 1.05:
        return uv, image
    lo, hi = np.clip(uv.min(0) - pad, 0, 1), np.clip(uv.max(0) + pad, 0, 1)
    w, h = image.size
    box = (int(lo[0] * w), int(lo[1] * h), int(np.ceil(hi[0] * w)), int(np.ceil(hi[1] * h)))
    return (uv * [w, h] - box[:2]) / [box[2] - box[0], box[3] - box[1]], image.crop(box)


def paint_parts(uv, F, label, size):
    """Label of the mesh part at every texel (nearest one outside the uv islands)."""
    w, h = size
    im = Image.new('I', size, 0)
    d = ImageDraw.Draw(im)
    xy = uv * [w, h]
    for f in F:
        d.polygon([tuple(xy[k]) for k in f], fill=int(label[f[0]]) + 1)
    a = np.asarray(im)
    near = ndi.distance_transform_edt(a == 0, return_distances=False, return_indices=True)
    return a[tuple(near)] - 1, a > 0


def flood(rgb, used):
    """Extends the colours of the uv islands outwards, so mipmaps never pick up the backdrop."""
    near = ndi.distance_transform_edt(~used, return_distances=False, return_indices=True)
    return rgb[tuple(near)]


def soften(mask, radius=.8):
    return np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius)))


def shrink(image, size):
    k = min(1, size / max(image.size))
    return image.resize((max(4, round(image.width * k)), max(4, round(image.height * k))), Image.LANCZOS)


def webp(image, quality=82, lossless=False):
    b = io.BytesIO()
    image.save(b, 'WEBP', quality=quality, lossless=lossless, method=6, exact=False)
    return b.getvalue(), 'image/webp'


def hexcolor(rgb):
    return '#' + ''.join(f'{int(round(c)):02x}' for c in np.clip(rgb, 0, 255))


def hidden_skin(host, P, F, reach=.05, rim=.025, slack=1.0, inside=.02, also=None, skirt=False):
    """GNM vertices a garment hides. Skin near an opening stays: `rim` metres of it, and
    `slack` times the width of the gap between skin and cloth more, so that nobody can look
    into a wide sleeve or up a skirt hem and find nothing there. Legs in a `skirt` count as
    hidden when nobody standing around can see them."""
    V, N = host.gnm.V, host.N
    near = np.where(host.ext & (cKDTree(P).query(V)[0] < reach + inside + .08))[0]
    t, j = first_hit(V[near] - N[near] * inside, N[near], inside + reach, P, F)
    looks = []
    if skirt:
        for turn in np.arange(8) * np.pi / 4:
            d = np.tile([np.sin(turn), -.2, np.cos(turn)], (len(near), 1))
            looks.append((d, (d * N[near]).sum(1) > .2))
    else:
        side = np.cross(N[near], [.3, .9, .3])
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        for d in (side, -side, np.cross(N[near], side), -np.cross(N[near], side)):  # nor may slanting looks get in
            looks.append((N[near] * .8 + d * .6, np.ones(len(near), bool)))
    for d, seen in looks:
        open_ = first_hit(V[near] - d * inside, d, (inside + reach) * 1.5, P, F)[1] < 0
        j = np.where(open_ & seen, -1, j)
    c, gap = np.zeros(len(V), bool), np.zeros(len(V))
    c[near], gap[near] = j >= 0, np.where(j >= 0, np.maximum(t - inside, 0), 0)
    if also is not None:
        c |= also
    # Bare spots that touch neither head, hands nor feet are folds (armpits, crotch) that the rays missed.
    bare = np.where(host.ext & ~c)[0]
    n, part = connected_components(host.adj[bare][:, bare])
    knees = (np.abs(V[bare, 1] - .47) < .05) & (np.bincount(part)[part] > 300)  # between shorts and long socks
    ends = (V[bare, 1] > 1.42) | (np.abs(V[bare, 0]) > .55) | (V[bare, 1] < .1) | knees
    c[bare[~np.isin(part, part[ends])]] = True
    # Distance along the skin from the nearest bare spot.
    A = host.adj.tocoo()
    L = coo_matrix((np.linalg.norm(V[A.row] - V[A.col], axis=1), (A.row, A.col)), host.adj.shape).tocsr()
    d = dijkstra(L, indices=np.where(host.ext & ~c)[0], min_only=True, limit=.3)
    return c & host.ext & (d > rim + slack * np.minimum(gap, .15))


def dyed(rgb, cloth, mask, regions, dyes):
    """Gives regions new colours, {name: '#hex'}, and keeps the weave. Regions that get the same colour become one."""
    grey, out, kept, new = rgb @ np.float32([.21, .72, .07]), rgb.copy(), [], np.zeros_like(mask)
    most = mask.argmax(-1)
    for k, r in enumerate(regions):
        colour, m = dyes.get(r['name']), mask[..., k]
        same = next((i for i, o in enumerate(kept) if colour and o['color'] == colour), len(kept))
        if same == len(kept):
            kept.append({**r, 'color': colour or r['color']})
        new[..., same] += m
        if not colour:
            continue
        whole = cloth & (most == k) & (m > .5)
        light = ndi.gaussian_filter(np.where(whole, grey, 0), 24) / (ndi.gaussian_filter(np.float32(whole), 24) + 1e-3)
        light = .5 * light + .5 * np.median(grey[whole])
        sure = ndi.gaussian_filter(np.float32(ndi.binary_erosion(whole, iterations=3)), 1.5)
        weave = 1 + (np.clip(grey / np.maximum(light, .02), .6, 1.35) - 1) * sure
        target = np.array([int(colour[i:i + 2], 16) for i in (1, 3, 5)]) / 255
        edge = np.clip(m * 1.0, 0, 1)[..., None]
        out = out * (1 - edge) + np.clip(weave[..., None] * target, 0, 1) * edge
    return out.astype(np.float32), new, kept
