"""The app's binary container: gzip( 'CHR1' | uint32 header bytes | JSON | aligned arrays ).

The JSON is {"meta": ..., "arrays": {name: {"dtype", "shape", "offset"}}}; offsets
count from the first byte after the header. src/lib/pak.js reads it.
Arrays that get smaller by it have a "step" and are stored as differences(), see there.
"""
import gzip
import json
import struct
import zlib

import numpy as np

DTYPES = {'float32': 'f4', 'uint32': 'u4', 'uint16': 'u2', 'int16': 'i2', 'uint8': 'u1', 'int8': 'i1'}


def differences(raw, size, step):
    """Each number (of `size` bytes, as an unsigned one) less the one `step` places before; all low bytes come first. Gzip likes that better."""
    a = np.frombuffer(raw, f'<u{size}').copy()
    a[step:] -= a[:-step].copy()
    return a.view(np.uint8).reshape(-1, size).T.tobytes()


def numbers(raw, size, step):
    """Undoes differences()."""
    a = np.frombuffer(raw, np.uint8).reshape(size, -1).T.copy().view(f'<u{size}')[:, 0]
    for k in range(step):
        a[k::step] = np.cumsum(a[k::step], dtype=a.dtype)
    return a.tobytes()


def write_pak(path, meta, arrays):
    table, blobs, at = {}, [], 0
    for name, a in arrays.items():
        a = np.ascontiguousarray(a)
        assert a.dtype.name in DTYPES, (name, a.dtype)
        raw = a.astype('<' + DTYPES[a.dtype.name]).tobytes()
        table[name] = {'dtype': a.dtype.name, 'shape': list(a.shape), 'offset': at}
        step = a.shape[-1] if a.ndim > 1 and a.shape[-1] < 5 else 1
        if a.size > 1000:
            packed = differences(raw, a.itemsize, step)
            if len(zlib.compress(packed)) < .95 * len(zlib.compress(raw)):
                raw = packed
                table[name]['step'] = step
        raw += b'\0' * (-len(raw) % 4)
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
        dt, count, at = np.dtype('<' + DTYPES[t['dtype']]), int(np.prod(t['shape'])), 8 + n + t['offset']
        own = raw[at:at + count * dt.itemsize]
        out[k] = np.frombuffer(numbers(own, dt.itemsize, t['step']) if 'step' in t else own, dt).reshape(t['shape'])
    return h['meta'], out


def quantise(a, bits, axis=0):
    """Symmetric integer quantisation with one float scale per slice along axis 0."""
    m = np.abs(a).reshape(len(a), -1).max(1)
    top = 2 ** (bits - 1) - 1
    scale = np.where(m > 0, m / top, 1.0)
    q = np.round(a / scale.reshape((-1,) + (1,) * (a.ndim - 1))).astype(f'int{bits}')
    return q, scale.astype(np.float32)
