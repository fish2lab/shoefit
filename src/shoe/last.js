// Shoe last: baked SDF of the shoe cavity + analytic topline. All queries are in shoe rest space.
export class Last {
  constructor(info) {
    this.info = info; const s = info.sdf; [this.nx, this.ny, this.nz] = s.n; [this.lx, this.ly, this.lz] = s.lo; this.ih = 1 / s.h; this.F = s.data;
    this.g = new Float32Array(3); this.top = Float32Array.from(info.top.y); this.seat = Float32Array.from(info.insole);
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
    const l = 1 / (Math.hypot(g[0], g[1], g[2]) || 1); g[0] *= l; g[1] *= l; g[2] *= l;
    return d0 + (d1 - d0) * a;
  }
  lut(T, z) { const u = (z - this.info.top.z0) / this.info.top.dz, i = Math.max(0, Math.min(T.length - 2, u | 0)); return T[i] + (T[i + 1] - T[i]) * Math.max(0, Math.min(1, u - i)); }
  /** <0 where the upper covers the foot; same smooth-min as bake.py */
  rim(x, y, z) {
    const t = this.info.throat, a = y - this.lut(this.top, z), b = Math.max(t[0] - t[1] * (x - t[2]) ** 2 - z, y - this.frontY), k = t[3];
    const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k)); return b * (1 - h) + a * h - k * h * (1 - h);
  }
  insole(z) { return this.lut(this.seat, z); }
}
