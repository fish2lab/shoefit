"""The film's sound: python tools/score.py cues.json out.wav [salamander dir]
Mussorgsky, Promenade from Pictures at an Exhibition (1874): one note a step, eleven steps to the phrase, which is how the film is cut.
Played on the Salamander Grand (Alexander Holm, CC BY 3.0); steps, water, parts and lamp are synthesised from the picture's own cue list, so they cannot drift."""
import glob, json, re, sys
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

SR = 48000; film = json.loads(Path(sys.argv[1]).read_text()); B = film['beat']; AT = {q['id']: round(q['t'] / film['beat']) for q in film['shots']}; F, C, X, W, L, END = (*(AT[k] for k in ('foot', 'swap1', 'scan', 'splash', 'leave')), round(film['seconds'] / film['beat'])); N = int((film['seconds'] + 1) * SR); rng = np.random.default_rng(5)
HOME = Path(sys.argv[3]) if len(sys.argv) > 3 else Path.home() / 'Downloads/salamander'
band = lambda x, lo, hi, o=2: sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
low = lambda x, f: sosfilt(butter(2, f, fs=SR, output='sos'), x)
T = lambda d: np.arange(int(d * SR)) / SR
dry, hall, foley = (np.zeros((N, 2)) for _ in range(3))
def put(bus, t, x, g=1.0, pan=0.0):
    i = int(t * SR); x = x if x.ndim == 2 else np.stack([x * np.sqrt((1 - pan) / 2), x * np.sqrt((1 + pan) / 2)], 1)
    j = max(0, -i); x = x[j:max(j, N - i)]; i = max(0, i); bus[i:i + len(x)] += x * g

# ---- piano
KEY = {}; 
for f in glob.glob(str(HOME / 'v3/**/*.wav'), recursive=True):
    k = re.match(r'([A-G]#?)(\d)v(\d+)\.wav$', Path(f).name)
    if k: KEY[12 * (int(k[2]) + 1) + 'C C# D D# E F F# G G# A A# B'.split().index(k[1]), int(k[3])] = f
KEYS = sorted({k for k, _ in KEY}); cache = {}
def sample(n, v):
    k = min(KEYS, key=lambda q: abs(q - n)); lay = int(np.clip(round(v / 127 * 16), 1, 16))
    if (n, lay) not in cache:
        a, sr = sf.read(KEY[k, lay], always_2d=True, dtype='float32', frames=48000 * 12); t = np.arange(int(len(a) / (r := 2 ** ((n - k) / 12) * sr / SR)) - 2) * r; i = t.astype(int); u = (t - i)[:, None].astype(np.float32)
        p0, p1, p2, p3 = (a[np.clip(i + o, 0, len(a) - 1)] for o in (-1, 0, 1, 2)); a = p1 + .5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)))
        s = np.abs(a).max(1); cache[n, lay] = a[max(0, int(np.argmax(s > s.max() * .02)) - 60):]
    return cache[n, lay], v / 127 / (lay / 16)
P = {n: 12 * (int(n[-1]) + 1) + dict(C=0, Db=1, D=2, Eb=3, E=4, F=5, Gb=6, G=7, Ab=8, A=9, Bb=10, B=11)[n[:-1]] for n in (a + str(o) for a in 'C Db D Eb E F Gb G Ab A Bb B'.split() for o in range(9))}
def play(beat, names, length, vel, roll=0.0, release=.28):
    """notes as 'Bb4 D5'; length in beats, as long as key or pedal holds them"""
    for i, n in enumerate(names.split()):
        v = float(np.clip(vel + rng.normal(0, 1.6) + (4 if i == len(names.split()) - 1 else 0), 8, 118)); a, g = sample(P[n], v); L = min(len(a), int((length * B + release) * SR)); x = a[:L] * g; f = min(L, int(release * SR)); x = x.copy()
        x[-f:] *= (np.cos(np.linspace(0, np.pi, f)) * .5 + .5)[:, None]; put(dry, beat * B + i * roll + abs(rng.normal(0, .004)), x, 1.0)
THEME = [('G4', 1), ('F4', 1), ('Bb4', 1), ('C5', .5), ('F5', .5), ('D5', 1), ('C5', .5), ('F5', .5), ('D5', 1), ('Bb4', 1), ('C5', 1), ('G4', 1), ('F4', 1)]

def pad(names, t, d, g, bright=900):                      # bowed glass: detuned sines under a slow filter
    x = np.zeros((int(d * SR), 2)); tt = T(d)
    for n in names.split():
        f = 440 * 2 ** ((P[n] - 69) / 12)
        for k, a in ((1, 1), (2, .35), (3, .12)):
            for c in (0, 1): x[:, c] += a * min(1, bright / (f * k)) * sum(np.sin(2 * np.pi * f * k * (1 + e) * tt + rng.uniform(0, 6.3)) for e in (-.0016, .0004, .0019)) / 3
    put(hall, t, x * (np.minimum(1, tt / min(1.6, d * .35)) * np.clip((d - tt) / min(1.8, d * .4), 0, 1))[:, None], g)
def bell(n, t, g, pan=0., dur=2.2):                       # celesta
    f = 440 * 2 ** ((P[n] - 69) / 12); tt = T(dur); put(hall, t, (np.sin(2 * np.pi * f * tt + .7 * np.exp(-tt / .035) * np.sin(2 * np.pi * f * tt)) + .14 * np.sin(4 * np.pi * f * tt) * np.exp(-tt / .15)) * np.exp(-tt / (.55 * (523 / f) ** .4)) * np.minimum(1, tt / .003), g, pan)

# 0-12  the lamp, an empty shoe: open fifths, the head of the tune asked once
pad('Bb2 F3', 0.5, 5.2, .030); pad('Eb3 Bb3', 2.8 * 1 + 1.6, 4.6, .026); pad('F2 C3 G3', 7.4 * B * 1.0, 4.4, .030)
play(4, 'Bb3 F4', 3, 34, .03); play(5, 'C5', 1, 32); play(5.5, 'F5', 2.5, 36); play(6, 'G3 D4', 2.6, 33, .03); play(7, 'D5', 2, 34)
play(8, 'Eb3 Bb3 G4', 3.4, 36, .04); play(10, 'F2 C3 A3 Eb4', 2.0, 40, .04)
# 12-23  first statement, alone, as in the score
b = 12
for n, d in THEME: play(b, n, d, 68 if n in ('F5', 'D5') else 63, release=.20); b += d
for q, n in ((17, 'Bb2'), (21, 'F2')): play(q, n, 1.6, 34)
# the foot without a shoe: the same tune an octave up over one held fifth, nothing underneath it moving
pad('Bb2 F3', F * B - .1, 4.6, .030, 700); pad('Bb2 F3 D4', (F + 6) * B - .4, 4.6, .032, 900); b = F
for n, d in THEME: play(b, n[:-1] + str(int(n[-1]) + 1), d, 44 if n in ('F5', 'D5') else 39, release=.40); b += d
for q, n in ((0, 'Bb2 F3'), (4, 'Bb2 F3'), (6, 'Bb2 F3 D4'), (9, 'Eb3 Bb3')): play(F + q, n, 2.4, 33, .03, release=.5)
play(F + 11, 'F2 C3 A3 Eb4', 1, 44, .03)
# second statement, in chords; the change of clothes
CH = [(0, 'G2 G3 Bb3 D4 G4'), (1, 'D2 A2 F3 A3 F4'), (2, 'G2 D3 G3 Bb3 D4 Bb4'), (3, 'F2 F3 A3 C4 F4 C5'), (3.5, 'A3 F4 F5'), (4, 'Bb1 Bb2 F3 Bb3 F4 D5'), (5, 'A1 A2 F3 C4 F4 C5'), (5.5, 'A3 F4 F5'), (6, 'Bb1 Bb2 F3 Bb3 F4 D5'), (7, 'G1 G2 D3 G3 D4 Bb4'), (8, 'F1 F2 C3 A3 F4 C5'), (9, 'C2 C3 G3 Bb3 E4 G4'), (10, 'F1 F2 C3 F3 A3 C4 F4')]
for i, (q, c) in enumerate(CH): play(C + q, c, (CH[i + 1][0] - q) if i + 1 < len(CH) else 1.0, 60 + q * 1.9, .004, release=.16)
# through the leather: no weight on anything
pad('Eb2 Bb2 G3 D4', X * B - .1, 3.6, .036, 700); pad('C3 G3 Bb3 Eb4', (X + 3.8) * B, 2.9, .034, 800); pad('F2 C3 G3 Bb3 Eb4', (X + 6.7) * B, 3.6, .042, 1100)
play(X, 'Eb2 Bb2', 4, 46); play(X + 4, 'C2 G2', 3, 42); play(X + 7, 'F1 F2', 4, 44)
ARP = ['Bb5 G5 D6 F6'.split(), 'Bb5 G5 Eb6 D6'.split(), 'C6 G5 Eb6 F6'.split()]
for i in range(44):
    q = i / 4; a = ARP[0 if q < 4 else 1 if q < 7 else 2]; bell(a[i % 4], (X + q) * B, .030 * (.55 + .45 * (i % 4 == 0)) * (1 + .6 * (q > 7) * (q - 7) / 4), .5 * np.sin(i * 1.3))
for i, (n, d) in enumerate([('G4', 1), ('F4', 1), ('Bb4', 1), ('C5', 1)]): play(X + 7 + i, n, 1, 44 + 5 * i)
for i in range(4): play(X + 7 + i, 'F2 C3', .5, 36 + 6 * i, release=.12)
# water. The foot comes down one beat in and time stops; the tune comes back when time does
pad('Eb2 Bb2 F3 G3 D4', (W + 1) * B - .05, 4.4, .052, 620); play(W + 1, 'Eb1 Eb2 Bb2', 5, 66)
for n, q in (('D6', 1.6), ('Bb5', 2.2), ('G5', 2.9), ('F5', 3.7)): play(W + q, n, 3, 30)
b = W + 5
for (n, d), h in zip(THEME[6:], ('F2 C3 A3', '', 'Bb2 F3 Bb3', 'G2 D3 G3', 'Eb2 Bb2 G3', 'C3 G3 Bb3', 'F2 C3 A3')):
    play(b, n, d, 52, release=.35)
    if h: play(b, h, 1, 38, .02, release=.35)
    b += d
# it walks off; home
for q, n, h in ((0, 'G4', 'Eb2 Bb2 G3'), (1, 'F4', 'D2 A2 F3'), (2, 'Bb4', 'G2 D3 Bb3')): play(L + q, n, 1, 46 - q * 3, release=.5); play(L + q, h, 1, 34, .02, release=.5)
play(L + 3, 'Eb2 Bb2 G3 C4', 1.6, 32, .04, release=.7); play(L + 3, 'C5', .5, 40); play(L + 3.5, 'F5', 1, 42, release=.6)
play(L + 4.5, 'Bb1 F2 Bb2 D3 F3 C4 D5', 6, 38, .055, release=1.2); pad('Bb2 F3 C4 D4', (L + 4.4) * B, 3.6, .030, 700)

# ---- foley
def modes(fs, taus, amps, d): tt = T(d); return sum(a * np.sin(2 * np.pi * f * tt) * np.exp(-tt / k) for f, k, a in zip(fs, taus, amps))
def step(c):
    r = rng.uniform(.97, 1.03); loafer = c.get('shoe') == 'loafer'; d = .16; n = rng.standard_normal(int(d * SR)); tt = T(d)
    if c.get('shoe') == 'none':      # skin or knit on a hard floor: no knock, a low soft pat and a brush of air
        x = modes(np.array([92, 171]) * r, [.034, .016], [1, .45], d) + band(n, 260, 1700) * np.exp(-tt / .012) * .40; g = .085 if c['name'] == 'heel' else .045
    elif c['name'] == 'heel': x = modes(np.array([148, 392, 910, 1720]) * r * (.82 if loafer else 1), [.030, .018, .009, .005], [1, .75, .42, .22], d) + band(n, 900, 5200) * np.exp(-tt / .0028) * 1.3; g = .15
    else: x = modes(np.array([110, 260]) * r, [.026, .014], [1, .4], d) * .8 + band(n, 500, 2600) * np.exp(-np.abs(tt - .006) / .008) * .55; g = .055
    return x * np.minimum(1, tt / .0006), g
def water(d, k, slow=1.0):                                 # a hiss of spray and a handful of closing bubbles
    tt = T(d); x = band(rng.standard_normal(len(tt)), 1400 / slow ** .5, 9000 / slow ** .4) * np.exp(-tt / (d * .22)) * np.minimum(1, tt / (.004 * slow)) * .5
    for _ in range(int(k)):
        s = rng.uniform(.01, .6) * d; f = rng.uniform(500, 2300) / slow ** .8; q = T(min(d - s, .09 * slow)); y = np.sin(2 * np.pi * f * (q + 1.6 * q * q / slow)) * np.exp(-q / (.016 * slow)) * np.minimum(1, q / .001); i = int(s * SR); x[i:i + len(y)] += y * rng.uniform(.08, .30)
    return x
for c in film['cues']:
    t, name = c['t'], c['name']; pan = .10 if c.get('near') else -.22
    if name in ('heel', 'toe'):
        if c['slow'] < .2: continue
        x, g = step(c); far = .62 if not c.get('near') else 1; quiet = .55 if c['shot'] in ('scan', 'gap') else 1
        if c['shot'] == 'march':
            for _ in range(9): y, _g = step({**c, 'shoe': rng.choice(['loafer', 'maryjane'])}); put(foley, t + rng.normal(0, .007), y, g * .36, rng.uniform(-.8, .8))
        else: put(foley, t, x, g * far * quiet, pan)
        if c['wet'] and name == 'heel': put(foley, t, water(.42, 9), .10 * far, pan)
        elif c['shot'] in ('ripple', 'beads', 'cross', 'leave') and name == 'heel': put(foley, t, water(.16, 1), .04 * far, pan)
    elif name == 'tap': put(foley, t, modes([520 + 700 * c['k'], 1330 + 900 * c['k'], 210], [.020, .010, .03], [1, .5, .6], .14), .055, .5 * c['k'] - .3)
    elif name == 'sweep':
        d = c['k'] + .5; tt = T(d); e = np.sin(np.pi * np.clip(tt / d, 0, 1)) ** 1.5; put(hall, t - .15, (band(rng.standard_normal(len(tt)), 2600, 9500) * .30 + .10 * sum(np.sin(2 * np.pi * np.cumsum(f * (1 + .5 * tt / d)) / SR) for f in (932, 1398, 1864))) * e, .055)
    elif name == 'splash':
        put(foley, t, modes([62, 118, 240], [.22, .10, .04], [1, .5, .3], 1.0), .30); put(foley, t, water(.5, 16), .14); put(hall, t, water(2.4, 34, 5.0), .15)
tt = T(1.6); n = rng.standard_normal(len(tt)); put(foley, .22, .55 * band(n * (np.exp(-tt / .0018) + .55 * np.exp(-np.abs(tt - .011) / .0014)), 900, 4800) + .5 * np.sin(2 * np.pi * np.cumsum(46 + 52 * np.exp(-tt / .035)) / SR) * np.exp(-tt / .13), .22)      # the switch

def room(d, tau, lo, hi): tt = T(d); ir = band(rng.standard_normal((len(tt), 2)).T, lo, hi).T * (np.exp(-tt / tau) * np.minimum(1, tt / .015))[:, None]; return ir / np.sqrt((ir ** 2).sum(0))
wet = lambda x, ir: np.stack([fftconvolve(x[:, c], ir[:, c])[:N] for c in (0, 1)], 1)
big, small = room(3.2, .62, 160, 5200), room(.7, .11, 220, 6500)
mix = dry * .62 + wet(dry, big) * .15 + hall * .8 + wet(hall, big) * .45 + 2.1 * (foley + wet(foley, small) * .30 + wet(foley, big) * .10)
end = int(film['seconds'] * SR); mix = mix[:end]; f = int(1.4 * SR); mix[-f:] *= (np.cos(np.linspace(0, np.pi, f)) * .5 + .5)[:, None]
mix = sosfilt(butter(2, 28, 'high', fs=SR, output='sos'), mix, axis=0); k = .85 / np.abs(mix).max(); sf.write(sys.argv[2], np.tanh(mix * k * 1.35) / np.tanh(1.35) * .86, SR, subtype='PCM_24')
rms = lambda x, a, b: 20 * np.log10(np.sqrt((x[int(a * B * SR):int(b * B * SR)] ** 2).mean()) + 1e-9)
for nme, a, b_ in (('lamp', 0, 12), ('walk', 12, F), ('foot', F, C), ('clothes', C, X), ('leather', X, W), ('water', W, L), ('leave', L, END)): print(f'{nme:8s} mix {rms(mix * k, a, b_):6.1f}  piano {rms(dry[:end] * k * .62, a, b_):6.1f}  pad {rms(hall[:end] * k, a, b_):6.1f}  foley {rms(foley[:end] * k * 2.1, a, b_):6.1f}   peaks: piano {20 * np.log10(np.abs(dry[int(a * B * SR):int(b_ * B * SR)]).max() * k * .62):5.1f}, foley {20 * np.log10(np.abs(foley[int(a * B * SR):int(b_ * B * SR)]).max() * k * 2.1):5.1f}')
