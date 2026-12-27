// Shoe last: baked SDF of the shoe cavity + analytic topline. All queries are in shoe rest space.
export class Last {
  constructor(info) {
    this.info = info; const s = info.sdf; [this.nx, this.ny, this.nz] = s.n; [this.lx, this.ly, this.lz] = s.lo; this.ih = 1 / s.h; this.F = s.data;
    this.z0 = info.top.z0; this.dz = info.top.dz; this.throat = Float64Array.from(info.throat);
    this.g = new Float32Array(3); this.top = Float32Array.from(info.top.y); this.seat = Float32Array.from(info.insole);
    this.high = Math.max(...info.top.y) + 0.026 + info.throat[3] / 4;      // above this nothing is within reach of the topline (see rim)
    this.low = Math.max(...info.insole) + 0.031;      // above this the insole is out of reach of a loaded pad
    this.frontY = info.rim.reduce((a, b) => (b[2] > a[2] ? b : a))[1];      // top of the throat edge: a shin leaning over the vamp is above the shoe, not in it
  }
  /** signed distance (negative inside); gradient goes to this.g */
  sample(x, y, z) {
    const { nx, ny, nz, ih, F, g } = this;
    let u = (x - this.lx) * ih, v = (y - this.ly) * ih, w = (z - this.lz) * ih;
    u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u; v = v < 0 ? 0 : v > ny - 1.001 ? ny - 1.001 : v; w = w < 0 ? 0 : w > nz - 1.001 ? nz - 1.001 : w;
    const i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, sy = nz, sx = ny * nz, o = i * sx + j * sy + k;
    const f000 = F[o], f001 = F[o + 1], f010 = F[o + sy], f011 = F[o + sy + 1], f100 = F[o + sx], f101 = F[o + sx + 1], f110 = F[o + sx + sy], f111 = F[o + sx + sy + 1];
    const c00 = f000 + (f001 - f000) * c, c01 = f010 + (f011 - f010) * c, c10 = f100 + (f101 - f100) * c, c11 = f110 + (f111 - f110) * c;
    const d0 = c00 + (c01 - c00) * b, d1 = c10 + (c11 - c10) * b;
    g[0] = d1 - d0; g[1] = (c01 - c00) * (1 - a) + (c11 - c10) * a;
    g[2] = ((f001 - f000) * (1 - b) + (f011 - f010) * b) * (1 - a) + ((f101 - f100) * (1 - b) + (f111 - f110) * b) * a;
    const l = 1 / (Math.sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1); g[0] *= l; g[1] *= l; g[2] *= l;
    return d0 + (d1 - d0) * a;
  }
  lut(T, z) { const u = (z - this.z0) / this.dz, n = T.length - 2; if (!(u > 0)) return T[0]; if (u >= n + 1) return T[n + 1]; const i = u | 0; return T[i] + (T[i + 1] - T[i]) * (u - i); }
  /** <0 where the upper covers the foot; same smooth-min as bake.py */
  rim(x, y, z) {
    const t = this.throat, u = x - t[2], a = y - this.lut(this.top, z), b = Math.max(t[0] - t[1] * (u * u) - z, y - this.frontY), k = t[3];
    const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k)); return b * (1 - h) + a * h - k * h * (1 - h);
  }
  insole(z) { return this.lut(this.seat, z); }
}

/**
 * The topline squeezed by the foot: what the edge pushes in wells up just above it. One value per direction round the ankle, taken from the
 * overlap of the last frame in the centimetre below the edge, as the lobes of the upper are.
 */
const WAYS = 40, WELL = 0.42, MOST = 0.0014;
export class Topline {
  constructor() { this.v = new Float32Array(WAYS + 1); this.sum = new Float32Array(WAYS); this.cnt = new Float32Array(WAYS); this.force = 0; this.load = 0; }
  static way(x, z) { return (Math.atan2(x + 0.006, z - 0.052) / (2 * Math.PI) + 0.5) * WAYS; }
  add(x, z, pen, area) { const k = Math.min(WAYS - 1, Topline.way(x, z) | 0); this.sum[k] += pen; this.cnt[k]++; this.load += pen * area; }
  /** outward shift at c metres above the edge */
  rise(x, z, c) { const u = Topline.way(x, z), i = Math.min(WAYS - 1, u | 0), a = u - i, v = this.v[i] * (1 - a) + this.v[i + 1] * a; return Math.min(MOST, WELL * v) * Math.exp(-(((c - 0.0042) / 0.0036) ** 2)) * Math.min(1, c / 0.0015); }
  settle(rate) {
    const { v, sum, cnt } = this, w = Float32Array.from(sum, (s, k) => (cnt[k] ? s / cnt[k] : 0)); for (let k = 0; k < WAYS; k++) { const a = w[(k + WAYS - 1) % WAYS], b = w[(k + 1) % WAYS], want = 0.25 * a + 0.5 * w[k] + 0.25 * b; v[k] += (want - v[k]) * rate; } v[WAYS] = v[0]; this.force += (this.load - this.force) * rate; sum.fill(0); cnt.fill(0); this.load = 0;
  }
  /** highest welling, m, and the pressure of the edge at its hardest, for tissue stiffness k N/m^3 */
  read(k) { const m = Math.max(...this.v); return { rise: Math.min(MOST, WELL * m), kPa: k * m / 1000, N: k * this.force }; }
}
