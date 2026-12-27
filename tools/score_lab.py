"""Bespoke soundtrack & synced cinema foley for the Shoefit II Lab Promo Reel.
Usage: uv run --with numpy --with scipy --with soundfile python3 tools/score_lab.py cues_lab.json out.wav [salamander_dir]
Salamander Grand Piano (Alexander Holm, CC BY 3.0) + bowed glass pads + celesta + procedural liquid/buckle/rain/foam/dryer foley.
"""
import glob, json, re, sys
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

SR = 48000
film = json.loads(Path(sys.argv[1]).read_text())
B = film['beat']
AT = {q['id']: q['start'] for q in film['shots']}
TOTAL_BEATS = round(film['seconds'] / B)
N = int((film['seconds'] + 1.5) * SR)
rng = np.random.default_rng(27)
HOME = Path(sys.argv[3]) if len(sys.argv) > 3 else Path.home() / 'Downloads/salamander'

band = lambda x, lo, hi, o=2: sosfilt(butter(o, [max(20, lo), min(SR * 0.48, hi)], 'band', fs=SR, output='sos'), x)
low = lambda x, f: sosfilt(butter(2, min(SR * 0.48, f), 'low', fs=SR, output='sos'), x)
high = lambda x, f: sosfilt(butter(2, max(20, f), 'high', fs=SR, output='sos'), x)
T = lambda d: np.arange(max(1, int(d * SR))) / SR

dry, hall, foley = (np.zeros((N, 2), dtype=np.float64) for _ in range(3))

def put(bus, t, x, g=1.0, pan=0.0):
    i = int(t * SR)
    if x.ndim == 1:
        pan = float(np.clip(pan, -0.95, 0.95))
        x = np.stack([x * np.sqrt((1.0 - pan) * 0.5), x * np.sqrt((1.0 + pan) * 0.5)], 1)
    j = max(0, -i)
    end = min(len(x), N - i)
    if end <= j:
        return
    bus[max(0, i):max(0, i) + (end - j)] += x[j:end] * g

# ---- Salamander Grand Piano loader ----
KEY = {}
for f in glob.glob(str(HOME / 'v3/**/*.wav'), recursive=True):
    k = re.match(r'([A-G]#?)(\d)v(\d+)\.wav$', Path(f).name)
    if k:
        KEY[12 * (int(k[2]) + 1) + 'C C# D D# E F F# G G# A A# B'.split().index(k[1]), int(k[3])] = f
KEYS = sorted({k for k, _ in KEY})
cache = {}

def sample(n, v):
    k = min(KEYS, key=lambda q: abs(q - n))
    lay = int(np.clip(round(v / 127 * 16), 1, 16))
    if (n, lay) not in cache:
        a, sr = sf.read(KEY[k, lay], always_2d=True, dtype='float32', frames=48000 * 10)
        r = (2 ** ((n - k) / 12)) * sr / SR
        t = np.arange(max(4, int(len(a) / r) - 2)) * r
        i = t.astype(int)
        u = (t - i)[:, None].astype(np.float32)
        p0, p1, p2, p3 = (a[np.clip(i + o, 0, len(a) - 1)] for o in (-1, 0, 1, 2))
        a = p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)))
        s = np.abs(a).max(1)
        cache[n, lay] = a[max(0, int(np.argmax(s > s.max() * 0.02)) - 60):]
    return cache[n, lay], v / 127 / (lay / 16)

P = {
    n: 12 * (int(n[-1]) + 1) + dict(C=0, Db=1, D=2, Eb=3, E=4, F=5, Gb=6, G=7, Ab=8, A=9, Bb=10, B=11)[n[:-1]]
    for n in (a + str(o) for a in 'C Db D Eb E F Gb G Ab A Bb B'.split() for o in range(9))
}

def play(beat, names, length, vel, roll=0.0, release=0.35, gain=1.0):
    notes = names.split()
    for i, n in enumerate(notes):
        v = float(np.clip(vel + rng.normal(0, 1.4) + (3 if i == len(notes) - 1 else 0), 10, 112))
        a, g = sample(P[n], v)
        L = min(len(a), int((length * B + release) * SR))
        x = a[:L].copy() * g
        f = min(L, int(release * SR))
        if f > 0:
            x[-f:] *= (np.cos(np.linspace(0, np.pi, f)) * 0.5 + 0.5)[:, None]
        put(dry, beat * B + i * roll + abs(rng.normal(0, 0.003)), x, gain)

def pad(names, beat, dur_beats, g, bright=880):
    d = dur_beats * B
    x = np.zeros((int(d * SR), 2))
    tt = T(d)
    for n in names.split():
        f = 440 * 2 ** ((P[n] - 69) / 12)
        for k, a in ((1, 1.0), (2, 0.32), (3, 0.10)):
            w = a * min(1.0, bright / (f * k))
            for c in (0, 1):
                x[:, c] += w * sum(
                    np.sin(2 * np.pi * f * k * (1 + e) * tt + rng.uniform(0, 6.28))
                    for e in (-0.0017, 0.0005, 0.0018)
                ) / 3.0
    env = np.minimum(1.0, tt / min(1.4, d * 0.35)) * np.clip((d - tt) / min(1.6, d * 0.4), 0, 1)
    put(hall, beat * B, x * env[:, None], g)

def bell(n, beat, g, pan=0.0, dur=2.2):
    f = 440 * 2 ** ((P[n] - 69) / 12)
    tt = T(dur)
    sig = (
        np.sin(2 * np.pi * f * tt + 0.65 * np.exp(-tt / 0.032) * np.sin(2 * np.pi * f * tt))
        + 0.14 * np.sin(4 * np.pi * f * tt) * np.exp(-tt / 0.14)
    ) * np.exp(-tt / (0.58 * (523 / f) ** 0.4)) * np.minimum(1.0, tt / 0.003)
    put(hall, beat * B, sig, g, pan)

# =====================================================================
# MUSICAL SCORE (5 Acts aligned to exact shot boundaries)
# =====================================================================
B_AMBER = AT['amber_open']       # 0
B_JELLY = AT['jelly_walk']       # 5
B_RAIN  = AT['rainbag_mist']     # 10
B_GLASS = AT['glass_under']      # 16
B_FOAM  = AT['foam_press']       # 21
B_WIND  = AT['windshield_night'] # 26
B_POUR  = AT['shoe_pour']        # 32
B_UNB   = AT['shoe_unbuckle']    # 38
B_CRYS  = AT['shoe_crystal']     # 43
B_AMB2  = AT['shoe_amber']       # 46
B_SEAT  = AT['seat_drip']        # 49
B_PUD   = AT['puddle_macro']     # 55
B_FIN   = AT['finale']           # 60

# ---- ACT I (0..16): Translucent Optics & Microclimate — shimmering Gm9 / EbMaj9 / BbMaj9 ----
pad('G2 D3 A3', B_AMBER + 0.2, 6.2, 0.032, 760)
pad('Eb2 Bb2 F3 D4', B_JELLY + 0.2, 6.0, 0.034, 920)
pad('C2 G2 D3 Bb3', B_RAIN, 6.5, 0.032, 720)

play(B_AMBER + 0.5, 'G2 D3 A3 Bb3', 4.5, 40, roll=0.055, release=0.7)
for i, n in enumerate(['D5', 'F5', 'A5', 'Bb5', 'F5', 'D5']):
    bell(n, B_AMBER + 1.0 + i * 0.65, 0.030, pan=-0.35 + i * 0.14)
play(B_AMBER + 2.5, 'F5', 1.5, 44); play(B_AMBER + 4.0, 'D5', 1.2, 42)

play(B_JELLY, 'Eb2 Bb2 G3 D4', 4.8, 46, roll=0.045, release=0.6)
for i, n in enumerate(['G5', 'Bb5', 'D6', 'F6', 'D6', 'Bb5']):
    bell(n, B_JELLY + 0.5 + i * 0.65, 0.034, pan=0.4 - i * 0.15)
play(B_JELLY + 1.5, 'F5', 1.0, 48); play(B_JELLY + 2.5, 'G5', 1.2, 50); play(B_JELLY + 3.8, 'D5', 1.2, 46)

play(B_RAIN, 'C2 G2 Bb3 D4', 3.2, 44, roll=0.05, release=0.6)
play(B_RAIN + 1.5, 'Eb5', 1.4, 46); play(B_RAIN + 3.0, 'F2 C3 A3 Eb4', 3.0, 46, roll=0.045, release=0.6)
play(B_RAIN + 4.0, 'D5', 1.0, 45); play(B_RAIN + 5.0, 'C5', 1.1, 44)

# ---- ACT II (16..32): Glass Pressure, Memory Foam & Nocturnal Rain Windshield ----
pad('D2 A2 E3', B_GLASS, 5.2, 0.038, 620)
play(B_GLASS, 'D2 A2 F3 C4', 2.8, 44, roll=0.04, release=0.7)
play(B_GLASS + 1.5, 'A4', 1.5, 42); play(B_GLASS + 3.0, 'Eb2 Bb2 G3 D4', 2.4, 45, roll=0.04, release=0.7)
bell('A5', B_GLASS + 0.5, 0.032, -0.3); bell('F5', B_GLASS + 2.5, 0.028, 0.3)

pad('C2 G2 D3 Eb4', B_FOAM, 5.4, 0.034, 700)
play(B_FOAM, 'C2 G2 Bb3 D4 Eb4', 2.8, 46, roll=0.035, release=0.6)
play(B_FOAM + 1.0, 'G5', 1.0, 48); play(B_FOAM + 2.0, 'F5', 1.0, 46)
play(B_FOAM + 3.0, 'F2 C3 G3 A3', 2.4, 46, roll=0.035, release=0.6)
play(B_FOAM + 4.0, 'D5', 1.2, 46)

# Windshield midnight jazz-impressionist harmonic sanctuary (EbMaj9 -> Dm9 -> Cm9 -> BbMaj9)
pad('Eb2 Bb2 F3 G3 D4', B_WIND, 6.4, 0.044, 580)
play(B_WIND + 0.0, 'Eb2 Bb2 G3 D4 F4', 2.2, 42, roll=0.06, release=0.9)
play(B_WIND + 1.5, 'Bb4', 1.5, 40, release=0.8)
play(B_WIND + 2.0, 'D2 A2 F3 C4 E4', 2.0, 40, roll=0.06, release=0.9)
play(B_WIND + 3.5, 'A4', 1.2, 38, release=0.8)
play(B_WIND + 4.0, 'C2 G2 Eb3 Bb3 D4', 2.2, 42, roll=0.06, release=0.9)
for i, n in enumerate(['D6', 'C6', 'Bb5', 'G5', 'F5']):
    bell(n, B_WIND + 0.8 + i * 1.05, 0.028, pan=0.45 * np.sin(i * 1.4))

# ---- ACT III (32..49): Solid Interactive Shoes — luminous crisp piano pulse + sparkling arpeggios! ----
pad('Bb2 F3 C4 D4', B_POUR, 6.0, 0.030, 950)
pad('Eb2 Bb2 G3 D4', B_UNB, 5.5, 0.034, 1020)
pad('F2 C3 G3 A3', B_CRYS, 6.2, 0.036, 1100)

MOTIF_3 = [
    (0.0, 'Bb2 F3 Bb3 D4', 1.5, 58), (0.5, 'F5', 0.5, 56), (1.0, 'D5', 1.0, 58),
    (1.5, 'G2 D3 Bb3 F4', 1.5, 58), (2.0, 'C5', 0.5, 56), (2.5, 'D5', 0.5, 60),
    (3.0, 'Eb2 Bb2 G3 D4', 1.5, 60), (3.5, 'F5', 0.5, 62), (4.0, 'G5', 1.0, 64),
    (4.5, 'F2 C3 A3 Eb4', 1.5, 60), (5.0, 'F5', 1.0, 62), (5.5, 'D5', 0.5, 58),
]
for dt_b, n, l, v in MOTIF_3:
    play(B_POUR + dt_b, n, l, v, roll=0.012 if ' ' in n else 0.0, release=0.28)
for i in range(12):
    bell(['D6', 'Bb5', 'F6', 'C6'][i % 4], B_POUR + i * 0.5, 0.025, pan=0.4 * np.sin(i * 1.1))

# Unbuckle shot (38..43): crisp lift right on the buckle click (~t=0.85s = +1.2 beats)
play(B_UNB + 0.0, 'Eb2 Bb2 G3 D4', 2.0, 56, roll=0.02)
play(B_UNB + 1.2, 'Bb5', 1.6, 66, release=0.5)
bell('Bb6', B_UNB + 1.2, 0.045, pan=0.15)
play(B_UNB + 2.0, 'D2 A2 F3 C4', 1.5, 56, roll=0.02)
play(B_UNB + 3.0, 'G5', 1.0, 60); play(B_UNB + 3.5, 'F5', 1.0, 58)
play(B_UNB + 4.0, 'C2 G2 Eb3 Bb3', 1.4, 58, roll=0.02)

# Crystal & Amber Solid Shoes (43..49): sparkling jewel celesta cascade + radiant chords
play(B_CRYS + 0.0, 'Eb2 Bb2 G3 D4 F4', 3.0, 62, roll=0.025, release=0.45)
play(B_CRYS + 1.5, 'Bb5', 1.2, 62); play(B_CRYS + 2.5, 'C6', 0.8, 64)
play(B_AMB2 + 0.0, 'F2 C3 A3 E4 G4', 3.0, 64, roll=0.025, release=0.45)
play(B_AMB2 + 1.0, 'A5', 1.0, 62); play(B_AMB2 + 2.0, 'G5', 1.0, 60)
for i in range(12):
    bell(['F6', 'D6', 'Bb5', 'G6', 'C6', 'A5'][i % 6], B_CRYS + i * 0.5, 0.034, pan=-0.5 + (i % 6) * 0.2)

# ---- ACT IV (49..60): Slowed Seated Swing & Crescent Puddles — tender lyrical breathing ----
pad('G2 D3 Bb3 F4', B_SEAT, 6.2, 0.036, 760)
pad('Eb2 Bb2 F3 G3', B_PUD, 5.2, 0.038, 720)
for dt_b, n, l, v in [
    (0.0, 'G2 D3 Bb3', 2.0, 48), (0.5, 'D5', 1.5, 50), (2.0, 'F5', 1.2, 52),
    (3.0, 'Eb2 Bb2 G3', 2.0, 48), (3.5, 'D5', 1.5, 50), (5.0, 'C5', 1.2, 48),
    (6.0, 'C2 G2 Eb3 Bb3', 2.5, 48), (7.0, 'D5', 1.5, 50),
    (8.5, 'F2 C3 A3 Eb4', 2.5, 46), (9.5, 'C5', 1.5, 46),
]:
    play(B_SEAT + dt_b, n, l, v, roll=0.035 if ' ' in n else 0.0, release=0.55)

# ---- ACT V (60..68): Finale — luminous warm resolution into silence ----
pad('Eb2 Bb2 G3 D4', B_FIN, 3.2, 0.036, 740)
pad('Bb1 F2 Bb2 D3 C4', B_FIN + 2.6, 5.6, 0.034, 680)
play(B_FIN + 0.0, 'Eb2 Bb2 G3 D4', 2.2, 46, roll=0.045, release=0.7)
play(B_FIN + 1.0, 'G4', 1.2, 46); play(B_FIN + 2.0, 'F2 C3 A3 Eb4', 1.4, 44, roll=0.045, release=0.7)
play(B_FIN + 2.5, 'C5', 0.8, 44); play(B_FIN + 3.0, 'F5', 1.0, 46, release=0.8)
play(B_FIN + 3.6, 'Bb1 F2 Bb2 D3 F3 C4 D5', 5.2, 42, roll=0.065, release=1.4)
bell('D6', B_FIN + 4.0, 0.026, pan=0.0, dur=3.0)

# =====================================================================
# PROCEDURAL CINEMA FOLEY (synced to exact cue timestamps)
# =====================================================================
def modes(fs, taus, amps, d):
    tt = T(d)
    return sum(a * np.sin(2 * np.pi * f * tt) * np.exp(-tt / k) for f, k, a in zip(fs, taus, amps))

def foley_step(c):
    r = rng.uniform(0.97, 1.03)
    d = 0.16
    n = rng.standard_normal(int(d * SR))
    tt = T(d)
    if c['name'] == 'heel':
        x = modes(np.array([156, 410, 940, 1780]) * r, [0.026, 0.015, 0.008, 0.004], [1.0, 0.70, 0.38, 0.20], d) \
            + band(n, 950, 5200) * np.exp(-tt / 0.0025) * 1.15
        g = 0.11
    else:
        x = modes(np.array([115, 270]) * r, [0.022, 0.012], [0.8, 0.35], d) \
            + band(n, 500, 2600) * np.exp(-np.abs(tt - 0.005) / 0.007) * 0.45
        g = 0.042
    return x * np.minimum(1.0, tt / 0.0006), g

def foley_squirt(strength=1.0):
    # Pressurized ~2 mL water-gun micro-jet hiss (0..130ms) + glossy viscous splash/plop (150..380ms)
    d = 0.46
    tt = T(d)
    n = rng.standard_normal(len(tt))
    jet = band(n, 1800, 7600) * np.exp(-np.abs(tt - 0.055) / 0.036) * np.minimum(1.0, tt / 0.006) * 0.55
    plop_t = np.maximum(0.0, tt - 0.145)
    plop_env = (tt >= 0.145) * np.exp(-plop_t / 0.042) * np.minimum(1.0, plop_t / 0.003)
    # Rising pitch liquid bubble chirp + soft low wet thud
    f_chirp = 360 + 680 * (1.0 - np.exp(-plop_t / 0.028))
    plop = (np.sin(2 * np.pi * np.cumsum(f_chirp) / SR) * 0.42 + band(n, 420, 2200) * 0.38) * plop_env
    return (jet + plop) * strength

def foley_drip(strength=1.0):
    d = 0.24
    tt = T(d)
    f = 580 + 1350 * (1.0 - np.exp(-tt / 0.022))
    env = np.exp(-tt / 0.030) * np.minimum(1.0, tt / 0.0015)
    bub = np.sin(2 * np.pi * np.cumsum(f) / SR) * env * 0.52
    splash = band(rng.standard_normal(len(tt)), 1200, 5200) * np.exp(-tt / 0.018) * 0.18
    return (bub + splash) * strength

def foley_buckle():
    d = 0.22
    tt = T(d)
    n = rng.standard_normal(len(tt))
    # Crisp brass 6-petal buckle unlatch click + leather strap flick
    metal = modes([1460, 2940, 4680, 6920], [0.024, 0.016, 0.010, 0.006], [0.65, 0.90, 0.55, 0.30], d)
    leather = band(n, 380, 2100) * np.exp(-np.abs(tt - 0.018) / 0.012) * 0.42
    return (metal + leather) * np.minimum(1.0, tt / 0.0005)

def foley_dryer(dur=1.6):
    tt = T(dur)
    n = rng.standard_normal(len(tt))
    env = np.sin(np.pi * np.clip(tt / dur, 0, 1)) ** 1.3
    air = (band(n, 480, 3400) * 0.45 + band(n, 160, 480) * 0.30) * env
    hum = np.sin(2 * np.pi * 185 * tt) * 0.06 * env
    return air + hum

def foley_steam(dur=3.4):
    tt = T(dur)
    n = rng.standard_normal(len(tt))
    env = np.sin(np.pi * np.clip(tt / dur, 0, 1)) ** 1.4
    return band(n, 900, 4800) * env * 0.22

def foley_rain(dur=4.2):
    tt = T(dur)
    n = rng.standard_normal(len(tt))
    env = np.minimum(1.0, tt / 0.35) * np.minimum(1.0, (dur - tt) / 0.45)
    # Soft cabin muffled rain wash + discrete tiny glass tap droplets
    wash = (band(n, 600, 4200) * 0.22 + low(n, 220) * 0.12) * env
    out = np.stack([wash, wash * 0.95], 1)
    for _ in range(38):
        s = rng.uniform(0.05, dur - 0.15)
        f = rng.uniform(900, 3200)
        q = T(0.045)
        drop = np.sin(2 * np.pi * f * (q + 0.8 * q * q)) * np.exp(-q / 0.007) * rng.uniform(0.04, 0.14)
        pan = rng.uniform(-0.75, 0.75)
        i = int(s * SR)
        L = min(len(drop), len(out) - i)
        if L > 0:
            out[i:i + L, 0] += drop[:L] * np.sqrt((1 - pan) * 0.5)
            out[i:i + L, 1] += drop[:L] * np.sqrt((1 + pan) * 0.5)
    return out

def foley_soft_lift(dur=1.4, bright=1100):
    tt = T(dur)
    n = rng.standard_normal(len(tt))
    env = np.sin(np.pi * np.clip(tt / dur, 0, 1)) ** 1.6
    return band(n, 160, bright) * env * 0.26

for c in film['cues']:
    t, name, k = c['t'], c['name'], c.get('k', 1.0)
    if name in ('heel', 'toe'):
        x, g = foley_step(c)
        put(foley, t, x, g * (0.65 if not c.get('near') else 1.0), 0.12 if c.get('near') else -0.18)
    elif name == 'lamp':
        tt = T(1.2); n = rng.standard_normal(len(tt))
        sw = 0.55 * band(n * (np.exp(-tt / 0.0018) + 0.55 * np.exp(-np.abs(tt - 0.011) / 0.0014)), 900, 4800) \
             + 0.45 * np.sin(2 * np.pi * np.cumsum(48 + 50 * np.exp(-tt / 0.035)) / SR) * np.exp(-tt / 0.12)
        put(foley, t, sw, 0.20, 0.0)
    elif name == 'dryer':
        put(foley, t, foley_dryer(k), 0.16, 0.15)
    elif name == 'steam':
        put(foley, t, foley_steam(k), 0.10, -0.05)
    elif name == 'glass_lift':
        put(foley, t, foley_soft_lift(k, 1600), 0.14, 0.0)
    elif name == 'foam_lift':
        put(foley, t, foley_soft_lift(k, 750), 0.16, 0.05)
    elif name == 'rain':
        put(foley, t, foley_rain(k), 0.24)
    elif name == 'squirt':
        put(foley, t, foley_squirt(k), 0.20, rng.uniform(-0.18, 0.24))
    elif name == 'buckle':
        put(foley, t, foley_buckle(), 0.24, 0.12)
    elif name == 'drip':
        put(foley, t, foley_drip(k), 0.20, rng.uniform(-0.15, 0.15))

# ---- Convolution reverb & mastering ----
def room(d, tau, lo, hi):
    tt = T(d)
    ir = band(rng.standard_normal((len(tt), 2)).T, lo, hi).T * (np.exp(-tt / tau) * np.minimum(1.0, tt / 0.015))[:, None]
    return ir / np.sqrt((ir ** 2).sum(0) + 1e-12)

wet_conv = lambda x, ir: np.stack([fftconvolve(x[:, c], ir[:, c])[:N] for c in (0, 1)], 1)
big, small = room(3.2, 0.65, 150, 5200), room(0.7, 0.11, 200, 6400)

mix = (
    dry * 0.64 + wet_conv(dry, big) * 0.18
    + hall * 0.82 + wet_conv(hall, big) * 0.45
    + 1.95 * (foley + wet_conv(foley, small) * 0.30 + wet_conv(foley, big) * 0.08)
)
end = int(round(film['seconds'] * SR))
mix = mix[:end]
fade_n = int(1.3 * SR)
mix[-fade_n:] *= (np.cos(np.linspace(0, np.pi, fade_n)) * 0.5 + 0.5)[:, None]
mix = high(mix, 26)
k_norm = 0.85 / (np.abs(mix).max() + 1e-9)
out = np.tanh(mix * k_norm * 1.32) / np.tanh(1.32) * 0.86
sf.write(sys.argv[2], out, SR, subtype='PCM_24')
print(f"Wrote {sys.argv[2]}: {len(out)/SR:.2f}s @ {SR}Hz, peak={np.abs(out).max():.3f}, cues={len(film['cues'])}")
