import { PERIOD } from '../foot/gait.js';
import { Stride } from './stride.js';
/**
 * Two legs standing on a floor that does not move, taking a step now and then. Same interface as Stride.
 *   steps  [{leg: 0 near | 1 far, at: s, take: s, dx, dz: m, turn: rad}], repeated every `loop` seconds; they should add up to nothing
 * A step is a full gait cycle, from flat to flat, so lift, roll-off and landing are the walk's own.
 */
const FLAT = 0.19, ease = (u) => { const s = u * u * (3 - 2 * u); return 0.45 * u + 0.55 * s; };
export class Stand extends Stride {
  constructor(ctx, { cams, steps, loop, x = 0.066, yaw = 0.13, look }) { super(ctx, { cams, both: true, look }); this.steps = steps; this.loop = loop; this.x = x; this.yaw0 = yaw; this.legs.forEach((l, i) => { l.anchor = { x: l.side * x, z: -0.11, dx: 0, dz: 0, yaw, turn: 0 }; }); }
  get belt() { return 0; }
  get time() { return (((this.S.phase * PERIOD) % this.loop) + this.loop) % this.loop; }
  build() { super.build(); this.place(); this.legs.forEach((l) => l.pose(l.now)); }
  place() {
    const t = this.time; this.legs.forEach((l, i) => {
      const a = l.anchor; Object.assign(a, { x: l.side * this.x, z: -0.11, dx: 0, dz: 0, yaw: this.yaw0, turn: 0 }); l.now = FLAT;
      for (const s of this.steps) { if (s.leg !== i || t < s.at) continue; const { dx = 0, dz = 0, turn = 0 } = s; if (t >= s.at + s.take) { a.x += dx; a.z += dz; a.yaw += turn; } else { const p = FLAT + ease((t - s.at) / s.take); l.now = p % 1; if (p < 1) Object.assign(a, { dx, dz, turn }); else { a.x += dx; a.z += dz; a.yaw += turn; } } }      // once it has landed it is there
      l.sway = 0.011 * Math.sin(t / this.loop * 2 * Math.PI * 3 + i * 0.4) + 0.005 * Math.sin(t / this.loop * 2 * Math.PI * 7 + 1);
    });
  }
  aim(name, out) { out.set(...this.cams[name].at); return out; }
  update(dt) { this.place(); this.legs.forEach((l) => l.update(l.now, dt, this.S)); this.legs[0].U.uCut.value = 0; }
}
