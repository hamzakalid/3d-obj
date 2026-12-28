"""Moves animation clips from other skeletons onto GNM's 64 joints.

World rotations are carried over relative to each rig's own standing pose, after
lining up limb directions, elbow and knee hinges, palms and soles. The legs are then
solved again so that the soles touch the floor exactly where they do in the source.
"""
import json
import struct

import numpy as np
from scipy.spatial.transform import Rotation as R, Slerp

from common import OUT
from pak import read_pak

UP = np.array([0., 1, 0])
MOST_ROLL = np.radians(140)


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def dot(a, b):
    return (a * b).sum(-1)


def frame(along, side):
    x = unit(np.asarray(along, float))
    y = unit(side - x * (side @ x))
    return np.stack([x, y, np.cross(x, y)], 1)


def between(a, b):
    """Smallest rotations taking directions a to b."""
    a, b = np.broadcast_arrays(unit(np.asarray(a, float)), unit(np.asarray(b, float)))
    q = np.concatenate([np.cross(a, b), 1 + dot(a, b)[..., None]], -1)
    return R.from_quat(np.where(np.linalg.norm(q, axis=-1, keepdims=True) < 1e-8, [0, 0, 1., 0], q))


def twist(rot, axis):
    """Signed angle of each rotation about an axis."""
    q = rot.as_quat(canonical=True)
    return 2 * np.arctan2(q[:, :3] @ axis, q[:, 3])


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Body:
    """The average GNM body: joints, hinges, sole points and skinning."""

    def __init__(self):
        meta, a = read_pak(OUT / 'body.pak')
        self.names = meta['bones'][:64]
        self.at = {n: i for i, n in enumerate(self.names)}
        self.parents, self.twists = meta['parents'], meta['twist']
        self.J, self.V = a['joint'].astype(float), a['position'].astype(float)
        self.F = a['vmap'][a['index']].astype(np.int64)
        self.skin_index, self.skin_weight = a['skinIndex'], a['skinWeight'] / 65535.
        self.hip = self.J[0, 1]
        self.hinge, self.heading, self.soles = {}, {}, {}
        lowest = self.V[:, 1] < .012
        for s in ('left', 'right'):
            arm, elbow, hand, foot, toe = (self.p(f'{s}_{n}') for n in ('arm', 'elbow', 'hand', 'foot', 'toe_base'))
            self.hinge[f'{s}_elbow'] = unit(np.cross(elbow - arm, hand - elbow))
            h = unit((toe - foot) * [1, 0, 1])
            self.heading[s] = h
            self.hinge[f'{s}_knee'] = np.cross(UP, h)
            near = lowest & (np.sign(self.V[:, 0]) == np.sign(foot[0]))
            along = (self.V - toe) @ h
            self.soles[s] = (self.V[near & (along < 0)], self.V[near & (along >= 0)])  # moved by foot, by toes
        self.floor = self.floor_points()

    def p(self, name):
        return self.J[self.at[name]]

    def bones(self, local, root):
        """Skinning matrices (frames, 92, 3, 4) for local rotations (frames, 64, 4)."""
        n, count = len(local), len(self.parents)
        rot, pos, rest = [None] * count, [None] * count, [None] * count
        out = np.zeros((n, count, 3, 4))
        helper = {t['bone']: t for t in self.twists}
        for i, p in enumerate(self.parents):
            t = helper.get(i)
            if t:
                axis = np.array(t['axis'])
                own = R.from_rotvec((twist(R.from_quat(local[:, t['driver']]), axis) * t['scale'])[:, None] * axis)
                rest[i] = rest[p]
            else:
                own, rest[i] = R.from_quat(local[:, i]), self.J[i]
            if p < 0:
                rot[i], pos[i] = own, rest[i] + root * self.hip
            else:
                rot[i], pos[i] = rot[p] * own, pos[p] + rot[p].apply(rest[i] - rest[p])
            out[:, i, :, :3] = rot[i].as_matrix()
            out[:, i, :, 3] = pos[i] - rot[i].apply(rest[i])
        return out

    def skin(self, bones, vertices=slice(None)):
        V = np.c_[self.V[vertices], np.ones(len(self.V[vertices]))]
        M = np.einsum('vk,fvkij->fvij', self.skin_weight[vertices], bones[:, self.skin_index[vertices]])
        return np.einsum('fvij,vj->fvi', M, V)

    def joints(self, rot, root):
        """World joint positions by name."""
        M = self.bones(rot, root)
        return {n: np.einsum('fij,j->fi', M[:, i, :, :3], self.J[i]) + M[:, i, :, 3] for i, n in enumerate(self.names)}

    def lowest(self, rot, root):
        """Height of the lowest point of the body, per frame."""
        return self.skin(self.bones(rot, root), self.floor)[..., 1].min(1)

    def floor_points(self):
        """Vertices that can be the lowest one: the outermost of each bone in 26 directions."""
        d = np.stack(np.meshgrid(*[[-1, 0, 1]] * 3), -1).reshape(-1, 3)
        d = unit(d[np.abs(d).sum(1) > 0].astype(float))
        main = np.take_along_axis(self.skin_index, self.skin_weight.argmax(1)[:, None], 1)[:, 0]
        found = set()
        for b in np.unique(main):
            of = np.flatnonzero(main == b)
            found.update(of[(self.V[of] @ d.T).argmax(0)])
        return np.array(sorted(found))


class Glbs:
    """What read_glb.mjs wrote."""

    def __init__(self, path):
        raw = open(path, 'rb').read()
        n = struct.unpack('<I', raw[:4])[0]
        self.files = json.loads(raw[4:4 + n])
        self.data = np.frombuffer(raw, '<f4', offset=4 + n)

    def array(self, ref):
        at, count, width = ref
        return self.data[at:at + count * width].reshape(count, width).astype(float)


def world(nodes, count=1, moving=None):
    """World positions and rotations by node name; moving: {(name, 'rotation'|'translation'): frames}."""
    P, Q, moving = {}, {}, moving or {}

    def solve(i):
        node = nodes[i]
        name = node['name']
        if name in P:
            return name
        q = R.from_quat(moving.get((name, 'rotation'), np.tile(node['r'], (count, 1))))
        t = moving.get((name, 'translation'), np.tile(np.array(node['t'], float), (count, 1)))
        if node['parent'] < 0:
            P[name], Q[name] = t, q
        else:
            up = solve(node['parent'])
            P[name], Q[name] = P[up] + Q[up].apply(t), Q[up] * q
        return name
    for i in range(len(nodes)):
        solve(i)
    return P, Q


def play(glbs, file, clip, fps, start=0, end=None):
    """World positions and rotations of a clip, evenly sampled."""
    last = max(glbs.array(t['times'])[-1, 0] for t in clip['tracks'])
    end = last if end is None else min(end, last)
    count = int(round((end - start) * fps)) + 1
    times = np.linspace(start, end, count)
    moving = {}
    for t in clip['tracks']:
        x, v = glbs.array(t['times'])[:, 0], glbs.array(t['values'])
        at, key = np.clip(times, x[0], x[-1]), (file['nodes'][t['node']]['name'], t['path'])
        if t['path'] == 'rotation':
            moving[key] = np.tile(v, (count, 1)) if len(x) == 1 else Slerp(x, R.from_quat(v))(at).as_quat()
        elif t['path'] == 'translation':
            moving[key] = np.stack([np.interp(at, x, v[:, k]) for k in range(3)], 1)
    return world(file['nodes'], count, moving)


FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')
TORSO = ('hips', 'spine_1', 'spine_2', 'spine_3', 'neck', 'head', 'left_shoulder', 'right_shoulder')


class Rig:
    """A source skeleton: names for GNM joints, its standing pose and hinge axes.

    rest: {node: (position, rotation)}; names: {GNM joint: node}; hinge: node axis (local)
    that elbows and knees turn about; tip: {finger: node or None} for the last finger bones.
    """

    def __init__(self, body, rest, names, hinge, bone_axis):
        self.body, self.names, self.rest = body, names, rest
        P = {g: rest[n][0] for g, n in names.items()}
        Q = {g: rest[n][1] for g, n in names.items()}
        self.P = P
        self.align = {g: R.identity() for g in TORSO}
        self.scale = body.J[[body.at['left_leg'], body.at['right_leg']], 1].mean() / P['left_leg'][1]
        self.soles, self.heading = {}, {}
        for s in ('left', 'right'):
            sign = 1 if s == 'left' else -1
            j = lambda n: f'{s}_{n}'
            g = body.p

            def limb(a, b, bend, forward):
                """Lines up a two-bone limb by its direction and hinge."""
                along = P[b] - P[a]
                axis = Q[bend].apply(hinge)
                axis = axis * np.sign(np.cross(along, forward) @ axis)
                return R.from_matrix(frame(along, axis) @ frame(g(b) - g(a), body.hinge[bend]).T)
            self.align[j('arm')] = limb(j('arm'), j('elbow'), j('elbow'), np.array([0, 0, 1.]))
            self.align[j('elbow')] = limb(j('elbow'), j('hand'), j('elbow'), np.array([0, 0, 1.]))
            self.align[j('leg')] = limb(j('leg'), j('knee'), j('knee'), np.array([0, 0, -1.]))
            self.align[j('knee')] = limb(j('knee'), j('foot'), j('knee'), np.array([0, 0, -1.]))

            def palm(at):
                k = [at(j(f'hand_{f}_1')) for f in FINGERS[1:]]
                return frame(np.mean(k, 0) - at(j('hand')), k[0] - k[-1])
            self.align[j('hand')] = R.from_matrix(palm(P.get) @ palm(g).T)
            for f in FINGERS:
                last = self.align[j('hand')]
                for k in (1, 2, 3):
                    a, b = j(f'hand_{f}_{k}'), j(f'hand_{f}_{k + 1}')
                    if a not in P:
                        break
                    along = P[b] - P[a] if b in P else Q[a].apply(bone_axis)
                    last = between(last.apply(g(b) - g(a)), along) * last
                    self.align[a] = last
            h = unit((P[j('toe_base')] - P[j('foot')]) * [1, 0, 1])
            self.heading[s] = h
            self.align[j('foot')] = self.align[j('toe_base')] = between(body.heading[s], h)
            ankle, toe, side = P[j('foot')] * [1, 0, 1], P[j('toe_base')] * [1, 0, 1], np.cross(UP, h)
            self.soles[s] = (np.stack([ankle - .05 * h, toe - .03 * side, toe + .035 * side]),
                             np.stack([toe, toe + .065 * h]))

    def low(self, side, P, Q):
        """Height of the lowest sole point of one foot, per frame."""
        out = []
        for joint, points in zip(('foot', 'toe_base'), self.soles[side]):
            n = self.names[f'{side}_{joint}']
            q = Q[n] * self.rest[n][1].inv()
            out += [(P[n] + q.apply(p - self.rest[n][0]))[:, 1] for p in points]
        return np.min(out, 0)

    def turned(self, P, Q):
        """GNM world rotations by joint, straight from the source."""
        return {g: Q[n] * self.rest[n][1].inv() * self.align[g] for g, n in self.names.items() if g in self.align}


def solve_limb(body, G, joints, hinge, base, target):
    """Bends a two-bone limb so its end lands on the target; the bend stays on the hinge."""
    upper, lower, end = joints
    a, b = body.p(lower) - body.p(upper), body.p(end) - body.p(lower)
    # Distance from base to end as a function of the bend.
    along, across = b - hinge * (b @ hinge), np.cross(hinge, b)
    c0 = a @ a + b @ b + 2 * (a @ hinge) * (b @ hinge)
    cx, cy = 2 * a @ along, 2 * a @ across
    top, phase = np.hypot(cx, cy), np.arctan2(cy, cx)
    d = np.linalg.norm(target - base, axis=1)
    # Ease into full reach, so a straightening limb slows down instead of snapping.
    far = np.sqrt(c0 + top)
    soft, start = .012 * far, .987 * far
    d = np.where(d > start, start + soft * (1 - np.exp(-(d - start) / soft)), d)
    bend = phase + np.arccos(np.clip((d * d - c0) / top, -1, 1))
    fold = R.from_rotvec(bend[:, None] * hinge)
    reach = a + fold.apply(b)
    turn = between(G[upper].apply(reach), target - base) * G[upper]
    G[upper], G[lower] = turn, turn * fold


def joints_at(body, G, hips):
    """World positions of all joints for world rotations G."""
    P = [hips]
    for i in range(1, 64):
        p = body.parents[i]
        up = p
        while body.names[up] not in G:
            up = body.parents[up]
        P.append(P[p] + G[body.names[up]].apply(body.J[i] - body.J[p]))
    return dict(zip(body.names, P))


def knuckles(at, s):
    return np.mean([at[f'{s}_hand_{f}_1'] for f in FINGERS[1:]], 0)


def join_hands(rig, P, Q, G, hips):
    """Keeps hands that work together as far apart as in the source, whatever the shoulder width."""
    body, names, k = rig.body, rig.names, rig.scale
    source = {g: P[n] * k for g, n in names.items()}
    apart = np.subtract(*[(source[f'{s}_hand'] + knuckles(source, s)) / 2 for s in ('left', 'right')])
    near = smoothstep(.42, .24, np.linalg.norm(apart, axis=1))[:, None]
    if near.max() < .01:
        return
    at = joints_at(body, G, hips)
    palm = {s: (at[f'{s}_hand'] + knuckles(at, s)) / 2 for s in ('left', 'right')}
    middle = (palm['left'] + palm['right']) / 2
    for s, half in (('left', .5), ('right', -.5)):
        move = near * (middle + half * apart - palm[s])
        solve_limb(body, G, [f'{s}_{j}' for j in ('arm', 'elbow', 'hand')], body.hinge[f'{s}_elbow'],
                   at[f'{s}_arm'], at[f'{s}_hand'] + move)


def drop_shoulders(body, G, most=np.radians(12)):
    """Collarbones sink as the arms come down from GNM's half-raised rest pose; else hanging arms look shrugged."""
    chest = G['spine_3']
    for s, sign in (('left', -1), ('right', 1)):
        along = G[f'{s}_arm'].apply(unit(body.p(f'{s}_elbow') - body.p(f'{s}_arm')))
        down = -chest.inv().apply(along)[:, 1]
        turn = sign * most * smoothstep(.6, .98, down)
        G[f'{s}_shoulder'] = R.from_rotvec(chest.apply([0, 0, 1]) * turn[:, None]) * G[f'{s}_shoulder']


def retarget(rig, P, Q, lift=0):
    """World rotations {joint: Rotation} and hip-joint path (metres on the average body)."""
    body, names, k = rig.body, rig.names, rig.scale
    G = rig.turned(P, Q)
    drop_shoulders(body, G)
    n = len(P[names['hips']])
    legs = [names[f'{s}_leg'] for s in ('left', 'right')]
    middle = (P[legs[0]] + P[legs[1]]) / 2 * k + [0, lift, 0]
    J = body.p
    centre = (J('left_leg') + J('right_leg')) / 2
    hips = middle + G['hips'].apply(J('hips') - centre)
    side = G['hips'].apply([1, 0, 0]).mean(0) * [1, 0, 1]
    side = side / max(np.linalg.norm(side), 1e-6)
    for s in ('left', 'right'):
        leg, foot, toe = (f'{s}_{x}' for x in ('leg', 'foot', 'toe_base'))
        hip = hips + G['hips'].apply(J(leg) - J('hips'))
        # GNM's hip joints are a little further apart than the sources'.
        wider = abs(J(leg)[0]) - k * abs(rig.P[leg][0])
        ankle = P[names[foot]] * k + side * wider * (1 if s == 'left' else -1)
        heel, front = body.soles[s]
        drop = G[foot].apply(J(toe) - J(foot))
        depth = np.minimum(*[
            (np.einsum('fij,vj->fvi', G[j].as_matrix(), pts - J(j))[..., 1] + off[:, None]).min(1)
            for j, pts, off in ((foot, heel, np.zeros(n)), (toe, front, drop[:, 1]))])
        ankle[:, 1] = rig.low(s, P, Q) * k + lift - depth
        solve_limb(body, G, (leg, f'{s}_knee', foot), body.hinge[f'{s}_knee'], hip, ankle)
    join_hands(rig, P, Q, G, hips)
    return G, hips


def localise(body, G):
    """Parent-relative rotations (frames, 64, 4), with forearm roll handed to the wrist."""
    n = len(G['hips'])
    for s in ('left', 'right'):
        arm, elbow, hand = G[f'{s}_arm'], G[f'{s}_elbow'], f'{s}_hand'
        axis = unit(body.p(hand) - body.p(f'{s}_elbow'))
        roll = twist(arm.inv() * elbow, axis)
        plain = elbow * R.from_rotvec(-roll[:, None] * axis)
        if hand in G:  # what no wrist can turn stays with the elbow, and the skin never flips over
            whole = np.unwrap(twist(plain.inv() * G[hand], axis))
            whole -= 2 * np.pi * np.round(np.median(whole) / (2 * np.pi))
            plain = plain * R.from_rotvec((whole - np.clip(whole, -MOST_ROLL, MOST_ROLL))[:, None] * axis)
        G[f'{s}_elbow'] = plain
    W, out = [None] * 64, np.zeros((n, 64, 4))
    for i, name in enumerate(body.names):
        p = body.parents[i]
        own = G.get(name)
        if own is None:
            own = W[p]
        W[i] = own
        out[:, i] = (own if p < 0 else W[p].inv() * own).as_quat()
    return continuous(out)


def continuous(q):
    """Picks quaternion signs that never jump between frames; starts with w >= 0."""
    q = q * np.where(q[:1, :, 3:] < 0, -1, 1)
    step = np.sign((q[1:] * q[:-1]).sum(-1, keepdims=True))
    q[1:] *= np.cumprod(np.where(step == 0, 1, step), 0)
    return q


def mix(a, b, w):
    """Shortest-way blend of quaternion arrays; w broadcasts over the last axis."""
    b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b)
    return unit(a * (1 - w) + b * w)
