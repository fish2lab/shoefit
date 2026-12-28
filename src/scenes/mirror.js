import { makeMirror } from '../env/mirror.js';
import { Stand } from './stand.js';
import { withPrints } from './tile.js';

const cams = {
  hero: { name: '镜前', from: [0.98, 0.26, 0.62], at: [-0.03, 0.105, -0.06] },
  glass: { name: '玻璃层', from: [0.36, 0.10, 0.34], at: [-0.12, 0.085, -0.36] },
  sole: { name: '镜中足底', from: [0.30, 0.05, 0.24], at: [-0.13, 0.085, -0.37] },
  bevel: { name: '磨边', from: [0.34, 0.15, 0.30], at: [0.13, 0.055, -0.62] },
  shoes: { name: '鞋旁', from: [0.46, 0.38, 0.44], at: [-0.28, 0.045, 0.11] },
};
/** Trying shoes on in front of a shop mirror: weight on one foot, the other lifted, turned and set down again. */
const STEPS = [{ leg: 0, at: 1.4, take: 1.8, dz: 0.10, turn: 0.30 }, { leg: 1, at: 5.2, take: 1.7, dz: 0.05, turn: 0.10 }, { leg: 0, at: 8.6, take: 1.8, dz: -0.10, turn: -0.30 }, { leg: 1, at: 11.6, take: 1.7, dz: -0.05, turn: -0.10 }], LOOP = 14;
export default {
  id: 'mirror', name: '镜前', cams, cam: 'hero', panel: ['shoe-off'],
  create(ctx) {
    const { stage, S } = ctx, act = withPrints(ctx, new Stand(ctx, { cams, steps: STEPS, loop: LOOP })), mirror = makeMirror({ width: 0.96, height: 0.60 }), tilt = 0.085, { update, dispose } = act;
    mirror.group.rotation.set(-tilt, 0.60, 0, 'YXZ'); mirror.group.position.set(-0.20, mirror.height / 2 * Math.cos(tilt) + 0.012, -0.42); stage.scene.add(mirror.group); stage.dress({ floor: act.floor });
    return Object.assign(act, {
      mirror,
      again() { mirror.clearDrops(); },
      update(dt) { update.call(act, dt); mirror.update(dt, { mist: S.steam ? 0.62 : 0, drying: false }); },
      dispose() { dispose.call(act); mirror.dispose(); },
    });
  },
};
