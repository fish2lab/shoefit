"""Landmarks on the levelled, left Blender HBM v1.4.1 foot. Units inside the sculpt are mm."""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(d, radius):
    return np.exp(-(d / radius) ** 2)


def digits(p, faces):
    """HBM rays in medial-to-lateral order, fading back across the web spaces."""
    x, y, z = p.T
    f = faces[(z[faces] > 135).all(1)]
    a, b = f.ravel(), np.roll(f, -1, axis=1).ravel()
    edges = np.linalg.norm(p[a] - p[b], axis=1)
    graph = coo_matrix((edges, (a, b)), shape=(len(p), len(p))).tocsr()
    tips = [(-24, 14, 221), (-1, 11, 216), (12, 9, 207), (24, 9, 197), (34, 6, 187)]
    seeds = [np.argmin(np.linalg.norm(p - c, axis=1)) for c in tips]
    # Compensate for the varying distances from the tips to the web.
    # A nearest point in space can be on the other side of a toe cleft.
    d = dijkstra(graph, directed=False, indices=seeds).clip(max=150)
    d -= np.array([41, 37, 27, 14, 6])[:, None]
    w = smooth(10, 0, d - d.min(axis=0))
    w /= w.sum(axis=0)

    # Relax all three coordinates along the two pinched web spaces of HBM.
    # Lateral motion alone leaves a spike hanging from the cleft.
    # Match diffusion distance in mm across both subdivision levels.
    near = (bell(x - 5, 6.3) * bell(z - 187, 9)
            + bell(x - 19, 6.3) * bell(z - 182, 9))
    neighbours = graph + graph.T
    neighbours.data[:] = 1
    degree = np.maximum(1, neighbours.sum(axis=1).A1)
    web = p.copy()
    for _ in range(round(8**2 / np.mean(edges)**2)):
        web += .68 * near[:, None] * ((neighbours @ web) / degree[:, None] - web)
    sx, sy, sz = web.T

    # Recede with the metatarsal heads, preserving the pulp of the fifth toe.
    reach = smooth(127, 184, z + .35 * x)
    setback = 1.02 + 1.52 * smooth(-16, -5, x) + 4.75 * smooth(16, 39, x)
    Z = sz - reach * setback
    toe = smooth(164, 191, z + .38 * x) * smooth(38, 23, y)
    X = sx + toe * ([1.18, -.85, -.45, .16, 2.9] @ w)
    Y = sy - toe * ([1.22, 1.7, 2.95, 3.45, 1.25] @ w)
    # Broader distal pulps, narrower necks and a low convex knuckle
    # proximal to each nail. Leave the floor contact under the pulps.
    for weight, (cx, end, radius, joint, rise, width) in zip(w, [
        (-25, 221, 13, 24, .45, .035), (-2, 216, 7.5, 16, 1.6, .055),
        (12, 207, 6.6, 14, 1.9, .115), (24, 197, 6.3, 12, 2.2, .12),
        (34, 187, 5.9, 10, 1.8, .12),
    ]):
        t = end - z
        pulp = bell(t - .68 * radius, .92 * radius)
        neck = bell(t - joint + 3, .46 * radius)
        X += weight * (x - cx) * (width * pulp - .025 * neck)
        relief = rise * pulp + 1.28 * bell(t - joint, 4.5) - .63 * neck
        Y += weight * smooth(3, 12, y) * relief
    # Narrow opposing sides together, leaving a slim channel between them.
    for centre, start, end in [(3.8, 184, 207), (17.6, 176, 197)]:
        gap = X - centre
        X -= .79 * gap * bell(gap, 6) * smooth(start - 10, start + 4, z) * smooth(end + 4, end - 7, z)
    X -= 1.4 * bell(X - 43, 5.3) * bell(Z - 164, 12)
    X -= 1.1 * smooth(-9, 6, X) * smooth(168, 200, Z)
    return X, Y, Z


def shape34(v, faces):
    """Use the same continuous warp for the render cage and high-res last/sock source."""
    p = v * 1000
    x, y, z = p.T
    X, Y, Z = digits(p, faces)
    medial = smooth(12, -24, x)
    lateral = smooth(-1, 20, x)
    fore = smooth(65, 150, z) * smooth(192, 158, z)
    X += .017 * x * fore - .70 * bell(z - 160, 21) * smooth(-24, -42, x)
    # The medial waist rises behind the navicular. Keep the lateral column
    # almost flat under load and roll the arch into the first metatarsal pad.
    low = smooth(37, 7, y)
    X += 4.8 * medial * bell(z - 92, 31) * smooth(53, 14, y)
    Y += low * (4.9 * medial * bell(z - 88, 29) - 4.9 * (1 - medial) * bell(z - 92, 30))
    # Dorsal slope and splayed extensor tendons fading into the heads.
    ridge = smooth(10, 55, y) * smooth(125, 86, y)
    Y -= ridge * (6.6 * bell(z - 117, 40) + 2.1 * bell(z - 157, 23))
    dorsum = smooth(19, 36, y) * bell(z - 125, 44)
    for base, head, height, width in [(-15, -28, 1.52, 4.8), (-8, -1, 1.4, 4.2),
                                       (-3, 12, 1.28, 3.8), (3, 26, 1.04, 3.6)]:
        ray = base + (head - base) * (z - 82) / 95
        Y += dorsum * height * bell(x - ray, width)
    # Round heel fat pad, then recess the flanks of the Achilles. The
    # lateral malleolus sits behind and below its medial counterpart.
    X += .04 * (x + 4) * bell(z - 33, 23) * smooth(55, 32, y)
    X += 2.35 * lateral * bell(y - 63, 13) * bell(z - 44, 14)
    X -= .95 * medial * bell(y - 74, 13) * bell(z - 54, 14)
    X -= .78 * lateral * bell(y - 46, 8) * bell(z - 42, 19)
    X -= (x + 8) * .145 * bell(y - 71, 32) * bell(z - 24, 14)
    tendon = smooth(23, 58, y) * bell(z - 9, 17) * bell(y - 68, 33)
    Z += tendon * (4.8 + 1.8 * smooth(4, 15, abs(x + 8)))
    Y -= 1.55 * bell(z - 29, 24) * bell(y - 6, 8) * smooth(0, 7, y)
    Y = np.maximum(Y, 0)
    return np.column_stack((X, Y, Z)) * .001


def dimensions(v):
    """Section estimates in mm, in the model frame. See Jurca et al. Fig. 1."""
    x, y, z = (v * 1000).T
    foot = y < 60
    z = z - z[foot].min()
    length = z[foot].max()
    ball = foot & (z > .5 * length) & (z < .8 * length)
    heel = foot & (abs(z - .15 * length) < 1.)
    instep = abs(z - .55 * length) < .6
    return np.round([length, np.ptp(x[ball]), np.ptp(x[heel]), y[instep & (y < 100)].max()], 2)
