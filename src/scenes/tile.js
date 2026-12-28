import { makeFloor } from '../env/floor.js';
import { tileBounce, tileFinish } from '../env/tiles.js';
import { Damp } from '../fx/damp.js';
import { Stand } from './stand.js';
import { Stride, STRIDE_CAMS } from './stride.js';

const cams = {
  hero: { ...STRIDE_CAMS.hero, from: [1.02, 0.36, 0.30] },
  print: { name: '湿痕', from: [0.42, 0.40, 0.16], at: [0.066, 0, 0.0], path: true },
  graze: { name: '掠射', from: [0.62, 0.115, -0.46], at: [0.04, 0.012, 0.03], path: true },
  sole: { name: '足底', from: [0.30, 0.050, -0.42], at: [0.03, 0.060, 0.06], path: true },
  top: { name: '俯视', from: [0.20, 0.98, -0.02], at: [0.02, 0, 0.06], path: true },
  shoes: { name: '鞋旁', from: [0.22, 0.56, 0.40], at: [-0.25, 0.040, 0.02], path: false },
};
// Each foot steps ahead and comes back later, so its print lies in the open for some seconds before it is covered again.
export const STEPS = [{ leg: 0, at: 1.2, take: 1.5, dz: 0.27, dx: 0.012 }, { leg: 1, at: 5.4, take: 1.5, dz: 0.24 }, { leg: 0, at: 9.6, take: 1.6, dz: -0.27, dx: -0.012 }, { leg: 1, at: 13.2, take: 1.6, dz: -0.24 }], LOOP = 16.8;
/** adds a floor that takes prints to anything that walks or stands. lay(damp) -> floor */
export function withPrints(ctx, walker, { lay = (damp) => makeFloor(tileFinish(damp)), bounce: k } = {}) {
  const { stage, S } = ctx, Kind = Object.getPrototypeOf(walker), damp = new Damp(stage.renderer), floor = lay(damp), bounce = tileBounce(k); let last = S.phase;
  stage.scene.add(bounce); return Object.assign(walker, {
    damp, floor, build() { Kind.build.call(this); damp.wade(walker.legs); },
    update(dt) { Kind.update.call(this, dt); for (const l of this.legs) l.group.updateMatrixWorld(true); const d = S.phase - last; last = S.phase; if (d < -0.05 || d > 0.3) damp.clear(); damp.update(dt, this.belt); },
    dispose() { Kind.dispose.call(this); damp.dispose(); floor.dispose(); bounce.removeFromParent(); },
  });
}
export default {
  id: 'tile', name: '棋盘瓷砖', cams, cam: 'hero', panel: ['move', 'shoe-off'],
  create(ctx) { const walker = ctx.S.move === 'walk' ? new Stride(ctx, { cams, both: true }) : new Stand(ctx, { cams, steps: STEPS, loop: LOOP }), act = withPrints(ctx, walker); ctx.stage.dress({ floor: act.floor }); return act; },
};
