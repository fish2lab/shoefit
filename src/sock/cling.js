import { BufferAttribute, DynamicDrawUsage } from 'three';
/**
 * Wet nylon clings. Dry, a sheer sock spans the clefts between the toes; once its pores are full, the water between knit and skin is under
 * suction, gamma / r of a gap this narrow, and a knit this soft is drawn in until it lies on the skin or has no more give. This solves the drawn-in
 * surface of the few places that stand off; the vertex shader goes there by how wet the knit is at each point (materials/wet.js).
 */
const REACH = 0.012, CELL = 0.004, LEAST = 0.0004, OFF = 0.0008, GIVE = 0.0030, PASSES = 6;      // m. LEAST: what the knit keeps from the skin, OFF: from where on it counts as standing off, GIVE: how far the knit can follow into a cleft (estimate)
export class Cling {
  constructor(sock, skin, { rows, cols }) {
    this.sock = sock; this.skin = skin; const { n, bind: B, bn: N, idx, used } = sock, P = skin.base.pos, I = skin.idx, cells = new Map(), key = (x, y, z) => ((Math.floor(x / CELL) + 512) * 1024 + Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; if (P[a + 1] > 0.07 || P[a + 2] < 0.13) continue; const lo = [0, 1, 2].map((k) => Math.floor(Math.min(P[a + k], P[b + k], P[c + k]) / CELL)), hi = [0, 1, 2].map((k) => Math.floor(Math.max(P[a + k], P[b + k], P[c + k]) / CELL));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key((x + 0.5) * CELL, (y + 0.5) * CELL, (z + 0.5) * CELL), l = cells.get(k); if (l) l.push(t); else cells.set(k, [t]); }
    }
    // what each point of the knit faces: a triangle of skin straight below it
    const found = new Map(), off = [];
    for (let i = 0; i < n; i++) {
      const o = i * 3; if (!used[i] || B[o + 1] > 0.06 || B[o + 2] < 0.14) continue; let best = REACH, tri = -1, bu = 0, bv = 0; const X = B[o], Y = B[o + 1], Z = B[o + 2], dx = -N[o], dy = -N[o + 1], dz = -N[o + 2];
      for (let s = 0; s < best + CELL; s += CELL / 4) for (const t of cells.get(key(X + dx * s, Y + dy * s, Z + dz * s)) || []) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2], fx = P[c] - P[a], fy = P[c + 1] - P[a + 1], fz = P[c + 2] - P[a + 2], hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx, det = ex * hx + ey * hy + ez * hz; if (Math.abs(det) < 1e-14) continue;
        const rx = X - P[a], ry = Y - P[a + 1], rz = Z - P[a + 2], u = (rx * hx + ry * hy + rz * hz) / det; if (u < 0 || u > 1) continue; const qx = ry * ez - rz * ey, qy = rz * ex - rx * ez, qz = rx * ey - ry * ex, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
        const d = (fx * qx + fy * qy + fz * qz) / det; if (d > 0 && d < best) { best = d; tri = t; bu = u; bv = v; }
      }
      if (tri >= 0) { found.set(i, [I[tri], I[tri + 1], I[tri + 2], bu, bv, best]); if (best > OFF) off.push(i); }
    }
    // the patch: those points and two rings around them, over which the pull fades out
    let ring = new Set(off); const all = new Set(off); for (let k = 0; k < 2; k++) { const next = new Set(); for (let t = 0; t < idx.length; t += 3) if (ring.has(idx[t]) || ring.has(idx[t + 1]) || ring.has(idx[t + 2])) for (let q = 0; q < 3; q++) if (!all.has(idx[t + q])) next.add(idx[t + q]); next.forEach((i) => all.add(i)); ring = next; }
    this.ids = Uint32Array.from(all); const slot = new Map([...this.ids].map((i, k) => [i, k])); const at = [...this.ids].filter((i) => found.has(i)); this.at = Uint32Array.from(at, (i) => slot.get(i)); this.hit = Float64Array.from(at.flatMap((i) => found.get(i))); this.off = off.length; this.outside = Uint8Array.from(this.ids, (i) => (ring.has(i) ? 1 : 0));
    const tris = [], edges = []; for (let t = 0; t < idx.length; t += 3) { const q = [0, 1, 2].map((k) => idx[t + k]); if (!q.some((i) => all.has(i))) continue; tris.push(...q); if (q.every((i) => all.has(i))) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) edges.push(slot.get(q[a]), slot.get(q[b])); }
    this.tris = Uint32Array.from(tris); this.edges = Uint32Array.from(edges); const m = this.ids.length; this.e = new Float32Array(m); this.room = new Float32Array(m); this.sum = new Float32Array(m); this.cnt = new Float32Array(m); this.q = new Float32Array(n * 3); this.nr = new Float32Array(n * 3);
    sock.geometry.setAttribute('aCling', this.attr = new BufferAttribute(this.a = new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage)); this.update();      // depth of the pull, m, and the normal of the surface once it is drawn in
  }
  update() {
    const { sock: { p: P, nr: N }, skin: { p: K }, ids, at, hit, e, sum, cnt, edges, tris, q, nr, a, outside, room } = this; e.fill(0); room.fill(GIVE);      // a point with no skin below it hangs over an open cleft and goes with its neighbours
    for (let k = 0; k < at.length; k++) {
      const h = k * 6, ak = at[k], i = ids[ak] * 3, A = hit[h] * 3, B = hit[h + 1] * 3, C = hit[h + 2] * 3, u = hit[h + 3], v = hit[h + 4], w = 1 - u - v;
      let d = (P[i] - (w * K[A] + u * K[B] + v * K[C])) * N[i]
            + (P[i + 1] - (w * K[A + 1] + u * K[B + 1] + v * K[C + 1])) * N[i + 1]
            + (P[i + 2] - (w * K[A + 2] + u * K[B + 2] + v * K[C + 2])) * N[i + 2];
      d = room[ak] = Math.max(0, Math.min(d, hit[h + 5] + LEAST) - LEAST); e[ak] = GIVE * (1 - Math.exp(-d / GIVE));
    }
    for (let s = 0; s < PASSES; s++) { sum.set(e); cnt.fill(1); for (let k = 0; k < edges.length; k += 2) { const x = edges[k], y = edges[k + 1]; sum[x] += e[y]; sum[y] += e[x]; cnt[x]++; cnt[y]++; } for (let k = 0; k < e.length; k++) e[k] = outside[k] ? 0 : Math.min(sum[k] / cnt[k], room[k]); }      // never into the skin
    for (let k = 0; k < tris.length; k++) { const i = tris[k] * 3; q[i] = P[i]; q[i + 1] = P[i + 1]; q[i + 2] = P[i + 2]; nr[i] = nr[i + 1] = nr[i + 2] = 0; }
    for (let k = 0; k < ids.length; k++) { const i = ids[k] * 3, ek = e[k]; q[i] -= N[i] * ek; q[i + 1] -= N[i + 1] * ek; q[i + 2] -= N[i + 2] * ek; }
    for (let t = 0; t < tris.length; t += 3) {
      const A = tris[t] * 3, B = tris[t + 1] * 3, C = tris[t + 2] * 3;
      const ax = q[A], ay = q[A + 1], az = q[A + 2];
      const ux = q[B] - ax, uy = q[B + 1] - ay, uz = q[B + 2] - az;
      const vx = q[C] - ax, vy = q[C + 1] - ay, vz = q[C + 2] - az;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      nr[A] += x; nr[A + 1] += y; nr[A + 2] += z;
      nr[B] += x; nr[B + 1] += y; nr[B + 2] += z;
      nr[C] += x; nr[C + 1] += y; nr[C + 2] += z;
    }
    for (let k = 0; k < ids.length; k++) {
      const i = ids[k], o = i * 3, nx = nr[o], ny = nr[o + 1], nz = nr[o + 2];
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), j = i * 4;
      a[j] = outside[k] ? 0 : Math.max(e[k], 1e-7); a[j + 1] = nx * l; a[j + 2] = ny * l; a[j + 3] = nz * l;
    }
    this.attr.needsUpdate = true;
  }
  /** deepest pull, mm, and how many points of the knit stand off the skin */
  read() { return { deepest: +(Math.max(0, ...this.e) * 1000).toFixed(2), points: this.off }; }
}
