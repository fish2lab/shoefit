import { Leg } from '../foot/leg.js';
import { PERIOD, STRIDE } from '../foot/gait.js';

// Hero framing is solved from the reference clip: shoe 36 % of the frame wide, ground line at 76 % of the height,
// camera 20 degrees ahead of square and 11 degrees up. `at` is in the rear shoe frame, or with `path` relative to a smooth track along the belt.
export const STRIDE_CAMS = {
  hero: { name: '行走', from: [1.050, 0.214, 0.205], at: [0, 0.088, 0.122], path: true },
  heel: { name: '剖视', from: [0.33, 0.012, -0.010], at: [0, 0.060, 0.030], cut: true },
  buckle: { name: '搭扣', from: [0.330, 0.100, 0.120], at: [0.022, 0.080, 0.078] },
  top: { name: '鞋口', from: [0.36, 0.185, 0.215], at: [0.010, 0.070, 0.105] },
  pov: { name: '低头', from: [0.04, 0.88, -0.22], at: [0.01, 0.04, 0.12], path: true },
};
const wrap = (p) => ((p % 1) + 1) % 1;

/** Two legs half a cycle apart on a moving belt, and a camera that follows the near one. look: materials, or a function of the leg's number. Any walking scene is this plus its own surroundings. */
export class Stride {
  constructor({ stage, head, S }, { look, cams = STRIDE_CAMS, both = false } = {}) { this.both = both; this.stage = stage; this.S = S; this.look = look; this.cams = cams; this.legs = [new Leg(head, 1), new Leg(head, -1)]; for (const l of this.legs) stage.scene.add(l.group); }
  build() { const { S, legs } = this; const look = (i) => (typeof this.look === 'function' ? this.look(i) : this.look); legs[0].build(S.foot, S.shoe, look(0)); legs[1].build(S.foot, S.pair === 'one' && !this.both ? 'none' : S.shoe, look(1)); this.clasp(); legs.forEach((l, i) => l.pose(wrap(S.phase + i * 0.5))); }
  clasp() { for (const l of this.legs) if (l.strap) { l.strap.closed = !this.S.open; if (!this.S.open) l.strap.reset(); } }
  aim(name, out) {
    const l = this.legs[0]; out.set(...this.cams[name].at); if (this.cams[name].path) { out.z += l.zc * 0.90; out.x += 0.036; return out; }
    out.y += l.Shoe.aim || 0; return out.applyMatrix4(l.world).applyQuaternion(l.yaw.quaternion).add(l.group.position);
  }
  advance(dt) { this.S.phase += dt * this.S.speed / PERIOD; }
  /** belt travel, m: anything lying on the floor sits at z - belt */
  get belt() { return this.S.phase * STRIDE; }
  update(dt) { const { S, legs } = this; legs[0].U.uCut.value = this.cams[S.cam].cut ? 1 : 0; legs.forEach((l, i) => l.update(wrap(S.phase + i * 0.5), dt, S)); }
  dispose() { for (const l of this.legs) { l.dispose(); l.group.removeFromParent(); } }
}
