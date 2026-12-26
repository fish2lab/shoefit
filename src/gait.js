import { Matrix4, Vector3, MathUtils } from 'three';
// Kinematics only. Stance contacts are pinned to the moving belt, so feet cannot skate by construction.
const { smoothstep, clamp, lerp } = MathUtils;
const D = Math.PI / 180;
const ST = 0.62;                       // stance fraction
const TRAVEL = 0.46;                   // metres the belt moves under one stance
export const STRIDE = TRAVEL / ST;     // belt metres per cycle
const KEYS = [[0, -15], [0.09, 0], [0.33, 0], [0.42, 7], [0.52, 25], [0.62, 50], [0.70, 46], [0.80, 18], [0.90, -9], [1, -15]];

function pitch(p, k = 1) { const a = pitch0(p); return a > 0 ? a * k : a; }
function pitch0(p) {                    // monotone cubic through KEYS, degrees; + = heel up
  let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
  const s = (a, b) => (KEYS[b][1] - KEYS[a][1]) / (KEYS[b][0] - KEYS[a][0]);
  const tan = (k) => { if (k === 0 || k === KEYS.length - 1) return -60; const a = s(k - 1, k), b = s(k, k + 1); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const [x0, y0] = KEYS[i], [x1, y1] = KEYS[i + 1], h = x1 - x0, t = (p - x0) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * tan(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * tan(i + 1);
}

export function shoeBend(p, max, k) {      // toe-break angle, radians
  const up = Math.max(0, pitch(p, k)); const b = max * (1 - Math.exp(-up / max));
  return D * b * (1 - smoothstep(p, 0.60, 0.74));
}

/** heel slip angle (foot vs. insole about the ball), radians: the sole is stiffer than the foot, so it lags behind at heel-off. */
export function heelSlip(p, max) {
  const rise = smoothstep(p, 0.34, 0.54), fall = 1 - smoothstep(p, 0.60, 0.80);
  const t = Math.max(0, p - 0.66); const wob = p > 0.66 ? 0.20 * Math.exp(-t * 11) * Math.sin(t * 44) : 0;
  const strike = 0.12 * smoothstep(p, 0.86, 0.95) * (1 - smoothstep(p, 0.97, 1));
  return D * max * Math.max(0, rise * fall + wob + strike);
}

export function load(p) {              // normalised ground reaction, double-hump
  if (p > ST) return 0;
  const g = (c, w) => Math.exp(-(((p - c) / w) ** 2));
  return clamp(1.05 * g(0.14, 0.09) + 0.62 * g(0.31, 0.12) + 1.0 * g(0.47, 0.085), 0, 1.1) * smoothstep(p, 0, 0.05) * (1 - smoothstep(p, 0.55, ST));
}
export const heelLoad = (p) => load(p) * (1 - smoothstep(p, 0.33, 0.45));

const tmp = new Vector3();
function rootAt(p, geo, bendMax) {      // forefoot frame -> [y, z, pitch] in stance
  const th = pitch(p, geo.k) * D, b = shoeBend(p, bendMax, geo.k), r = th - b;
  const zBelt = TRAVEL * 0.46 - TRAVEL * (p / ST);
  const pz = r < 0 ? geo.zb + 0.012 : geo.zPivot;           // heel edge at strike, toe tread at push-off
  // rotation about X by +r lifts the rear (-Z)
  const y = pz * Math.sin(r), z = pz - pz * Math.cos(r);
  return [y, z + zBelt, r];
}

export function rootPose(p, geo, bendMax, out) {
  let y, z, r;
  if (p <= ST) [y, z, r] = rootAt(p, geo, bendMax);
  else {
    const t = (p - ST) / (1 - ST), a = rootAt(ST, geo, bendMax), e = rootAt(0, geo, bendMax);
    const h = 1e-3, v0 = rootAt(ST - h, geo, bendMax), v1 = rootAt(h, geo, bendMax), k = 1 - ST;
    const t2 = t * t, t3 = t2 * t, H = (i) => (2 * t3 - 3 * t2 + 1) * a[i] + (t3 - 2 * t2 + t) * k * (a[i] - v0[i]) / h + (3 * t2 - 2 * t3) * e[i] + (t3 - t2) * k * (v1[i] - e[i]) / h;
    r = pitch(p, geo.k) * D - shoeBend(p, bendMax, geo.k); z = H(1);
    // keep the lowest sole point clear of the floor instead of trusting the spline
    const lo = Math.max(geo.zt * Math.sin(r), geo.zb * Math.sin(r));
    y = lo + 0.030 * Math.sin(Math.PI * Math.pow(t, 0.85)) ** 1.5 + a[0] * 0;
    const w = Math.min(t / 0.12, (1 - t) / 0.12, 1), ws = w * w * (3 - 2 * w);
    const base = t < 0.5 ? a[0] + (geo.zPivot * (Math.sin(r) - Math.sin(a[2]))) : e[0] + ((geo.zb + 0.012) * (Math.sin(r) - Math.sin(e[2])));
    y = lerp(Math.max(base, lo - 0.004), y, ws);
  }
  return out.makeRotationX(r).setPosition(0, y, z);
}

/** two-bone leg in the sagittal plane; returns knee position */
export function solveKnee(hip, ankle, l1, l2, out) {
  tmp.subVectors(ankle, hip); const d = Math.min(tmp.length(), (l1 + l2) * 0.9995); tmp.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const f = new Vector3(0, -tmp.z, tmp.y); if (f.z < 0) f.negate(); f.normalize();
  return out.copy(hip).addScaledVector(tmp, a).addScaledVector(f, h);
}
export const hipBob = (p) => -0.012 * Math.cos(4 * Math.PI * (p - 0.06));
export { Matrix4 };
