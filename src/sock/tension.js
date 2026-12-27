import { BufferAttribute, DynamicDrawUsage } from 'three';
/**
 * Stretch of a knitted tube, per vertex and every frame, from the tube's own grid: rows are courses, columns are wales, so the two edges at a
 * vertex are the two directions the yarn can give in. A stretched patch spreads the same yarn over more skin, so the shader gets
 *   aStretch.x  area now / area as worn at rest: sheerer above 1, denser below
 *   aStretch.y  how much a stitch here is larger than its neighbours in the same course as worn (the heel, the knuckles)
 * The idea of driving opacity by strain per vertex follows 790395245/stocking-tension (MIT). There a cloth solver supplies the strain;
 * here the tube is carried by the solved foot, so it is measured instead.
 */
const GARMENT = [[0.000, 0.205], [0.120, 0.170], [0.260, 0.170], [0.400, 0.128], [0.470, 0.128], [0.600, 0.132], [0.700, 0.120]];      // girth of the unstretched tube by distance from the band, m: a usual size S stocking, assumed
const FOLD = Math.PI / 45;      // rad, 4 degrees
const girthAt = (v) => { let k = 0; while (k < GARMENT.length - 2 && GARMENT[k + 1][0] < v) k++; const [a, p] = GARMENT[k], [b, q] = GARMENT[k + 1]; return p + (q - p) * Math.max(0, Math.min(1, (v - a) / (b - a))); };

export class Tension {
  constructor(layer, { rows, cols }) {
    this.layer = layer; this.rows = rows; this.cols = cols; const { n, knit } = layer; this.a = new Float32Array(n * 2).fill(1); this.area0 = new Float32Array(n); const B = layer.base.pos; this.worn = new Float32Array(rows); this.from = 12; this.to = rows - 14;
    layer.geometry.setAttribute('aStretch', this.attr = new BufferAttribute(this.a, 2).setUsage(DynamicDrawUsage)); this.measure(B, null, 0, null, this.area0);
    // a course that one bone carries whole, away from shoe and toes, never changes
    this.live = new Uint8Array(rows); for (let r = this.from; r < this.to; r++) for (let c = 0; c < cols && !this.live[r]; c += 3) { const i = r * cols + c, w = layer.w; if (B[i * 3 + 1] < 0.17 || Math.max(w[i * 4], w[i * 4 + 1], w[i * 4 + 2], w[i * 4 + 3]) < 0.999) this.live[r] = 1; }
    // the courses at the knee are bent by the angle between two bones alone: their stretch is looked up, not solved
    this.bent = []; for (let r = this.from; r < this.to; r++) if (this.live[r] && B[r * cols * 3 + 1] >= 0.17) { this.live[r] = 0; this.bent.push(r); } this.folds = new Map();
    // the girth of a course against the garment's: its stretch as worn
    for (let r = 0; r < rows; r++) { let g = 0; for (let c = 0; c < cols; c++) { const i = (r * cols + c) * 3, j = (r * cols + (c + 1) % cols) * 3; g += Math.hypot(B[i] - B[j], B[i + 1] - B[j + 1], B[i + 2] - B[j + 2]); } this.worn[r] = g / girthAt(knit[r * cols * 2 + 1]); }
    for (let i = this.from * cols; i < this.to * cols; i++) { const r = i / cols | 0; let m = 0, k = 0; for (let q = -10; q <= 10; q++) { m += this.area0[r * cols + (i % cols + q + cols) % cols]; k++; } this.a[i * 2 + 1] = Math.max(0.75, Math.min(1.35, Math.sqrt(this.area0[i] * k / m))); }
  }
  /** area spanned by the two grid directions at each vertex. s, beta, hinge: the toe break, which only the vertex shader applies */
  measure(P, s, beta, hinge, out, first = this.from, end = this.to) {
    const { cols } = this, C = cols * 3;
    for (let r = first; r < end; r++) if (s === null || this.live[r]) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, a = i * 3, l = c ? a - 3 : a + C - 3, q = c < cols - 1 ? a + 3 : a - C + 3, u = a - C, d = a + C; let hx = P[q] - P[l], hy = P[q + 1] - P[l + 1], hz = P[q + 2] - P[l + 2], ax = P[d] - P[u], ay = P[d + 1] - P[u + 1], az = P[d + 2] - P[u + 2];
      if (beta && s[i - cols] !== s[i + cols]) { const da = beta * (s[i + cols] - s[i - cols]); ay -= da * (P[a + 2] - hinge.y); az += da * (P[a + 1] - hinge.x); }      // first order: the two rows are turned by angles that differ by da
      const x = hy * az - hz * ay, y = hz * ax - hx * az, z = hx * ay - hy * ax; out[i] = Math.sqrt(x * x + y * y + z * z);
    }
  }
  /** stretch at the knee with the thigh turned by k steps of FOLD against the shin */
  fold(k) {
    const { layer: { base: { pos: B, nrm: N }, o0, w, n, head: { knee: K } }, cols, bent, area0 } = this; if (this.folds.has(k)) return this.folds.get(k); const lo = bent[0], hi = bent.at(-1) + 1, P = this.pose ||= new Float32Array(n * 3), out = this.now ||= new Float32Array(n), c = Math.cos(k * FOLD), s = Math.sin(k * FOLD);
    for (let i = (lo - 1) * cols; i < (hi + 1) * cols; i++) { const a = i * 3, x = B[a] + N[a] * o0[i], y = B[a + 1] + N[a + 1] * o0[i], z = B[a + 2] + N[a + 2] * o0[i], u = y - K[1], v = z - K[2], t = w[i * 4]; P[a] = x; P[a + 1] = y + t * (c * u - s * v - u); P[a + 2] = z + t * (s * u + c * v - v); }
    this.measure(P, null, 0, null, out, lo, hi); const f = new Float32Array((hi - lo) * cols); for (let i = 0; i < f.length; i++) f[i] = out[lo * cols + i] / area0[lo * cols + i]; this.folds.set(k, f); return f;
  }
  update(beta, hinge, knee = 0) {
    if (this.bent.length && knee !== this.knee) { this.knee = knee; const { a, cols, bent } = this, u = knee / FOLD, k = Math.floor(u), t = u - k, A = this.fold(k), B = this.fold(k + 1), o = bent[0] * cols; for (let i = 0; i < A.length; i++) a[(o + i) * 2] = Math.max(0.6, Math.min(2.2, A[i] + (B[i] - A[i]) * t)); }
    const { layer, a, area0, from, to, cols } = this, now = this.now ||= new Float32Array(layer.n); this.measure(layer.p, layer.s, beta, hinge, now); for (let r = from; r < to; r++) if (this.live[r]) for (let i = r * cols; i < (r + 1) * cols; i++) { const k = now[i] / area0[i]; a[i * 2] = k > 2.2 ? 2.2 : k < 0.6 ? 0.6 : k; } this.attr.needsUpdate = true;
  }
  /** stretch of the course nearest to height y (as worn) and the largest and smallest change by moving, over the foot and ankle */
  read() {
    const { layer: { base: { pos: B } }, a, worn, cols, from, to } = this, at = (y) => { let b = from; for (let r = from; r < to; r++) if (Math.abs(B[r * cols * 3 + 1] - y) < Math.abs(B[b * cols * 3 + 1] - y)) b = r; return worn[b] - 1; };
    const v = []; for (let i = from * cols; i < to * cols; i++) if (B[i * 3 + 1] < 0.16) v.push(a[i * 2]); v.sort((p, q) => p - q); const pc = (x) => +(100 * (x - 1)).toFixed(0);
    return { calf: Math.round(100 * at(0.30)), ankle: Math.round(100 * at(0.112)), most: pc(v[Math.floor(v.length * 0.995)]), least: pc(v[Math.floor(v.length * 0.005)]) };
  }
}

/**
 * A ladder: one broken loop lets the wale above and below it unravel, course by course, leaving only the horizontal floats. It runs on while the
 * knit round its ends is stretched past what the friction between loops holds: fast at first, then only where and when the leg moves.
 */
const HOLD = 1.012, SPENT = 0.6, RATE = 0.10, MAX = 3;      // SPENT: a long ladder has let the knit round it go slack, per m
export class Ladders {
  constructor(tension, U, seed = 5) { this.tension = tension; this.U = U; this.seed = seed; this.list = []; }
  /** snag number k: always the same place for the same seed */
  snag() {
    if (this.list.length >= MAX) return; let s = (this.seed * 7919 + this.list.length * 104729) >>> 0; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; rnd();
    const v = [0.300, 0.405, 0.440][this.list.length] + 0.03 * (rnd() - 0.5), a = [0.02, 0.09, 0.80][this.list.length] + 0.04 * (rnd() - 0.5); this.list.push({ a, up: v - 0.004, down: v + 0.004, w: 2.2 + 1.6 * rnd() }); this.send();
  }
  clear() { this.list.length = 0; this.send(); }
  update(dt) {
    if (!this.list.length || !(dt > 0)) return; const { layer, a, cols, from, to, worn } = this.tension, K = layer.knit, row = (v) => { let lo = from, hi = to - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (K[m * cols * 2 + 1] < v) lo = m + 1; else hi = m; } return lo; };
    for (const l of this.list) { const hold = HOLD * (1 + SPENT * (l.down - l.up)), c = Math.round((((l.a % 1) + 1) % 1) * cols) % cols; for (const [k, d] of [['up', -1], ['down', 1]]) { const r = row(l[k]), pull = a[(r * cols + c) * 2] * (0.5 + 0.5 * Math.min(1.3, worn[r] / 1.5)); l[k] += d * dt * RATE * Math.max(0, Math.min(0.12, pull - hold)); } l.up = Math.max(0.045, l.up); l.down = Math.min(0.592, l.down); } this.send();
  }
  send() { for (let k = 0; k < MAX; k++) { const l = this.list[k]; this.U.uRun.value[k].set(l?.a || 0, l?.up || 0, l?.down || 0, l ? l.w * Math.min(1, (l.down - l.up) / 0.05) : 0); } }
  get length() { return this.list.reduce((m, l) => m + l.down - l.up, 0); }
}
