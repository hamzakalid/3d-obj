"""surfaces-256.pak out of surfaces.pak: the same pictures at half the size, for the level low (phones) and slow lines. Run it again whenever pack.py has made a new surfaces.pak.
python3 pipeline/city/surfaces/middle.py [folder of the packs, else public/city/surfaces]"""
import io, json, struct, sys
import numpy as np
from PIL import Image

AT = sys.argv[1] if len(sys.argv) > 1 else 'public/city/surfaces'
raw = open(f'{AT}/surfaces.pak', 'rb').read()
long, = struct.unpack('<I', raw[:4])
head, blobs, at = json.loads(raw[4:4 + long]), [], 0


def smaller(picture, planes, quality):
    """Each plane is reduced on its own, so that nothing of one runs into the next."""
    w, h = picture.width, picture.height // planes
    parts = [np.asarray(picture.crop((0, i * h, w, (i + 1) * h)).resize((w // 2, h // 2), Image.BOX)) for i in range(planes)]
    out = io.BytesIO()
    Image.fromarray(np.vstack(parts)).save(out, 'WEBP', method=6, quality=quality)
    return out.getvalue()


for m in head['materials']:
    own = []
    for (start, size), planes, quality in zip(m['blobs'], (1, 3, 1), (84, 80, 72)):
        blob = smaller(Image.open(io.BytesIO(raw[4 + long + start:4 + long + start + size])).convert('RGB'), planes, quality)
        own.append([at, len(blob)]); blobs.append(blob); at += len(blob)
    m['blobs'] = own
head['size'] //= 2
text = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode()
text += b' ' * (-len(text) % 4)
open(f'{AT}/surfaces-256.pak', 'wb').write(struct.pack('<I', len(text)) + text + b''.join(blobs))
print(f"{AT}/surfaces-256.pak: {(len(text) + at) / 1e6:.2f} MB")
