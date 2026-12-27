import { MathUtils, Matrix4, Vector3 } from 'three';
import { load, heelLoad, rootPose, shoePitch, PERIOD, STANCE, phaseLimit } from './gait.js';
/**
 * Heel lift inside the shoe from a moment balance about the ball of the foot (one degree of freedom, radians, + = open).
 *   opens:  weight and inertia of the shoe's rear part, spring-back of the bent sole
 *   closes: throat and counter pressing on the foot, strap tension, body weight on the heel
 *   holds:  Coulomb friction of the counter and quarters, so the path up differs from the path down
 * Contact moments are integrated over the real foot/sock mesh against the cavity SDF, tabulated over gait phase and lift. The strap is
 * stretched on both sides by the rise of the instep. Shoe mass and sole stiffness come from SHOES. The material constants are estimates shared by all combinations, not measurements.
 */
const MATERIAL = {
  body: 440,                                      // N, body weight
  tissue: 4.5e5,                                 // N / m^3, foot + upper in series
  strap: [2, 900],                                // N per unit strain and per strain cubed: elastic gore, soft first, then it locks
  settle: 0.06,                                   // m / s, how fast the foot drops into the shoe once the floor has stopped the shoe
  damping: 0.10,                                  // N m s / rad
};
const NP = 12, NS = 7, SMAX = 0.21, NG = 84, ARM = 0.10, START = 0.15, BACK = 0.613;      // BACK: rearward share of the strap's direction, see Strap.layout
const tables = new WeakMap(), wrap = (p) => p - Math.floor(p), wire = (T, p) => { const u = wrap(p) * NG, i = u | 0, t = u - i; return T[i % NG] * (1 - t) + T[(i + 1) % NG] * t; };

/** load the foot puts on the shoe at each phase, for unit phase rate where it scales with it */
function demand(geo, mass, sole) {
  const com = new Vector3(0, 0.030, geo.zb + 0.055), hinge = new Vector3(0, geo.hy, geo.hz), pos = [], arm = [], beta = [];
  for (let i = 0; i < NG; i++) {
    // Differentiate the marker path before the short swing splice. Its width
    // is only half the acceleration stencil and aliases into a false lift impulse.
    const { m, beta: b } = rootPose(i / NG, geo, new Matrix4(), false), c = com.clone().sub(hinge).applyAxisAngle(new Vector3(1, 0, 0), b).add(hinge).applyMatrix4(m);
    pos.push(c); arm.push(c.clone().sub(hinge.clone().applyMatrix4(m))); beta.push(b);
  }
  const g = [], a = [], k = 5;
  for (let i = 0; i < NG; i++) {
    const p = pos[(i + NG - k) % NG], q = pos[(i + k) % NG], h = (k / NG) ** 2, r = arm[i]; const d = (c) => (p[c] + q[c] - 2 * pos[i][c]) / h;
    g.push(-r.z * 9.81 * mass + sole * beta[i]); a.push(mass * (r.y * d('z') - r.z * d('y')));
  }
  // The floor can press on the heel only while the shoe's heel is down: the load has moved to the ball by the time it leaves.
  let off = 0.2; while (off < STANCE && shoePitch(off, geo) < 1) off += 0.005;
  // Evaluated directly: a table would leak load into the frame before touchdown.
  const heel = (p) => (p < off ? load(p) * (1 - MathUtils.smoothstep(p, off - 0.14, off)) : 0);
  return { still: g, inertia: a, heel, off };
}

export class HeelSlip {
  static material = MATERIAL;
  static demand = demand;
  /** probe(phase, lift) poses the leg and returns {moment, grip}: N m per unit tissue stiffness */
  constructor(head, key, geo, shoe, probe) {
    // Same outfit names on a different bake have different contact moments.
    if (!tables.has(head)) tables.set(head, new Map());
    const cache = tables.get(head);
    this.back = geo.hz - geo.zb; let t = cache.get(key);
    if (!t) {
      t = { M: [], G: [], ...demand(geo, shoe.mass, shoe.stiff) };
      for (let i = 0; i < NP; i++) for (let j = 0; j < NS; j++) { const q = probe(i / NP, j / (NS - 1) * SMAX); t.M.push(q.moment); t.G.push(q.grip); }
      cache.set(key, t);
    }
    this.t = t; this.s = 0; this.p = START; this.key = '';
  }
  table(T, p, s) {
    const u = wrap(p) * NP, i = u | 0, a = u - i, v = Math.min(NS - 1.001, Math.max(0, s / SMAX * (NS - 1))), j = v | 0, b = v - j, r = (k) => T[(k % NP) * NS + j] * (1 - b) + T[(k % NP) * NS + j + 1] * b;
    return r(i) * (1 - a) + r(i + 1) * a;
  }
  /** pull of both strap ends on the instep, N */
  pull(s, o) { if (!o.strap) return 0; const e = Math.max(0, 1 + 2 * o.lever * s / o.length - o.scale), [a, b] = MATERIAL.strap; return 2 * (a * e + b * e ** 3); }
  /** closing moment of contact and strap, N m */
  hold(p, s, o) { return -MATERIAL.tissue * this.table(this.t.M, p, s) + this.pull(s, o) * o.lever; }
  balance(p, rate, o) {
    const s = this.s, open = wire(this.t.still, p) + wire(this.t.inertia, p) * rate * rate, body = MATERIAL.body * (o.support == null ? this.t.heel(wrap(p)) : heelLoad(wrap(p), o.support)) * ARM, close = this.hold(p, s, o) + body;
    // the strap runs down and back, so it also seats the heel against the counter, which then rubs
    return { open, close, body, grip: o.mu * (MATERIAL.tissue * this.table(this.t.G, p, s) + this.pull(s, o) * BACK * this.back) };
  }
  advance(p, dt, o) {
    const rate = dt > 0 ? Math.min(1.6 / PERIOD, wrap(p - this.p) / dt) : 1 / PERIOD, n = Math.max(1, Math.ceil(wrap(p - this.p) * 240)), h = wrap(p - this.p) / rate / n, p0 = this.p;
    for (let k = 1; k <= n && h > 0; k++) {
      const q = p0 + wrap(p - p0) * k / n, b = this.balance(q, rate, o), net = b.open - b.close, e = 0.002;
      const stiff = Math.max(0, (this.hold(q, this.s + e, o) - this.hold(q, this.s, o)) / e), drive = Math.sign(net) * Math.max(0, Math.abs(net) - b.grip);
      this.s = Math.min(SMAX, Math.max(0, this.s + drive / ((MATERIAL.damping + b.body * ARM / MATERIAL.settle) / h + stiff)));      // the insole stops it at zero
    }
    this.p = wrap(p); this.last = this.balance(p, rate, o); return this.s;
  }
  /** a shoe hanging in the air: `open` is the moment its own weight and inertia put on the rear part, N m */
  hang(dt, open, o) {
    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n, p = START, e = 0.002, grip = (s) => o.mu * (MATERIAL.tissue * this.table(this.t.G, p, s) + this.pull(s, o) * BACK * this.back);
    for (let k = 0; k < n && h > 0; k++) { const close = this.hold(p, this.s, o), net = open - close, stiff = Math.max(0, (this.hold(p, this.s + e, o) - close) / e), drive = Math.sign(net) * Math.max(0, Math.abs(net) - grip(this.s)); this.s = Math.min(SMAX, Math.max(0, this.s + drive / (MATERIAL.damping / h + stiff))); }
    this.last = { open, close: this.hold(p, this.s, o), body: 0, grip: grip(this.s) }; this.key = ''; return this.s;
  }
  /** follow the walk; after a scrub or a changed setting replay the step from the loaded heel, where the state is known to be closed */
  at(p, dt, o) {
    const d = wrap(p - this.p), key = [o.mu, o.scale, o.strap].join(); if (d > phaseLimit(dt) && d < 0.9999 || key !== this.key) { this.key = key; this.s = 0; this.p = START; return this.advance(p, 0, o); }
    if (o.support != null && d === 0) this.last = this.balance(p, 0, o);
    return d > 0.9999 || d === 0 ? this.s : this.advance(p, dt, o);
  }
}
