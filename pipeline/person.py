"""Reference evaluator: the same shape maths the app runs, for fitting and checking assets."""
import numpy as np

from common import OUT, SRC
from pak import read_pak


class Person:
    def __init__(self):
        self.meta, a = read_pak(OUT / 'body.pak')
        self.a = a
        self.V, self.J = a['position'].astype(np.float64), a['joint'].astype(np.float64)
        self.body = a['body'] * a['bodyScale'][:, None, None].astype(np.float64)
        n = len(a['faceA'])
        self.face = np.concatenate([a['faceA'] * a['faceAScale'][:, None, None].astype(np.float64),
                                    a['faceB'] * a['faceBScale'][:, None, None].astype(np.float64)])
        self.fv, self.tri = a['faceVerts'], a['vmap'][a['index']].astype(np.int64)

    def sample_face(self, z, gender, ancestry):
        """gender: 0 female .. 1 male; ancestry: 4 weights (middle eastern, asian, white, black)."""
        w = np.asarray(ancestry, float)
        x = np.r_[z, 1 - gender, gender, w / w.sum()]
        for i in range(5):
            x = x @ (self.a[f'dec_k{i}'] * self.a[f'dec_s{i}'][0]) + self.a[f'dec_b{i}']
            if i < 4:
                x = np.maximum(x, 0)
        return x

    def shape(self, face=None, **controls):
        """controls by name, e.g. gender=-1, weight=1.2. Returns vertices, joints standing on y=0."""
        c = np.array([controls.pop(n, 0.0) for n in self.meta['controls']])
        assert not controls, controls
        V = self.V + np.tensordot(c, self.body, 1)
        J = self.J + np.tensordot(c, self.a['bodyJoint'], 1)
        if face is not None:
            V[self.fv] += np.tensordot(face, self.face, 1)
            J = J + np.tensordot(face, self.a['faceJoint'], 1)
        lift = V[:, 1].min()
        return V - [0, lift, 0], J - [0, lift, 0]
