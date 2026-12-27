"""Toe rig and skin thickness, baked on top of the finished foot. Nothing here moves a vertex: every array is added to the blob.
usage: called by bake.py, or `python tools/toes.py public/assets` to redo only this part of an existing bake.
"""
import json, sys
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
# Distance of each hinge behind the tip, mm: [distal, middle, metatarsal head]. The big toe has no middle phalanx. Read off the knuckles
# modelled in anatomy.py and usual phalanx proportions for this length, not measured on a person.
HINGES = [(None, 24., 58.), (10., 21., 50.), (9.5, 19.5, 46.), (9., 18., 42.), (8., 15.5, 35.)]
HEADS = [(-26., 14.), (-2.2, 13.), (9.2, 12.5), (17.8, 12.), (32.5, 11.5)]      # x and height of the metatarsal heads, mm
SPAN = dict(sockThin=.0042, sockThick=.0050)          # how far a knit carries the motion of one toe to the next, m
SEEDS = [(-23, 14, 220), (-2, 10, 213), (10.3, 7, 204.7), (22, 6.4, 192.8), (31, 9.8, 181)]


def rays(v, f):
    """Which toe a vertex belongs to: weights per ray, by distance along the skin, so that touching flanks of two toes never share one."""
    p = v * 1000; near = f[((p[f, 2] > 118) & (p[f, 1] < 60)).all(1)]
    a, b = near.ravel(), np.roll(near, -1, 1).ravel(); g = coo_matrix((np.linalg.norm(p[a] - p[b], axis=1), (a, b)), shape=(len(p),) * 2).tocsr()
    seed = [np.argmin(np.linalg.norm(p - c, axis=1)) for c in SEEDS]; d = dijkstra(g, directed=False, indices=seed).clip(max=200)
    # a web lies as far from one tip as from the next once each distance is counted from its own web
    d -= np.array([44, 37, 31, 24, 15])[:, None]; w = smooth(9, 0, d - d.min(0)); w /= w.sum(0)
    return w.T * ((p[:, 2] > 120) & (p[:, 1] < 58))[:, None], p[seed]


def hinges(v, w, tips):
    p = v * 1000; out = []
    for k, (tip, back) in enumerate(zip(tips, HINGES)):
        (hx, hy), joints = HEADS[k], []; head = np.array([hx, 0, tip[2] - back[2]]); d = np.array([tip[0], 0, tip[2]]) - head; d /= np.linalg.norm(d)
        joints.append([hx, hy, float(head[2])])
        for b in (back[1], back[0]):
            if b is None: continue
            at = np.array([tip[0], 0, tip[2]]) - d * b; s = (p - at) @ d; own = (w[:, k] > .6) & (abs(s) < 1.6) & (p[:, 1] < 40); q = p[own]
            joints.append([float(at[0]), float((q[:, 1].min() + q[:, 1].max()) / 2) if len(q) else 12., float(at[2])])
        out.append(dict(dir=[float(d[0]), 0., float(d[2])], tip=[float(x) for x in tip], joints=joints))
    return out


def thickness(v, f, n, rays_=48, reach=.045):
    """Mean straight way through the flesh behind each point, metres: cosine-weighted Hammersley directions about the inward normal, as
    m2-md/subsurface-scattering-wax-skin does per texel (MIT). Per vertex here, because this skin has no uv chart, and marched through a
    distance field instead of a triangle tree."""
    from bake_field import field
    G, F = field(v, f, n); keep = np.where(v[:, 1] < .20)[0]; i = np.arange(rays_); u1 = (i + .5) / rays_
    u2 = np.array([int(f'{k:08b}'[::-1], 2) / 256 for k in i]); r, a, z = np.sqrt(u1), 2 * np.pi * u2, np.sqrt(1 - u1)
    N = -n[keep]; s = np.where(N[:, 2] >= 0, 1., -1.); A = -1 / (s + N[:, 2]); B = N[:, 0] * N[:, 1] * A
    T = np.stack([1 + s * N[:, 0] ** 2 * A, s * B, -s * N[:, 0]], 1); U = np.stack([B, s + N[:, 1] ** 2 * A, -N[:, 1]], 1)
    D = (T[:, None] * (r * np.cos(a))[None, :, None] + U[:, None] * (r * np.sin(a))[None, :, None] + N[:, None] * z[None, :, None]).reshape(-1, 3)
    O = np.repeat(v[keep], rays_, 0); t = np.full(len(O), .0008); live = np.ones(len(O), bool)
    for _ in range(40):
        k = np.where(live)[0]
        if not len(k): break
        d = -G(F, O[k] + D[k] * t[k, None]); t[k] += np.clip(d, .0004, .006); live[k] = (d > 0) & (t[k] < reach)
    out = np.full(len(v), reach); out[keep] = np.minimum(t, reach).reshape(-1, rays_).mean(1); return out


def rig(meshes):
    """meshes: {skin, sockThin, sockThick} of (pos, idx, nrm). Returns head entries and per-mesh arrays."""
    v, f, n = meshes['skin']; w, tips = rays(v, f); joints = hinges(v, w, tips); arrays = {}
    for name, (p, idx, _) in meshes.items():
        if name == 'skin': q = w
        else:       # a knit spans the clefts. Its weight is a smooth function of place, so two walls of one cleft always move alike and cannot cross
            m = np.random.default_rng(34).permutation(np.where((v[:, 2] > .110) & (v[:, 1] < .070))[0])[:3500]; sigma = SPAN[name]; q = np.zeros((len(p), 5)); near = np.where((p[:, 2] > .115) & (p[:, 1] < .070))[0]
            for c in np.array_split(near, 8): k = np.exp(-((p[c, None] - v[m][None]) ** 2).sum(-1) / (2 * sigma ** 2)); q[c] = k @ w[m] / np.maximum(k.sum(1), 1e-12)[:, None]
        at = np.where(q.sum(1) > 1e-4)[0]; arrays[name] = dict(toeAt=at.astype('<u4'), toeW=q[at].astype('<f4').ravel())
    arrays['skin']['thick'] = thickness(v, f, n).astype('<f4')
    return joints, arrays


def add(out):
    head = json.load(open(f'{out}/shoefit.json')); blob = bytearray(open(f'{out}/shoefit.bin', 'rb').read())
    cut = head.get('core', len(blob)); blob = blob[:cut]; head['core'] = cut          # everything before `core` is the shape bake and stays as it is
    get = lambda m, k, t, c: np.frombuffer(blob, t, head['meshes'][m][k][1], head['meshes'][m][k][0]).reshape(-1, c).copy()
    M = {m: (get(m, 'pos', '<f4', 3).astype(float), get(m, 'idx', '<u4', 3), get(m, 'nrm', '<f4', 3).astype(float)) for m in ('skin', 'sockThin', 'sockThick')}
    joints, arrays = rig(M); head['toes'] = joints
    for m, d in arrays.items():
        for k, a in d.items(): head['meshes'][m][k] = [len(blob), int(a.size), a.dtype.str]; blob.extend(a.tobytes())
    open(f'{out}/shoefit.bin', 'wb').write(blob); json.dump(head, open(f'{out}/shoefit.json', 'w'))
    for j in joints: print(np.round(j['tip'], 1), [np.round(q, 1).tolist() for q in j['joints']])
    t = arrays['skin']['thick'] * 1000; p = M['skin'][0] * 1000
    for name, s in dict(toes=(p[:, 2] > 185) & (p[:, 1] < 30), heel=(p[:, 2] < 40) & (p[:, 1] < 40), arch=(abs(p[:, 2] - 95) < 15) & (p[:, 1] < 50), ankle=(p[:, 1] > 60) & (p[:, 1] < 80)).items(): print(name, 'thickness mm', np.percentile(t[s], [5, 50, 95]).round(1))
    print('added', len(blob) - cut, 'bytes after', cut)


if __name__ == '__main__': add(sys.argv[1])
