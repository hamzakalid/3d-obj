"""Merges each source's _<source>.json catalogue into one index.json per folder."""
import json

from common import OUT

for folder in ('wear', 'hair', 'anim'):
    items = []
    for part in sorted((OUT / folder).glob('_*.json')):
        items += json.load(open(part))
    ids = [i['id'] for i in items]
    assert len(ids) == len(set(ids)), 'duplicate ids in ' + folder
    missing = [i for i in ids if not (OUT / folder / f'{i}.pak').exists()]
    assert not missing, (folder, missing)
    with open(OUT / folder / 'index.json', 'w') as f:
        json.dump(items, f, ensure_ascii=False, separators=(',', ':'))
    print(folder, len(items), 'items, %.1f MB' % (sum(p.stat().st_size for p in (OUT / folder).glob('*.pak')) / 1e6))
