import { HeelSlip } from './slip.js';
/**
 * Fit numbers read off the solved surface of one leg (built with look.probe). Everything is in shoe rest space, metres.
 * Resolution limit: the cavity field has a 3 mm grid, trilinear.
 */
const ARCH = [0.070, 0.112], CELL = 0.0036, Z0 = -0.020, X0 = -0.061, STAND = 0.25, BINS = 84;
export const MAP = { w: 74, h: 34 };                 // plantar map: z across, x down
export class FitProbe {
  constructor(leg) { this.leg = leg; this.sum = new Float32Array(MAP.w * MAP.h); this.wt = new Float32Array(MAP.w * MAP.h); this.gap = new Float32Array(BINS).fill(NaN); }
  get sole() { return this.leg.soleOf; }
  /** settle at mid-stance: the pose the standing numbers are taken in */
  settle(o) { for (let k = 0; k < 10; k++) this.leg.update(STAND, 1 / 60, o); this.gap.fill(NaN); this.stand = this.measure(); }
  /** call once per solved frame: fills the heel trace, refreshes the standing numbers whenever the gait passes mid-stance */
  trace(p, paint) {
    if (paint) { const { fit: F, n } = this.leg.outer; this.sole.solve(p); for (let i = 0; i < n; i++) F[i * 2] = this.sole.p[i] / 1e6; }      // paint: show pressure on the surface in place of clearance
    const k = Math.round(p * BINS) % BINS; this.gap[k] = this.leg.heelGap(); if (!paint && Math.abs(p - STAND) < 0.5 / BINS) this.stand = this.measure();
  }
  /** {toe: free length ahead of the longest toe, arch: mean clearance under the arch, held: share of the arch within 1 mm, ball: deepest squeeze beside the ball, kPa and area: peak pressure and contact area of the sole, rim: how far the flesh wells up at the topline} standing, and peak: highest heel lift of the cycle */
  read() { return { ...this.stand, peak: this.gap.reduce((m, v) => (v > m ? v : m), 0) }; }
  measure() {
    const { outer, last, M } = this.leg, { p: P, sn: N, fit: F, used, n } = outer; let tip = -1, tz = -1, count = 0, arch = 0, held = 0, ball = 0;
    for (let i = 0; i < n; i++) {
      const a = i * 3, z = P[a + 2]; if (!used[i] || F[i * 2 + 1] > 0) continue;
      if (z > tz) { tz = z; tip = a; }
      if (N[a + 1] < -0.6 && z > ARCH[0] && z < ARCH[1]) { count++; arch += Math.max(0, F[i * 2]); if (F[i * 2] < 0.001) held++; }
      if (Math.abs(N[a]) > 0.5 && z > M.z - 0.022 && z < M.z + 0.030) ball = Math.max(ball, -F[i * 2]);
    }
    let toe = 0; if (tip >= 0) while (toe < 0.04 && last.sample(P[tip], P[tip + 1], tz + toe) < 0) toe += 0.0002;
    return { toe, arch: arch / count, held: held / count, ball, ...this.press() };
  }
  press() { const s = this.sole.solve(STAND), t = this.leg.topline?.read(HeelSlip.material.tissue); return { kPa: s.peak / 1000, area: s.area * 1e4, rim: t?.rise || 0 }; }
  /** underside of the foot seen from below, [clearance, weight] per cell */
  plantar() {
    const { sum: S, wt: W } = this, { p: P, sn: N, fit: F, used, n } = this.leg.outer; S.fill(0); W.fill(0);
    for (let i = 0; i < n; i++) {
      const a = i * 3; if (!used[i] || N[a + 1] > -0.35 || F[i * 2 + 1] > 0) continue; const u = (P[a + 2] - Z0) / CELL, v = (P[a] - X0) / CELL, k = Math.floor(u), j = Math.floor(v);
      for (let y = j; y <= j + 1; y++) for (let x = k; x <= k + 1; x++) if (x >= 0 && y >= 0 && x < MAP.w && y < MAP.h) { const w = (1 - Math.abs(u - x)) * (1 - Math.abs(v - y)), c = y * MAP.w + x; S[c] += w * F[i * 2]; W[c] += w; }
    }
    return this;
  }
}
