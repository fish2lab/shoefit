import { MathUtils } from 'three';
import { GAIT, STANCE, PERIOD } from './gait_data.js';
/**
 * Walking kinematics. Foot pitch, swing path, sole clearance, step width, shank and thigh lean and ground reaction are averaged
 * motion capture (gait_data.js). Only two things are modelled here: the shoe (toe-break, contact with the belt) and the
 * few millimetres the heel moves inside it.
 */
const { smoothstep, clamp } = MathUtils, D = Math.PI / 180;
const SX = 0.86;                                   // shorter, slower step than the recorded trial
const wrap = (p) => p - Math.floor(p);
function at(T, p) { const n = T.length, u = wrap(p) * n, i = Math.floor(u), t = u - i, a = T[(i + n - 1) % n], b = T[i % n], c = T[(i + 1) % n], d = T[(i + 2) % n]; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); }
const V = (at(GAIT.x, 0.15) - at(GAIT.x, 0.35)) / 0.2 * SX;
export const STRIDE = V;                           // belt metres per cycle
export const CADENCE = 1 / PERIOD;

/** pitch of the anatomical foot relative to standing in this shoe, degrees, + = heel up */
export function footPitch(p, geo) { const a = at(GAIT.pitch, p); return a > 0 ? a * geo.up : a * geo.down; }

/**
 * Heel lift inside the shoe, degrees about the ball. In low-cut shoes the heel leaves the insole BEFORE the shoe's own heel
 * leaves the floor (Biomechanisms 20:77, 2010; largest near 50 % of the cycle). It narrows during push-off; in swing the
 * shoe hangs from the foot with a small gap left, as in the Sakura Rabbit clip, and closes at the next heel strike.
 */
export function heelSlip(p, max) {
  return max * smoothstep(p, 0.285, 0.425) * (1 - 0.68 * smoothstep(p, 0.465, 0.645)) * (1 - smoothstep(p, 0.85, 0.992));
}
/** the shoe stays planted while the heel peels off, then follows the foot */
export function shoePitch(p, geo) { const a = footPitch(p, geo); return p < STANCE && a > 0 ? a * smoothstep(p, 0.412, 0.535) : a; }

export function shoeBend(p, max, geo) {
  const up = Math.max(0, shoePitch(p, geo));
  return D * max * (1 - Math.exp(-up / max)) * (1 - smoothstep(p, STANCE - 0.02, 0.76));
}
export const load = (p) => at(GAIT.grf, p);
export const heelLoad = (p) => load(p) * (1 - smoothstep(p, 0.26, 0.42)) * (p < STANCE ? 1 : 0);

const rot = (y, z, r) => [y * Math.cos(r) - z * Math.sin(r), y * Math.sin(r) + z * Math.cos(r)];
/** forefoot-frame pose: pitch and height of the lowest sole point are solved, never splined */
function solve(p, geo) {
  const b = shoeBend(p, geo.bend, geo), r = shoePitch(p, geo) * D - b;
  const heel = (y, z) => { const [a, c] = rot(y - geo.hy, z - geo.hz, b); return rot(a + geo.hy, c + geo.hz, r); };     // rear points go through the toe-break first
  const pts = [heel(0, geo.zb + 0.006), heel(0, geo.zb + 0.050), rot(0, geo.zPivot, r), rot(0.006, geo.zt - 0.004, r)];
  let k = 0; for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[k][0] - 1e-6) k = i;
  return { b, r, low: pts[k][0], heelMarker: heel(0.035, geo.zb)[1], heelEdge: pts[0][1], tread: pts[2][1] };
}
const stanceZ = (p, s, geo) => {                    // whichever part is on the belt moves exactly with the belt
  const c0 = SX * at(GAIT.x, 0.25) - geo.zb, belt = c0 - V * (p - 0.25);
  return belt + (s.r < 0 ? geo.zb + 0.006 - s.heelEdge : geo.zPivot - s.tread);
};
export function rootPose(p, geo, out) {
  const s = solve(p, geo); let z, clear = 0;
  if (p <= STANCE) z = stanceZ(p, s, geo);
  else {
    const swing = (q, u) => SX * at(GAIT.x, q) - u.heelMarker, t = (p - STANCE) / (1 - STANCE);
    const a = solve(STANCE, geo), e = solve(0, geo), da = stanceZ(STANCE, a, geo) - swing(STANCE, a), de = stanceZ(0, e, geo) - swing(1, e);
    z = swing(p, s) + da + (de - da) * t;
    const c = Math.max(0, at(GAIT.clear, p)); clear = (c < 0.012 ? c : 0.012 + 0.45 * (c - 0.012)) * smoothstep(t, 0, 0.10) * (1 - smoothstep(t, 0.88, 1));
  }
  return { m: out.makeRotationX(s.r).setPosition(0, clear - s.low, z), beta: s.b, clear };
}
export const lateral = (p) => 0.055 + 0.48 * at(GAIT.z, p);
/** world lean of shank and thigh, radians, + = upper end forward; scaled with the step */
export const shankLean = (p) => D * 0.86 * at(GAIT.shank, p);
export const thighLean = (p) => D * 0.86 * at(GAIT.thigh, p);
export { STANCE };
