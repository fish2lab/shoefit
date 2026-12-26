import { MathUtils, Matrix4 } from 'three';
import { GAIT, STANCE, SHOE_UP, SHOE_DOWN } from './gait_data.js';
/**
 * Walking kinematics. Foot pitch, swing path, sole clearance, step width, shank and thigh lean and ground reaction are averaged
 * motion capture (gait_data.js). Only two things are modelled here: the shoe (toe-break, contact with the belt) and the
 * few millimetres the heel moves inside it.
 */
const { smoothstep, clamp } = MathUtils, D = Math.PI / 180;
const wrap = (p) => p - Math.floor(p);
function at(T, p) { const n = T.length, u = wrap(p) * n, i = Math.floor(u), t = u - i, a = T[(i + n - 1) % n], b = T[i % n], c = T[(i + 1) % n], d = T[(i + 2) % n]; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); }
const V0 = (at(GAIT.x, 0.12) - at(GAIT.x, 0.38)) / 0.26;
export const STRIDE = 0.94;                        // belt metres per cycle: 4 shoe lengths, as in the clip
export const PERIOD = 1.40;                        // seconds per cycle: 84 frames at 60 fps in the clip, 1.37 s in the capture
const V = STRIDE, SX = V / V0;

/** pitch of the shoe, degrees, + = heel up. The capture was barefoot; a raised heel lands flatter and starts pitched, hence the two gains. */
export function shoePitch(p, geo) { const a = at(GAIT.pitch, p); return a > 0 ? a * SHOE_UP * geo.pitch : a * SHOE_DOWN; }

/**
 * Heel lift inside the shoe, degrees about the ball. Timing follows the visible lining at the collar in the reference clip:
 * it opens at 30 % of the cycle, before the shoe's own heel leaves the floor, stays open while the shoe hangs from the foot in
 * swing, and shuts when the heel lands and the leg pushes the foot back down.
 */
export function heelSlip(p, max) {
  return max * smoothstep(p, 0.27, 0.47) * (1 - 0.22 * smoothstep(p, 0.52, 0.72)) * (1 - smoothstep(p, 0.86, 0.985));
}

export function shoeBend(p, max, geo) {
  const up = Math.max(0, shoePitch(p, geo));
  return D * max * (1 - Math.exp(-up / max)) * (1 - smoothstep(p, STANCE + 0.02, 0.80));
}
export const load = (p) => at(GAIT.grf, p);
export const heelLoad = (p) => load(p) * (1 - smoothstep(p, 0.26, 0.42)) * (p < STANCE ? 1 : 0);

const rot = (y, z, r) => [y * Math.cos(r) - z * Math.sin(r), y * Math.sin(r) + z * Math.cos(r)];
/** forefoot-frame pose: pitch and height of the lowest sole point are solved, never splined */
function solve(p, geo) {
  const b = shoeBend(p, geo.bend, geo), r = shoePitch(p, geo) * D - b;
  const heel = (y, z) => { const [a, c] = rot(y - geo.hy, z - geo.hz, b); return rot(a + geo.hy, c + geo.hz, r); };     // rear points go through the toe-break first
  const pts = [heel(0, geo.zb + 0.006), heel(0, geo.zb + 0.050), rot(0, geo.zPivot, r), rot(geo.toeY, geo.zt - 0.004, r)];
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
    // the captured marker is still 23 mm up at touchdown, so the last of it is let down over a tenth of a second and more, not dropped
    const c = Math.max(0, at(GAIT.clear, p)); clear = (c < 0.012 ? c : 0.012 + 0.45 * (c - 0.012)) * smoothstep(t, 0, 0.10) * (1 - smoothstep(t, 0.70, 1));
  }
  return { m: out.makeRotationX(s.r).setPosition(0, clear - s.low, z), beta: s.b, clear };
}
/** The same step taken on the spot: how far the foot has got through its swing (0..1) and what the roll over the planted foot adds, m. A step of any length is anchor + slide + through * length. */
const spots = new WeakMap(), M = new Matrix4();
export function onSpot(p, geo, zc) {
  const f = (q, z) => z + V * (q - 0.25), z = (q) => rootPose(q, geo, M).m.elements[14]; let s = spots.get(geo); if (!s) spots.set(geo, s = { mid: z(0.25), off: f(STANCE, z(STANCE)), on: f(1, z(0)) });
  const u = p <= STANCE ? 0 : clamp((f(p, zc) - s.off) / (s.on - s.off), 0, 1); return { through: u, slide: f(p, zc) - s.mid - u * V };
}
export const lateral = (p) => 0.050 + 0.40 * at(GAIT.z, p);
/** world lean of shank and thigh, radians, + = upper end forward */
export const shankLean = (p) => D * at(GAIT.shank, p);
export const thighLean = (p) => D * at(GAIT.thigh, p);
export { STANCE };
