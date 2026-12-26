"""Landmarks on the levelled, left Blender HBM v1.4.1 foot. Units inside the sculpt are mm."""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(d, radius):
    return np.exp(-(d / radius) ** 2)


def little_toe(p, faces):
    # Use surface distance across the web. Opposing sides of the fourth
    # and fifth toes nearly coincide in space on the source mesh.
    x, y, z = p.T
    f = faces[(z[faces] > 145).all(1)]
    a, b = f.ravel(), np.roll(f, -1, axis=1).ravel()
    edges = np.linalg.norm(p[a] - p[b], axis=1)
    graph = coo_matrix((edges, (a, b)), shape=(len(p), len(p))).tocsr()
    tip = lambda c: np.argmin(np.linalg.norm(p - c, axis=1))
    fourth, fifth = dijkstra(graph, directed=False, indices=[tip([24, 9, 197]), tip([34, 6, 187])])
    mask = np.zeros_like(z)
    low = np.isfinite(fifth)
    mask[low] = smooth(-10, 10, fourth[low] - fifth[low]) * smooth(172, 183, z[low])
    return mask


def shape34(v, faces):
    """Use the same continuous warp for the render cage and high-res last/sock source."""
    x, y, z = (v * 1000).T
    # Widen the heel independently. Accentuate both metatarsal heads,
    # with the fifth head proximal to the first. Narrow the waist on the inside.
    medial = smooth(12, -24, x)
    fore = smooth(65, 150, z) * smooth(192, 158, z)
    X = x + .024 * x * fore - 1.25 * bell(z - 159, 17) * smooth(-24, -42, x)
    X += .03 * (x + 4) * bell(z - 33, 23) * smooth(55, 32, y)
    X += 3.3 * medial * bell(z - 96, 27) * smooth(54, 19, y)
    # Lower the dorsal ridge at 55% of foot length. The medial longitudinal
    # arch and the lateral weight-bearing border have different floor profiles.
    Y = y - 6.3 * bell(z - 119, 41) * smooth(10, 56, y)
    Y += (2.9 * medial - 3.2 * (1 - medial)) * bell(z - 93, 26) * smooth(33, 7, y)
    # Tibialis anterior and the extensor fan. Stay below a millimetre of relief.
    dorsum = smooth(20, 38, y) * bell(z - 128, 44)
    for base, head, height, width in [(-15, -28, .86, 4), (-8, -1, .68, 3.4),
                                       (-3, 12, .49, 3), (2, 24, .39, 3)]:
        ray = base + (head - base) * (z - 82) / 95
        Y += dorsum * height * bell(x - ray, width)
    # Do not extend the sculpt onto the shin or knee.
    Y = y + (Y - y) * smooth(128, 83, y)
    # Medial malleolus is higher and farther forward. Hollow the gutters
    # beside the Achilles without pinching the calcaneal pad.
    lateral = smooth(-1, 20, x)
    X += 1.8 * lateral * bell(y - 63, 10) * bell(z - 42, 11)
    X -= 1.4 * medial * bell(y - 75, 11) * bell(z - 53, 12)
    X -= (x + 8) * .105 * bell(y - 84, 34) * bell(z - 26, 14)
    Z = z + 2.6 * bell(y - 68, 23) * bell(z - 10, 16) * smooth(5, 15, abs(x + 8))
    # The source toes hover by 1.5–4 mm, with a large first web space.
    # Bring each pulp down separately and lengthen the shorter lateral rays.
    # Continuous weights across the webs keep opposing surfaces in order.
    toe = smooth(168, 193, z + .33 * np.maximum(x, 0)) * smooth(37, 21, y)
    X += toe * (2.25 - 3.30 * smooth(-15, -9, x) - 1.31 * smooth(1, 7, x)
                - .57 * smooth(15, 21, x) + 3.02 * smooth(26, 33, x))
    X += 2.65 * little_toe(v * 1000, faces)
    Y -= toe * np.interp(x, [-26, -2, 12, 24, 34], [1.3, 1.7, 3.0, 3.55, 1.3])
    Z += toe * np.interp(x, [-16, -7, 4, 13, 24, 35], [-1.02, .35, .35, 2., 3.4, 2.35])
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
