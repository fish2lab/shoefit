import { phaseLimit } from './gait.js';
import { HeelSlip } from './slip.js';
/**
 * Fit numbers read off the solved surface of one leg (built with look.probe). Everything is in shoe rest space, metres.
 * Resolution limit: the cavity field has a 3 mm grid, trilinear.
 */
const ARCH = [0.070, 0.112], CELL = 0.0036, Z0 = -0.020, X0 = -0.061, STAND = 0.25, BINS = 84;
export const SETTLE_STEPS = 10;
export const MAP = { w: 74, h: 34 };                 // plantar map: z across, x down
export class FitProbe {
  constructor(leg) { this.leg = leg; this.sum = new Float32Array(MAP.w * MAP.h); this.wt = new Float32Array(MAP.w * MAP.h); this.gap = new Float32Array(BINS).fill(NaN); }
  get sole() { return this.leg.soleOf; }
  /** Display bins never participate in the measurement. A cycle starts at any phase. */
  reset(p = null) {
    this.prev = p; this.progress = 0; this.max = 0; this.peak = null; this.rate = null;
    this.stand = null; this.gap.fill(NaN);
  }
  configure(o) {
    const { shoe, foot, strap } = this.leg;
    const key = JSON.stringify([shoe, foot, o.fit, o.mu, o.slack, o.slip, o.speed, strap?.closed, o.toes, o.toe, o.fan]);
    if (this.key !== key) { this.key = key; this.reset(this.prev); }
  }
  settle(o) {
    for (let k = 0; k < SETTLE_STEPS; k++) this.leg.update(STAND, 1 / 60, o);
    this.configure(o); this.reset(STAND); this.stand = this.measure();
  }
  /** The scene supplies unwrapped phase. A direct caller can pass just p in [0,1). */
  trace(p, paint, phase) {
    const l = this.leg;
    this.configure(l.options);
    let d = this.prev == null ? 0 : (phase ?? p) - this.prev;
    if (phase == null) d -= Math.round(d);
    if (d < -1e-9 || d > phaseLimit(l.lastDt)) { this.reset(); d = 0; }
    if (d > 1e-9 && l.lastDt > 0) {
      const rate = d / l.lastDt;
      if (this.rate != null && Math.abs(rate - this.rate) > 1e-6) this.reset();
      this.rate = rate;
    }
    this.prev = phase ?? p;
    const h = l.heelGap();
    this.gap[Math.round(p * BINS) % BINS] = h;
    this.max = Math.max(this.max, h); this.progress += Math.max(0, d);
    if (this.progress >= 1 - 1e-9) {
      this.peak = this.max; this.progress = Math.max(0, this.progress - 1); this.max = 0;
    }
    // Capture clearance before pressure replaces it, including coarse samples crossing mid-stance.
    if (Math.abs(p - STAND) < 1e-9 || (p > STAND && p - STAND < d - 1e-9)) this.stand = this.measure(p);
    if (paint) {
      const { fit: F, n } = l.outer; this.sole.solve(p, false);
      for (let i = 0; i < n; i++) F[i * 2] = this.sole.p[i] / 1e6;
    }
  }
  read() { return { ...this.stand, peak: this.peak }; }
  measure(phase = STAND) {
    const { outer, last, M } = this.leg, { p: P, sn: N, fit: F, used, n } = outer; let tip = -1, tz = -1, count = 0, arch = 0, held = 0, ball = 0;
    for (let i = 0; i < n; i++) {
      const a = i * 3, z = P[a + 2]; if (!used[i] || F[i * 2 + 1] > 0) continue;
      if (z > tz) { tz = z; tip = a; }
      if (N[a + 1] < -0.6 && z > ARCH[0] && z < ARCH[1]) { count++; arch += Math.max(0, F[i * 2]); if (F[i * 2] < 0.001) held++; }
      if (Math.abs(N[a]) > 0.5 && z > M.z - 0.022 && z < M.z + 0.030) ball = Math.max(ball, -F[i * 2]);
    }
    let toe = 0; if (tip >= 0) while (toe < 0.04 && last.sample(P[tip], P[tip + 1], tz + toe) < 0) toe += 0.0002;
    return { standPhase: phase, toe, arch: arch / count, held: held / count, ball, ...this.press(phase) };
  }
  press(phase) { const s = this.sole.solve(phase), t = this.leg.topline?.read(HeelSlip.material.tissue); return { kPa: s.peak / 1000, area: s.area * 1e4, rim: t?.rise || 0 }; }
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
