# The soundtrack: music cut to the film, the voice, and effects made from scratch. Everything is placed by the same clock as the picture.
#
#   python3 mix.py [music file]     needs numpy, scipy, soundfile and ffmpeg; writes out/master.wav
#
# clips.json says which part of narration.wav plays when. cues.json comes from the film itself: node cues.mjs
import numpy as np, soundfile as sf, json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE); os.makedirs('out', exist_ok=True)
MUSIC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Downloads/rockot-amalgam-217007.mp3')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', MUSIC, 'out/music.wav'], check=True)
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, resample_poly
SR = 48000; LEN = 101.2; N = int(LEN * SR); rng = np.random.default_rng(7); BAR = 240 / 110; BEAT = BAR / 4
cue = json.load(open('cues.json')); clips = json.load(open('clips.json'))
t = lambda d: np.arange(int(d * SR)) / SR
def filt(x, lo=None, hi=None, order=2):
    if lo: x = sosfilt(butter(order, lo, 'hp', fs=SR, output='sos'), x, axis=0)
    if hi: x = sosfilt(butter(order, min(hi, SR * .49), 'lp', fs=SR, output='sos'), x, axis=0)
    return x
noise = lambda d: rng.standard_normal(int(d * SR)); env = lambda n, a, r: np.minimum(1, np.arange(n) / max(1, a * SR)) * np.exp(-np.maximum(0, np.arange(n) - a * SR) / (r * SR)); hz = lambda m: 440 * 2 ** ((m - 69) / 12)
db = lambda x: 10 ** (x / 20)
class Bus:
    def __init__(s): s.x = np.zeros((N + SR * 6, 2))
    def add(s, y, at, gain=0.0, pan=0.0):
        i = int(round(at * SR)); y = np.asarray(y)
        if i < 0: y = y[-i:]; i = 0
        if y.ndim == 1: a = (pan + 1) * np.pi / 4; y = np.stack([y * np.cos(a), y * np.sin(a)], 1) * 1.25
        n = min(len(y), len(s.x) - i); s.x[i:i + n] += y[:n] * db(gain)
sfx, wet, air = Bus(), Bus(), Bus() # dry effects, effects with a long tail, and steady air
# ---------- instruments ----------
def pluck(m, d=1.1, bright=1.0): # a music box: soft and wooden
    x = t(d); f = hz(m); y = np.sin(2 * np.pi * f * x) * np.exp(-x * 5.2) + .34 * bright * np.sin(2 * np.pi * f * 2.76 * x) * np.exp(-x * 13) + .16 * bright * np.sin(2 * np.pi * f * 5.4 * x) * np.exp(-x * 26); k = int(.004 * SR); y[:k] *= np.linspace(0, 1, k); return y * .5
def bell(m, d=2.4): x = t(d); f = hz(m); return sum(a * np.sin(2 * np.pi * f * r * x + p) * np.exp(-x * q) for r, a, q, p in [(1, 1, 1.9, 0), (2.0, .5, 3, 1), (3.01, .28, 4.4, 2), (4.2, .16, 7, 0), (6.8, .08, 12, 1)]) * .32 * np.minimum(1, x / .003)
def thump(f0=95, f1=38, d=.7, r=.18): x = t(d); f = f1 + (f0 - f1) * np.exp(-x * 22); return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x / r) * np.minimum(1, x / .002)
def boom(d=3.2): x = t(d); f = 30 + 42 * np.exp(-x * 5); y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 1.5) + .5 * filt(noise(d), 30, 160) * np.exp(-x * 4) + .22 * filt(noise(d), 200, 2600) * np.exp(-x * 9); return np.tanh(y * 1.3)
def whoosh(d=.9, lo=250, hi=5200, peak=.62, bw=.75): # noise whose colour sweeps past
    n = int(d * SR); x = np.linspace(0, 1, n); e = np.where(x < peak, (x / peak) ** 2.2, ((1 - x) / (1 - peak)) ** 1.6); out = np.zeros(n); base = rng.standard_normal(n)
    for k in range(9): c = lo * (hi / lo) ** (k / 8); w = np.exp(-((k / 8 - e) / .2) ** 2); out += filt(base, c * (1 - bw / 2), c * (1 + bw / 2), 1) * w
    return out * e * .9
def riser(d=1.6): n = int(d * SR); x = np.linspace(0, 1, n); return (filt(noise(d), 900, 9000) * x ** 3.2 * .5 + filt(noise(d), 200, 1400) * x ** 2.4 * .4)
def click(lo, hi, d=.012, r=.0022): return filt(noise(d), lo, hi) * env(int(d * SR), .0003, r)
def crunch(): n = int(.2 * SR); y = np.zeros(n); [y.__setitem__(slice(i, i + 160), y[i:i + 160] + rng.standard_normal(160) * np.hanning(160) * rng.uniform(.2, 1)) for i in rng.integers(0, n - 200, 46)]; return filt(y, 700, 6500) * np.hanning(n) ** .6 * .6 + filt(noise(.2), 90, 420) * np.hanning(n) * .5
def pen(d): n = int(d * SR); x = np.linspace(0, 1, n); return filt(noise(d), 1500, 6800) * (.55 + .45 * np.sin(2 * np.pi * 9 * x + 3 * np.sin(5 * x))) * np.minimum(1, np.minimum(x * 18, (1 - x) * 10)) * .5
# ---------- music, on an exact 110 BPM grid ----------
m, sr = sf.read('out/music.wav'); m = m if m.ndim == 2 else np.stack([m, m], 1); m = resample_poly(m, SR, sr, axis=0) if sr != SR else m
cut = 4 * BAR; f = int(.07 * SR); a0 = int(9.93 * SR); s1 = int(round((64.473 + cut) * SR)); c = int(cut * SR); music = np.zeros((N, 2)); music[:c + f] = m[a0:a0 + c + f]; music[c:c + f] *= np.cos(np.linspace(0, np.pi / 2, f))[:, None] ** 2
tail = m[s1:s1 + N - c].copy(); tail[:f] *= np.sin(np.linspace(0, np.pi / 2, f))[:, None] ** 2; music[c:c + len(tail)] += tail; x = np.arange(N) / SR; music *= (np.minimum(1, x / .5) * np.clip((LEN - .3 - x) / 4.2, 0, 1) ** 1.3)[:, None]
TAIL = music[int(45.42 * SR):int(45.818 * SR)] * np.hanning(int(45.818 * SR) - int(45.42 * SR))[:, None] ** .5
CH = {'Db': (1, 5, 8), 'Bbm': (10, 1, 5), 'Fm': (5, 8, 0), 'C': (0, 4, 7), 'Ab': (8, 0, 3), 'Eb': (3, 7, 10), 'Cm': (0, 3, 7)}
def chord(at, d=BAR):
    y = music[int(at * SR):int((at + d) * SR)].mean(1); S = np.abs(np.fft.rfft(y * np.hanning(len(y)))); fr = np.fft.rfftfreq(len(y), 1 / SR); ok = (fr > 60) & (fr < 1200); pc = np.round(69 + 12 * np.log2(fr[ok] / 440)).astype(int) % 12; v = np.bincount(pc, S[ok] ** 1.2, 12); v /= v.sum(); return max(CH, key=lambda k: sum(v[p] for p in CH[k]))
def tones(at, lo=72, hi=91): return [n for n in range(lo, hi) if n % 12 in (5, 8, 10, 0, 3)] # F minor pentatonic sits on every chord here
names = {round(b, 2): chord(b) for b in [18 * BAR, 19 * BAR, 20 * BAR, 24 * BAR, 26 * BAR, 32 * BAR, 36 * BAR]}; print('chords', names)
# ---------- air: wind, rooms ----------
def wind(lo, hi, rough=1.0): y = np.stack([filt(rng.standard_normal(N), lo, hi) for _ in range(2)], 1); kn = np.arange(0, LEN + 1, .45); k = np.interp(x, kn, np.clip(.55 + .45 * rng.standard_normal(len(kn)) * rough, .12, 1.8)); y *= k[:, None]; return y / np.sqrt((y ** 2).mean())
key = lambda *p: 10 ** (np.interp(x, [a for a, _ in p], [b for _, b in p]) / 20)
low, whistle, hush = wind(90, 420), wind(520, 1500, 1.3), wind(1800, 7000, .5)
air.x[:N] += low * key((0, -60), (1.2, -37), (4.2, -38), (4.6, -56), (7.6, -50), (8.7, -30), (9.4, -27), (11.7, -30), (17.2, -34), (17.6, -46), (24, -42), (25.3, -44), (25.5, -52), (28.3, -56), (30.6, -41), (39, -42), (45.7, -40), (46.4, -28.5), (51.9, -27), (52.3, -60), (53, -50), (60.6, -44), (64.2, -46), (64.5, -36), (67.5, -38), (67.8, -42), (69.7, -44), (69.9, -60), (73.4, -48), (87, -46), (88, -40), (101, -44))[:, None]
air.x[:N] += whistle * key((0, -80), (1.5, -52), (4.4, -60), (7.6, -58), (8.7, -36), (10, -33), (11.7, -36), (17.2, -42), (17.8, -62), (24, -64), (45.8, -64), (47, -41), (51.6, -37), (52.2, -70), (87, -70), (90, -58), (101, -62))[:, None]
air.x[:N] += hush * key((0, -80), (1.4, -50), (4.4, -56), (8.6, -56), (8.8, -46), (17.4, -56), (30.6, -53), (45.7, -54), (52.2, -64), (64.3, -56), (64.6, -44), (67.5, -48), (68, -53), (69.8, -66), (88, -54), (101, -58))[:, None]
# ---------- effects ----------
sfx.add(whoosh(1.0, 200, 2600, .75), 3.72, -17); sfx.add(whoosh(1.5, 110, 1100, .85), 7.3, -17, -.4); sfx.add(whoosh(1.5, 130, 1300, .85), 7.38, -17, .4)
for k in range(5): sfx.add(click(1800, 5200, .02, .004) + .6 * np.pad(click(500, 1500, .012, .003), (0, 384))[:960], 4.9 + k * .75, -31 + (k % 2) * -3, .3)
bank = [click(1000 + 110 * i, 3300 + 130 * i, .016, .0032) * .6 + 1.05 * np.pad(filt(rng.standard_normal(500), 380 + 30 * i, 1300) * env(500, .0004, .0032), (0, 268)) for i in range(16)]
for at, last, head in cue['flaps']: sfx.add(bank[rng.integers(16)] * rng.uniform(.5, 1), at + rng.uniform(-.004, .004), (-24.5 if last else -31.5) - (3 if at < 11 else 0), rng.uniform(-.75, .75))
S = cue['slam']; sfx.add(boom(), S, -8.5); sfx.add(thump(150, 45, .6, .12), S, -9); wet.add(filt(noise(.5), 300, 3800) * env(int(.5 * SR), .001, .07), S, -13)
wet.add(bell(84), 13.72, -27, .3); wet.add(bell(89), 13.86, -29, .4)
for i, at in enumerate(cue['oks']): wet.add(bell(84, 1.6) + .8 * bell(89, 1.6), at, -19.5, .25); sfx.add(click(2500, 9000, .01, .0016), at, -21, .25)
def engine(d, f=52, pan0=-.7, pan1=.7, bright=1.0): y = t(d); ph = 2 * np.pi * np.cumsum(f * (1 + .06 * np.cos(np.pi * y / d))) / SR; z = sum(np.sin(ph * h + h) / h ** 1.15 for h in range(1, 14)) * (.8 + .2 * np.sin(ph / 2)); z = filt(z, 38, 520 * bright) * 1.25 + .2 * whoosh(d, 140, 1500 * bright, .5); z *= np.sin(np.pi * np.clip(y / d, 0, 1)) ** .7; p = np.linspace(pan0, pan1, len(y)); a = (p + 1) * np.pi / 4; return np.stack([z * np.cos(a), z * np.sin(a)], 1) * .5
sfx.add(engine(1.9, 50), 23.72, -8.5); sfx.add(engine(3.7, 66, .6, -.2, 1.6), 64.1, -13.5); sfx.add(whoosh(.7, 400, 7000, .55), 63.98, -10); sfx.add(whoosh(.8, 160, 1700, .45), 23.6, -19)
for k in range(4): sfx.add(click(900, 3200, .03, .006), 25.5 + k * .75, -21 - 1.5 * (k % 2), .35)
wet.add(riser(1.5), bar13 := 13 * BAR - 1.5, -20); sfx.add(thump(110, 40, .8, .2), 13 * BAR, -11); wet.add(filt(noise(.9), 1200, 9000) * env(int(.9 * SR), .002, .16), 13 * BAR, -21)
sfx.add(pen(.6), 29.25, -23, .1); sfx.add(whoosh(.8, 250, 3600, .5), 14 * BAR - .35, -17)
for k in range(24): sfx.add(click(1500, 5200, .014, .0024) + .7 * np.pad(click(260, 900, .01, .003), (0, 192)), 33.35 + 1.5 * (k + rng.uniform(-.2, .2)) / 24, -29.5 + rng.uniform(-2, 1), rng.uniform(-.4, 0))
wet.add(pluck(77) + pluck(84), 35.2, -24, -.3)
for i, l in enumerate(cue['land']): p = -.6 + .4 * i; wet.add(pluck(tones(17 * BAR)[i]), 34.8 + i * BEAT / 2, -20, -.3); sfx.add(whoosh(1.25, 280, 4200, .8), l - 1.2, -17, p); sfx.add(thump(130, 52, .5, .11), l, -9.5, p); sfx.add(filt(noise(.5), 500, 5200) * env(int(.5 * SR), .004, .1), l, -20, p); sfx.add(filt(noise(.3), 1800, 7800) * env(int(.3 * SR), .09, .07), l + .05, -25, p)
for h, k, at in cue['windows']:
    T = tones((18 + h) * BAR, 72, 94); n = T[(k * 5 + h * 2) % len(T)] if k % 4 else T[(k // 4) % len(T)]; wet.add(pluck(n, 1.0, .55), at, -22.5 - (k % 2) * 2, -.5 + .35 * h + rng.uniform(-.2, .2)); sfx.add(click(1400, 4200, .01, .0018), at, -36, -.5 + .35 * h)
for k in range(9): wet.add(bell(tones(20 * BAR, 84, 101)[k % 5], 1.6), 43.75 + k * BEAT / 4 * 1.5, -30 - k * .4, .5 - .1 * k)
D = 21 * BAR; y = t(1.3); sfx.add(np.sin(2 * np.pi * np.cumsum(190 * np.exp(-y * 2.4) + 28) / SR) * np.exp(-y * 2.2) * (1 + .4 * np.tanh(4 * np.sin(2 * np.pi * 50 * y))) * .5 * np.minimum(1, y / .012), D, -11); wet.add(filt(noise(.35), 500, 2600) * env(int(.35 * SR), .008, .06), D, -23)
for i, g in enumerate(cue['gone']): wet.add(pluck([84, 80, 77, 75, 72, 68, 65][i], 1.8, 1.4), g, -15.5 + (i == 6) * 3, .35); sfx.add(click(1800, 7000, .012, .002), g, -20, .35)
wet.add(boom(3.0) * .6, 51.55, -21); y = t(6.1); glass = sum(np.sin(2 * np.pi * hz(n) * (1 + .0012 * np.sin(2 * np.pi * r * y)) * y) for n, r in ((89, .31), (96, .23))) * (.75 + .25 * np.sin(2 * np.pi * .8 * y)) * np.sin(np.pi * np.clip(y / 6.1, 0, 1)) ** .8; wet.add(glass, 45.95, -45)
sfx.add(whoosh(1.9, 160, 4200, .8), 36.4, -15, .1)  # the screen sweeps away
C = 24 * BAR; wet.add(riser(1.7) * np.linspace(.6, 1, int(1.7 * SR)), C - 1.7, -11.5); k = boom(); k *= np.exp(-np.maximum(0, np.arange(len(k)) / SR - .3) * 5); sfx.add(filt(k, None, 420), C, -6.5); sfx.add(whoosh(1.3, 160, 2600, .3), C - .12, -14)
for k in range(49): T = tones(C, 72, 98); wet.add(pluck(T[int(k / 49 * (len(T) - 1))], .8), C + (k / 49) * .7, -22, -.2 + .8 * (k % 7) / 7)
L = 26 * BAR; sfx.add(thump(170, 34, 1.2, .3), L, -8)
for k in range(30): T = tones(L, 60, 90)[::-1]; wet.add(pluck(T[int(k / 30 * (len(T) - 1))], .7, 1.3), L + (k / 30) * .5, -20.5, .6 - .9 * k / 30)
st = L + 2 * BEAT; sfx.add(thump(210, 70, .35, .05) + np.pad(filt(rng.standard_normal(2400), 200, 2600) * env(2400, .0006, .012), (0, int(.35 * SR) - 2400)), st + .06, -8)
B = cue['back']; y = t(1.35); rw = filt(noise(1.35), 900, 5200) * (.5 + .5 * np.sign(np.sin(2 * np.pi * np.cumsum(16 + 26 * y) / SR))) * np.hanning(len(y)) ** .5; sfx.add(rw * .5, B - .05, -22); wet.add(riser(1.0)[::-1], B, -18); sfx.add(whoosh(.8, 300, 4200, .5), 60.2, -15)
sfx.add(click(2500, 8000, .008, .001), 62.75, -25, .3); K = cue['click']; sfx.add(np.pad(click(1200, 6500, .012, .0018), (0, 3600)) + np.pad(click(1500, 7500, .012, .0016), (3300, 876))[:4176] * .7, K, -16, .2)
for i, n in enumerate([65, 72, 77, 81, 84, 89]): wet.add(bell(n, 3), K + i * .035, -23.5 - i * .6, -.4 + .16 * i)
for k in range(5): sfx.add(crunch(), 67.74 + k * .3307, -14.5 - (k % 2) * 1.5, .25 - .06 * k)
y = t(.62); cr = np.sin(2 * np.pi * np.cumsum(330 + 120 * np.sin(7 * y) + 60 * rng.standard_normal(len(y)).cumsum() / 900) / SR) * filt(noise(.62), 60, 900) * np.hanning(len(y)); sfx.add(cr * .7, 68.68, -23, .1)
H = 32 * BAR; sfx.add(whoosh(.45, 180, 2400, .35), H - .1, -13); sfx.add(thump(120, 48, .7, .18), H, -9)
for k in range(16): wet.add(bell(tones(H, 77, 103)[(k * 3) % 8], 1.5), H + k * BEAT / 4, -24.5 - .6 * k, rng.uniform(-.7, .7))
sfx.add(whoosh(.7, 300, 3200, .5), 70.9, -21, .5); sfx.add(whoosh(.7, 250, 3600, .5), 73.05, -17)
for k in range(30): sfx.add(click(1300, 4600, .016, .003) + .8 * np.pad(click(240, 800, .012, .004), (0, 192)), 73.95 + 1.8 * (k + rng.uniform(-.2, .2)) / 30, -24.5 + rng.uniform(-2, 1), rng.uniform(-.5, -.1))
W = 36 * BAR; sfx.add(thump(110, 44, .9, .22), W, -9)
for k in range(30): T = tones(W, 72, 100); wet.add(pluck(T[int(k / 30 * (len(T) - 1))], 1.0), W + k / 30, -19.5, -.3 + .9 * k / 30)
sfx.add(whoosh(1.0, 220, 3800, .5), 37 * BAR - .45, -16); sfx.add(whoosh(1.7, 200, 2800, .55), 82.0, -18); sfx.add(pen(.75), 83.75, -20.5, -.1); wet.add(bell(77, 2.5) + .7 * bell(84, 2.5), 84.5, -21)
for k in range(17): # a few birds at first light
    at = 88.6 + rng.uniform(0, 9.4); d = rng.uniform(.05, .11); y = t(d)
    for j in range(rng.integers(2, 5)): f0 = rng.uniform(3000, 4700); wet.add(np.sin(2 * np.pi * np.cumsum(f0 + rng.uniform(-900, 1100) * y / d + 180 * np.sin(2 * np.pi * 38 * y)) / SR) * np.hanning(len(y)) * .5, at + j * .13, -35 + rng.uniform(-3, 2), rng.uniform(-.9, .9))
for i, n in enumerate([65, 72, 77, 80, 84]): wet.add(bell(n, 4.5), 93.62 + i * .05, -21.5, -.4 + .2 * i)
sfx.add(whoosh(.8, 220, 3000, .5), 40 * BAR - .4, -17); wet.add(whoosh(1.8, 400, 5200, .5), 91.3, -23)
for k in range(12): wet.add(bell([77, 80, 84, 87, 89, 92][k % 6] + 12 * (k // 6) * 0, 2.2), 91.8 + k * .085, -31 - .3 * k, -.7 + .12 * k)
wet.add(whoosh(2.6, 500, 3800, .45), 92.7, -27, .6)
# ---------- a hall, made of decaying noise ----------
def hall(d, r, lo, hi, pre=.012): n = int(d * SR); y = np.stack([filt(rng.standard_normal(n), lo, hi) for _ in range(2)], 1) * np.exp(-np.arange(n) / (r * SR))[:, None]; y[:int(pre * SR)] = 0; return y / np.sqrt((y ** 2).sum(0))
ring = hall(5.0, 1.25, 140, 3600, .004); far = np.stack([fftconvolve(TAIL[:, i], ring[:, i]) for i in range(2)], 1); wet.add(far * .5, 45.44)
conv = lambda x, h: np.stack([fftconvolve(x[:, i], h[:, i])[:len(x)] for i in range(2)], 1)
big, small = hall(3.2, .75, 220, 6500, .02), hall(.7, .13, 180, 7000, .006); fx = sfx.x * 1.0 + wet.x * .8 + conv(wet.x, big) * .42 + conv(sfx.x, small) * .16 + air.x
# ---------- voice ----------
v0, vs = sf.read('narration.wav'); v0 = resample_poly(v0 if v0.ndim == 1 else v0.mean(1), SR // 1000, vs // 1000); V = np.zeros(N + SR * 6); order = sorted(clips, key=lambda c: c[3])
for name, a, b, at in order: i, j = int((a - .045) * SR), int((b + .13) * SR); i0 = max(0, i); y = v0[i0:j].copy(); k = int(.012 * SR); e = int(.06 * SR); y[:k] *= np.linspace(0, 1, k); y[-e:] *= np.linspace(1, 0, e); p = int((at - .045) * SR) + (i0 - i); V[p:p + len(y)] += y * (db(-2) if name == 'd3' else 1)
def shelf(x, f0, g, hi=True): y = filt(x, f0, None, 1) if hi else filt(x, None, f0, 1); return x + y * (db(g) - 1)
def peak(x, f0, g, q=1.0): y = filt(x, f0 / 2 ** (.5 / q), f0 * 2 ** (.5 / q), 1); return x + y * (db(g) - 1)
def follow(x, a, r): # smooth level of a signal, in dB
    h = int(.004 * SR); e = np.sqrt(np.maximum(1e-12, (np.pad(x, (0, -len(x) % h)).reshape(-1, h) ** 2).mean(1))); o = np.empty_like(e); s = 1e-6; ka, kr = np.exp(-.004 / a), np.exp(-.004 / r)
    for i, q in enumerate(e): s = q + (s - q) * (ka if q > s else kr); o[i] = s
    return np.interp(np.arange(len(x)), np.arange(len(o)) * h + h / 2, 20 * np.log10(o))
V = filt(V, 70); V = peak(V, 260, -1.8); V = peak(V, 3400, 1.6); V = shelf(V, 7500, 2.6); ess = follow(filt(V, 5500, 9500), .002, .05); V -= filt(V, 5200, 10500, 1) * (1 - 10 ** (np.minimum(0, -30 - ess) * .5 / 20)); V /= np.sqrt((V[np.abs(V) > .01] ** 2).mean()); V *= db(-20)
lv = follow(V, .006, .12); V *= 10 ** (np.minimum(0, (-22 - lv)) * .6 / 20); act = np.abs(V) > db(-46); V *= db(-17.8) / np.sqrt((V[act] ** 2).mean()); q = np.arange(len(V)) / SR; deep = np.interp(q, [45.8, 46.4, 52.0, 52.3, 62.9, 63.0, 64.0, 64.2], [0, 1, 1, 0, 0, .45, .45, 0]); v2 = np.stack([V, V], 1); voice = v2 + conv(v2, small) * .15 + conv(v2 * deep[:, None], big) * .15 + conv(v2 * (1 - deep)[:, None], big) * .055
# ---------- balance: music and effects bow to the voice ----------
speak = np.clip((follow(V, .03, .38) + 44) / 14, 0, 1); lookahead = int(.09 * SR); speak = np.maximum(speak, np.roll(speak, -lookahead)); base = np.interp(x, [0, 8.6, 8.75, 10.5, 10.6, 11.3, 11.9, 23.7, 24.0, 25.2, 25.5, 27.8, 28.3, 28.7, 39, 45.7, 52.3, 52.36, 53.0, 53.4, 63.9, 64.4, 67.3, 67.8, 69.7, 69.8, 70.3, 70.8, 84.7, 85.4, 87.2, 88, 92, 93.6, 101], [-6.5, -6, -9.5, -9.5, -3.5, -4.5, -9.5, -9.5, -6.5, -6.5, -9.5, -8.5, -7.5, -8.5, -8.2, -8.2, -8.2, -6.0, -6.5, -8.0, -8.0, -4.0, -4.0, -7.5, -7.5, -4.0, -5.0, -8.0, -8.0, -5.5, -5.5, -5, -3, 1.5, 1.5])
free = np.zeros(N) # moments that belong to the music alone
for a, b in ((10.56, 11.45), (52.3, 53.02), (64.2, 67.6), (69.74, 70.32), (84.9, 87.9), (92.4, 101.2)): free = np.maximum(free, np.clip(np.minimum((x - a) / .06, (b - x) / .16), 0, 1))
speak[:N] *= 1 - .85 * free
dip = np.interp(x, [0, 8.7, 28, 52.3, 52.4, 87, 88], [-4.5, -6.5, -8.0, -7.0, -10.5, -10.0, -5.0]); music *= 10 ** ((base + dip * speak[:N]) / 20)[:, None]; carve = np.stack([filt(music[:, i], 900, 4200, 1) for i in range(2)], 1); music -= carve * (.45 * speak[:N])[:, None]
fx[:N] *= 10 ** (-8.5 * speak[:N] / 20)[:, None]; mix = music + fx[:N] + voice[:N]
stems = {'music-cut': music, 'effects': fx[:N], 'voice': voice[:N]}
for n, s in stems.items(): sf.write(f'out/{n}.wav', s.astype('float32'), SR, subtype='FLOAT')
mix = filt(mix, 24); sf.write('out/mix.wav', mix.astype('float32'), SR, subtype='FLOAT')
import subprocess, re
def lufs(f): o = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr.split('Summary:')[1]; return [float(re.search(p, o).group(1)) for p in (r'I:\s+(-?[\d.]+)', r'LRA:\s+(-?[\d.]+)', r'Peak:\s+(-?[\d.]+)')]
gain = -14 - lufs('out/mix.wav')[0]
for _ in range(3):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'out/mix.wav', '-af', f'volume={gain:.3f}dB,aresample=192000,alimiter=limit={db(-1.3):.4f}:attack=3:release=70:level=disabled:latency=1,aresample=48000', '-c:a', 'pcm_s24le', 'out/master.wav'], check=True); m1 = lufs('out/master.wav'); gain += -14 - m1[0]
print('master', dict(zip(('LUFS', 'range', 'true peak'), m1)), 'gain', round(gain, 1))
# ---------- does every phrase stand clear of everything else? ----------
kw = lambda y: filt(shelf(y, 1500, 4), 60)
bed = kw((music + fx[:N]).mean(1)); vv = kw(voice[:N].mean(1)); worst = []
for name, a, b, at in order: i, j = int(at * SR), int((at + b - a) * SR); worst.append((10 * np.log10((vv[i:j] ** 2).mean() / (bed[i:j] ** 2).mean()), name, round(at, 1)))
worst.sort(); print('voice over bed, dB. lowest:', [(n, a, round(w, 1)) for w, n, a in worst[:9]], 'median', round(np.median([w[0] for w in worst]), 1)); print('peak', round(20 * np.log10(np.abs(mix).max()), 1), 'dBFS')
