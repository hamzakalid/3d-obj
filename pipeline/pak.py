"""The app's binary container: gzip( 'CHR1' | uint32 header bytes | JSON | aligned arrays ).

The JSON is {"meta": ..., "arrays": {name: {"dtype", "shape", "offset"}}}; offsets
count from the first byte after the header. src/lib/pak.js reads it.
"""
import gzip
import json
import struct

import numpy as np

DTYPES = {'float32': 'f4', 'uint32': 'u4', 'uint16': 'u2', 'int16': 'i2', 'uint8': 'u1', 'int8': 'i1'}


def write_pak(path, meta, arrays):
    table, blobs, at = {}, [], 0
    for name, a in arrays.items():
        a = np.ascontiguousarray(a)
        assert a.dtype.name in DTYPES, (name, a.dtype)
        raw = a.astype('<' + DTYPES[a.dtype.name]).tobytes()
        raw += b'\0' * (-len(raw) % 4)
        table[name] = {'dtype': a.dtype.name, 'shape': list(a.shape), 'offset': at}
        blobs.append(raw)
        at += len(raw)
    head = json.dumps({'meta': meta, 'arrays': table}, separators=(',', ':'), ensure_ascii=False).encode()
    head += b' ' * (-len(head) % 4)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = gzip.compress(b'CHR1' + struct.pack('<I', len(head)) + head + b''.join(blobs), 9, mtime=0)
    path.write_bytes(data)
    return len(data)


def read_pak(path):
    raw = gzip.decompress(open(path, 'rb').read())
    assert raw[:4] == b'CHR1'
    n = struct.unpack('<I', raw[4:8])[0]
    h = json.loads(raw[8:8 + n])
    out = {}
    for k, t in h['arrays'].items():
        dt = np.dtype('<' + DTYPES[t['dtype']])
        out[k] = np.frombuffer(raw, dt, int(np.prod(t['shape'])), 8 + n + t['offset']).reshape(t['shape'])
    return h['meta'], out


def quantise(a, bits, axis=0):
    """Symmetric integer quantisation with one float scale per slice along axis 0."""
    m = np.abs(a).reshape(len(a), -1).max(1)
    top = 2 ** (bits - 1) - 1
    scale = np.where(m > 0, m / top, 1.0)
    q = np.round(a / scale.reshape((-1,) + (1,) * (a.ndim - 1))).astype(f'int{bits}')
    return q, scale.astype(np.float32)
