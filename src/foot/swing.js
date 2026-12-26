import { Matrix4, Vector3 } from 'three';
/**
 * A leg hanging from a seat: shank and foot as two bodies on a pendulum, integrated, not keyed.
 *   shank  swings about the knee under gravity (own period about 1.1 s). The thigh muscles only make up what friction takes, by feeding
 *          energy in the direction of travel; how much they aim for wanders slowly, so the swing swells and dies down.
 *   foot   hangs from the ankle on a soft spring; its weight points the toes down and the swing makes it lag and nod
 *   shoe   its rear part is thrown open by the acceleration it really gets here, see open()
 * Segment masses are the usual fractions of body weight (Winter) for 52 kg; ankle stiffness and damping are estimates. Angles in rad, + = upper end forward / heel up.
 */
const G = 9.81, H = 1 / 480, SHANK = { m: 2.4, com: 0.153, k: 0.107 }, FOOT = { m: 1.0, y: -0.030, z: 0.060, k: 0.060 }, ANKLE = { rest: 0.34, k: 3.0, c: 0.11 }, BIAS = -0.10, STOP = 0.34;
export class Swing {
  /** knee: height of the knee, m. lead: seconds ahead of the other leg, amp: rad, yaw: toes out */
  constructor(leg, { knee, lead = 0, amp = 0.32, yaw = 0.10, seed = 0 }) {
    const { A, K } = leg; this.L = Math.hypot(K.y - A.y, K.z - A.z); this.knee = knee; this.amp = amp; this.yaw = yaw; this.seed = seed; this.lead = lead; this.thigh = -1.46; this.felt = new Vector3(0, -G, 0);
    this.I = SHANK.m * (SHANK.k ** 2 + SHANK.com ** 2) + FOOT.m * this.L ** 2; this.mgl = G * (SHANK.m * SHANK.com + FOOT.m * this.L); this.If = FOOT.m * (FOOT.k ** 2 + FOOT.y ** 2 + FOOT.z ** 2); this.reset();
  }
  reset() { this.t = this.seed * 7.3; this.rest = 0; const w = Math.sqrt(this.mgl / this.I), a = w * this.lead; this.q = BIAS + this.amp * Math.sin(a); this.w = this.amp * w * Math.cos(a); this.f = this.q + ANKLE.rest + 0.2; this.wf = this.w; this.step(0); }
  /** how far it wants to swing right now */
  get aim() { const t = this.t; return this.amp * (0.72 + 0.20 * Math.sin(t * 0.61 + this.seed) + 0.14 * Math.sin(t * 0.23 + 2.1 * this.seed)); }
  step(h) {
    const { L, I, mgl, If } = this, d = this.q - BIAS, E = 0.5 * I * this.w ** 2 + mgl * (1 - Math.cos(d)), want = mgl * (1 - Math.cos(this.aim)), stop = this.q > STOP ? 60 * (this.q - STOP) + 1.2 * this.w : 0;
    const acc = (-mgl * Math.sin(d) + 1.6 * (want - E) * this.w - stop) / I; this.w += acc * h; this.q += this.w * h;
    // acceleration of the ankle (y, z), then the foot in that moving frame
    const s = Math.sin(this.q), c = Math.cos(this.q), ay = L * (s * acc + c * this.w ** 2), az = -L * (c * acc - s * this.w ** 2), sf = Math.sin(this.f), cf = Math.cos(this.f), ry = FOOT.y * cf - FOOT.z * sf, rz = FOOT.y * sf + FOOT.z * cf;
    const af = (-ANKLE.k * (this.f - this.q - ANKLE.rest) - ANKLE.c * (this.wf - this.w) + FOOT.m * (-ry * az + rz * (G + ay))) / If; this.wf += af * h; this.f += this.wf * h;
    this.ay = ay; this.az = az; this.af = af; this.felt.set(0, -G - ay, -az);
  }
  update(dt) { this.rest += dt; while (this.rest >= H) { this.rest -= H; this.t += H; this.step(H); } }
  /** the shoe was fitted on a standing foot: seat the heel and let the toes down bit by bit, or the strap is run over by the instep */
  settle(leg, o, n = 12) { const f = this.f, from = this.q + leg.phi; leg.slip = 0; if (leg.slipModel) leg.slipModel.s = 0; leg.strap?.reset(); for (let k = 1; k <= n; k++) { this.f = from + (f - from) * k / n; leg.update(0.15, 1 / 60, o); } this.f = f; }
  get shank() { return this.q; }
  /** where the shoe has to be for the ankle to end up on the end of the shank */
  root(leg, ankle) { const r = this.f - leg.phi - leg.slip, m = new Matrix4().makeRotationX(r), a = ankle.clone().applyMatrix4(m); m.setPosition(-a.x + leg.A.x, this.knee - this.L * Math.cos(this.q) - a.y, -this.L * Math.sin(this.q) - a.z); return { m, beta: 0 }; }
  /** moment on the shoe's rear part about the ball, N m, + = away from the heel */
  open(leg) {
    const { geo, Shoe, slip, phi } = leg, r = this.f - phi - slip, c = Math.cos(r), s = Math.sin(r), y = 0.030 - geo.hy, z = geo.zb + 0.055 - geo.hz, ry = y * c - z * s, rz = y * s + z * c, ky = -0.035, kz = 0.012;      // the shoe's rear part sits just below the ankle
    const ay = this.ay - this.af * kz - this.wf ** 2 * ky, az = this.az + this.af * ky - this.wf ** 2 * kz; return Shoe.mass * (ry * az - rz * (G + ay));
  }
}
