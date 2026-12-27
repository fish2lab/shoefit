"""Signed distance grid of a closed mesh from its points and normals, for ray marching."""
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import map_coordinates


def field(v, f, n, top=.215, h=.0014):
    """Returns (sample(F, points), F); negative inside."""
    m = v[:, 1] < top + .01; p, q = v[m], n[m]; lo = np.array([p[:, 0].min(), 0, p[:, 2].min()]) - .006; hi = np.array([p[:, 0].max(), top, p[:, 2].max()]) + .006; lo[1] = -.006
    c = np.ceil((hi - lo) / h).astype(int) + 1; g = np.stack(np.meshgrid(*[lo[i] + h * np.arange(c[i]) for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
    d, i = cKDTree(p).query(g, k=4, workers=-1); s = np.einsum('ijk,ijk->ij', g[:, None] - p[i], q[i]); side = np.where((s * np.exp(-(d - d[:, :1]) / .0008)).sum(1) < 0, -1., 1.)
    F = (side * d[:, 0]).reshape(c); return (lambda F, x: map_coordinates(F, ((x - lo) / h).T, order=1, mode='nearest')), F
