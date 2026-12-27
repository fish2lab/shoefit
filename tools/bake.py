"""Bake foot / sock / shoe geometry for the runtime.
usage: python bake.py <workdir with body2.npz body3.npz> <out dir>
Space: metres, Y up, Z toward the toes, X lateral (LEFT foot; the right one is mirrored at runtime).
"""
import sys, os
import pack
from anatomy import shape34, dimensions
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, map_coordinates, gaussian_filter1d
from skimage.measure import marching_cubes, find_contours

W, OUT = sys.argv[1:3]
WORKERS = 18      # shared out between the parts below
sstep = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
norm = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)

def vnormals(v, f):
    n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3): np.add.at(n, f[:, i], fn)
    return norm(n)

def compact(v, f, *att):
    u, inv = np.unique(f, return_inverse=True)
    return (v[u], inv.reshape(f.shape)) + tuple(a[u] for a in att)

# ---------------------------------------------------------------- foot + leg
YMAX = 0.60
def load_leg(L, rot=None):
    d = np.load(f'{W}/body{L}.npz'); v = d['v'].astype(float); q = d['f']
    v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    keep = ((v[:, 1] < YMAX) & (v[:, 0] > 0.0))[q].all(1); q = q[keep]
    f = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); f = f[(f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    v, f = compact(v, f)
    if rot is None:
        heel = v[(v[:, 1] < .03) & (v[:, 2] < v[:, 2].min() + .03 + 0)]
        low = v[v[:, 1] < .03]; heel = low[low[:, 2] < low[:, 2].min() + .025]
        ball = low[abs(low[:, 2] - (low[:, 2].min() + .165)) < .01]
        a = (heel.max(0) + heel.min(0)) / 2; b = (ball.max(0) + ball.min(0)) / 2
        th = np.arctan2(b[0] - a[0], b[2] - a[2]); rot = (th, a[0], low[:, 2].min(), low[:, 1].min(), a[2])
    th, ax, zmin, ymin, az = rot
    x, z = v[:, 0] - ax, v[:, 2] - az
    v = np.stack([x * np.cos(th) - z * np.sin(th), v[:, 1] - ymin, x * np.sin(th) + z * np.cos(th)], 1)
    return v, f, rot

skin_v, skin_f, ROT = load_leg(2)
hi_v, hi_f, _ = load_leg(3, ROT)
low = skin_v[skin_v[:, 1] < .06]; z0 = low[:, 2].min()
skin_v[:, 2] -= z0; hi_v[:, 2] -= z0
# Bring the leg into the working frame first. Fit the foot landmarks after levelling.
k34 = .220 / skin_v[skin_v[:, 1] < .06][:, 2].max()
def scale_leg(v):
    t = sstep(.05, .16, v[:, 1]); return np.stack([v[:, 0] * (k34 * 1.055 * (1 - t) + k34 * 1.02 * t), v[:, 1] * k34 * 1.02, v[:, 2] * (k34 * (1 - t) + k34 * 1.02 * t)], 1)
skin_v, hi_v = scale_leg(skin_v), scale_leg(hi_v); print('scale', k34)
LEN = skin_v[skin_v[:, 1] < .06][:, 2].max(); # the source body stands with its heels slightly raised: level heel and ball before anything else
def bottom(v, a, b): q = v[(v[:, 2] > a) & (v[:, 2] < b) & (v[:, 1] < .06)]; k = q[:, 1].argmin(); return q[k]
hb, bb = bottom(skin_v, .015, .06), bottom(skin_v, .14, .175); LEVEL = np.arctan2(hb[1] - bb[1], bb[2] - hb[2]); print('level deg', np.degrees(LEVEL), hb, bb)
print('foot length', LEN, 'toe-out deg', np.degrees(ROT[0]), 'verts', len(skin_v), len(skin_f))
KY = k34 * 1.02; sec = skin_v[abs(skin_v[:, 1] - .078 * KY) < .004]; sec = sec[sec[:, 2] < .11 * KY]
ANKLE = np.array([(sec[:, 0].min() + sec[:, 0].max()) / 2, .074 * KY, (sec[:, 2].min() + sec[:, 2].max()) / 2 - .004])
sec = skin_v[abs(skin_v[:, 1] - .445 * KY) < .005]; KNEE = np.array([sec[:, 0].mean(), .445 * KY, (sec[:, 2].min() + sec[:, 2].max()) / 2])
MTP = np.array([0., .012, .705 * LEN]); print('ankle', ANKLE, 'knee', KNEE, 'mtp', MTP)

def weights(p):
    """thigh, shin, foot, toes"""
    zc = MTP[2] - .30 * p[:, 0]                       # oblique metatarsal break line
    toe = sstep(zc - .020, zc + .016, p[:, 2]) * (p[:, 1] < .1)
    # ankle crease: plane tilted so the heel follows the foot and the achilles follows the shin
    s = (p[:, 1] - ANKLE[1]) + .30 * (p[:, 2] - ANKLE[2])* -1
    shin = sstep(-.026, .078, s)
    # in front there is bone under the skin: above the ankle it goes with the shin at once, or a pointed foot bows the shin in. Behind, the tendon keeps the long way
    shin = 1 - (1 - shin) * (1 - sstep(-.004, .022, p[:, 2] - ANKLE[2]) * sstep(0, .062, s))
    thigh = sstep(KNEE[1] - .045, KNEE[1] + .045, p[:, 1])
    w = np.stack([thigh * shin, (1 - thigh) * shin, (1 - shin) * (1 - toe), (1 - shin) * toe], 1)
    return w / w.sum(1, keepdims=True)

def pose_foot(v, w, phi, h0):
    """bind pose -> shoe rest pose: forefoot flat on insole, rear foot pitched by phi about MTP, shin kept vertical."""
    c, s = np.cos(phi), np.sin(phi); R = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])   # raises -Z side
    up = np.array([0, h0, 0])
    foot = (v - MTP) @ R.T + MTP + up
    ank = (ANKLE - MTP) @ R.T + MTP + up
    leg = v - ANKLE + ank
    return (w[:, :1] + w[:, 1:2]) * leg + w[:, 2:3] * foot + w[:, 3:] * (v + up), ank
skin_v, a2 = pose_foot(skin_v, weights(skin_v), -LEVEL, 0); hi_v, _ = pose_foot(hi_v, weights(hi_v), -LEVEL, 0)
dz = np.array([0, skin_v[:, 1].min(), skin_v[skin_v[:, 1] < .06][:, 2].min()]); skin_v -= dz; hi_v -= dz; KNEE = KNEE + (a2 - ANKLE) - dz; ANKLE = a2 - dz; MTP = MTP - np.array([0, 0, dz[2]])
print('HBM length, ball, heel, instep (mm)', dimensions(skin_v))
skin_v, hi_v = shape34(skin_v, skin_f), shape34(hi_v, hi_f)
print('34 length, ball, heel, instep (mm)', dimensions(skin_v))
def straight_shin(*bodies, lo=.115, hi=.345):
    """the body bows about 3 mm in above the ankle; a shin does not. Its front edge is filled up to its own convex outline, nothing else moves"""
    v = bodies[0]; ys = np.arange(lo, hi + .001, .005); sec = [v[abs(v[:, 1] - y) < .004] for y in ys]; zf = gaussian_filter1d(np.array([q[:, 2].max() for q in sec]), 1.); zc = np.array([(q[:, 2].max() + q[:, 2].min()) / 2 for q in sec]); hull = [0]
    for i in range(1, len(ys)):
        while len(hull) > 1 and (zf[hull[-1]] - zf[hull[-2]]) * (ys[i] - ys[hull[-2]]) <= (zf[i] - zf[hull[-2]]) * (ys[hull[-1]] - ys[hull[-2]]): hull.pop()
        hull.append(i)
    fill = gaussian_filter1d(np.interp(ys, ys[hull], zf[hull]) - zf, 1.5) * sstep(lo, lo + .02, ys) * sstep(hi, hi - .02, ys); print('shin filled by up to mm', fill.max() * 1000)
    for b in bodies: y = b[:, 1]; t = (b[:, 2] - np.interp(y, ys, zc)) / np.interp(y, ys, zf - zc); b[:, 2] += np.interp(y, ys, fill, left=0, right=0) * sstep(.1, .9, t)
straight_shin(skin_v, hi_v)
LEN = skin_v[skin_v[:, 1] < .06][:, 2].max(); print('levelled', bottom(skin_v, .015, .06), bottom(skin_v, .14, .175), LEN, ANKLE)

# ---------------------------------------------------------------- distance fields
class Grid:
    def __init__(s, lo, hi, h):
        s.lo = np.array(lo, float); s.h = h; s.n = np.ceil((np.array(hi) - s.lo) / h).astype(int) + 1
        s.ax = [s.lo[i] + h * np.arange(s.n[i]) for i in range(3)]
        s.p = np.stack(np.meshgrid(*s.ax, indexing='ij'), -1)
    def samp(s, F, p, order=1): return map_coordinates(F, ((p - s.lo) / s.h).T, order=order, mode='nearest')
    def grad(s, F, p, e=.0012, order=1):
        g = np.stack([s.samp(F, p + d, order) - s.samp(F, p - d, order) for d in np.eye(3) * e], 1); return norm(g)
    def iso(s, F, lv=0., step=1):
        v, f, _, _ = marching_cubes(F[::step, ::step, ::step], lv); v = v * s.h * step + s.lo
        n = s.grad(F, v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        if (fn * n[f[:, 0]]).sum() < 0: f = f[:, ::-1]
        return v, f

def sdf_points(G, v, n):
    d, i = cKDTree(v).query(G.p.reshape(-1, 3), workers=WORKERS, k=1)
    pl = ((G.p.reshape(-1, 3) - v[i]) * n[i]).sum(1)
    s = np.where(pl < 0, -1., 1.) * d
    near = d < .004; s[near] = pl[near]
    return s.reshape(G.n)

def closing(G, F, R):
    v, f = G.iso(F, R); n = G.grad(F, v)
    D = sdf_points(G, v, n)            # signed distance to dilated surface
    return D + R

# ---------------------------------------------------------------- sock tube
def bake_sock(name, R, top, cuff, smooth):
    G = Grid([-.085, -.012, -.03], [.085, YMAX - .004, LEN + .03], .0022)
    m = hi_v[:, 1] < YMAX * KY - .004
    F = sdf_points(G, hi_v, vnormals(hi_v, hi_f))
    C = closing(G, F, R)
    lowmask = sstep(.12, .07, G.p[..., 1])            # only toes/arch need closing
    F = F * (1 - lowmask) + np.minimum(C, F) * lowmask; F = gaussian_filter(F, smooth)
    NU = 144
    al = np.arange(NU) / NU * 2 * np.pi
    piv = np.array([0, .128, ANKLE[2] + .066]); y1 = piv[1]
    lo_v = hi_v[hi_v[:, 1] < .125]
    def leg_c(y):
        s = hi_v[abs(hi_v[:, 1] - y) < .003]; return np.array([(s[:, 0].min() + s[:, 0].max()) / 2, y, (s[:, 2].min() + s[:, 2].max()) / 2])
    rings = []
    ys = np.linspace(top, y1, int((top - y1) / .0030))
    for y in ys: rings.append((leg_c(y), np.array([1., 0, 0]), np.array([0, 0, 1.]), 0))
    c0 = leg_c(y1); r0 = piv[2] - c0[2]
    s = lo_v[abs(lo_v[:, 2] - piv[2]) < .003]; c1 = np.array([(s[:, 0].min() + s[:, 0].max()) / 2, (s[:, 1].min() + s[:, 1].max()) / 2, piv[2]]); r1 = piv[1] - c1[1]
    for t in np.linspace(0, 1, 46)[1:]:
        a = t * np.pi / 2; r = r0 * (1 - t) + r1 * t
        c = np.array([c0[0] * (1 - t) + c1[0] * t, piv[1] - r * np.sin(a), piv[2] - r * np.cos(a)])
        rings.append((c, np.array([1., 0, 0]), np.array([0, np.sin(a), np.cos(a)]), 0))
    zend = LEN - .034
    for z in np.arange(piv[2] + .0026, zend, .0026):
        s = lo_v[abs(lo_v[:, 2] - z) < .002]; c = np.array([(s[:, 0].min() + s[:, 0].max()) / 2, (s[:, 1].min() + s[:, 1].max()) / 2, z])
        rings.append((c, np.array([1., 0, 0]), np.array([0, 1., 0]), 0))
    Cn = np.array([r[0] for r in rings]); Cn = gaussian_filter1d(Cn, 2.5, axis=0, mode='nearest')
    P = []
    ts = np.arange(0, .16, .0007)
    def cast(c, dirs):
        q = c + dirs[:, None] * ts[None, :, None]; val = G.samp(F, q.reshape(-1, 3)).reshape(len(dirs), -1)
        out = val > 0; i = np.where(out.any(1), out.argmax(1), len(ts) - 1); i = np.maximum(i, 1)
        a, b = val[np.arange(len(i)), i - 1], val[np.arange(len(i)), i]
        return c + dirs * (ts[i - 1] + (ts[1]) * np.clip(-a / (b - a + 1e-12), 0, 1))[:, None]
    for (c, u, w, _), cc in zip(rings, Cn): P.append(cast(cc, np.cos(al)[:, None] * u + np.sin(al)[:, None] * w))
    cc = Cn[-1]
    for t in np.linspace(0, 1, 26)[1:]:
        a = t * np.pi / 2 * .985
        P.append(cast(cc, np.cos(a) * (np.cos(al)[:, None] * np.array([1., 0, 0]) + np.sin(al)[:, None] * np.array([0, 1., 0])) + np.sin(a) * np.array([0, 0, 1.])))
    P = np.array(P); NR = len(P)
    lam = .35
    for _ in range(4):       # tangential-ish relax
        Q = P.copy(); Q[1:-1] = P[1:-1] * (1 - lam) + lam * .25 * (P[2:] + P[:-2] + np.roll(P, 1, 1)[1:-1] + np.roll(P, -1, 1)[1:-1]); P = Q
    V = P.reshape(-1, 3); g = G.grad(F, V); V = V - g * G.samp(F, V)[:, None]
    i, j = np.meshgrid(np.arange(NR - 1), np.arange(NU), indexing='ij'); i, j = i.ravel(), j.ravel(); j2 = (j + 1) % NU
    a, b, c, d = i * NU + j, i * NU + j2, (i + 1) * NU + j2, (i + 1) * NU + j
    f = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    tip = V[-NU:].mean(0); V = np.vstack([V, tip]); last = (NR - 1) * NU
    f = np.vstack([f, np.stack([last + np.arange(NU), last + (np.arange(NU) + 1) % NU, np.full(NU, len(V) - 1)], 1)])
    n = vnormals(V, f)
    if (n * G.grad(F, V)).sum() < 0: f = f[:, ::-1]
    mid = V[:-1].reshape(NR, NU, 3); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(mid, axis=0), axis=2).mean(1))])
    # wale coordinate = normalised arc length round each ring, so stitches keep an even width
    seg = np.linalg.norm(np.roll(mid, -1, 1) - mid, axis=2); U = np.cumsum(np.hstack([np.zeros((NR, 1)), seg[:, :-1]]), 1) / seg.sum(1, keepdims=True) * 2 * np.pi
    U = gaussian_filter1d(U, 14, axis=0, mode='nearest')
    uv = np.stack([U.ravel(), np.repeat(L, NU)], 1); uv = np.vstack([uv, [0, L[-1] + .001]])
    print('sock', name, len(V), len(f), 'len', L[-1])
    return dict(pos=V, idx=f, w=weights(V), nrm=vnormals(V, f), knit=uv, rows=NR, cols=NU, cuff=cuff)

# ---------------------------------------------------------------- shoes
def clip(v, f, val, *att):
    """keep val<0, cutting triangles exactly; returns boundary edges"""
    s = val < 0; k = s[f].sum(1); out = [f[k == 3]]; edges = {}; nv = []; bnd = []; na = [[] for _ in att]
    def cut(a, b):
        key = (min(a, b), max(a, b))
        if key not in edges:
            a, b = key; t = val[a] / (val[a] - val[b]); edges[key] = len(v) + len(nv); nv.append(v[a] + t * (v[b] - v[a]))
            for l, A in zip(na, att): l.append(A[a] + t * (A[b] - A[a]))
        return edges[key]
    ex = []
    for t in f[(k == 1) | (k == 2)]:
        i = [q for q in range(3) if s[t[q]] == (s[t].sum() == 1)][0]; a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
        p, q = cut(a, b), cut(a, c)
        if s[a]: ex.append([a, p, q]); bnd.append((p, q))
        else: ex += [[p, b, c], [p, c, q]]; bnd.append((q, p))
    v2 = np.vstack([v] + ([np.array(nv)] if nv else [])); f2 = np.vstack(out + ([np.array(ex)] if ex else []))
    A2 = [np.concatenate([A, np.array(l)]) if l else A for A, l in zip(att, na)]
    return v2, f2, np.array(bnd), A2

def loops(v, bnd):
    nx = {a: b for a, b in bnd}; res = []
    while nx:
        a = next(iter(nx)); L = [a]; b = nx.pop(a)
        while b in nx: L.append(b); b = nx.pop(b)
        res.append((v[L], b == L[0]))
    return sorted(res, key=lambda t: -len(t[0]))

def resample(P, n, closed=True, smooth=2.):
    Q = np.vstack([P, P[:1]]) if closed else P
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]); t = np.linspace(0, d[-1], n, endpoint=not closed)
    R = np.stack([np.interp(t, d, Q[:, i]) for i in range(3)], 1)
    return gaussian_filter1d(R, smooth, axis=0, mode='wrap' if closed else 'nearest')

def tube(P, N, r, closed=True, flat=1., k=8):
    """tube along P; N surface normals, flat = squash along the normal"""
    T = norm(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else norm(np.gradient(P, axis=0))
    N = norm(N - (N * T).sum(1, keepdims=True) * T); B = np.cross(T, N); a = np.arange(k) / k * 2 * np.pi
    V = P[:, None] + r * (np.cos(a)[None, :, None] * N[:, None] * flat + np.sin(a)[None, :, None] * B[:, None])
    m = len(P); i, j = np.meshgrid(np.arange(m if closed else m - 1), np.arange(k), indexing='ij'); i, j = i.ravel(), j.ravel()
    A, Bq, C, D = i * k + j, i * k + (j + 1) % k, ((i + 1) % m) * k + (j + 1) % k, ((i + 1) % m) * k + j
    f = np.concatenate([np.stack([A, C, Bq], 1), np.stack([A, D, C], 1)]); V = V.reshape(-1, 3)
    n = vnormals(V, f)
    if (n * (V - np.repeat(P, k, 0))).sum() < 0: f = f[:, ::-1]
    return V, f

def part(v, f, n=None): return dict(pos=v, idx=f, nrm=vnormals(v, f) if n is None else n)
def merge(ps):
    o = 0; P, I, N = [], [], []
    for p in ps: P.append(p['pos']); I.append(p['idx'] + o); N.append(p['nrm']); o += len(p['pos'])
    return dict(pos=np.vstack(P), idx=np.vstack(I), nrm=np.vstack(N))

def bake_shoe(name, h0, drop, hz, heel_z, ease, heel_in, throat, spring, toe_tk, pipe, toe_len, toe_wide, toe_box, room, seat, saddle_z=None):
    """room = how far the toe box reaches past the longest toe, before easing; heel_in = (back, front, side) taper of the heel block toward the floor; throat = (z, curvature, x, corner radius)"""
    phi = np.arcsin(drop / (MTP[2] - .035))
    w = weights(hi_v); pv, ank = pose_foot(hi_v, w, phi, h0)
    G = Grid([-.068, -.006, -.034], [.068, .165, LEN + .040], .0015); p = G.p; Y, Z = p[..., 1], p[..., 2]
    m = pv[:, 1] < .20; n = vnormals(pv, hi_f)
    src = pv.copy(); fz = MTP[2] + .015                 # toe allowance: stretch forward of the ball
    src[:, 2] = np.where((src[:, 2] > fz) & (src[:, 1] < .08), fz + (src[:, 2] - fz) * toe_len, src[:, 2])
    toe_c = src[(src[:, 2] > fz) & (src[:, 1] < .06)][:, 0]; toe_c = (toe_c.min() + toe_c.max()) / 2; tw_ = sstep(fz, LEN, src[:, 2]) * (src[:, 1] < .08)
    src[:, 0] = np.where(src[:, 1] < .08, src[:, 0] + (src[:, 0] - toe_c) * (toe_wide - 1) * tw_, src[:, 0])
    F = sdf_points(G, src[m], vnormals(src, hi_f)[m])
    F = closing(G, F, .030)
    # A slightly medial crown over the first two rays. Roll off sooner on
    # the fifth side. The penny loafer has fuller, squarer shoulders.
    width, radius, height, power = toe_box
    u = (p[..., 0] + .005) / width
    a = (Z - LEN + radius - room + .0045 * u) / radius
    b = (Y - h0 - .0125 + .0015 * u) / height
    r = (abs(u)**power + abs(a)**power + abs(b)**2.25)**(1 / power)
    E = (r - 1) * height * np.clip(r, .6, 1.8)
    kk = .008
    hh = np.clip(.5 + .5 * (E - F) / kk, 0, 1)
    F = E * (1 - hh) + F * hh - kk * hh * (1 - hh)
    fr = sstep(MTP[2] - .035, MTP[2] + .005, Z); F = gaussian_filter(F, 2.) * (1 - fr) + (gaussian_filter(F, 5.) - .0008) * fr - ease
    # insole profile
    zs = np.linspace(-.04, LEN + .05, 256); k = .012
    # the shank climbs behind the ball, then the heel seat levels out: (z where it starts to level, remaining share of the slope)
    zf, flat = seat; slope = drop / (MTP[2] - .004 - zf + flat * (zf - .033)); I1 = h0 + slope * k * np.log1p(np.exp((MTP[2] - .004 - zs) / k))
    I1 = np.where(zs < zf, np.interp(zf, zs, I1) + (zf - zs) * slope * flat, I1); I1 = gaussian_filter1d(I1, 9)
    tip = sstep(LEN - .070, LEN + .030, zs) * spring; I1 = I1 + tip          # toe spring
    I = np.interp(Z, zs, I1)
    band = np.where((Y < I + .030), F, 1.); P2 = band.min(1); P2 = gaussian_filter(P2, 4.) - .0008
    low = np.maximum.reduce([np.repeat((P2 + .0015)[:, None], G.n[1], 1), Y - (I + .016)])
    kk = .010; hh = np.clip(.5 + .5 * (low - F) / kk, 0, 1); L = low * (1 - hh) + F * hh - kk * hh * (1 - hh)
    b = I - Y; hh = np.clip(.5 - .5 * (b - L) / .003, 0, 1); L = b * (1 - hh) + L * hh + .003 * hh * (1 - hh)   # smooth max: flat bottom
    L = gaussian_filter(L, 1.0)
    # re-distance so the runtime clamp gets true metres
    v, f = G.iso(L); L = sdf_points(G, v, G.grad(L, v)); L = gaussian_filter(L, .8)
    H = lambda z: np.interp(z, hz[0], hz[1]); H1 = gaussian_filter1d(H(zs), 5); 
    def topf(q):      # <0 = covered: below the side line, or in front of the U-shaped throat
        a = q[:, 1] - np.interp(q[:, 2], zs, H1); b = throat[0] - throat[1] * (q[:, 0] - throat[2]) ** 2 - q[:, 2]
        kt = throat[3]; h = np.clip(.5 + .5 * (b - a) / kt, 0, 1); return b * (1 - h) + a * h - kt * h * (1 - h)
    T = .0018
    vo, fo = G.iso(L, T); vi, fi = G.iso(L, 0)
    for _ in range(2):   # project for smooth patent-leather normals
        vo -= G.grad(L, vo) * (G.samp(L, vo) - T)[:, None]; vi -= G.grad(L, vi) * G.samp(L, vi)[:, None]
    vo, fo, bo, _ = clip(vo, fo, topf(vo)); vo, fo, _, _ = clip(vo, fo, np.interp(vo[:, 2], zs, I1) - .001 - vo[:, 1])
    loop = loops(vo, bo)[0][0]
    vi, fi, _, _ = clip(vi, fi, topf(vi))
    vo, fo = compact(vo, fo); vi, fi = compact(vi, fi)
    rim = resample(loop, 360, True, 2.5); rn = G.grad(L, rim)
    LS = gaussian_filter(L, 2.6)
    # seam coordinates for the stitch line: arc length along the topline (starting on the medial side) and distance below it
    rs = np.roll(rim, -int(rim[:, 0].argmin()), 0); arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rs, axis=0), axis=1))])
    si = np.clip(cKDTree(rs).query(vo)[1], 1, len(rs) - 2); best = np.full(len(vo), 9.); along = np.zeros(len(vo))
    for o in (-1, 0):                                     # exact projection on both neighbouring segments keeps the dashes straight
        A_, B_ = rs[si + o], rs[si + o + 1]; t = np.clip(((vo - A_) * (B_ - A_)).sum(1) / np.maximum(((B_ - A_) ** 2).sum(1), 1e-12), 0, 1); d = np.linalg.norm(vo - A_ - t[:, None] * (B_ - A_), axis=1)
        along = np.where(d < best, arc[si + o] * (1 - t) + arc[si + o + 1] * t, along); best = np.minimum(best, d)
    seam = np.stack([along, best], 1)
    upper = part(vo, fo, G.grad(LS, vo, .0025, 3)); upper['seam'] = seam; lining = part(vi, fi, -G.grad(LS, vi, .0025, 3))
    binding = part(*tube(rim - rn * T * .5, rn, pipe))
    trims = [binding]
    # stitch line just below the topline
    # ---- sole, lofted on matched medial / lateral stations
    con = max(find_contours(P2, T + (.0010 if name == "maryjane" else .0022)), key=len) * G.h + G.lo[[0, 2]]; con = resample(np.c_[con[:-1], np.zeros(len(con) - 1)], 400, True, 5.)[:, :2]
    zt, zb = con[:, 1].max(), con[:, 1].min(); K = 110
    st = zb + (zt - zb) * (1 - np.cos(np.linspace(0, np.pi, K))) / 2
    itip, iback = con[:, 1].argmax(), con[:, 1].argmin()
    con = con[:-1] if np.allclose(con[0], con[-1]) else con; con = np.roll(con, -con[:, 1].argmin(), 0); it = con[:, 1].argmax()
    A, B = con[:it + 1], con[it:][::-1]; B = np.vstack([B, con[:1]]) if B[0, 1] > con[0, 1] else B
    B = B[B[:, 1].argsort()]; A = A[A[:, 1].argsort()]
    xa, xb = np.interp(st, A[:, 1], A[:, 0]), np.interp(st, B[:, 1], B[:, 0])
    xm = (xa + xb) / 2
    if xa.mean() > xb.mean(): xa, xb = xb, xa
    ring0 = np.stack([np.concatenate([xa, xb[::-1][1:-1]]), np.concatenate([st, st[::-1][1:-1]])], 1)
    ring0 = resample(np.c_[ring0, np.zeros(len(ring0))], len(ring0), True, .8)[:, :2]
    tk = h0 * (1 - .30 * sstep(MTP[2] - .02, MTP[2] - .06, zs)) + toe_tk * sstep(LEN - .070, LEN + .010, zs)
    Bot = I1 - tk; Bot = np.maximum(Bot, 0)
    def offs(R, d):
        t = np.roll(R, -1, 0) - np.roll(R, 1, 0); nn = norm(np.stack([t[:, 1], -t[:, 0]], 1)); c = R.mean(0)
        if (nn * (R - c)).sum() < 0: nn = -nn
        return R + nn * d
    def loft(R, levels, capbot=True, captop=False):
        """levels: list of (offset, yfunc(z)); each consecutive pair its own smoothing group if flagged"""
        rings = []
        for d, yf in levels: q = offs(R, d); rings.append(np.stack([q[:, 0], yf(q[:, 1]), q[:, 1]], 1))
        ps = []; m = len(R); i = np.arange(m); j = (i + 1) % m
        V = np.vstack(rings); f = np.concatenate([np.concatenate([np.stack([a * m + i, (a + 1) * m + i, a * m + j], 1), np.stack([a * m + j, (a + 1) * m + i, (a + 1) * m + j], 1)]) for a in range(len(rings) - 1)])
        n = vnormals(V, f); c = V.mean(0); out = V - c; out[:, 1] = 0
        if (n * out).sum() < 0: f = f[:, ::-1]
        ps.append(part(V, f))
        def cap(r, up):
            h = m // 2; k = np.arange(1, h); op = (m - k) % m; pts = r
            f = []
            idx = np.arange(m); a = np.arange(0, h); 
            for q in range(h):
                a0, a1, b0, b1 = q, q + 1, (m - q) % m, (m - q - 1) % m
                f += [[a0, a1, b1], [a0, b1, b0]]
            f = np.array(f); f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; nn = vnormals(pts, f)
            if (nn[:, 1].sum() < 0) == up: f = f[:, ::-1]
            return part(pts, f)
        if capbot: ps.append(cap(rings[-1], False))
        if captop: ps.append(cap(rings[0], True))
        return merge(ps)
    yI = lambda z: np.interp(z, zs, I1); yB = lambda z: np.interp(z, zs, Bot)
    rel = lambda d: (lambda z: yI(z) + d); low = lambda a: (lambda z: yB(z) + a)
    # Piped edge and recessed rubber on the pump. The loafer carries a
    # projecting welt and a heavier double-layer sole.
    lip = [(-.0075, rel(.0012)), (-.0012, rel(.002)), (.0002, rel(.0024)),
           (.0013, rel(.002)), (.0016, rel(.0013)), (.0016, rel(.0003)), (.0007, rel(-.0004))]
    if name == 'maryjane':
        edge = [(.0001, rel(-.0007)), (.0006, rel(-.0013)), (.0005, low(.0021)),
                (.0001, low(.0007)), (-.0007, low(0))]
    else:
        edge = [(.0007, rel(-.001)), (.0015, rel(-.0016)), (.0016, rel(-.0032)),
                (.0008, rel(-.0039)), (.0007, rel(-.0045)), (.0015, rel(-.0052)),
                (.0016, low(.0018)), (.0011, low(.0006)), (-.0001, low(0))]
    sole = loft(ring0, lip + edge)
    # heel block = rear part of the outline
    hs = zb + (heel_z - zb) * (1 - np.cos(np.linspace(0, np.pi / 2 * 1.0, 40)))
    xa2, xb2 = np.interp(hs, st, xa), np.interp(hs, st, xb); w0 = np.linspace(-1, 1, 24)[1:-1]
    fx = (xa2[-1] + xb2[-1]) / 2 + w0 * (xb2[-1] - xa2[-1]) / 2; fz_ = heel_z - .004 * (1 - w0 ** 2)
    R = np.vstack([np.stack([xa2, hs], 1), np.stack([fx, fz_], 1), np.stack([xb2[::-1], hs[::-1]], 1)[:-1]])
    top = lambda z: yB(z) + .0006; m = len(R); rings = []; xmid = (R[:, 0].max() + R[:, 0].min()) / 2; back, front, side = heel_in
    def ring(y, t, d=0.):
        u = np.clip((R[:, 1] - zb) / (heel_z - zb), 0, 1); c = np.array([xmid, zb + (heel_z - zb) * .5])
        q = np.stack([xmid + (R[:, 0] - xmid) * (1 - side * t), R[:, 1] + back * t ** 1.1 * (1 - u) - front * t ** .60 * u ** 3], 1); q = c + (q - c) * (1 + d / .028)
        rings.append(np.stack([q[:, 0], y, q[:, 1]], 1))
    hh_ = top(R[:, 1]); lift = .0065                                      # rubber top-lift separated by a shallow groove
    for t in np.linspace(0, 1, 9)[:-1]: ring(hh_ * (1 - t) + lift * t, t * (1 - lift / hh_.mean()))
    tl = 1 - lift / hh_.mean(); ring(np.full(m, lift), tl); ring(np.full(m, lift - .0004), tl, -.00025); ring(np.full(m, lift - .0007), tl, -.00025); ring(np.full(m, lift - .0011), tl)
    ring(np.full(m, .0010), 1.); ring(np.full(m, .0003), 1., -.0004); ring(np.zeros(m), 1., -.0011)
    i = np.arange(m); j = (i + 1) % m; V = np.vstack(rings)
    f = np.concatenate([np.concatenate([np.stack([a * m + i, (a + 1) * m + i, a * m + j], 1), np.stack([a * m + j, (a + 1) * m + i, (a + 1) * m + j], 1)]) for a in range(len(rings) - 1)])
    out = V - V.mean(0); out[:, 1] = 0
    if (vnormals(V, f) * out).sum() < 0: f = f[:, ::-1]
    # split the two vertical front corners so the breast of the heel shades flat
    VV, ff = [], []
    tri = V[f]; fn = norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])); vn = np.zeros((len(f), 3, 3))
    adj = [[] for _ in V]
    for t, q in enumerate(f):
        for c in q: adj[c].append(t)
    for t, q in enumerate(f):
        for c in range(3):
            nb = fn[adj[q[c]]]; vn[t, c] = nb[(nb @ fn[t]) > .7].sum(0)
    heel = dict(pos=tri.reshape(-1, 3), idx=np.arange(len(f) * 3).reshape(-1, 3), nrm=norm(vn.reshape(-1, 3)))
    c = rings[-1].mean(0); cv = np.vstack([rings[-1], c]); cf = np.stack([i, j, np.full(m, m)], 1); 
    if vnormals(cv, cf)[-1, 1] > 0: cf = cf[:, ::-1]
    heel = merge([heel, part(cv, cf)])
    parts = dict(upper=upper, lining=lining, trim=None, sole=sole, heel=heel)
    if name == 'loafer':
        # apron ridge: on-surface curve offset from the vamp crown, plus saddle strap with a slot
        lat = lambda q: q[:, 0] - np.interp(q[:, 2], st, xm)
        def shell(clips, off, thick):
            v, f = G.iso(L, off)
            for _ in range(2): v -= G.grad(L, v) * (G.samp(L, v) - off)[:, None]
            bs = []
            for c in clips:
                v, f, b, _ = clip(v, f, c(v)); 
            # boundary from topology
            v, f = compact(v, f); E = {}
            for t in f:
                for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                    if (b, a) in E: del E[(b, a)]
                    else: E[(a, b)] = 1
            return v, f, loops(v, list(E))
        hw = (xb - xa) / 2; ap_z0, ap_z1 = saddle_z[1] - .006, LEN + room - .015
        def ap(q):   # <0 inside apron
            t = np.clip((q[:, 2] - ap_z0) / (ap_z1 - ap_z0), 0, 1); wd = np.interp(q[:, 2], st, hw) * (.69 + .06 * t) * np.sqrt(np.clip(1 - t ** 5, 0, 1))
            return np.where(q[:, 2] > ap_z1, .01 + q[:, 2] - ap_z1, np.abs(lat(q)) - wd)
        up = lambda q: np.interp(q[:, 2], zs, I1) + .014 - q[:, 1]
        v, f, lp = shell([lambda q: topf(q) + .002, up, ap], T + .0002, 0)
        P = lp[0][0]; P = P[P[:, 2] > saddle_z[1] - .005]
        order = np.argsort(np.arctan2(P[:, 0] - np.interp(P[:, 2].mean(), st, xm), P[:, 2] - saddle_z[1])); P = resample(P[order], 220, False, 2.)
        P -= G.grad(L, P) * (G.samp(L, P) - T - .0003)[:, None]
        N = G.grad(L, P)
        trims.append(part(*tube(P, N, .00125, False)))
        # Handsewn apron. Each stitch goes through the leather at both
        # ends and arches over the rolled join. One merged draw call.
        length = np.linalg.norm(np.diff(P, axis=0), axis=1).sum()
        path = resample(P, int(length / .0043), False, .45)
        normal = G.grad(L, path)
        tangent = norm(np.gradient(path, axis=0))
        across = norm(np.cross(tangent, normal) + .18 * tangent)
        t = np.linspace(-1, 1, 9)[:, None]
        thread = []
        for c, n, b in zip(path, normal, across):
            stitch = c + b * .00225 * t + n * (.00149 - .00233 * t**2)
            thread.append(part(*tube(stitch, np.broadcast_to(n, stitch.shape), .00041, False, k=6)))
        parts['thread'] = merge(thread)
        sz0, sz1 = saddle_z
        cz = lambda q: np.abs(q[:, 2] - (sz0 + sz1) / 2 - .10 * np.abs(lat(q)) ** 1 * -1) - (sz1 - sz0) / 2 * (1 + .25 * np.clip(np.abs(lat(q)) / .035, 0, 1) ** 2)
        slot = lambda q: np.minimum(1, .0022 + .0022 * np.clip(1 - np.abs(lat(q)) / .012, -1, 1) - np.maximum(np.abs(q[:, 2] - (sz0 + sz1) / 2 + .0) , (np.abs(lat(q)) - .013)))
        v, f, lp = shell([lambda q: topf(q) + .0015, cz, slot, lambda q: np.interp(q[:, 2], zs, I1) + .004 - q[:, 1]], T + .0019, .0019)
        parts['saddle'] = part(v, f, G.grad(LS, v, .0025, 3)); ed = []
        for l, cl in lp:
            if len(l) > 12:
                Q = resample(l, max(24, len(l) // 1), cl, 1.2); ed.append(part(*tube(Q - G.grad(L, Q) * .0009, G.grad(L, Q), .0011, cl)))
        parts['saddle'] = merge([parts['saddle']] + ed)
    parts['trim'] = merge(trims)
    # coarse last SDF for the runtime contact clamp
    q = 2; S = L[::q, ::q, ::q]
    info = dict(phi=float(phi), h0=h0, ankle=ank.tolist(), sdf=dict(lo=G.lo.tolist(), h=G.h * q, n=list(S.shape)), throat=list(throat), top=dict(z0=float(zs[0]), dz=float(zs[1] - zs[0]), y=H1.round(5).tolist()), insole=I1.round(5).tolist(), heelZ=heel_z, zt=float(zt), zb=float(zb), toeY=float(yB(zt - .004)), rimLen=float(arc[-1]))
    # strap anchors on the topline
    info['rim'] = rim.round(5).tolist()
    for k_, p_ in parts.items(): print(name, k_, len(p_['pos']), len(p_['idx']))
    print(name, 'phi deg', np.degrees(phi), 'ankle', ank, 'sole z', zb, zt)
    return parts, S, info

# ---------------------------------------------------------------- write
blob = bytearray(); head = dict(meshes={}, fields={})
def put(a, t):
    a = np.ascontiguousarray(a, dtype=t); o = len(blob); blob.extend(a.tobytes()); blob.extend(b'\0' * (-len(blob) % 4)); return [o, a.size, t]
def put_mesh(name, m):
    e = dict(pos=put(m['pos'], '<f4'), idx=put(m['idx'], '<u4'), nrm=put(m['nrm'], '<f4'))
    for k in ('w', 'knit', 'seam'):
        if k in m: e[k] = put(m[k], '<f4')
    for k in ('rows', 'cols', 'cuff'):
        if k in m: e[k] = m[k]
    head['meshes'][name] = e

put_mesh('skin', dict(pos=skin_v, idx=skin_f, nrm=vnormals(skin_v, skin_f), w=weights(skin_v)))
shoes = dict(          # EU 34. Heel, welt, strap and throat proportions follow docs/ref/heel.mp4; the toe is rounder and shorter on request
    maryjane=dict(h0=.0105, drop=.036, heel_z=.069, ease=.0010, heel_in=(.0038, .0080, .12), throat=(.164, 5.3, -.006, .012), spring=.009, toe_tk=.0028, pipe=.0009, seat=(.050, .30),
        toe_len=1.0, toe_wide=1.0, toe_box=(.0350, .044, .0118, 2.15), room=.0040,
        hz=([-.04, .0, .010, .025, .042, .060, .075, .090, .110, .135, .155, .3], [.1125, .1115, .1055, .0940, .0815, .0690, .0600, .0540, .0490, .0450, .0435, .043])),
    loafer=dict(h0=.011, drop=.014, heel_z=.062, ease=.0014, heel_in=(.0025, .0040, .04), throat=(.108, 7., -.008, .020), spring=.007, toe_tk=.001, pipe=.0012, seat=(.030, .45), saddle_z=(.122, .144),
        toe_len=1.0, toe_wide=1.0, toe_box=(.0335, .043, .0105, 2.45), room=.0,
        hz=([-.04, .0, .027, .054, .076, .090, .3], [.080, .079, .070, .058, .052, .050, .050])))
jobs = dict(sockThick=('sock', ('thick', .011, .285, .045, 1.2)), sockThin=('sock', ('thin', .010, .535, .030, .7)), **{k: ('shoe', a) for k, a in shoes.items()})
def run(k):
    t, a = jobs[k]; return bake_sock(*a) if t == 'sock' else bake_shoe(k, **a)
import multiprocessing as mp, scipy, skimage
# A part is reused while everything it is made from is the same: the body, the geometry code above `write`, its own numbers and the libraries.
read = lambda p: open(p, 'rb').read(); here = os.path.dirname(os.path.abspath(__file__))
made_from = pack.digest(read(__file__).split(b'- write\n')[0], read(f'{here}/anatomy.py'), read(f'{W}/body2.npz'), read(f'{W}/body3.npz'), np.__version__, scipy.__version__, skimage.__version__)
key = {k: pack.digest(made_from, k, repr(j)) for k, j in jobs.items()}; res = {k: pack.recall(f'{W}/{k}.pkl', key[k]) for k in jobs}
todo = [k for k in jobs if res[k] is None]; print('reused', [k for k in jobs if k not in todo], 'baking', todo)
if todo:
    WORKERS = 18 // len(todo)
    with mp.get_context('fork').Pool(len(todo)) as pool:
        for k, r in zip(todo, pool.imap(run, todo)): pack.remember(f'{W}/{k}.pkl', key[k], r); res[k] = r
put_mesh('sockThick', res['sockThick']); put_mesh('sockThin', res['sockThin'])
head['shoes'] = {}
for k, a in shoes.items():
    parts, S, info = res[k]
    for n, m in parts.items(): put_mesh(f'{k}.{n}', m)
    info['sdf']['data'] = put(S, '<f4'); info['parts'] = list(parts); head['shoes'][k] = info
head.update(len=float(LEN), ankle=ANKLE.tolist(), knee=KNEE.tolist(), mtp=MTP.tolist(), toeOut=float(ROT[0]))
print('bytes', len(blob))
import toes; pack.publish(OUT, *toes.add(head, blob))      # toe weights, hinges and skin thickness, appended behind the shapes
if len(sys.argv) > 3:      # debug npz for preview renders
    for n, e in head['meshes'].items():
        g = lambda k, t, c: np.frombuffer(blob, t, e[k][1], e[k][0]).reshape(-1, c)
        v = g('pos', '<f4', 3)
        if n in ('skin', 'sockThick', 'sockThin'): 
            for s in ('maryjane', 'loafer'): np.savez(f'{sys.argv[3]}/{n}_{s}.npz', v=pose_foot(v, weights(v), head['shoes'][s]['phi'], head['shoes'][s]['h0'])[0], f=g('idx', '<u4', 3))
        np.savez(f'{sys.argv[3]}/{n}.npz', v=v, f=g('idx', '<u4', 3))
