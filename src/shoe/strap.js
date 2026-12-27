import { clothGrid, project } from '../vendor/cloth.js';
import { BufferGeometry, BufferAttribute, DynamicDrawUsage, Vector3 } from 'three';
/**
 * Mary Jane strap: a narrow XPBD cloth strip + buckle rigid cluster.
 * The solver loop (predict / compliant distance constraints / velocity update) follows
 * Matthias Müller, "Ten Minute Physics" 14-cloth, MIT (see THIRD_PARTY.md). Everything else (rigid
 * buckle cluster, openable link, contact against the deforming foot) is specific to this demo.
 */
const ROWS = 40, COLS = 3, WIDTH = 0.0098, HALF = 0.0008;
const V = () => new Vector3();

/** Points (six floats each: place, normal) sorted into cells, to find the nearest one within REACH. Of two equally near the first wins, as in a plain scan. */
const CELL = 0.004, RINGS = 3, REACH = CELL * RINGS;
class Near {
  constructor(count) { this.count = count; this.cell = new Int32Array(count); this.order = new Int32Array(count); this.lo = [0, 0, 0]; this.n = [1, 1, 1]; this.first = new Int32Array(2); }
  fill(P) {
    const { count, cell, order, lo, n } = this; this.P = P; if (!count) return this;
    for (let k = 0; k < 3; k++) { let a = Infinity, b = -Infinity; for (let q = k; q < count * 6; q += 6) { const v = P[q]; if (v < a) a = v; if (v > b) b = v; } lo[k] = a; n[k] = Math.floor((b - a) / CELL) + 1; }
    const size = n[0] * n[1] * n[2] + 1; if (this.first.length < size) this.first = new Int32Array(size * 2); const { first } = this; first.fill(0, 0, size);
    for (let i = 0, q = 0; i < count; i++, q += 6) { const c = (Math.floor((P[q] - lo[0]) / CELL) * n[1] + Math.floor((P[q + 1] - lo[1]) / CELL)) * n[2] + Math.floor((P[q + 2] - lo[2]) / CELL); cell[i] = c; first[c + 1]++; }
    for (let c = 1; c < size; c++) first[c] += first[c - 1];
    for (let i = count - 1; i >= 0; i--) order[--first[cell[i] + 1]] = i * 6;      // leaves first[c + 1] at the start of cell c
    this.size = size; return this;
  }
  /** offset of the nearest point, or -1 */
  find(X, Y, Z) {
    const { P, order, first, lo, n, count, size } = this; if (!count) return -1; const [ni, nj, nk] = n, ci = Math.floor((X - lo[0]) / CELL), cj = Math.floor((Y - lo[1]) / CELL), ck = Math.floor((Z - lo[2]) / CELL); let bd = REACH * REACH, b = -1;
    for (let r = 0; r <= RINGS; r++) {
      if (b >= 0 && bd < ((r - 1) * CELL) ** 2 * (1 - 1e-5) && r > 1) break;      // whatever is left lies further out than that
      for (let i = Math.max(0, ci - r); i <= Math.min(ni - 1, ci + r); i++) for (let j = Math.max(0, cj - r); j <= Math.min(nj - 1, cj + r); j++) {
        const shell = Math.abs(i - ci) === r || Math.abs(j - cj) === r;
        for (let k = shell ? Math.max(0, ck - r) : ck - r; k <= Math.min(nk - 1, ck + r); k += shell || r === 0 ? 1 : 2 * r) {
          if (k < 0) continue; const c = (i * nj + j) * nk + k;
          for (let m = first[c + 1], e = c + 2 < size ? first[c + 2] : count; m < e; m++) { const q = order[m], d = (P[q] - X) ** 2 + (P[q + 1] - Y) ** 2 + (P[q + 2] - Z) ** 2; if (d < bd || (d === bd && b >= 0 && q < b)) { bd = d; b = q; } }
        }
      }
    }
    return b;
  }
}

export class Strap {
  constructor(last, skin, bones) {
    this.last = last; this.closed = true; this.tension = 0; this.slack = 0; this.vmax = 0.6;
    this.layout(skin, bones); this.build();
  }
  layout(skinLayer) {
    const rim = this.last.info.rim.map((a) => new Vector3(...a));
    const pick = (side, z) => rim.filter((p) => Math.sign(p.x + 0.004) === side).reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
    const out = (p, down, o) => { const q = p.clone(); q.y -= down; for (let i = 0; i < 3; i++) { const d = this.last.sample(q.x, q.y, q.z), g = this.last.g; const m = o + 0.0018 - d; q.x += g[0] * m; q.z += g[2] * m; } return q; };
    const A = out(pick(-1, 0.062), 0.008, HALF), B = out(pick(1, 0.062), 0.015, HALF + 0.0005);
    const C = A.clone().add(B).multiplyScalar(0.5), X = B.clone().sub(A).normalize(), up = new Vector3(0, 0.79, 0.613); up.addScaledVector(X, -up.dot(X)).normalize();
    const Nn = V().crossVectors(X, up).normalize();                     // strap plane normal = across direction
    // exact section of the foot surface and the topline with the strap plane -> convex hull = taut path
    const pts = [[A.clone().sub(C).dot(X), 0], [B.clone().sub(C).dot(X), 0]], a = V(), b = V();
    const cut = (off, lift) => { const d = a.sub(C).dot(Nn), e = b.sub(C).dot(Nn); if (d * e > 0 || d === e) return; a.lerp(b, d / (d - e)); const u = a.dot(X), h = a.dot(up); if (h > 0 && h < 0.10 && Math.abs(u) < 0.06) pts.push([u + Math.sign(u) * off, h + lift]); };
    const P = skinLayer.p, I = skinLayer.idx; for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { a.fromArray(P, I[t + k] * 3); b.fromArray(P, I[t + (k + 1) % 3] * 3); cut(0, HALF); }
    for (let k = 0; k < rim.length; k++) { a.copy(rim[k]); b.copy(rim[(k + 1) % rim.length]); cut(0.0025, 0); }
    const [xa, xb] = [pts[0][0], pts[1][0]]; for (let i = pts.length - 1; i > 1; i--) if (pts[i][0] <= xa + 0.0005 || pts[i][0] >= xb - 0.0005) pts.splice(i, 1);   // the path must start and end at the anchors
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const H = [];
    for (const p of pts) { while (H.length > 1) { const [a, b] = H.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0) H.pop(); else break; } H.push(p); }
    const hull = H.map(([a, b]) => C.clone().addScaledVector(X, a).addScaledVector(up, b)); let L = 0; const cum = [0];
    for (let i = 1; i < hull.length; i++) cum.push(L += hull[i].distanceTo(hull[i - 1]));
    this.at = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; return hull[i - 1].clone().lerp(hull[i], (s - cum[i - 1]) / Math.max(1e-9, cum[i] - cum[i - 1])); };
    this.L = L; this.across = Nn; this.ds = L / (ROWS - 1);
    this.iB = Math.round((ROWS - 1) * (1 - 0.0215 / L));                  // buckle row
    this.ax = X;
  }
  build() {
    const n = ROWS * COLS, x = this.x = new Float32Array(n * 3), w = this.wt = new Float32Array(n).fill(1);
    for (let i = 0; i < ROWS; i++) { const c = this.at(this.ds * i); for (let j = 0; j < COLS; j++) { const q = c.clone().addScaledVector(this.across, (j - 1) * WIDTH / 2); x.set([q.x, q.y, q.z], (i * COLS + j) * 3); } }
    for (let j = 0; j < COLS; j++) { w[j] = 0; w[COLS + j] = 0; w[n - 1 - j] = 0; }
    this.x0 = x.slice(); this.x00 = x.slice(); this.prev = x.slice(); this.v = new Float32Array(n * 3);
    const iB = this.iB; this.bk = [iB - 1, iB, iB + 1];
    for (const r of this.bk) for (let j = 0; j < COLS; j++) w[r * COLS + j] = 0.22;       // metal is heavier than leather
    const id = (i, j) => i * COLS + j, d = (a, b) => Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]);
    const con = []; const add = (a, b, c, k) => con.push({ a, b, l: d(a, b), c, k });
    const inB = (r) => r >= iB - 1 && r <= iB + 1;
    for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) {
      // longitudinal bends spanning the break must release with the clasp
      if (i < ROWS - 2) add(id(i, j), id(i + 2, j), 8e-5, i + 2 === iB - 1 || i + 1 === iB - 1 ? 'link' : 'bend');
    }
    for (let j = 0; j < COLS; j++) for (let k = 0; k < COLS; k++) add(id(iB - 1, j), id(iB + 1, k), 0, 'rigid');
    clothGrid(ROWS, COLS, (a,b) => {
      const i = Math.floor(b / COLS), j = Math.floor(a / COLS);
      const kind = i === j ? (inB(i) ? 'rigid' : 'w')
        : j === iB - 1 ? 'link' : i >= iB + 1 ? 'tab' : inB(i) && inB(j) ? 'rigid' : 'strap';
      const diagonal = i !== j && a % COLS !== b % COLS;
      add(a, b, kind === 'tab' ? 0.003 : kind !== 'strap' ? 0 : diagonal ? 0.0030 : 0.0014, kind);     // elastic gore: the strip gives before the clasp is dragged off its line
    });
    this.con = con; this.rest = this.bucklePoint(V()); this.indent = 0;
    // render strip: rows up to two before the clasp, then finer samples through the clasp to the rounded tip
    const tip = 2 + 0.0180 / this.ds; this.through = [.35, .7, 1.05, 1.4, 1.75, 2.1, 2.5, 3, 3.5, 4, 4.4]; for (const d of [1.5, 1.2, .9, .65, .45, .28, .15, .06, 0]) if (tip - d > 4.6) this.through.push(tip - d); this.main = new Ribbon((iB - 2 + this.through.length) * 3); this.tab = new Ribbon((ROWS - 1 - iB) * 3 + 1);
  }
  /** squared distance of a point from the neutral strap */
  off(x, y, z) { const { x0 } = this; let m = 1; for (let i = 0; i < ROWS; i += 2) { const k = (i * COLS + 1) * 3; m = Math.min(m, (x - x0[k]) ** 2 + (y - x0[k + 1]) ** 2 + (z - x0[k + 2]) ** 2); } return m; }
  /** vertices of a skin or sock within r of the neutral strap: all it can ever touch or dent */
  near(layer, r) { const P = layer.p, c = []; for (let i = 0; i < layer.n; i++) if (layer.used[i] && layer.bind[i * 3 + 1] <= 0.2 && this.off(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) < r * r) c.push(i); return Uint32Array.from(c); }
  /** what it lies on: the outer layer of the foot, which moves, and the upper, which does not */
  lieOn(layer, shoeMesh) {
    this.layer = layer; this.cand = this.near(layer, 0.030); this.foot = new Near(this.cand.length);
    const s = []; const Q = shoeMesh.pos, N = shoeMesh.nrm; for (let i = 0; i < Q.length; i += 3) if (this.off(Q[i], Q[i + 1], Q[i + 2]) < 0.022 ** 2) s.push(Q[i], Q[i + 1], Q[i + 2], N[i], N[i + 1], N[i + 2]);
    this.stat = Float32Array.from(s); this.upper = new Near(s.length / 6).fill(this.stat);
  }
  bucklePoint(o) { const k = (this.iB * COLS + 1) * 3; return o.set(this.x[k], this.x[k + 1], this.x[k + 2]); }
  /** how hard the strip bites: a little preload even when neutral */
  get squeeze() { return this.closed ? Math.min(1, 0.30 + 1.9 * this.tension) : 0; }
  /** signed buckle travel along the strap, + = pulled up toward the instep */
  travel() { const d = this.bucklePoint(V()).sub(this.rest); return -d.dot(this.pullDir); }
  reset() { this.clock = 0; this.contact = null; this.rows = null; this.x.set(this.x0); this.prev.set(this.x0); this.v.fill(0); }

  /** Sample the moving instep at 120 Hz. Keep the fractional remainder,
   * and cap catch-up at the same 50 ms as the interactive frame clock. */
  advance(dt, grav) {
    const tick = 1 / 120, { cand, layer } = this;
    if (!(dt > 0)) return;
    const span = Math.min(dt, 0.05), size = cand.length * 6;
    const c = this.contact ||= { from: new Float32Array(size), to: new Float32Array(size), at: new Float32Array(size), first: true };
    for (let i = 0; i < cand.length; i++) {
      const j = cand[i] * 3;
      for (let k = 0; k < 3; k++) { c.to[6 * i + k] = layer.p[j + k]; c.to[6 * i + 3 + k] = layer.sn[j + k]; }
    }
    if (c.first) { c.from.set(c.to); c.first = false; }
    this.clock = (this.clock || 0) + span;
    while (this.clock >= tick - 1e-12) {
      this.clock = Math.max(0, this.clock - tick);
      const t = 1 - this.clock / span;
      for (let i = 0; i < size; i++) c.at[i] = c.from[i] + (c.to[i] - c.from[i]) * t;
      this.step(tick, grav, c.at);
    }
    const old = c.from; c.from = c.to; c.to = old;
  }

  step(dt, grav, surface) {
    this.rows = null;
    const { x, prev, v, wt, con, stat, upper } = this, foot = this.foot.fill(surface), n = ROWS * COLS;
    // Foot and shoe each contribute their own plane: near the topline a particle touches both.
    const pf = this.pf || (this.pf = new Float32Array(n * 4)), ps = this.ps || (this.ps = new Float32Array(n * 4)), soft = this.squeeze * this.indent;
    for (let i = 0; i < n; i++) {
      const X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], m = i * 4; let b = foot.find(X, Y, Z); pf[m + 3] = ps[m + 3] = -1e3;
      if (b >= 0) {
        pf[m] = surface[b + 3]; pf[m + 1] = surface[b + 4]; pf[m + 2] = surface[b + 5];
        pf[m + 3] = surface[b] * pf[m] + surface[b + 1] * pf[m + 1] + surface[b + 2] * pf[m + 2] + HALF - soft;
      }
      if (this.last.rim(X, Y, Z) > 0.0015) continue;      // above the topline there is no upper, only its tangent plane
      b = upper.find(X, Y, Z);
      if (b >= 0) { ps[m] = stat[b + 3]; ps[m + 1] = stat[b + 4]; ps[m + 2] = stat[b + 5]; ps[m + 3] = stat[b] * stat[b + 3] + stat[b + 1] * stat[b + 4] + stat[b + 2] * stat[b + 5] + HALF; }
    }
    const A = this.across, SUB = 5, h = dt / SUB, scale = 0.955 + this.slack;      // the gore is sewn in stretched, so the strip stays taut when the foot sinks
    for (let s = 0; s < SUB; s++) {
      for (let i = 0; i < n; i++) { if (!wt[i]) continue; const k = i * 3; v[k] += grav.x * h; v[k + 1] += grav.y * h; v[k + 2] += grav.z * h; for (let c = 0; c < 3; c++) { prev[k + c] = x[k + c]; x[k + c] += v[k + c] * h; } }
      for (let it = 0; it < 4; it++) {
        for (let q = 0; q < con.length; q++) {
          const c = con[it & 1 ? con.length - 1 - q : q]; if (!this.closed && c.k === 'link') continue;
          const rest = c.l * (c.k === 'strap' || c.k === 'link' || c.k === 'bend' ? scale : 1);
          project(x, wt, c.a, c.b, rest, c.c * 1e-3 / (h*h), c.k === 'bend');
        }
        for (const pl of [ps, pf]) for (let i = 0; i < n; i++) {
          if (!wt[i]) continue; const k = i * 3, m = i * 4, nx = pl[m], ny = pl[m + 1], nz = pl[m + 2], d = x[k] * nx + x[k + 1] * ny + x[k + 2] * nz - pl[m + 3]; if (d >= 0) continue;
          x[k] -= nx * d; x[k + 1] -= ny * d; x[k + 2] -= nz * d; if (pl === ps) continue;
          const tx = x[k] - prev[k], ty = x[k + 1] - prev[k + 1], tz = x[k + 2] - prev[k + 2], tn = tx * nx + ty * ny + tz * nz, mu = 0.012; x[k] -= mu * (tx - tn * nx); x[k + 1] -= mu * (ty - tn * ny); x[k + 2] -= mu * (tz - tn * nz);
        }
      }
      // a flat strap barely bends edgewise: it stays near the plane its two stitched ends define instead of creeping down the instep
      if (!this.closed) { for (let k = 1; k < n * 3; k += 3) if (x[k] < 0.002) x[k] = 0.002; }      // a loose strap ends up on the floor
      else for (let i = COLS * 2; i < n - COLS; i++) if (wt[i]) { const k = i * 3, d = 0.02 * ((x[k] - this.x00[k]) * A.x + (x[k + 1] - this.x00[k + 1]) * A.y + (x[k + 2] - this.x00[k + 2]) * A.z); x[k] -= A.x * d; x[k + 1] -= A.y * d; x[k + 2] -= A.z * d; }
      // leather is far stiffer in torsion than a chain of points: each row lies flat on the surface under it
      for (let r = 2; r < ROWS - 1; r++) {
        const a = r * COLS * 3, b = a + 6, m = (r * COLS + 1) * 4; let nx = 0, ny = 0, nz = 0;
        for (let d = -2; d <= 2; d++) { const o = m + d * COLS * 4; for (const pl of [pf, ps]) if (o >= 0 && o < n * 4 && pl[o + 3] > -1e2) { nx += pl[o]; ny += pl[o + 1]; nz += pl[o + 2]; } }
        const l = Math.hypot(nx, ny, nz); if (l < 0.5) continue; const w = ((x[b] - x[a]) * nx + (x[b + 1] - x[a + 1]) * ny + (x[b + 2] - x[a + 2]) * nz) / (l * l) * 0.35;
        x[a] += nx * w; x[a + 1] += ny * w; x[a + 2] += nz * w; x[b] -= nx * w; x[b + 1] -= ny * w; x[b + 2] -= nz * w;
      }
      const damp = Math.pow(0.99, 600 * h); for (let i = 0; i < n; i++) if (wt[i]) { const k = i * 3; for (let c = 0; c < 3; c++) v[k + c] = (x[k + c] - prev[k + c]) / h * damp; const q = this.vmax / Math.max(this.vmax, Math.hypot(v[k], v[k + 1], v[k + 2])); v[k] *= q; v[k + 1] *= q; v[k + 2] *= q; }      // being pushed out of the foot must not throw it: the shorter the step, the larger that speed would be
    }
    let len = 0; for (let i = 0; i < ROWS - 1; i++) { const k = (i * COLS + 1) * 3; len += Math.hypot(x[k] - x[k + 9], x[k + 1] - x[k + 10], x[k + 2] - x[k + 11]); }
    this.strain = len / this.L - scale; const target = this.closed ? Math.min(1, Math.max(0, this.strain - 0.02) / 0.10) : 0; this.tension += (target - this.tension) * Math.min(1, dt * 18);
  }

  /** the strip is cut to the taut path around the neutral foot, so it only has to come to rest */
  settle() {
    const g = new Vector3(0, -9.8, 0); for (let k = 0; k < 60; k++) this.advance(1 / 60, g);
    this.bucklePoint(this.rest); this.pullDir = this.frame(this.iB, {}).a.clone(); this.x0.set(this.x); this.v.fill(0);
  }

  /** press the strap footprint into a skin / sock surface; `under` = cloth between strap and this layer */
  dentLayer(layer, list, under, falloff) {
    const P = layer.p, S = layer.press, last = this.closed ? ROWS : this.iB - 1, F = this.rows ||= this.frames(); const rows = (last - 2) * 3, C = this.mid ||= new Float64Array(ROWS * 3); for (let i = 2; i < last; i++) for (let q = 0; q < 3; q++) C[(i - 2) * 3 + q] = F[i * 12 + q];
    for (let k = 0; k < list.length; k++) {
      const q = list[k] * 3, X = P[q], Y = P[q + 1], Z = P[q + 2], ct = Math.max(0, Math.min(1, (this.last.rim(X, Y, Z) + 0.001) / 0.005)); if (!ct) continue; let bd = 1, m = 0;      // the upper, not the strap, presses inside the shoe
      for (let j = 0; j < rows; j += 3) { const x = C[j] - X, y = C[j + 1] - Y, z = C[j + 2] - Z, d = x * x + y * y + z * z; if (d < bd) { bd = d; m = j; } } m = m * 4 + 24;      // a plain scan of 40 rows is faster than any test that skips some
      if (bd > 0.022 ** 2) continue;
      const along = (X - F[m]) * F[m + 3] + (Y - F[m + 1]) * F[m + 4] + (Z - F[m + 2]) * F[m + 5]; if (Math.abs(along) > 0.0045) continue;     // past the end of the strip, not beside it
      // blend with the neighbouring row: a per-row frame would leave a fan of facets next to the strap
      const nb = m + (along > 0 ? 12 : -12), o = nb >= 24 && nb < last * 12 ? nb : m, w = Math.min(1, Math.abs(along) / this.ds), L = (k) => F[m + k] + (F[o + k] - F[m + k]) * w;
      const dx = X - L(0), dy = Y - L(1), dz = Z - L(2), lat = Math.abs(dx * L(6) + dy * L(7) + dz * L(8)), nx = L(9), ny = L(10), nz = L(11), h = dx * nx + dy * ny + dz * nz + HALF + under + 0.0001; if (h < -0.005 || h > 0.012) continue;
      const e = Math.max(0, lat - WIDTH / 2 - 0.0006), ease = ct * ct * (3 - 2 * ct), f = Math.exp(-((e / falloff) ** 2)) * ease;
      const dep = Math.max(0, h) * f;
      P[q] -= nx * dep; P[q + 1] -= ny * dep; P[q + 2] -= nz * dep; S[list[k]] = Math.max(S[list[k]], Math.min(dep, 0.004) + 0.0008 * this.squeeze * f);
    }
  }

  /** place, along, across and normal of every row */
  frames() { const F = new Float32Array(ROWS * 12), t = {}; for (let i = 0; i < ROWS; i++) { this.frame(i, t); t.p.toArray(F, i * 12); t.a.toArray(F, i * 12 + 3); t.c.toArray(F, i * 12 + 6); t.n.toArray(F, i * 12 + 9); } return F; }
  frame(r, out) {       // orthonormal frame at a row: along, across, normal
    const { x } = this, g = (i, j, o) => { const k = (Math.max(0, Math.min(ROWS - 1, i)) * COLS + j) * 3; return o.set(x[k], x[k + 1], x[k + 2]); };
    const a = g(r + 1, 1, V()).sub(g(r - 1, 1, V())).normalize(), c = g(r, 2, V()).sub(g(r, 0, V())); c.addScaledVector(a, -c.dot(a)).normalize();
    out.p = g(r, 1, V()); out.a = a; out.c = c; out.n = V().crossVectors(a, c).normalize(); const s = out.n.dot(out.p.clone().setY(out.p.y - 0.05).setZ(0)) < 0 ? -1 : 1; out.n.multiplyScalar(s); return out;
  }
  render(buckle, keeper) {
    const f = []; for (let i = 0; i < ROWS; i++) f.push(this.frame(i, {})); for (let i = 1; i < ROWS; i++) if (f[i].n.dot(f[i - 1].n) < 0) f[i].n.negate();
    const iB = this.iB, base = iB - 2, main = f.slice(0, base + 1), ss = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, end = this.through.at(-1);
    for (const s of this.through) {
      const w = (1 - 0.32 * ss(1.6, 3.2, s)) * Math.sqrt(Math.max(0.02, 1 - Math.max(0, (s - end + 0.95) / 0.96) ** 2)), r = Math.min(ROWS - 1, base + s), i = Math.min(ROWS - 2, r | 0), u = r - i, a = f[i], b = f[i + 1];
      if (this.closed) main.push({ p: a.p.clone().lerp(b.p, u).addScaledVector(a.n, 2 * HALF * ss(0.2, 1.5, s) + 0.0018 * ss(end - 2.2, end, s)), a: a.a, c: a.c.clone().lerp(b.c, u).normalize(), n: a.n.clone().lerp(b.n, u).normalize(), w });
      else main.push({ p: f[base].p.clone().addScaledVector(f[base].a, s * this.ds), a: f[base].a, c: f[base].c, n: f[base].n, w });
    }
    this.main.set(main, WIDTH, HALF); this.tab.set(f.slice(iB, iB + 4), WIDTH * 0.45, HALF); this.hole = this.main.lengthAt(base + this.through.indexOf(2.1));
    const F = f[iB], X = F.c.clone(), Y = F.n, Z = V().crossVectors(X, Y); if (Z.dot(F.a) < 0) { X.negate(); Z.negate(); }      // +Z = toward the tail
    buckle.matrix.makeBasis(X, Y, Z).setPosition(F.p.clone().addScaledVector(Y, 3 * HALF + 0.0004)); buckle.matrixWorldNeedsUpdate = true;
    const K = f[iB - 3], kx = K.c.clone(), kz = V().crossVectors(kx, K.n); keeper.matrix.makeBasis(kx, K.n, kz).setPosition(K.p); keeper.matrixWorldNeedsUpdate = true; keeper.visible = this.closed;
  }
  get meshes() { return [this.main, this.tab]; }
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
  lengthAt(k) { return this.len?.[k] || 0; }
  set(f, W, H) {
    this.len = new Float32Array(f.length);
    const { seg, prof, p, n, uv } = this, m = prof.length, r = H * 0.8, q = V(), N = V(); let o = 0, len = 0, lp = null;
    for (let i = 0; i <= seg; i++) {
      const u = i / seg * (f.length - 1), a = Math.min(f.length - 1, u | 0), b = Math.min(f.length - 1, a + 1), t = u - a, z = f[Math.max(0, a - 1)], y = f[Math.min(f.length - 1, b + 1)];
      const cr = (k) => { const g = V(); for (const c of ['x', 'y', 'z']) { const A = z[k][c], B = f[a][k][c], C = f[b][k][c], D = y[k][c]; g[c] = 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t * t * t); } return g; };
      const P = cr('p'), c = f[a].c.clone().lerp(f[b].c, t).normalize(), nn = f[a].n.clone().lerp(f[b].n, t).normalize(); if (lp) len += lp.distanceTo(P); lp = P; if (t < 1e-6) this.len[a] = len;
      const w = Math.max(r, W / 2 * ((f[a].w ?? 1) * (1 - t) + (f[b].w ?? 1) * t));
      for (const [sx, sy, cx, cy] of prof) { q.copy(P).addScaledVector(c, sx * (w - r) + cx * r).addScaledVector(nn, sy * (H - r) + cy * r); N.copy(c).multiplyScalar(cx).addScaledVector(nn, cy); q.toArray(p, o * 3); N.toArray(n, o * 3); uv[o * 2] = (sx * (w - r) + cx * r); uv[o * 2 + 1] = len; o++; }
      if (i === 0 || i === seg) { const k = (i ? (seg + 1) * m + 1 : (seg + 1) * m) * 3; p.set([P.x, P.y, P.z], k); n.set([f[a].a.x * (i ? 1 : -1), f[a].a.y * (i ? 1 : -1), f[a].a.z * (i ? 1 : -1)], k); }
    }
    const A = this.geometry.attributes; A.position.needsUpdate = A.normal.needsUpdate = A.uv.needsUpdate = true;
  }
}
