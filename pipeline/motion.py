"""Moves animation clips from other skeletons onto GNM's 64 joints.

World rotations are carried over relative to each rig's own standing pose, after
lining up limb directions, elbow and knee hinges, palms and soles. The legs are then
solved again so that the soles touch the floor exactly where they do in the source.
"""
import json
import re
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
        main = np.take_along_axis(self.skin_index, self.skin_weight.argmax(1)[:, None], 1)[self.floor, 0]
        self.hands = {s: self.floor[np.isin(main, [i for i, n in enumerate(self.names) if n.startswith(f'{s}_hand')])]
                      for s in ('left', 'right')}
        self.trunk = self.floor[~np.isin(main, [i for i, n in enumerate(self.names) if re.search('_(hand|foot|toe)', n)])]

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

    def hand_heights(self, rot, root):
        """Height of the lowest point of the left and of the right hand: (frames, 2)."""
        bones = self.bones(rot, root)
        return np.stack([self.skin(bones, self.hands[s])[..., 1].min(1) for s in ('left', 'right')], 1)

    def seat_height(self, rot, root):
        """Height of the lowest point that is no hand and no foot: seat, knees or back."""
        return self.skin(self.bones(rot, root), self.trunk)[..., 1].min(1)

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


# --- making a clip pleasanter than its source ------------------------------------
STANCE = ('hips', *(f'{s}_{j}' for s in ('left', 'right') for j in ('leg', 'knee', 'foot', 'toe_base')))


def share(rotation, k):
    return R.from_rotvec(rotation.as_rotvec() * k)


def soft_cap(x, start, most):
    """x up to `start`, then slower and slower, never more than `most`."""
    room = most - start
    return np.where(x > start, start + room * (1 - np.exp(-np.maximum(x - start, 0) / room)), x)


def worlds(body, rot):
    """World rotations of all joints from parent-relative ones."""
    G = {}
    for i, name in enumerate(body.names):
        own, p = R.from_quat(rot[:, i]), body.parents[i]
        G[name] = own if p < 0 else G[body.names[p]] * own
    return G


def stand_like(body, G, other, other_hips, keep='chest'):
    """Puts an upper body on somebody else's legs, facing the way that one does; its own movement is kept.

    keep: what the arms stay in line with, 'chest' or 'level' (they reach as high as before);
    'head': arms and chest are the other one's as well.
    """
    before, after = G['spine_3'], other['spine_3']
    chest = after.mean() * before.mean().inv()
    face = other['head'].mean() * G['head'].mean().inv()
    out = {name: chest * q for name, q in G.items()}
    if keep == 'level':
        ahead = chest.apply([0, 0, 1])
        around = R.from_rotvec([0, np.arctan2(ahead[0], ahead[2]), 0])
        out |= {name: around * q for name, q in G.items() if re.search('_(arm|elbow|hand)', name)}
    elif keep == 'head':
        out |= {name: q for name, q in other.items() if name not in ('neck', 'head')}
    out['head'], out['neck'] = face * G['head'], share(face * chest.inv(), .5) * chest * G['neck']
    out |= {name: other[name] for name in STANCE}
    moved = out['spine_3'] * after.inv()
    out['spine_1'], out['spine_2'] = share(moved, 1 / 3) * other['spine_1'], share(moved, 2 / 3) * other['spine_2']
    return out, other_hips


def from_the_hips(body, rot, root, pelvis, back):
    """Somebody who folds at the waist folds at the hips instead: the pelvis takes a share of the bend, the spine the rest
    evenly, and at a right angle the legs lean back by `back` degrees to keep the balance. The chest stays as it was."""
    G = worlds(body, rot)
    before = joints_at(body, G, root * body.hip + body.J[0])
    start, bend = G['hips'], (G['spine_3'] * G['hips'].inv()).as_rotvec()
    for i, name in enumerate(('hips', 'spine_1', 'spine_2')):
        G[name] = R.from_rotvec(bend * (pelvis + (1 - pelvis) * i / 3)) * start
    lean = R.from_rotvec(np.outer(np.linalg.norm(bend, axis=1) / (np.pi / 2) * np.radians(back), [-1, 0, 0]))
    for s in ('left', 'right'):
        for part in ('leg', 'knee'):
            G[f'{s}_{part}'] = lean * G[f'{s}_{part}']
    after = joints_at(body, G, root * body.hip + body.J[0])
    feet = [f'{s}_foot' for s in ('left', 'right')]
    return localise(body, G), root + sum(before[f] - after[f] for f in feet) / 2 / body.hip


def look_up(body, rot, degrees):
    """Tips the head so that on average it looks `degrees` down (level: 0), half of that in the neck."""
    G = worlds(body, rot)
    ahead = G['head'].apply([0, 0, 1])
    more = np.radians(degrees) - np.arctan2(-ahead[:, 1], np.hypot(ahead[:, 0], ahead[:, 2])).mean()
    neck, head = body.at['neck'], body.at['head']
    # The share is turned about each joint's own side to side axis.
    for i in (neck, head):
        rot[:, i] = (R.from_quat(rot[:, i]) * R.from_rotvec([more / 2, 0, 0])).as_quat()
    return rot


def ease_wrists(body, rot, bend=np.radians(78), aside=np.radians(38)):
    """Wrists bend less to the side than up and down, and slower the further they are."""
    for s in ('left', 'right'):
        i, hand = body.at[f'{s}_hand'], body.p(f'{s}_hand')
        along = unit(hand - body.p(f'{s}_elbow'))
        across = body.p(f'{s}_hand_index_1') - body.p(f'{s}_hand_pinky_1')
        across = unit(across - along * (across @ along))
        q = R.from_quat(rot[:, i])
        swing = between(along, q.apply(along))
        v = swing.as_rotvec()
        k = np.hypot(v @ across / bend, v @ np.cross(along, across) / aside)
        v = v * (soft_cap(k, .6, 1) / np.maximum(k, 1e-6))[:, None]
        rot[:, i] = (R.from_rotvec(v) * swing.inv() * q).as_quat()
    return rot


def ease_elbows(body, rot, start=np.radians(128), most=np.radians(148)):
    """Forearms do not fold flat against the upper arms."""
    for s in ('left', 'right'):
        i = body.at[f'{s}_elbow']
        upper, lower = unit(body.p(f'{s}_elbow') - body.p(f'{s}_arm')), unit(body.p(f'{s}_hand') - body.p(f'{s}_elbow'))
        q = R.from_quat(rot[:, i])
        now = q.apply(lower)
        bend = np.arccos(np.clip(now @ upper, -1, 1))
        axis = unit(np.cross(upper, now) + 1e-9)
        rot[:, i] = (R.from_rotvec(axis * (soft_cap(bend, start, most) - bend)[:, None]) * q).as_quat()
    return rot


def sole_points(body, G, hips):
    """World places of the points under each foot: {side: (frames, points, 3)}."""
    at = joints_at(body, G, hips)
    return {s: np.concatenate([np.einsum('fij,vj->fvi', G[j].as_matrix(), pts - body.p(j)) + at[j][:, None]
                               for j, pts in zip((f'{s}_foot', f'{s}_toe_base'), body.soles[s])], 1) for s in ('left', 'right')}


def footsteps(P, loop, near=.012):
    """How a foot slides from each frame to the next while it touches the ground: (steps in metres, touching)."""
    after = np.roll(P, -1, 0) if loop else np.concatenate([P[1:], P[-1:]])
    step = (after - P)[..., [0, 2]]
    touching = (P[..., 1] < near) & (after[..., 1] < near)
    far = np.where(touching, np.linalg.norm(step, axis=2), np.inf)
    # A foot that rolls turns about the point that stays.
    return step[np.arange(len(P)), far.argmin(1)], touching.any(1)


def even_pace(body, rot, root, fps):
    """For a gait on the spot: moves the hips so that the foot on the ground goes back at one speed. Returns that speed."""
    G, hips = worlds(body, rot), root * body.hip + body.J[0]
    speed, weight = np.zeros((len(rot), 2)), np.zeros(len(rot))
    for P in sole_points(body, G, hips).values():
        step, touching = footsteps(P, True)
        w = touching * smoothstep(.03, .004, P[..., 1].min(1))
        speed, weight = speed + step * w[:, None], weight + w
    known = weight > .05
    speed = np.where(known[:, None], speed / np.maximum(weight, .05)[:, None], 0)
    mean = np.median(speed[known], 0) * [0, 1]
    change = np.where(known[:, None], mean - speed, 0)
    change = np.where(np.linalg.norm(change, axis=1, keepdims=True) * fps > .6, 0, change)  # a foot landing or leaving
    for _ in range(2):
        change = np.roll(change, 1, 0) / 4 + change / 2 + np.roll(change, -1, 0) / 4
    drift = change.mean(0)
    path = np.cumsum(np.r_[np.zeros((1, 2)), change - drift], 0)[:-1]
    root = root.copy()
    root[:, [0, 2]] += (path - path.mean(0)) / body.hip
    return root, (drift - mean) * [0, 1] * fps / body.hip


def plant(body, rot, root, loop, fps, travel=(0, 0), most=.45, clear=.025):
    """Feet that rest on the ground stay where they are, and feet that go somewhere else leave the ground."""
    G, hips = worlds(body, rot), root * body.hip + body.J[0]
    soles, at, n = sole_points(body, G, hips), joints_at(body, G, hips), len(rot)
    for s, P in soles.items():
        step, touching = footsteps(P, loop)
        step = step + np.asarray(travel) * body.hip / fps
        still = touching & (np.linalg.norm(step, axis=1) * fps < most)
        if not loop:
            still[-1] = False
        order = np.arange(n)
        if still.all():
            slip = np.cumsum(np.r_[np.zeros((1, 2)), step], 0)[:-1]
            fix, lift = slip.mean(0) - slip, np.zeros(n)
        else:
            if loop:  # begin where a rest does
                first = np.flatnonzero(still & ~np.roll(still, 1))
                order = np.roll(order, -first[0]) if len(first) else order
            st, sp = still[order], step[order]
            edges = np.flatnonzero(np.diff(np.r_[0, st.astype(int), 0]))
            rests = [(a, b) for a, b in edges.reshape(-1, 2) if b - a > 2]
            if not rests:
                continue
            fix, lift = np.zeros((n, 2)), np.zeros(n)
            for a, b in rests:  # frames a .. b, both ends on the ground
                slip = np.cumsum(np.r_[np.zeros((1, 2)), sp[a:b]], 0)
                fix[np.arange(a, b + 1) % n] = slip.mean(0) - slip
            ends = rests[1:] + ([(rests[0][0] + n, 0)] if loop else [])
            low, foot = P[..., 1].min(1)[order], at[f'{s}_foot'][order][:, [0, 2]]
            for (_, b), (a, _) in zip(rests, ends):
                k = np.arange(b + 1, a)
                if not len(k):
                    continue
                u = (k - b) / (a - b)
                ease = smoothstep(0, 1, u)[:, None]
                fix[k % n] = fix[b % n] * (1 - ease) + fix[a % n] * ease
                gone = np.linalg.norm(foot[a % n] - foot[b % n] + np.asarray(travel) * body.hip * (a - b) / fps)
                lift[k % n] = np.maximum(0, min(clear, gone * .4) * np.minimum(1, 1.6 * np.sin(np.pi * u)) - low[k % n])
            for a, b in ([] if loop else [(0, rests[0][0]), (rests[-1][1] + 1, n)]):  # before the first and after the last
                fix[a:b] = fix[min(b, n - 1) if a == 0 else a - 1]
        back = np.argsort(order)
        move = np.c_[fix[back][:, 0], lift[back], fix[back][:, 1]]
        solve_limb(body, G, (f'{s}_leg', f'{s}_knee', f'{s}_foot'), body.hinge[f'{s}_knee'], at[f'{s}_leg'], at[f'{s}_foot'] + move)
    return localise(body, G)


def bear(body, rot, root, heights):
    """Puts hands that carry weight as high as they are in the source (heights: frames x 2): the arms reach, and the
    back bends for what they lack."""
    G, hips = worlds(body, rot), root * body.hip + body.J[0]
    at, sides = joints_at(body, G, hips), ('left', 'right')
    much = smoothstep(.08, .03, heights)
    up = much * (heights - body.hand_heights(rot, root))
    goal = {s: at[f'{s}_hand'] + up[:, i, None] * UP for i, s in enumerate(sides)}
    long = {s: .985 * sum(np.linalg.norm(body.p(f'{s}_{a}') - body.p(f'{s}_{b}')) for a, b in (('arm', 'elbow'), ('elbow', 'hand')))
            for s in sides}
    facing = {name: G[name] for name in G if '_hand' in name}
    for _ in range(8):  # shoulders that sink also move forward or back
        turn = np.zeros(len(rot))
        for i, s in enumerate(sides):
            away = at[f'{s}_arm'] - goal[s]
            lack = away[:, 1] - np.sqrt(np.maximum(long[s] ** 2 - away[:, 0] ** 2 - away[:, 2] ** 2, 0))
            turn = np.maximum(turn, much[:, i] * lack / np.linalg.norm((at[f'{s}_arm'] - at['spine_1'])[:, [0, 2]], axis=1))
        axis = unit(np.cross((at['left_arm'] + at['right_arm']) / 2 - at['spine_1'], -UP))
        for name in G:
            k = 1 if re.search('_(shoulder|arm|elbow)$', name) else int(name[-1]) / 3 if name.startswith('spine') else 0
            if k:
                G[name] = R.from_rotvec(axis * (k * turn)[:, None]) * G[name]
        at = joints_at(body, G, hips)
    for s in sides:
        solve_limb(body, G, [f'{s}_{j}' for j in ('arm', 'elbow', 'hand')], body.hinge[f'{s}_elbow'], at[f'{s}_arm'], goal[s])
    return localise(body, G | facing)


def lie_back(body, rot, root):
    """Somebody on their back rests on the ground with shoulders, head and arms too, not with the seat alone; a hand
    above the body lies on it. Each joint gets one turn for the whole clip, so breathing goes on as it was."""
    owner = np.take_along_axis(body.skin_index, body.skin_weight.argmax(1)[:, None], 1)[:, 0]
    owner = np.array([body.names[i if i < 64 else body.parents[i]] for i in owner])
    G, hips, ground = worlds(body, rot), root * body.hip + body.J[0], body.lowest(rot, root)

    def lower(joint, part, end=None):
        """Turns a joint until the part touches the ground; what hangs on `end` keeps its direction. With an end that
        lies on the body the turn goes around the line to it."""
        points, moved = body.floor[[bool(re.fullmatch(part, n)) for n in owner[body.floor]]], {body.at[joint]}
        for i in range(1, 64):
            if body.parents[i] in moved and body.names[i] != end:
                moved.add(i)
        for _ in range(8):
            at = joints_at(body, G, hips)
            P = body.skin(body.bones(localise(body, G), root), points)
            away = (P.mean(1) - at[joint]).mean(0)
            axis = unit((at[end] - at[joint]).mean(0) if '_hand' in str(end) else np.cross(away * [1, 0, 1], -UP))
            pace = np.cross(axis, away)[1]
            turn = R.from_rotvec(axis * np.clip((ground - P[..., 1].min(1)).mean() / pace, -.3, .3))
            for i in moved:
                G[body.names[i]] = turn * G[body.names[i]]

    lower('spine_1', 'spine_3|(left|right)_shoulder')
    lower('neck', 'head', 'head')
    for s in ('left', 'right'):
        at = joints_at(body, G, hips)
        aside = unit(np.cross((at['neck'] - at['hips']).mean(0), UP))
        if abs((at[f'{s}_hand'] - at['hips']).mean(0) @ aside) < .3:
            hand, trunk = (body.skin(body.bones(localise(body, G)[:1], root[:1]), np.char.startswith(owner, part))[0]
                           for part in (f'{s}_hand', 'spine'))
            under = np.linalg.norm(hand[:, None, ::2] - trunk[None, :, ::2], axis=-1) < .02
            gap = (hand[:, 1] - np.where(under, trunk[:, 1], -np.inf).max(1)).min() + .05  # flat chests lie that much lower; the app lifts hands off others
            facing = {name: G[name] for name in G if name.startswith(f'{s}_hand')}
            solve_limb(body, G, [f'{s}_{part}' for part in ('arm', 'elbow', 'hand')], body.hinge[f'{s}_elbow'], at[f'{s}_arm'], at[f'{s}_hand'] - gap * UP)
            G.update(facing)
            lower(f'{s}_arm', f'{s}_(arm|elbow)', f'{s}_hand')
        else:
            lower(f'{s}_arm', f'{s}_elbow')
            lower(f'{s}_elbow', f'{s}_hand.*')
    return localise(body, G)


def raise_hands(body, rot, root, by):
    """Both hands `by` hip heights higher, facing the way they do."""
    G, hips = worlds(body, rot), root * body.hip + body.J[0]
    at, facing = joints_at(body, G, hips), {name: G[name] for name in G if '_hand' in name}
    for s in ('left', 'right'):
        solve_limb(body, G, [f'{s}_{j}' for j in ('arm', 'elbow', 'hand')], body.hinge[f'{s}_elbow'], at[f'{s}_arm'], at[f'{s}_hand'] + by * body.hip * UP)
    return localise(body, G | facing)


def settle(body, rot, root, firm=False):
    """Feet that hang just above the ground all the time come down to it, those in it come up, and those behind a knee
    that rests on it lie on it too. firm: all feet near the ground rest on it."""
    G, hips = worlds(body, rot), root * body.hip + body.J[0]
    at = joints_at(body, G, hips)
    for s, P in sole_points(body, G, hips).items():
        low, knee, foot = P[..., 1].min(1), at[f'{s}_knee'], at[f'{s}_foot']
        kneeling = smoothstep(.12, .08, knee[:, 1]) * smoothstep(.1, .25, knee[:, 2] - foot[:, 2])
        if kneeling.any():
            back = (foot - knee) * [1, 0, 1]
            side, long = unit(np.cross(back, UP)), np.linalg.norm(back, axis=1) + .08
            for _ in range(4):
                down = R.from_rotvec(-side * (kneeling * np.arctan2(np.clip(low, -.2, .2), long))[:, None])
                for j in ('knee', 'foot', 'toe_base'):
                    G[f'{s}_{j}'] = down * G[f'{s}_{j}']
                low = sole_points(body, G, hips)[s][..., 1].min(1)
        else:
            hang = low.min()
            drop = np.minimum(low + .003, 0)
            if firm:
                drop = low * smoothstep(.045, .025, low)
            elif .003 < hang < .045:
                drop = hang * smoothstep(.15, .05, low - hang)
            solve_limb(body, G, (f'{s}_leg', f'{s}_knee', f'{s}_foot'), body.hinge[f'{s}_knee'], at[f'{s}_leg'], foot - drop[:, None] * UP)
    return localise(body, G)
