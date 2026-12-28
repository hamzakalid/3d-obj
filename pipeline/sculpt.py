"""The sliders that shape a face: one displacement per trait, at 1; at -1 it is taken off instead.

Where GNM's own heads vary that way, a trait is the likeliest head that has it (Strong.fit), so that
the rest of the face goes along. Where they do not, it is a slow bend of the space around the feature.
All numbers are millimetres on the average face: eyes (31, 1604, 118), nose tip (0, 1569, 160),
mouth (0, 1533, 140), chin (0, 1492, 137), angle of the jaw (60, 1522, 72), ears (73, 1572, 45).
"""
import numpy as np
from scipy.sparse import coo_matrix, diags

from common import smoothstep, vertex_normals
from looks import Strong, teeth_of

TIP, MOUTH = np.array([0, 1569, 152.]), np.array([0, 1533, 138.])


class Sculpt(Strong):
    def __init__(self, gnm, basis, spread, moves):
        super().__init__(gnm, basis, spread)
        self.moves, self.N = moves, vertex_normals(gnm.V, gnm.F)
        self.flesh = gnm.group('skin')  # the insides of nostrils, lids and lips too, which must go along
        self.balls = [(gnm.group(n), gnm.joint(n) * 1000) for n in ('left_eye', 'right_eye')]

    # --- ways to bend a face ----------------------------------------------------------
    def swell(self, weight, much):
        """Fuller by `much` where `weight` is 1, along the skin's own direction."""
        return self.N * (weight * much * self.f.skin)[:, None]

    def smooth(self, D, rounds=6):
        """D with every point drawn towards the mean of its neighbours, for shapes with an edge."""
        if not hasattr(self, 'mean'):
            F, n = self.f.gnm.F, len(D)
            e = np.r_[F[:, :2], F[:, 1:], F[:, ::2]]
            links = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
            links.data[:] = 1
            self.mean = diags(1 / np.maximum(np.asarray(links.sum(1)).ravel(), 1)) @ links
        for _ in range(rounds):
            D = .4 * D + .6 * (self.mean @ D)
        return D

    def grown(self, centre, radius, much, both=False, flat=.55, end=1.9):
        """The space around a point scaled by 1 + much, per axis; whole within `flat` radii, none beyond `end`."""
        centre, out = np.array(centre, float), 0
        for c in (centre, centre * [-1, 1, 1])[:1 + both]:
            d = self.f.V - c
            out = out + d * much * (1 - smoothstep(flat, end, np.linalg.norm(d / radius, axis=1)))[:, None]
        return out

    def around_eyes(self, flat=.62, end=1.6, radius=(24, 17, 60)):
        """How much each point goes with the lids of the eye on its side."""
        f = self.f
        return 1 - smoothstep(flat, end, np.sqrt((((np.stack([f.AX, f.Y, f.Z], 1) - [31, 1604, 118]) / radius) ** 2).sum(1)))

    def lids_with(self, D, clear=(16, 30)):
        """Bends that must leave lids on their eyeballs: around each eye everything moves as its middle does."""
        for _, c in self.balls:
            near = 1 - smoothstep(*clear, np.linalg.norm(self.f.V - c - [0, 0, 5], axis=1))
            D = D + near[:, None] * (D[near > .98].mean(0) - D)
        return D

    def eyeballs(self, D):
        """Eyeballs stay round: each is only moved and scaled. Returns the shape, and how far each eye's joint goes."""
        D, joints = D.copy(), []
        for own, c in self.balls:
            r = self.f.V[own] - c
            d, m = D[own], r.mean(0)
            size = ((r - m) * (d - d.mean(0))).sum() / ((r - m) ** 2).sum()
            joints.append(d.mean(0) - size * m)
            D[own] = joints[-1] + size * r
        return D, np.array(joints)

    def turned(self, w, centre, degrees, both=False):
        """The part where w is 1 turned in the plane of the face; `both`: mirrored on the other side."""
        f, a = self.f, np.radians(degrees)
        s = f.side if both else 1
        x, y = f.X * s - centre[0], f.Y - centre[1]
        return f.move(w, s * (x * (np.cos(a) - 1) - y * np.sin(a)), x * np.sin(a) + y * (np.cos(a) - 1))

    def nod(self, w, centre, degrees):
        """The part where w is 1 turned about an axis through both ears; up for positive degrees."""
        f, a = self.f, np.radians(degrees)
        y, z = f.Y - centre[1], f.Z - centre[2]
        return f.move(w, 0, y * (np.cos(a) - 1) + z * np.sin(a), z * (np.cos(a) - 1) - y * np.sin(a))

    def moved(self, c):
        """GNM's expression directions with the coefficients c."""
        return np.tensordot(c, self.moves.B, 1)

    def teeth(self, step):
        """Each tooth of both jaws by step(which, how many, its vertices); 0 is the last one on their right."""
        D = np.zeros_like(self.f.V)
        for jaw in ('upper', 'lower'):
            row = teeth_of(self.f.gnm, jaw)
            for i, t in enumerate(row):
                D[t] = step(jaw, i, len(row), self.f.V[t])
        return D

    # --- the traits, by the part of the face they belong to ---------------------------
    def head(self):
        f, fit = self.f, self.fit
        X, Y, Z, AX, S = f.X, f.Y, f.Z, f.AX, f.side
        low = np.minimum(0, Y - 1604)
        return {
            'head_size': .06 * (f.V - f.gnm.joint('head') * 1000),
            'head_wide': self.lids_with(f.move(1, .075 * X)),
            'head_tall': f.move(smoothstep(1612, 1705, Y), 0, 13),
            'head_deep': f.move(smoothstep(40, -60, Z) * smoothstep(1500, 1580, Y), 0, 0, -13),
            'face_long': f.move(smoothstep(30, 80, Z), 0, .1 * low),
            'face_full': self.swell(np.maximum.reduce([
                f.ball((50, 1540, 98), (22, 27, 32), True), .8 * f.ball((62, 1530, 70), (18, 26, 28), True),
                .8 * f.ball((26, 1488, 104), (30, 13, 34), True), .55 * f.ball((44, 1568, 112), (18, 14, 22), True)]), 6.5),
            'forehead_tall': f.move(smoothstep(1612, 1662, Y) * smoothstep(1712, 1672, Y) * smoothstep(20, 80, Z), 0, 7, 1),
            'forehead_out': fit(f.move(f.ball((0, 1650, 115), (50, 24, 60)), 0, 0, 13)),
            'forehead_wide': self.lids_with(f.move(f.ball((60, 1636, 82), (24, 28, 36), True), 5.5 * S)),
            'temples_full': self.lids_with(f.move(f.ball((68, 1606, 82), (13, 22, 24), True), 4 * S)),
        }

    def brows(self):
        f, lift = self.f, self.moves.brows
        out = {
            'brow_high': self.moved(lift(4, 4.4, 3.6)),
            'brow_tilt': self.moved(lift(-3.8, 1, 4.6)),
            'brow_arch': self.moved(lift(-1.2, 4.6, -.8)),
            'brow_near': self.moved(lift(0, 0, 0, draw=9)),
        }
        out['brow_heavy'] = f.move(f.ball((0, 1621, 136), (56, 11, 34)) * smoothstep(66, 44, f.AX), 0, -2, 6)
        return out

    def eyes(self):
        f, fit, w = self.f, self.fit, self.around_eyes()
        S = f.side
        front = self.flesh * smoothstep(98, 112, f.Z)
        corner = f.ball((45, 1601, 119), (9, 8, 14), True) * front, f.ball((17, 1600, 125), (6, 7, 12), True) * front
        lids = self.moves.brows
        return {
            'eye_size': self.grown((31, 1604, 118), (21, 15, 40), (.2, .22, .12), True),
            'eye_open': self.moved(lids(0, 0, 0, lids=1.5, below=-.7)),
            'eye_wide': f.move(corner[0], 4.6 * S, 0, -2.9) + f.move(corner[1], -2.1 * S, 0, .4),
            'eye_apart': fit(f.move(w, 4.5 * S)),
            'eye_tilt': self.turned(self.around_eyes(.75, 1.7, (23, 18, 60)), (31, 1604), 10, True),
            'eye_high': f.move(w, 0, 5),
            'eye_deep': f.move(w, 0, 0, -4.5),
            'eye_hooded': f.move(f.ball((35, 1613, 126), (17, 5.5, 14), True) * self.flesh, 0, -4.4, 2),
            'eye_bags': self.swell(f.ball((31, 1588.5, 129), (13, 4.8, 14), True), 4.6),
            'eye_uneven': f.move(w, 0, np.where(S > 0, -2.6, 2.2)),
            'iris_size': self.rings(.2, (1., 1.75)),
            'pupil_size': self.rings(.42, (.42, .95)),
        }

    def rings(self, much, fade):
        """The rings of each eyeball further from its front pole, less and less from fade[0] to fade[1] (1: the edge
        of the iris), so that what is painted on it grows."""
        f, D = self.f, np.zeros_like(self.f.V)
        for own, _ in self.balls:
            ring = own & f.gnm.group('irises')
            middle = f.V[ring].mean(0)
            axis = middle - f.V[own].mean(0)
            axis /= np.linalg.norm(axis)
            r = f.V - middle
            across = r - (r @ axis)[:, None] * axis
            reach = np.linalg.norm(across, axis=1)
            w = own * (r @ axis > -9) * (1 - smoothstep(*fade, reach / np.percentile(reach[ring], 98)))
            D += across * (much * w)[:, None]
        return D

    def nose(self):
        f, fit = self.f, self.fit
        X, Y, Z, AX, S = f.X, f.Y, f.Z, f.AX, f.side
        nose = f.near('nose_region', 7) * smoothstep(1609, 1597, Y)
        ridge = np.exp(-(X / 12) ** 2) * self.flesh
        bend = np.sin(np.clip((1606 - Y) / 46, 0, 1.15) * np.pi * 1.2)
        wing = f.ball((14, 1560, 141), (8, 9, 12), True) * self.flesh
        return {
            'nose_long': fit(f.move(nose, 0, -9 * smoothstep(1600, 1560, Y))),
            'nose_wide': fit(f.move(nose, .34 * X * smoothstep(1598, 1566, Y))),
            'nose_out': fit(f.move(nose, 0, 0, 10 * smoothstep(1602, 1568, Y))),
            'bridge_high': f.move(ridge * f.ball((0, 1597, 142), (40, 14, 40)), 0, 0, 6.5),
            'bridge_wide': f.move(f.near('nose_region', 5) * f.ball((0, 1589, 140), (22, 15, 30)), .32 * X),
            'nose_hump': f.move(f.ball((0, 1588, 146), (12, 10, 30)), 0, 0, 6),
            'nose_tip_up': self.nod(f.ball((0, 1564, 154), (19, 14, 22)) * self.flesh, (0, 1572, 126), 13),
            'nose_tip_size': self.grown(TIP, (13, 10, 15), (.22, .2, .16), end=1.7),
            'nostrils': f.move(wing, 3 * S, 1.6, .6),
            'nose_bent': f.move(np.exp(-(X / 21) ** 2) * smoothstep(112, 138, Z) * smoothstep(1548, 1560, Y), 6 * bend),
        }

    def cheeks(self):
        f, S = self.f, self.f.side
        apple = f.ball((42, 1570, 118), (16, 12, 24), True)
        return {
            'cheek_bones': self.lids_with(f.move(f.ball((55, 1577, 97), (17, 13, 32), True), 5.2 * S, 0, 3.6)),
            'cheek_high': self.lids_with(f.move(f.ball((52, 1572, 104), (18, 17, 30), True), 0, 8.5, 0)),
            'cheek_apples': self.lids_with(f.move(apple, 1.6 * S, .8, 6.5)),
            'cheek_full': f.move(f.ball((47, 1545, 105), (15, 18, 28), True) * f.skin, 6.8 * S, 0, 4.6),
        }

    def mouth(self):
        f, fit = self.f, self.fit
        X, Y, Z, AX, S = f.X, f.Y, f.Z, f.AX, f.side
        lips = f.ball(MOUTH, (30, 14, 26)) * self.flesh
        around = 1 - smoothstep(.6, 1.7, np.linalg.norm((f.V - MOUTH) / [32, 15, 60], axis=1))
        up, low = (f.near(n, 3.2) * f.skin * smoothstep(112, 124, Z) for n in ('upper_lip', 'lower_lip'))
        # a fuller lip rolls outwards: its edge away from the other lip goes furthest
        part = Y - np.interp(AX, [0, 12, 25], [1533.5, 1533.2, 1532.2])
        above, below = up * smoothstep(-.4, 6, part), low * smoothstep(.4, -7, part)
        belly = np.exp(-(AX / 19) ** 4)
        bow = np.exp(-((AX - 6.5) / 4.2) ** 2) - .9 * np.exp(-(X / 3) ** 2)
        return {
            'mouth_wide': fit(f.move(f.ball((24, 1530, 130), (13, 10, 25), True), 9 * S)),
            'mouth_high': f.move(around, 0, 4),
            'mouth_out': f.move(lips, 0, 0, 6.5),
            'lip_upper': f.move(above * belly, 0, 3.9, 2.5),
            'lip_lower': f.move(below * belly, 0, -4, 2.7),
            'lip_bow': f.move(np.exp(-((Y - 1541.5) / 4.2) ** 2) * f.skin * smoothstep(125, 138, Z) * bow, 0, 2.1, .5),
            'lip_corners': self.moved(self.moves.smile(4, .6)),
            'mouth_tilted': self.turned(f.ball((0, 1530, 138), (40, 24, 60)), (0, 1530), 7),
        }

    def jaw(self):
        f, fit = self.f, self.fit
        X, Y, Z, AX, S = f.X, f.Y, f.Z, f.AX, f.side
        chin = f.ball((0, 1494, 128), (24, 17, 30))
        below = smoothstep(1532, 1496, Y) * smoothstep(20, 70, Z) * smoothstep(1440, 1480, Y)
        return {
            'jaw_wide': fit(f.move(f.ball((62, 1520, 62), (22, 24, 45), True), 14 * S)),
            'jaw_square': f.move(f.ball((58, 1512, 72), (20, 15, 28), True) * f.skin, 4.6 * S, -7, -2),
            'jaw_line': self.swell(f.ball((36, 1486, 100), (28, 9, 30), True) * smoothstep(1503, 1492, Y), -7.5),
            'chin_long': fit(f.move(f.ball((0, 1486, 125), (26, 17, 40)), 0, -14, 2)),
            'chin_wide': f.move(f.ball((0, 1493, 126), (32, 15, 34)), .38 * X, 0, .016 * AX ** 1.6),
            'chin_out': fit(f.move(chin, 0, 0, 13)),
            'chin_cleft': f.move(np.exp(-(X / 2.6) ** 2) * f.ball((0, 1495, 137), (30, 9, 14)) * f.skin, 0, 0, -4),
            'double_chin': self.swell(f.ball((0, 1476, 104), (40, 15, 27)), 13),
            'jaw_side': f.move(below, 6.5),
        }

    def ear(self):
        f, own = self.f, self.f.gnm.group('ears')
        z = f.Z - 32
        lobe, tip = own * smoothstep(1558, 1545, f.Y), own * smoothstep(1584, 1602, f.Y) * np.exp(-(z / 12) ** 2)
        near = f.ball((74, 1572, 36), (14, 36, 26), True)
        return {
            'ear_size': self.smooth(self.ears(0, .32)),
            'ear_out': self.smooth(self.ears(30, 0), 3),
            'ear_high': f.move(near, 0, 5.5),
            'ear_pointed': self.smooth(f.move(tip, 4 * f.side, 17, -6), 3),
            'ear_lobes': self.smooth(f.move(lobe, 1.5 * f.side, -8, 1)),
        }

    def mouth_inside(self):
        """Teeth, which show when somebody smiles."""
        rng = np.random.default_rng(3)
        lean = {jaw: rng.uniform(-1, 1, (20, 3)) for jaw in ('upper', 'lower')}

        def gap(jaw, i, n, V):
            side = np.sign(V[:, 0].mean())
            front = max(0, 1 - np.abs(V[:, 0].mean()) / 16) if jaw == 'upper' else 0
            return np.tile([side * 1.1 * front ** .5, 0, 0], (len(V), 1))

        def long(jaw, i, n, V):
            m = V.mean(0)
            grow, edge = max(0, 1 - abs(m[0]) / 21), 1 if jaw == 'upper' else -.5
            return np.stack([.05 * grow * (V[:, 0] - m[0]), -edge * 2.2 * grow * smoothstep(-.2, 1, (m[1] - V[:, 1]) * np.sign(edge) / 4), .6 * grow * np.ones(len(V))], 1)

        def crooked(jaw, i, n, V):
            a, b, c = lean[jaw][i]
            m, front = V.mean(0), max(.25, 1 - abs(V[:, 0].mean()) / 30)
            r, t = V - m, np.radians(9) * a * front
            return np.stack([r[:, 1] * -np.sin(t) + .3 * b * front, r[:, 0] * np.sin(t) + .7 * b * front, (1.1 * c + r[:, 0] * .16 * b) * front], 1)

        return {'teeth_long': self.teeth(long), 'teeth_gap': self.teeth(gap), 'teeth_crooked': self.teeth(crooked)}

    PARTS = ('head', 'brows', 'eyes', 'nose', 'cheeks', 'mouth', 'jaw', 'ear', 'mouth_inside')

    def traits(self):
        """name -> (displacements in mm, those of the two eye joints)."""
        out = {}
        for part in self.PARTS:
            for name, D in getattr(self, part)().items():
                D = D * self.on_head[:, None]
                if part not in ('eyes', 'mouth_inside') and name != 'lip_corners':
                    D = self.moves.closed(D) if part in ('mouth', 'jaw') else D
                out[name] = self.eyeballs(D) if name not in ('iris_size', 'pupil_size') else (D, np.zeros((2, 3)))
        return out
