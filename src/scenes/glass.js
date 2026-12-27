import { Fog, Vector3 } from 'three';
import { glassFloor } from '../env/glass.js';
import { Stand } from './stand.js';
import { STEPS, LOOP, withPrints } from './tile.js';

const cams = {
  hero: { name: '仰视', from: [0.36, -1.22, 0.30], at: [0.0, 0.0, 0.10] },
  sole: { name: '足底', from: [0.10, -0.74, -0.08], at: [0, 0, 0.012], near: true },
  toes: { name: '趾腹', from: [0.10, -0.36, 0.17], at: [0.004, 0, 0.086], near: true },
  low: { name: '玻璃边', from: [0.86, -0.20, 0.42], at: [0.0, 0.035, 0.02], near: true },
  side: { name: '平视', from: [1.05, 0.17, 0.36], at: [0, 0.06, 0.03] },
};
/** Standing on a pane of glass, seen from underneath: pads flattened and pale, breath on the glass around them. */
export default {
  id: 'glass', name: '玻璃地板', cams, cam: 'hero', panel: ['shoe-off'], under: 3.1, clear: true, state: { shoe: 'none', foot: 'bare' },
  create(ctx) {
    const at = new Vector3(), { scene, camera } = ctx.stage, fog = scene.fog = new Fog(0, 1, 2), act = withPrints(ctx, new Stand(ctx, { cams, steps: STEPS, loop: LOOP }), { lay: glassFloor, bounce: 0.55 }), { build, dispose } = act; ctx.stage.dress({ floor: act.floor, wall: false });
    return Object.assign(act, {
      build() { build.call(this); const { foot, shoe } = ctx.S; this.floor.flesh = shoe !== 'none' ? 0 : { bare: 1, thin: 0.45 }[foot] ?? 0; },
      // from below the legs rise into the dark of the room
      draw() { const { position: p } = this.legs[0].group, d = camera.position.distanceTo(at.set(p.x, 0, p.z + 0.11)) + 0.10, under = camera.position.y < -0.05; fog.color.copy(scene.background); fog.near = under ? d : 50; fog.far = under ? d + 0.34 : 60; },
      dispose() { scene.fog = null; dispose.call(this); },
      aim(name, out) { const c = cams[name]; out.set(...c.at); if (c.near) { const { position: p } = this.legs[0].group; out.x += p.x; out.z += p.z + 0.11; } return out; },
    });
  },
};
