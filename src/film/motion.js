// Motion vocabulary of the film. Pure functions of time, no three.js: tools/cues.mjs reads the storyboard in node.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, u) => a + (b - a) * u, D = Math.PI / 180;
export const smoother = (u) => { u = clamp(u); return u * u * u * (u * (6 * u - 15) + 10); };
/** motorised rail: leaves briskly, spends most of its time settling (lightbox/motion.py) */
export const glide = (u) => smoother(clamp(u) ** 0.72);
/** already moving at the cut in and still moving at the cut out, only the middle breathes */
export const drift = (u, k = 0.35) => u - k * Math.sin(2 * Math.PI * u) / (2 * Math.PI);
/** starts at rest, leaves the frame at speed; and the reverse */
export const leave = (u, k = 2.2) => clamp(u) ** k, settle = (u, k = 2.2) => 1 - (1 - clamp(u)) ** k;
/** damped step response: things land, they do not fade in */
export const spring = (t, f = 2.2, z = 0.62) => { if (t <= 0) return 0; const w = 2 * Math.PI * f, d = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + z * w / d * Math.sin(d * t)); };
export const ramp = (t, a, b) => smoother((t - a) / (b - a));
/** hand on the head of a heavy tripod: a few slow sines, metres */
export const breath = (t, k = 1) => [0, 1, 2].map((i) => k * (Math.sin(t * (1.1 + i * 0.37) + i * 2.1) * 0.6 + Math.sin(t * (2.3 - i * 0.41) + i) * 0.4));

/** An orbit pose. az 0 = square to the outside of the near shoe, 90 = straight ahead of the toe, -90 = behind; el = height, degrees; d = distance to `at`, m; ap = lens opening radius, mm */
export const pose = (o) => ({ at: [0, 0, 0], az: 0, el: 10, d: 1, fov: 17.4, roll: 0, ap: 8, ...o });
export const mix = (a, b, u, ud = u) => { a = pose(a); b = pose(b); const k = (n) => lerp(a[n], b[n], u); return { at: a.at.map((v, i) => lerp(v, b.at[i], u)), az: k('az'), el: k('el'), d: a.d * (b.d / a.d) ** ud, fov: k('fov'), roll: k('roll'), ap: k('ap'), rack: lerp(a.rack || 0, b.rack || 0, u) }; };
/** through several poses at given times, Catmull-Rom, so speed is continuous */
export function through(keys, t) {
  const n = keys.length; let i = 0; while (i < n - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[i + 1], u = clamp((t - t0) / (t1 - t0)), K = (j) => pose(keys[clamp(j, 0, n - 1)][1]), T = (j) => keys[clamp(j, 0, n - 1)][0], h = t1 - t0;
  const c = (f) => { const p0 = f(K(i - 1)), p1 = f(pose(a)), p2 = f(pose(b)), p3 = f(K(i + 2)), m1 = i ? (p2 - p0) / (t1 - T(i - 1)) * h : p2 - p1, m2 = i + 2 < n ? (p3 - p1) / (T(i + 2) - t0) * h : p2 - p1, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2; };
  return { at: [0, 1, 2].map((k) => c((p) => p.at[k])), az: c((p) => p.az), el: c((p) => p.el), d: Math.exp(c((p) => Math.log(p.d))), fov: c((p) => p.fov), roll: c((p) => p.roll), ap: Math.max(0, c((p) => p.ap)), rack: c((p) => p.rack || 0) };
}
/** pose -> {p, at, ...}: camera position in the space `at` is given in */
export const place = (o) => { const { at, az, el, d } = o = pose(o), c = Math.cos(el * D); return { ...o, p: [at[0] + d * c * Math.cos(az * D), at[1] + d * Math.sin(el * D), at[2] + d * c * Math.sin(az * D)] }; };
