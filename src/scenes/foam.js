import { Foam } from '../fx/foam.js';
import { makeFoamFloor } from '../env/foamfloor.js';
import { tileBounce } from '../env/tiles.js';
import { Stand } from './stand.js';
import { Stride, STRIDE_CAMS } from './stride.js';

const cams = {
  hero:  { name: '全景', from: [0.96, 0.42, 0.34], at: [0.02, 0.04, 0.04], path: true },
  print: { name: '压痕', from: [0.46, 0.44, -0.34], at: [0.066, 0.005, -0.02], path: true },
  graze: { name: '低掠', from: [0.58, 0.11, -0.42], at: [0.04, 0.015, 0.02], path: true },
  top:   { name: '俯视', from: [0.16, 0.94, 0.02], at: [0.02, 0.0, 0.04], path: true },
  shoes: { name: '鞋旁', from: [0.22, 0.56, 0.40], at: [-0.25, 0.040, 0.02], path: false },
};

// Both feet press deeply into the foam first (0..0.9s), then foot 0 lifts and steps forward exposing its crisp 5-toe/heel cavity!
const STEPS = [
  { leg: 0, at: 0.9, take: 1.4, dz: 0.28, dx: 0.014 },
  { leg: 1, at: 5.2, take: 1.4, dz: 0.25, dx: -0.010 },
  { leg: 0, at: 9.6, take: 1.5, dz: -0.28, dx: -0.014 },
  { leg: 1, at: 13.4, take: 1.5, dz: -0.25, dx: 0.010 },
];
const LOOP = 17.0;

/** Viscoelastic Memory Foam / Fine Sand / Thermal Ice scene: real 3D vertex-displaced footprints & slow rebound. */
export default {
  id: 'foam', name: '记忆海绵', cams, cam: 'hero',
  panel: ['move', 'foam', 'shoe-off'],
  state: { shoe: 'none', foot: 'thin', move: 'stand', phase: 0 },
  create(ctx) {
    const { stage, S } = ctx;
    const walker = S.move === 'walk'
      ? new Stride(ctx, { cams, both: true })
      : new Stand(ctx, { cams, steps: STEPS, loop: LOOP });
    const Kind = Object.getPrototypeOf(walker);
    const foam = new Foam(stage.renderer, { mode: S.substrate || 'foam' });
    const floor = makeFoamFloor(foam);
    const bounce = tileBounce(1.1);
    let last = S.phase;
    stage.scene.add(bounce);
    stage.dress({ floor });

    return Object.assign(walker, {
      foam, floor,
      build() {
        Kind.build.call(this);
        foam.wade(walker.legs);
      },
      setSubstrate(mode) {
        foam.setMode(mode);
      },
      update(dt) {
        Kind.update.call(this, dt);
        for (const l of this.legs) l.group.updateMatrixWorld(true);
        const d = S.phase - last; last = S.phase;
        if (d < -0.05 || d > 0.35) foam.clear();
        foam.update(dt, this.belt);
      },
      dispose() {
        Kind.dispose.call(this);
        foam.dispose();
        floor.dispose();
        bounce.removeFromParent();
      },
    });
  },
};
