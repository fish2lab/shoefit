// Triangle soup checks shared by the headless measurements. Plain arrays, no three.js.

/** does segment p-q cross triangle abc (offsets into P)? */
function crosses(P, p, q, a, b, c) {
  const dx = P[q] - P[p], dy = P[q + 1] - P[p + 1], dz = P[q + 2] - P[p + 2];
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  const hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx, det = ux * hx + uy * hy + uz * hz; if (Math.abs(det) < 1e-22) return false;
  const f = 1 / det, sx = P[p] - P[a], sy = P[p + 1] - P[a + 1], sz = P[p + 2] - P[a + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return false;
  const kx = sy * uz - sz * uy, ky = sz * ux - sx * uz, kz = sx * uy - sy * ux, v = f * (dx * kx + dy * ky + dz * kz); if (v < 0 || u + v > 1) return false;
  const t = f * (vx * kx + vy * ky + vz * kz); return t >= 0 && t <= 1;
}

/**
 * Pairs of triangles that cut through each other and share no vertex. keep(i): is vertex i part of the check?
 * Returns {count, at: [x, y, z] of the first few}. Uniform grid, cell = 2.5 mm.
 */
export function selfIntersections(P, idx, keep = () => true, cell = 0.0025, split = Infinity) {
  const tris = []; for (let t = 0; t < idx.length; t += 3) if (keep(idx[t]) && keep(idx[t + 1]) && keep(idx[t + 2])) tris.push(t);
  const n = tris.length, B = new Float32Array(n * 6), grid = new Map(), key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512), f = (v) => Math.floor(v / cell);
  for (let i = 0; i < n; i++) {
    const t = tris[i]; for (let k = 0; k < 3; k++) { const a = P[idx[t] * 3 + k], b = P[idx[t + 1] * 3 + k], c = P[idx[t + 2] * 3 + k]; B[i * 6 + k] = Math.min(a, b, c); B[i * 6 + 3 + k] = Math.max(a, b, c); }
    for (let x = f(B[i * 6]); x <= f(B[i * 6 + 3]); x++) for (let y = f(B[i * 6 + 1]); y <= f(B[i * 6 + 4]); y++) for (let z = f(B[i * 6 + 2]); z <= f(B[i * 6 + 5]); z++) { const k = key(x, y, z), l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
  }
  const seen = new Set(), at = []; let count = 0, between = 0;
  for (const l of grid.values()) for (let g = 0; g < l.length; g++) for (let h = g + 1; h < l.length; h++) {
    const i = l[g], j = l[h], bi = i * 6, bj = j * 6; if (B[bi] > B[bj + 3] || B[bj] > B[bi + 3] || B[bi + 1] > B[bj + 4] || B[bj + 1] > B[bi + 4] || B[bi + 2] > B[bj + 5] || B[bj + 2] > B[bi + 5]) continue;
    const s = tris[i], t = tris[j], a = [idx[s], idx[s + 1], idx[s + 2]], b = [idx[t], idx[t + 1], idx[t + 2]]; if (a.some((v) => b.includes(v))) continue;
    const id = i * n + j; if (seen.has(id)) continue; seen.add(id); let hit = false;
    for (let k = 0; k < 3 && !hit; k++) hit = crosses(P, a[k] * 3, a[(k + 1) % 3] * 3, b[0] * 3, b[1] * 3, b[2] * 3) || crosses(P, b[k] * 3, b[(k + 1) % 3] * 3, a[0] * 3, a[1] * 3, a[2] * 3);
    if (hit && a[0] < split && b[0] >= split) { between++; continue; }
    if (hit) { count++; if (at.length < 6) at.push([0, 1, 2].map((k) => +(P[a[0] * 3 + k] * 1000).toFixed(1))); }
  }
  return { count, at, between };
}

/** the toe-break the vertex shader applies (toBend in materials/patch.js), for a layer without shoe creases */
export function bend(P, S, beta, hy, hz, out = new Float32Array(P.length)) {
  for (let i = 0; i < S.length; i++) { const k = i * 3, a = beta * S[i], c = Math.cos(a), s = Math.sin(a), y = P[k + 1] - hy, z = P[k + 2] - hz; out[k] = P[k]; out[k + 1] = c * y - s * z + hy; out[k + 2] = s * y + c * z + hz; }
  return out;
}

/** One grid for both layers in their final bent pose. Cross-layer triangle
 * pairs are a geometric diagnostic, not a measure of visible defects. */
export function layerProbe(leg, low) {
  const layers = [leg.skin, leg.sock].filter(Boolean).map((l) => l.whole()), split = layers[0].n;
  const P = new Float32Array(layers.reduce((n, l) => n + l.p.length, 0));
  const I = new Uint32Array(layers.reduce((n, l) => n + l.idx.length, 0));
  const keep = new Uint8Array(P.length / 3);
  let v = 0, t = 0;
  for (const l of layers) {
    for (let i = 0; i < l.n; i++) keep[v + i] = l.bind[i * 3 + 1] < low;
    for (const i of l.idx) I[t++] = v + i;
    v += l.n;
  }
  return () => {
    const { x, y } = leg.U.uHinge.value;
    let offset = 0;
    for (const l of layers) {
      bend(l.p, l.s, leg.beta, x, y, P.subarray(offset)); offset += l.p.length;
    }
    if (!P.every(Number.isFinite)) throw Error('non-finite vertex');
    return selfIntersections(P, I, (i) => keep[i], undefined, split);
  };
}
