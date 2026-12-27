import { STANCE } from './gait.js';
import { HeelSlip } from './slip.js';
/**
 * Pressure under the foot, through what lies between it and the ground: heel pad or ball, then the sock, then the insole, as springs in a row.
 * The solved surface only says where the sole is; this says how hard it presses. The foot is lowered by a sink and a tilt until the pressures add
 * up to the load of the gait and their centre lies where the walk puts it (elastic foundation, two unknowns, Newton). At the first touch and the
 * last push that centre can be out of reach: then the tilt stops at TILT, the load still has to match, and the centre is where it comes out.
 *   pad    kPa per mm by region, from usual heel-pad and forefoot stiffness; insole: 3 mm of leather and foam. Estimates.
 *   sock   soft at first, then packed: p = k c / (1 - c / L), L = the part of its thickness that can go
 */
export const KNIT = 12, PACK = 0.65;
const PAD = { heel: 26, arch: 9, ball: 30, toe: 20 }, INSOLE = 55, TILT = 0.25, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Sole {
  constructor(leg) {
    const { outer } = this.leg = leg, { n, base: { pos: B }, used } = outer, at = []; for (let i = 0; i < n; i++) if (used[i] && B[i * 3 + 1] < 0.020 && outer.bn[i * 3 + 1] < -0.25) at.push(i); this.at = Uint32Array.from(at); this.p = new Float32Array(n);
    this.k = Float32Array.from(at, (i) => { const z = B[i * 3 + 2], a = ss(0.050, 0.068, z), b = ss(0.112, 0.130, z), c = ss(0.172, 0.182, z); return (PAD.heel * (1 - a) + PAD.arch * a * (1 - b) + PAD.ball * b * (1 - c) + PAD.toe * c) * 1e6; }); this.g = new Float32Array(at.length);      // Pa per m
  }
  /** pressure now, Pa per vertex in this.p; null while the foot carries nothing. p: gait phase */
  solve(p, summarize = true) {
    const { leg, at, k, g } = this, { outer } = leg, { p: P, press, area, bn: N, s } = outer, F = HeelSlip.material.body * Math.max(0, leg.weight(p)); this.p.fill(0); if (!F || (leg.support == null && F < 20)) return null;
    const e = leg.rootM.elements, pitch = Math.atan2(-e[9], e[5]), my = e[13] + e[9] * leg.M.z, L = PACK * leg.Sock.t, B = KNIT * 1e6 * L, soft = leg.last ? 1 / (INSOLE * 1e6) : 0;
    at.forEach((i, m) => { const y = P[i * 3 + 1], z = P[i * 3 + 2]; let h; if (leg.last) h = y - leg.last.insole(z); else { const a = pitch + leg.beta * s[i]; h = my + Math.cos(a) * y - Math.sin(a) * (z - leg.M.z); } g[m] = h - press[i]; });
    const u = p / STANCE, zc = 0.030 + 0.132 * ss(0.02, 0.92, u); let d = 0.002, t = 0, f = 0, q = 0;
    for (let it = 0; it < 40; it++) {
      let a = 0, b = 0, c = 0; f = q = 0;
      at.forEach((i, m) => { const r = P[i * 3 + 2] - zc, o = d + t * r - g[m]; if (o <= 0) { this.p[i] = 0; return; } const A = 1 / k[m] + soft, y = L > 0 ? A * B + L - o : 0, v = L > 0 ? (Math.sqrt(y * y + 4 * A * o * B) - y) / (2 * A) : o / A, dv = 1 / (A + (L > 0 ? L * B / ((B + v) * (B + v)) : 0)), S = area[i] * -N[i * 3 + 1]; this.p[i] = v; f += v * S; q += v * S * r; a += dv * S; b += dv * S * r; c += dv * S * r * r; });
      const x = F - f, y = -q, end = Math.abs(t) >= TILT && y * t > 0; if (Math.abs(x) < 0.02 && (end || Math.abs(y) < 0.002)) break; const D = a * c - b * b; let dd, dt; if (end && a > 0) { dd = x / a; dt = 0; } else if (D > 1e-9 * a * a) { dd = (x * c - y * b) / D; dt = (y * a - x * b) / D; } else { dd = 0.001; dt = 0; } const lim = Math.min(1, 0.002 / (Math.abs(dd) + 0.08 * Math.abs(dt) + 1e-12)); d += dd * lim; t += dt * lim; t = Math.max(-TILT, Math.min(TILT, t));
    }
    if (summarize) return this.sum(F, f, zc + (f ? q / f : 0), L, B);
  }
  sum(F, f, cop, L, B) {
    const { leg: { outer: { area, bn: N, base: { pos: Q } } }, at } = this, v = []; let cm2 = 0, toes = 0, squash = 0; for (const i of at) { const p = this.p[i], S = area[i] * -N[i * 3 + 1]; if (p > 5000) cm2 += S; if (Q[i * 3 + 2] > 0.176) toes += p * S; v.push([p, S]); } v.sort((a, b) => b[0] - a[0]);
    // Mean over the highest-pressure 100 mm² of projected area. The
    // samples need not be contiguous. Include only the fraction still needed.
    let covered = 0, sum = 0;
    for (const [p, a] of v) {
      const take = Math.min(a, 1e-4 - covered);
      covered += take; sum += p * take;
      if (covered >= 1e-4) break;
    }
    const peak = covered ? sum / covered : 0;
    if (L > 0) squash = peak * L / (B + peak);
    return { N: F, off: (f - F) / F, peak, covered, area: cm2, cop, toes: toes / f, sock: squash };
  }
}
