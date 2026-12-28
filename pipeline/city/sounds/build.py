"""Cuts, cleans and loops the recordings, makes what no free recording gave, and writes public/city/sounds/sounds.paks and credits.json."""
import sys, os, json, struct, wave
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, 'work/things/src')
import numpy as np, subprocess
from au import load, rms, db, R, sheet
from fsd import D
S = 'work/sound/'; T = 'work/things/'; OUT = '/home/user/3d-obj/public/city/sounds/'
os.makedirs(OUT, exist_ok=True); rng = np.random.default_rng(5); LIST = []
INDEX = {s['id']: s for s in json.load(open(T + 'out/index.json'))['sounds']}

def clip(n, a=0, b=None):
    p = S + f'dl/fsd/{n}.wav'; x = load(p if os.path.exists(p) else T + f'dl/fsd/clips/{n}.wav')[int(a * R):None if b is None else int(b * R)]; return x - x.mean()
def made(id):
    """the first helper's cut, before it was packed as mp3"""
    x = load(T + f'work/wav/{id}.wav'); return x[int(.1 * R):-int(.1 * R)] if INDEX[id]['loop'] else x
def filt(x, lo=0, hi=1e9, soft=.25):
    n = len(x); p = min(n, R // 4); y = np.concatenate([x[:p][::-1], x, x[-p:][::-1]]); F = np.fft.rfft(y); f = np.fft.rfftfreq(len(y), 1 / R) + 1e-9; g = np.ones(len(f))
    if lo: g *= 1 / (1 + (lo / f) ** (2 / soft)) ** .5
    if hi < 1e9: g *= 1 / (1 + (f / hi) ** (2 / soft)) ** .5
    return np.fft.irfft(F * g, len(y))[p:p + n]
def loop(x, sec, xf):
    n, k = int(sec * R), int(xf * R); assert len(x) >= n + k, (len(x) / R, sec, xf); y = x[:n].copy(); t = np.linspace(0, 1, k); y[:k] = x[:k] * np.sin(t * np.pi / 2) + x[n:n + k] * np.cos(t * np.pi / 2); return y
def fade(x, a=.004, b=.05): x = x.copy(); i, j = max(1, int(a * R)), int(b * R); x[:i] *= np.linspace(0, 1, i); x[-j:] *= np.linspace(1, 0, j) ** 1.5; return x
def calm(x, win=.05, limit=2.5):
    k = int(win * R); n = len(x) // k + 1; e = np.array([rms(x[i * k:(i + 1) * k]) for i in range(n)]); m = np.median(e); return x * np.interp(np.arange(len(x)), (np.arange(n) + .5) * k, np.minimum(1, limit * m / np.maximum(e, 1e-9)))
def noise(sec): return rng.normal(0, 1, int(sec * R))
def first(x, a, ln, lo=60, hi=1e9, before=.012, b=.08):
    """one hit: from just before its strongest rise"""
    y = filt(x[int(a * R):int((a + ln + .15) * R)], lo, hi); k = R // 400; e = np.array([rms(y[i:i + k]) for i in range(0, len(y) - k, k)]); i = int(np.argmax(e[:int(.2 * 400)] > e[:int(.2 * 400)].max() * .22)) * k
    return fade(y[max(0, i - int(before * R)):][:int(ln * R)], .003, b)

def out(id, x, src=(), looped=False, level=None, kbit=64, rate=32000, note='', about=None):
    """level: loops in dB RMS, single sounds by their loudest 50 ms"""
    k = int(.05 * R); loud = rms(x) if looped else max(rms(x[i:i + k]) for i in range(0, max(1, len(x) - k), k // 2)); x = x * 10 ** ((level if level is not None else (-24 if looped else -16)) / 20) / loud
    top = np.abs(x).max()
    if top > .92: x = np.tanh(x / .92 * 1.05) * .92 if top < 1.6 else x * .92 / top
    pad = int(.1 * R) if looped else 0; y = np.concatenate([x[-pad:], x, x[:pad]]) if looped else x; w = S + f'wav/{id}.wav'
    h = wave.open(w, 'wb'); h.setnchannels(1); h.setsampwidth(2); h.setframerate(R); h.writeframes((np.clip(y, -1, 1) * 32767).astype('<i2').tobytes()); h.close()
    m = S + f'out/{id}.mp3'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-ac', '1', '-ar', str(rate), '-b:a', f'{kbit}k', '-map_metadata', '-1', '-write_xing', '1', m], check=True)
    parts = about if about is not None else [dict(title=D[s]['title'], author=D[s]['uploader'], licence='CC0-1.0' if 'zero' in D[s]['license'] else 'CC-BY-' + D[s]['license'].split('/by/')[1].strip('/'), address=f'https://freesound.org/s/{s}/') for s in src]
    LIST.append(dict(id=id, x=y, file=m, loop=[.1, round(.1 + len(x) / R, 4)] if looped else None, seconds=round(len(x) / R, 2), parts=parts or [dict(title=id.replace('_', ' '), author='made for Anytown', licence='CC0-1.0', address='')], note=note))
def keep(id, **more): out(id, made(id), about=[p if not p['author'].startswith('made') else dict(title=id.replace('_', ' '), author='made for Anytown', licence='CC0-1.0', address='') for p in INDEX[id]['parts']], looped=bool(INDEX[id]['loop']), **more)

# --- places: all loops at one loudness, the mix decides
keep('city_day'); keep('fountain'); keep('market_murmur'); keep('wind_leaves')
out('city_night', loop(filt(clip('212146', .5, 27), 40, 4000), 18, 3), ('212146',), True)
out('crickets', loop(filt(clip('275640'), 2600, 12000), 3.1, .4), ('275640',), True)
out('sea', loop(filt(calm(clip('372020', 1.2, 26.8), .25, 2.2), 45, 12000), 21.5, 3.8), ('372020',), True)
out('rain', loop(filt(calm(clip('202898', .3, 18), .02, 2), 180, 11000), 9, 2.5), ('202898',), True)
# --- birds
for i, (n, a, b, lo) in enumerate([('164483', 1.85, 3.9, 1500), ('182529', 1.5, 2.95, 1800), ('182529', 6.4, 7.75, 1800), ('98450', .5, 1.6, 2200), ('98450', 3.75, 4.75, 2200), ('391277', 4.0, 5.55, 2000), ('391277', 6.35, 8.75, 2000)]):
    out(f'bird_{i + 1}', fade(filt(clip(n, a, b), lo, 14000), .05, .15), (n,), level=-20, kbit=56)
for i, (n, a, b) in enumerate([('318092', 3.33, 4.95), ('318092', 9.05, 11.4), ('318092', 12.02, 13.4), ('166703', 0, 1.25)]): out(f'gull_{i + 1}', fade(filt(clip(n, a, b), 700, 9000), .02, .2), (n,), level=-18, kbit=56)
for i, (a, b) in enumerate([(.95, 2.35), (2.45, 3.6)]): out(f'wings_{i + 1}', fade(filt(clip('120107', a, b), 220, 7000), .03, .35), ('120107',), level=-18, kbit=56)
# --- driving
for id in ('engine_idle', 'engine_run', 'bus_engine'): keep(id)
def pink(sec): n = int(sec * R); F = np.fft.rfft(rng.normal(0, 1, n)); return np.fft.irfft(F / np.sqrt(np.arange(len(F)) + 1.), n)
def even(x, win=.12): # one loudness all the way
    k = int(win * R); e = np.sqrt(np.convolve(x ** 2, np.hanning(k) / np.hanning(k).sum(), 'same')); return x / np.maximum(e, e.max() * .05)
a = loop(filt(calm(clip('60044', .1, 6.2), .008, 1.7), 90, 6500), 5, .9); b = loop(filt(pink(6), 230, 2100), 5, .8); out('tyre_roll', a / rms(a) * .6 + b / rms(b) * .8, ('60044',), True)
for id in ('horn', 'bus_door_air', 'car_door_open', 'car_door_close', 'bicycle_bell', 'door', 'chime_found'): keep(id)
t = clip('104026'); t = even(filt(t, 420, 8000))[int(.62 * R):int(1.5 * R)]; out('skid', loop(t, .6, .25), ('104026',), True)
b = first(clip('146977'), 0, .45, 40, 3500, b=.2); out('bump', b, ('146977',))
# --- steps
for i, a in enumerate((1.05, 1.6, 2.15, 2.7, 3.25)): out(f'step_stone_{i + 1}', first(clip('431902'), a, .24, 70, 10000), ('431902',), kbit=56)
for i, a in enumerate((0, .85, 2.22, 3.34, 4.45)): out(f'step_wood_{i + 1}', first(clip('405114'), a, .3, 55, 8000), ('405114',), kbit=56)
for i, a in enumerate((.25, 1.22, 2.2, 3.33, 4.28)): out(f'step_sand_{i + 1}', filt(first(clip('353799'), a, .42, 90, 5200, b=.14), 90, 4200), ('353799',), kbit=56)
for i, a in enumerate((1, 3, 4)): out(f'step_grass_{i + 1}', fade(filt(made(f'step_grass_{a}')[int((.13 if a == 3 else 0) * R):], 110, 6500), .004, .1), ('167157',), kbit=56)
for i, (n, a, ln) in enumerate((('249930', .58, .34), ('249930', 2.12, .34), ('249930', 2.77, .3), ('249911', 3.05, .4))): out(f'step_water_{i + 1}', first(clip(n), a, ln, 160, 11000, b=.15), (n,), kbit=56)
# --- the ferry far out: two notes of a ship's horn and the bay that answers
n = int(6 * R); t = np.arange(n) / R; blow = np.clip(t / .35, 0, 1) ** 2 * np.clip((3.1 - t) / .4, 0, 1) ** 1.5; y = np.zeros(n)
for f in (92.5, 116.5): y += sum(np.sin(2 * np.pi * f * m * (t + .0016 * np.sin(2 * np.pi * 4.7 * t) / m) + m) / m ** 1.15 for m in range(1, 11)) * blow
ir = noise(4) * np.exp(-np.arange(int(4 * R)) / (.75 * R)); ir = filt(ir, 60, 900); ir /= np.sqrt((ir ** 2).sum()); wet = np.fft.irfft(np.fft.rfft(np.r_[y, np.zeros(len(ir))]) * np.fft.rfft(np.r_[ir, np.zeros(n)]))[:n]
out('ship_horn', fade(filt(y * .45 + wet * .9, 50, 1100), .05, 1.4), level=-18, kbit=48)

sheet([(e['id'], e['x']) for e in LIST], S + 'proof/all.jpg', cols=6, w=340, h=120)
table, at, blob = {}, 0, b''
for e in LIST: d = open(e['file'], 'rb').read(); table[e['id']] = [at, len(d)] + ([e['loop'][0], e['loop'][1]] if e['loop'] else []); blob += d; at += len(d)
head = json.dumps(table, separators=(',', ':')).encode(); head += b' ' * (-(4 + len(head)) % 4)
open(OUT + 'sounds.paks', 'wb').write(struct.pack('<I', len(head)) + head + blob)
json.dump([dict(id=e['id'], **p) for e in LIST for p in e['parts']], open(OUT + 'credits.json', 'w'), indent=1, ensure_ascii=False)
print(len(LIST), 'sounds', (len(blob) + len(head)) // 1024, 'KB')
for e in LIST:
    y = load(e['file']); k = R // 100
    seam = ''
    if e['loop']:
        a, b = (int(v * R) for v in e['loop']); w = int(.03 * R); p, q = y[a - w:a + w], y[b - w:b + w]; z = np.r_[y[b - w:b], y[a:a + w]]; seam = f"corr {np.corrcoef(p, q)[0, 1]:.3f} jump {abs(y[b - 1] - y[a]):.4f} against {np.abs(np.diff(y[a:b])).mean():.4f}"
    print(f"{e['id']:15s}{e['seconds']:6.2f}s {len(open(e['file'],'rb').read())//1024:4d}KB rms {db(rms(y)):6.1f} peak {np.abs(y).max():.2f} start {np.abs(y[:200]).max():.3f} end {np.abs(y[-200:]).max():.3f}", seam)
