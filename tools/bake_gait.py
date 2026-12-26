"""100STYLE Neutral_FW (Ian Mason et al., CC BY 4.0) -> src/foot/gait_data.js
usage: python bake_gait.py Neutral_FW.glb out.js      (engine/ GLB from huggingface.co/datasets/rxr1/100style-glb)

Straight, regular cycles are cut at foot plant, expressed along their own stride and median-averaged. The phase is then
registered to the shoe pitch tracked in the reference clip (REF): one monotone warp of at most 6 % of the
cycle, shared by every channel, so joints stay coordinated.
"""
import json, struct, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.optimize import minimize

b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[20 + n + 8:]; N = J['nodes']
def acc(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; c = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
    return np.frombuffer(B, '<f4', a['count'] * c, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, c).astype(float)
A = J['animations'][0]; tracks = {(c['target']['node'], c['target']['path']): acc(A['samplers'][c['sampler']]['output']) for c in A['channels']}
F = max(len(t) for t in tracks.values()); parent = {c: i for i, x in enumerate(N) for c in x.get('children', [])}; memo = {}
def mat(q):
    x, y, z, w = q.T; return np.stack([1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)], 1).reshape(-1, 3, 3)
def world(i):
    if i not in memo:
        q = tracks.get((i, 'rotation'), np.tile(N[i].get('rotation', [0, 0, 0, 1]), (F, 1))); t = tracks.get((i, 'translation'), np.tile(N[i].get('translation', [0, 0, 0]), (F, 1))); R = mat(q)
        if i in parent: PR, PT = world(parent[i]); R, t = PR @ R, PT + np.einsum('nij,nj->ni', PR, t)
        memo[i] = R, t
    return memo[i]
name = {x.get('name'): i for i, x in enumerate(N)}; P = lambda k: world(name[k])[1]
pel = P('pelvis'); hd = gaussian_filter1d(pel[:, [0, 2]], 20, axis=0); hd = np.gradient(hd, axis=0); hd = np.unwrap(np.arctan2(hd[:, 0], hd[:, 1]))
cycles = []
for s, sign in (('l', 1), ('r', -1)):
    ank, ball, knee, hip = [P(f'{k}_{s}') for k in ('foot', 'ball', 'calf', 'thigh')]
    v = np.linalg.norm(np.gradient(gaussian_filter1d((ank + ball)[:, [0, 2]] / 2, 1.5, axis=0), axis=0), axis=1) * 60
    e = np.diff((v < .30).astype(int)); on, off = np.flatnonzero(e == 1) + 1, np.flatnonzero(e == -1) + 1; st = []
    for a in on:
        z = off[off > a]
        if len(z) and z[0] - a > 12: st.append((st.pop()[0], z[0])) if st and a - st[-1][1] < 8 else st.append((a, z[0]))
    for (a, _), (c, _) in zip(st, st[1:]):
        f = pel[c, [0, 2]] - pel[a, [0, 2]]; d = np.linalg.norm(f); f /= d; sp = d / (c - a) * 60
        if not 66 < c - a < 100 or abs(hd[c] - hd[a]) > np.radians(16) or not .60 < sp < .90: continue
        t = np.linspace(a, c, 101)[:-1]; I = lambda q: np.interp(t, np.arange(F), q); lat = sign * np.array([f[1], -f[0]])
        fw = lambda q: I((q - pel)[:, [0, 2]] @ f); up = lambda q: I(q[:, 1]); tilt = lambda u, l: np.degrees(np.arctan2(fw(u) - fw(l), up(u) - up(l)))
        pitch = np.degrees(np.arctan2(up(ank) - up(ball), fw(ball) - fw(ank))); pitch -= np.median(pitch[12:35]); r = np.radians(pitch)
        # heel point rigidly attached to the ankle joint: 52 mm behind, 66 mm below when the foot is flat
        hx, hy = -.052 * np.cos(r) + -.066 * np.sin(r), .052 * np.sin(r) - .066 * np.cos(r)
        h = up(ank) + hy; h -= np.median(h[12:35])
        cycles.append(dict(pitch=pitch, x=fw(ank) + hx, z=I((ank - pel)[:, [0, 2]] @ lat), clear=h - np.maximum(0, .2 * np.sin(r)), shank=tilt(knee, ank), thigh=tilt(hip, knee), T=(c - a) / 60, v=sp))
C = {k: np.median([c[k] for c in cycles], axis=0) for k in cycles[0]}

# shoe pitch of the reference clip over one cycle, heel strike = 0, degrees, heel up positive (5 % steps)
REF = np.array([-12.8, -8.6, -3.3, 0, 0, 0, .3, .8, 3.2, 6.8, 11.9, 19.9, 28.0, 33.3, 31.8, 27.6, 18.9, 6.7, -9.4, -13.2]); q = np.arange(20) / 20
wrap = lambda y, p: np.interp(np.mod(p, 1), np.arange(101) / 100, np.r_[y, y[0]])
def shift(w, p): return w[0] + w[1] * np.cos(2*np.pi*p) + w[2] * np.sin(2*np.pi*p) + w[3] * np.cos(4*np.pi*p) + w[4] * np.sin(4*np.pi*p)
def err(w):
    y = wrap(C['pitch'], q - shift(w[:5], q)); y = np.where(y > 0, y * w[5], y * w[6])
    return ((y - REF) ** 2).sum() + 4e4 * (w[:5] ** 2).sum() * .02
best = min((minimize(err, np.r_[s0, 0, 0, 0, 0, .56, .62], method='Nelder-Mead', options=dict(maxiter=6000, maxfev=6000)) for s0 in (0, .03, .05)), key=lambda r: r.fun); w = best.x
p = np.arange(100) / 100; src = p - shift(w[:5], p); assert (np.diff(src) > 0).all(), 'warp must stay monotone'
print('cycles', len(cycles), 'T', C['T'].round(3), 'speed', C['v'].round(3), 'stride', (C['T'] * C['v']).round(3)); print('phase shift', shift(w[:5], q).round(3).tolist(), 'up/down', w[5:].round(3)); 
y = wrap(C['pitch'], q - shift(w[:5], q)); print('pitch fit', np.where(y > 0, y * w[5], y * w[6]).round(1).tolist()); print('ref      ', REF.tolist())

# vertical load is not in the capture: standard double-hump ground reaction, stance normalised
STANCE = .62; u = np.clip(p / STANCE, 0, 1); grf = np.where(p < STANCE, np.clip(np.sin(np.pi * u), 0, 1) ** .55 * (1 - .24 * np.exp(-((u - .5) / .16) ** 2)), 0); C['grf'] = grf / grf.max()
out = {}
for k in ('pitch', 'x', 'z', 'clear', 'shank', 'thigh', 'grf'):
    v = C[k] if k == 'grf' else wrap(C[k], src); f = np.fft.rfft(v); f[12:] = 0; v = np.fft.irfft(f, 100)
    if k == 'z': v -= v.mean()
    if k == 'grf': v = np.clip(v, 0, 1)
    out[k] = v.round(5).tolist()
open(sys.argv[2], 'w').write('// 100STYLE Neutral_FW, Ian Mason et al., CC BY 4.0. Generated by tools/bake_gait.py\n'
    f'export const STANCE = {STANCE}, PERIOD = {C["T"]:.4f}, SPEED = {C["v"]:.4f}, SHOE_UP = {w[5]:.3f}, SHOE_DOWN = {w[6]:.3f};\nexport const GAIT = ' + json.dumps(out) + ';\n')
