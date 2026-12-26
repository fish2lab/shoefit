import { BufferGeometry, BufferAttribute, DynamicDrawUsage, Vector3, Matrix4 } from 'three';
/**
 * Mary Jane strap: a narrow XPBD cloth strip + buckle rigid cluster.
 * The solver loop (predict / compliant distance constraints / velocity update) follows
 * Matthias Müller, "Ten Minute Physics" 14-cloth, MIT (see THIRD_PARTY.md). Everything else (rigid
 * buckle cluster, openable link, contact against the deforming foot) is specific to this demo.
 */
const ROWS = 40, COLS = 3, WIDTH = 0.0105, HALF = 0.0009;
const V = () => new Vector3();

export class Strap {
  constructor(last, skin, bones) {
    this.last = last; this.closed = true; this.tension = 0; this.slack = 0;
    this.layout(skin, bones); this.build();
  }
  layout(skinLayer) {
    const rim = this.last.info.rim.map((a) => new Vector3(...a));
    const pick = (side, z) => rim.filter((p) => Math.sign(p.x + 0.004) === side).reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
    const out = (p, down, o) => { const q = p.clone(); q.y -= down; for (let i = 0; i < 3; i++) { const d = this.last.sample(q.x, q.y, q.z), g = this.last.g; const m = o + 0.0018 - d; q.x += g[0] * m; q.z += g[2] * m; } return q; };
    const A = out(pick(-1, 0.082), 0.008, HALF), B = out(pick(1, 0.080), 0.016, HALF + 0.0005);
    const C = A.clone().add(B).multiplyScalar(0.5), X = B.clone().sub(A).normalize(), up = new Vector3(0, 0.80, 0.60); up.addScaledVector(X, -up.dot(X)).normalize();
    const Nn = V().crossVectors(X, up).normalize();                     // strap plane normal = across direction
    // section of the foot surface in the strap plane -> convex hull = taut path
    const P = skinLayer.p, pts = [[A.clone().sub(C).dot(X), 0], [B.clone().sub(C).dot(X), 0]], q = V();
    for (let i = 0; i < P.length; i += 3) { if (!P[i] && !P[i + 1]) continue; q.set(P[i], P[i + 1], P[i + 2]).sub(C); const d = q.dot(Nn), h = q.dot(up); if (Math.abs(d) < 0.005 && h > 0 && h < 0.09 && Math.abs(q.dot(X)) < 0.06) pts.push([q.dot(X), h + HALF + 0.0004]); }
    for (const r of rim) { q.copy(r).sub(C); if (Math.abs(q.dot(Nn)) < 0.006 && q.dot(up) > 0) pts.push([q.dot(X) + Math.sign(q.dot(X)) * 0.0025, q.dot(up)]); }
    const [xa, xb] = [pts[0][0], pts[1][0]]; for (let i = pts.length - 1; i > 1; i--) if (pts[i][0] <= xa + 0.0005 || pts[i][0] >= xb - 0.0005) pts.splice(i, 1);   // the path must start and end at the anchors
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const H = [];
    for (const p of pts) { while (H.length > 1) { const [a, b] = H.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0) H.pop(); else break; } H.push(p); }
    const hull = H.map(([a, b]) => C.clone().addScaledVector(X, a).addScaledVector(up, b)); let L = 0; const cum = [0];
    for (let i = 1; i < hull.length; i++) cum.push(L += hull[i].distanceTo(hull[i - 1]));
    this.at = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; return hull[i - 1].clone().lerp(hull[i], (s - cum[i - 1]) / Math.max(1e-9, cum[i] - cum[i - 1])); };
    this.L = L; this.across = Nn; this.ds = L / (ROWS - 1);
    this.iB = Math.round((ROWS - 1) * (1 - 0.026 / L));                  // buckle row
    this.ax = X;
  }
  build() {
    const n = ROWS * COLS, x = this.x = new Float32Array(n * 3), w = this.wt = new Float32Array(n).fill(1);
    for (let i = 0; i < ROWS; i++) { const c = this.at(this.ds * i); for (let j = 0; j < COLS; j++) { const q = c.clone().addScaledVector(this.across, (j - 1) * WIDTH / 2); x.set([q.x, q.y, q.z], (i * COLS + j) * 3); } }
    for (let j = 0; j < COLS; j++) { w[j] = 0; w[COLS + j] = 0; w[n - 1 - j] = 0; }
    this.x0 = x.slice(); this.prev = x.slice(); this.v = new Float32Array(n * 3);
    const iB = this.iB; this.bk = [iB - 1, iB, iB + 1];
    for (const r of this.bk) for (let j = 0; j < COLS; j++) w[r * COLS + j] = 0.22;       // metal is heavier than leather
    const id = (i, j) => i * COLS + j, d = (a, b) => Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]);
    const con = []; const add = (a, b, c, k) => con.push({ a, b, l: d(a, b), c, k });
    const inB = (r) => r >= iB - 1 && r <= iB + 1;
    for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) {
      const kind = i + 1 === iB - 1 ? 'link' : i >= iB + 1 ? 'tab' : inB(i) && inB(i + 1) ? 'rigid' : 'strap';
      const comp = kind === 'tab' ? 4e-3 : 0;                            // the buckle tab is the elastic gore
      if (i < ROWS - 1) add(id(i, j), id(i + 1, j), comp, kind);
      if (j < COLS - 1) add(id(i, j), id(i, j + 1), 0, inB(i) ? 'rigid' : 'w');
      if (i < ROWS - 1 && j < COLS - 1) { add(id(i, j), id(i + 1, j + 1), comp || 2e-6, kind); add(id(i, j + 1), id(i + 1, j), comp || 2e-6, kind); }
      if (i < ROWS - 2) add(id(i, j), id(i + 2, j), 4e-4, i + 2 === iB - 1 || i + 1 === iB - 1 ? 'link' : 'bend');
    }
    for (let j = 0; j < COLS; j++) for (let k = 0; k < COLS; k++) add(id(iB - 1, j), id(iB + 1, k), 0, 'rigid');
    this.con = con; this.rest = this.bucklePoint(V()); this.indent = 0;
    // render strip
    this.main = new Ribbon((iB - 1) * 3 + 2); this.tab = new Ribbon((ROWS - 1 - iB) * 3 + 1); this.tail = new Ribbon(20);
  }
  /** pre-select surface vertices the strap can ever touch */
  candidates(layer, shoeMesh) {
    const near = (x, y, z) => { let m = 1; for (let i = 0; i < ROWS; i += 2) { const k = (i * COLS + 1) * 3; m = Math.min(m, (x - this.x0[k]) ** 2 + (y - this.x0[k + 1]) ** 2 + (z - this.x0[k + 2]) ** 2); } return m; };
    const P = layer.p, c = [], dent = [];
    for (let i = 0; i < layer.n; i++) { if (!layer.used[i] || layer.bind[i * 3 + 1] > 0.2) continue; const m = near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); if (m < 0.030 ** 2) c.push(i); if (m < 0.022 ** 2) dent.push(i); }
    this.cand = Uint32Array.from(c); this.dent = Uint32Array.from(dent); this.layer = layer;
    const s = []; const Q = shoeMesh.pos, N = shoeMesh.nrm; for (let i = 0; i < Q.length; i += 3) if (near(Q[i], Q[i + 1], Q[i + 2]) < 0.022 ** 2) s.push(Q[i], Q[i + 1], Q[i + 2], N[i], N[i + 1], N[i + 2]);
    this.stat = Float32Array.from(s);
  }
  bucklePoint(o) { const k = (this.iB * COLS + 1) * 3; return o.set(this.x[k], this.x[k + 1], this.x[k + 2]); }
  /** how hard the strip bites: a little preload even when neutral */
  get squeeze() { return this.closed ? Math.min(1, 0.30 + 1.9 * this.tension) : 0; }
  /** signed buckle travel along the strap, + = pulled up toward the instep */
  travel() { const d = this.bucklePoint(V()).sub(this.rest); return -d.dot(this.pullDir); }
  reset() { this.x.set(this.x0); this.prev.set(this.x0); this.v.fill(0); }

  step(dt, grav) {
    const { x, prev, v, wt, con, layer, cand, stat } = this, n = ROWS * COLS, P = layer.p, N = layer.sn;
    // contact planes, once per frame
    // Foot and shoe each contribute their own plane: near the topline a particle touches both.
    const pf = this.pf || (this.pf = new Float32Array(n * 4)), ps = this.ps || (this.ps = new Float32Array(n * 4)), soft = this.squeeze * this.indent, R2 = 0.012 ** 2;
    for (let i = 0; i < n; i++) {
      const X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], m = i * 4; let bd = R2, b = -1; pf[m + 3] = ps[m + 3] = -1e3;
      for (let k = 0; k < cand.length; k++) { const q = cand[k] * 3, d = (P[q] - X) ** 2 + (P[q + 1] - Y) ** 2 + (P[q + 2] - Z) ** 2; if (d < bd) { bd = d; b = q; } }
      if (b >= 0) { pf[m] = N[b]; pf[m + 1] = N[b + 1]; pf[m + 2] = N[b + 2]; pf[m + 3] = P[b] * N[b] + P[b + 1] * N[b + 1] + P[b + 2] * N[b + 2] + HALF - soft; }
      bd = R2; b = -1; for (let k = 0; k < stat.length; k += 6) { const d = (stat[k] - X) ** 2 + (stat[k + 1] - Y) ** 2 + (stat[k + 2] - Z) ** 2; if (d < bd) { bd = d; b = k; } }
      if (b >= 0) { ps[m] = stat[b + 3]; ps[m + 1] = stat[b + 4]; ps[m + 2] = stat[b + 5]; ps[m + 3] = stat[b] * stat[b + 3] + stat[b + 1] * stat[b + 4] + stat[b + 2] * stat[b + 5] + HALF; }
    }
    const SUB = 10, h = dt / SUB, scale = 1 + this.slack + (this.fit || 0); let ten = 0, tc = 0;
    for (let s = 0; s < SUB; s++) {
      for (let i = 0; i < n; i++) { if (!wt[i]) continue; const k = i * 3; v[k] += grav.x * h; v[k + 1] += grav.y * h; v[k + 2] += grav.z * h; for (let c = 0; c < 3; c++) { prev[k + c] = x[k + c]; x[k + c] += v[k + c] * h; } }
      for (let it = 0; it < 4; it++) {
        for (let q = 0; q < con.length; q++) {
          const c = con[it & 1 ? con.length - 1 - q : q]; if (!this.closed && c.k === 'link') continue; const w = wt[c.a] + wt[c.b]; if (!w) continue;
          const a = c.a * 3, b = c.b * 3; let dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2]; const len = Math.sqrt(dx * dx + dy * dy + dz * dz); if (len < 1e-9) continue;
          const C = len - c.l * (c.k === 'strap' || c.k === 'link' ? scale : 1); if (c.k === 'bend' && C > 0) continue;
          const l = -C / (w + c.c / h / h * 1e-3) / len; dx *= l; dy *= l; dz *= l;
          x[a] += dx * wt[c.a]; x[a + 1] += dy * wt[c.a]; x[a + 2] += dz * wt[c.a]; x[b] -= dx * wt[c.b]; x[b + 1] -= dy * wt[c.b]; x[b + 2] -= dz * wt[c.b];
          if (s === SUB - 1 && it === 3 && c.k === 'tab') { ten += Math.max(0, C / c.l); tc++; }
        }
        for (const pl of [ps, pf]) for (let i = 0; i < n; i++) {
          if (!wt[i]) continue; const k = i * 3, m = i * 4, nx = pl[m], ny = pl[m + 1], nz = pl[m + 2], d = x[k] * nx + x[k + 1] * ny + x[k + 2] * nz - pl[m + 3]; if (d >= 0) continue;
          x[k] -= nx * d; x[k + 1] -= ny * d; x[k + 2] -= nz * d; if (pl === ps) continue;
          const tx = x[k] - prev[k], ty = x[k + 1] - prev[k + 1], tz = x[k + 2] - prev[k + 2], tn = tx * nx + ty * ny + tz * nz, mu = 0.012; x[k] -= mu * (tx - tn * nx); x[k + 1] -= mu * (ty - tn * ny); x[k + 2] -= mu * (tz - tn * nz);
        }
      }
      const damp = Math.exp(-14 * h); for (let i = 0; i < n; i++) if (wt[i]) for (let c = 0; c < 3; c++) { const k = i * 3 + c; v[k] = (x[k] - prev[k]) / h * damp; }
    }
    this.strain = tc ? ten / tc : 0; const target = this.closed ? Math.min(1, Math.max(0, this.strain - 0.03) / 0.20) : 0; this.tension += (target - this.tension) * Math.min(1, dt * 18);
  }

  /** take up slack like a wearer would: shorten the strip until the tab just starts to load in the neutral pose */
  settle() {
    const g = new Vector3(0, -9.8, 0); this.fit = 0;
    for (let k = 0; k < 90; k++) { this.step(1 / 60, g); if (k > 15 && k < 75) this.fit += this.strain < 0.03 ? -0.0025 : this.strain > 0.05 ? 0.0015 : 0; }
    const x = this.x; for (const c of this.con) if (c.k === 'tab') c.l = 0.965 * Math.hypot(x[c.a * 3] - x[c.b * 3], x[c.a * 3 + 1] - x[c.b * 3 + 1], x[c.a * 3 + 2] - x[c.b * 3 + 2]);
    this.bucklePoint(this.rest); this.pullDir = this.frame(this.iB, {}).a.clone(); this.x0.set(this.x); this.v.fill(0);
  }

  /** press the strap footprint into a skin / sock surface; `under` = cloth between strap and this layer */
  dentLayer(layer, list, under, falloff, bulge) {
    const { x, across: A } = this, P = layer.p, N = layer.sn, S = layer.press, last = this.closed ? ROWS : this.iB - 1;
    for (let k = 0; k < list.length; k++) {
      const q = list[k] * 3, X = P[q], Y = P[q + 1], Z = P[q + 2]; let bd = 1, bi = 0;
      for (let i = 2; i < last; i++) { const m = (i * COLS + 1) * 3, d = (x[m] - X) ** 2 + (x[m + 1] - Y) ** 2 + (x[m + 2] - Z) ** 2; if (d < bd) { bd = d; bi = i; } }
      const m = (bi * COLS + 1) * 3, dx = X - x[m], dy = Y - x[m + 1], dz = Z - x[m + 2], lat = Math.abs(dx * A.x + dy * A.y + dz * A.z), nx = N[q], ny = N[q + 1], nz = N[q + 2];
      const hn = dx * nx + dy * ny + dz * nz; if (bd - lat * lat - hn * hn > 0.006 ** 2) continue;     // past the end of the strip, not beside it
      const h = hn + HALF + under + 0.0002; if (h <= -0.004 || lat > 0.03) continue; const e = Math.max(0, lat - WIDTH / 2);
      const c = this.last.rim(X, Y, Z), ct = Math.max(0, Math.min(1, (c - 0.001) / 0.007)), f = Math.exp(-((e / falloff) ** 2)) * ct * ct * (3 - 2 * ct), dep = Math.max(0, Math.min(h, 0.0055)) * f, up = e > 0 ? bulge * this.squeeze * ct * Math.exp(-(((e - falloff * 1.7) / falloff) ** 2)) : 0;
      const t = up - dep; P[q] += nx * t; P[q + 1] += ny * t; P[q + 2] += nz * t; S[list[k]] = Math.max(S[list[k]], dep + 0.0016 * this.squeeze * f);
    }
  }

  frame(r, out) {       // orthonormal frame at a row: along, across, normal
    const { x } = this, g = (i, j, o) => { const k = (Math.max(0, Math.min(ROWS - 1, i)) * COLS + j) * 3; return o.set(x[k], x[k + 1], x[k + 2]); };
    const a = g(r + 1, 1, V()).sub(g(r - 1, 1, V())).normalize(), c = g(r, 2, V()).sub(g(r, 0, V())); c.addScaledVector(a, -c.dot(a)).normalize();
    out.p = g(r, 1, V()); out.a = a; out.c = c; out.n = V().crossVectors(a, c).normalize(); const s = out.n.dot(out.p.clone().setY(out.p.y - 0.05).setZ(0)) < 0 ? -1 : 1; out.n.multiplyScalar(s); return out;
  }
  render(buckle) {
    const f = []; for (let i = 0; i < ROWS; i++) f.push(this.frame(i, {})); for (let i = 1; i < ROWS; i++) if (f[i].n.dot(f[i - 1].n) < 0) f[i].n.negate();
    const iB = this.iB; this.main.set(f.slice(0, iB + 1), WIDTH, HALF, 0); this.tab.set(f.slice(iB), WIDTH * 0.92, HALF, 0);
    const F = f[iB], T = []; const e = f[ROWS - 1];
    for (let k = 0; k < 8; k++) { const t = k / 7, r = Math.min(ROWS - 1, iB + t * 6), i = r | 0, a = f[i], b = f[Math.min(ROWS - 1, i + 1)], u = r - i; T.push({ p: a.p.clone().lerp(b.p, u).addScaledVector(a.n, 0.0019 + 0.0006 * t * t), a: a.a, c: a.c, n: a.n }); }
    this.tail.set(T, WIDTH, HALF * 0.9, 1);
    const X = F.c.clone(), Y = F.n, Z = V().crossVectors(X, Y); buckle.matrix.copy(new Matrix4().makeBasis(X, Y, Z)).setPosition(F.p.clone().addScaledVector(Y, 0.0012)); buckle.matrixWorldNeedsUpdate = true;
    this.bucklePos = F.p;
  }
  get meshes() { return [this.main, this.tab, this.tail]; }
}

/** swept rounded-rectangle ribbon */
class Ribbon {
  constructor(seg) {
    this.seg = seg; const prof = []; const K = 4; for (const [cx, cy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let k = 0; k < K; k++) { const a = (a0 + 90 * k / (K - 1)) * Math.PI / 180; prof.push([cx, cy, Math.cos(a), Math.sin(a)]); }
    this.prof = prof; const m = prof.length, n = (seg + 1) * m; this.p = new Float32Array((n + 2) * 3); this.n = new Float32Array((n + 2) * 3); const s = new Float32Array(n + 2).fill(1), uv = new Float32Array((n + 2) * 2), idx = [];
    for (let i = 0; i < seg; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; idx.push(a, a + m, b, b, a + m, b + m); }
    for (let j = 0; j < m; j++) idx.push(n, j, (j + 1) % m, n + 1, seg * m + (j + 1) % m, seg * m + j);
    const g = this.geometry = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(this.p, 3).setUsage(DynamicDrawUsage)); g.setAttribute('normal', new BufferAttribute(this.n, 3).setUsage(DynamicDrawUsage)); g.setAttribute('aS', new BufferAttribute(s, 1)); g.setAttribute('uv', new BufferAttribute(uv, 2)); this.uv = uv; g.setIndex(idx);
  }
  set(f, W, H, taper) {
    const { seg, prof, p, n, uv } = this, m = prof.length, r = H * 0.8, q = V(), N = V(); let o = 0, len = 0, lp = null;
    for (let i = 0; i <= seg; i++) {
      const u = i / seg * (f.length - 1), a = Math.min(f.length - 1, u | 0), b = Math.min(f.length - 1, a + 1), t = u - a, z = f[Math.max(0, a - 1)], y = f[Math.min(f.length - 1, b + 1)];
      const cr = (k) => { const g = V(); for (const c of ['x', 'y', 'z']) { const A = z[k][c], B = f[a][k][c], C = f[b][k][c], D = y[k][c]; g[c] = 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t * t * t); } return g; };
      const P = cr('p'), c = f[a].c.clone().lerp(f[b].c, t).normalize(), nn = f[a].n.clone().lerp(f[b].n, t).normalize(); if (lp) len += lp.distanceTo(P); lp = P;
      const e = i / seg, w = taper ? W / 2 * Math.sqrt(Math.max(0.12, 1 - Math.max(0, (e - 0.72) / 0.28) ** 2)) : W / 2;
      for (const [sx, sy, cx, cy] of prof) { q.copy(P).addScaledVector(c, sx * (w - r) + cx * r).addScaledVector(nn, sy * (H - r) + cy * r); N.copy(c).multiplyScalar(cx).addScaledVector(nn, cy); p.set([q.x, q.y, q.z], o * 3); n.set([N.x, N.y, N.z], o * 3); uv[o * 2] = (sx * (w - r) + cx * r); uv[o * 2 + 1] = len; o++; }
      if (i === 0 || i === seg) { const k = (i ? (seg + 1) * m + 1 : (seg + 1) * m) * 3; p.set([P.x, P.y, P.z], k); n.set([f[a].a.x * (i ? 1 : -1), f[a].a.y * (i ? 1 : -1), f[a].a.z * (i ? 1 : -1)], k); }
    }
    const A = this.geometry.attributes; A.position.needsUpdate = A.normal.needsUpdate = A.uv.needsUpdate = true;
  }
}
