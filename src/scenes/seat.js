import { CUT, makeChair } from '../env/chair.js';
import { makeFloor } from '../env/floor.js';
import { tileBounce, tileFinish } from '../env/tiles.js';
import { Leg } from '../foot/leg.js';
import { Swing } from '../foot/swing.js';
import { DataTexture, Vector3 } from 'three';

const SEAT = 0.650, KNEE = 0.700;
const cams = {
  hero: { name: '坐姿', from: [1.10, 0.10, 0.62], at: [0, 0.300, 0.055] },
  sole: { name: '足底', from: [0.26, -0.215, 0.40], at: [0.03, 0.300, 0.075] },
  heel: { name: '后跟', from: [0.62, 0.07, -0.10], at: [0.06, 0.325, 0.010] },
  front: { name: '正面', from: [0.10, 0.10, 1.05], at: [0, 0.300, 0.075] },
  detail: { name: '鞋面', from: [0.24, 0.13, 0.30], at: [0.07, 0.315, 0.110] },
  shoes: { name: '脱下鞋', from: [0.26, 0.32, 0.34], at: [-0.02, 0.042, 0.120] },
};
/** Sitting on a counter chair with both legs hanging. The swing is a simulation (foot/swing.js), so it follows time and not the gait phase. */
export default {
  id: 'seat', name: '坐姿摆腿', cams, cam: 'hero', panel: ['shoe-off'], under: 2.3, over: 0.9, cut: CUT,
  create({ stage, head, S }) {
    // The seated pair never touches the tiles. Bind a single dry texel.
    const dry = new DataTexture(new Uint8Array(4), 1, 1); dry.needsUpdate = true;
    const damp = { uniforms: { tDamp: { value: dry }, uBelt: { value: 0 }, uTravel: { value: 0 }, uSize: { value: new Vector3(1, 1, 0) } } };
    const legs = [new Leg(head, 1), new Leg(head, -1)], chair = makeChair({ seat: SEAT }), floor = makeFloor(tileFinish(damp)), bounce = tileBounce(); let last = S.phase, from = null; chair.group.position.z = -0.075; stage.scene.add(bounce, chair.group, ...legs.map((l) => l.group)); stage.dress({ floor });
    return {
      legs, belt: 0,
      build() { legs.forEach((l, i) => { l.motion = null; l.anchor = { x: l.side * 0.082, z: 0 }; l.build(S.foot, S.shoe); l.motion = new Swing(l, { knee: KNEE, lead: i ? 0.55 : 0, amp: i ? 0.23 : 0.27, yaw: 0.12, seed: 1 + i }); l.motion.settle(l, S); }); this.clasp(); },
      clasp() { for (const l of legs) if (l.strap && l.strap.closed === S.open) { l.strap.closed = !S.open; if (!S.open) l.motion.settle(l, S); } },
      aim(name, out) { const l = legs[0], z = l.motion ? l.motion.L * -Math.sin(l.motion.q) : 0; out.set(...cams[name].at); from = from === null ? z : from + (z - from) * 0.06; out.z += name === 'hero' || name === 'front' ? 0 : (z - 0.03) * 0.55; return out; },
      advance(dt) { S.phase += dt * S.speed / 2.6; },
      update(dt) { const d = (S.phase - last) * 1.4; last = S.phase; for (const l of legs) { l.motion.update(d > 0 && d < 0.5 ? d : 0); l.update(0.15, dt, S); l.U.uCut.value = 0; } },
      read: () => ({ shank: legs.map((l) => +(l.motion.q * 57.3).toFixed(1)), foot: legs.map((l) => +(l.motion.f * 57.3).toFixed(1)) }),
      dispose() { for (const l of legs) { l.dispose(); l.group.removeFromParent(); } bounce.removeFromParent(); chair.dispose(); dry.dispose(); floor.dispose(); },
    };
  },
};
