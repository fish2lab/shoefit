import { Color, Group, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import { makeFloor } from '../env/floor.js';
import { wetFinish } from '../env/wetfloor.js';
import { Water } from '../fx/water.js';
import { Splash } from '../fx/splash.js';
import { shoeMaterials } from '../materials/index.js';
import { PERIOD, STRIDE } from '../foot/gait.js';
import { Stride, STRIDE_CAMS } from './stride.js';

const cams = {
  hero: { ...STRIDE_CAMS.hero },
  low: { name: '贴地', from: [0.80, 0.105, 0.30], at: [0, 0.050, 0.130], path: true },
  upper: { name: '鞋面', from: [0.26, 0.17, 0.30], at: [0.006, 0.050, 0.150] },
  prints: { name: '水印', from: [1.02, 0.66, -0.42], at: [0.0, 0, -0.20], path: true },
};
const LENGTH = 3 * STRIDE;                            // three strides, so the walk loops together with the floor

/** depth of the standing water, mm. One long puddle the walker crosses in two steps, a shallow one further on, the rest scattered beside the path. z0 = where the near foot first lands */
function ponds(z0) {
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }, S = (t) => t * t * (3 - 2 * t);
  const noise = (z, x, f) => { const n = Math.round(LENGTH * f), u = z / LENGTH * n, v = x * f, i = Math.floor(u), j = Math.floor(v), a = S(u - i), b = S(v - j), h = (p, q) => hash(((p % n) + n) % n, q); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
  const blob = [[z0 + 0.30, 0.02, 0.56, 0.34, 1.25], [z0 + 2.02, 0.10, 0.24, 0.20, 0.85], [z0 + 1.30, -0.62, 0.42, 0.24, 1.1], [z0 + 2.40, -0.95, 0.60, 0.22, 1.1], [z0 + 0.45, -0.98, 0.35, 0.16, 1.0]];
  return (z, x) => {
    let f = 0; for (const [c, cx, rz, rx, k] of blob) { let d = z - c; d -= Math.round(d / LENGTH) * LENGTH; f = Math.max(f, k * (1 - Math.hypot(d / rz, (x - cx) / rx))); }
    f += 0.30 * (noise(z, x, 6) - 0.5) + 0.16 * (noise(z, x, 17) - 0.5) + 0.05 * (noise(z, x, 48) - 0.5); return Math.max(0, Math.min(1, (f - 0.12) * 2.6)) * 3.2;
  };
}
/** street lights far behind, out of focus: seen directly they are a row of discs, in the puddles they are what makes the water read as water */
function lights() {
  const g = new Group(), warm = [1.0, 0.50, 0.16], white = [0.95, 0.90, 0.80], cool = [0.20, 0.62, 0.90], red = [1.0, 0.10, 0.06];
  for (const [z, y, r, c, k] of [[-1.24, 0.22, 0.013, warm, 4], [-1.02, 0.46, 0.016, warm, 4], [-0.80, 0.12, 0.009, white, 3], [-0.62, 0.30, 0.012, cool, 3], [-0.46, 0.13, 0.008, red, 3.5], [-0.37, 0.13, 0.008, red, 3.5], [-0.20, 0.52, 0.017, warm, 4], [0.02, 0.24, 0.011, warm, 4], [0.20, 0.38, 0.013, cool, 3], [0.33, 0.11, 0.008, warm, 4], [0.55, 0.28, 0.012, warm, 4], [0.74, 0.50, 0.016, white, 3], [0.92, 0.15, 0.009, red, 3.5], [1.10, 0.34, 0.013, warm, 4], [1.36, 0.20, 0.011, cool, 3]]) { const o = new Mesh(new SphereGeometry(r, 16, 12), new MeshBasicMaterial({ color: new Color().setRGB(...c.map((v) => v * k)) })); o.position.set(-1.36, y, z); o.userData.noAO = true; g.add(o); }
  return g;
}

export default {
  id: 'wet', name: '湿地面', cams, cam: 'hero', panel: ['wet'], shod: true,
  create(ctx) {
    const { stage, head, S, step } = ctx, soak = { value: 0.75 }, wets = [{ value: 0 }, { value: 0 }], walk = new Stride(ctx, { cams, both: true, look: { shoe: (n, U) => shoeMaterials(n, U, soak) } });
    walk.build(); const near = walk.legs[0].pose(0.25), z0 = ((near.zc + 0.25 * STRIDE) % LENGTH + LENGTH) % LENGTH;
    const water = new Water(stage.renderer, { length: LENGTH, center: -0.35, depth: ponds(z0), step }), splash = new Splash(stage.scene, water), floor = makeFloor(wetFinish(water)), row = lights(); floor.glow.value = 0.8; stage.scene.add(row); stage.dress({ floor });
    let from = null; const wade = () => { water.wade(walk.legs, wets); splash.wade(walk.legs, wets); };
    return Object.assign(walk, {
      water, splash, build() { Stride.prototype.build.call(this); wade(); },
      update(dt) {
        Stride.prototype.update.call(this, dt); for (const l of this.legs) l.group.updateMatrixWorld(true);
        const moved = from === null ? 0 : this.belt - from; from = this.belt; if (Math.abs(moved) > 0.2 || moved < -1e-6) splash.reset();
        const hit = splash.update(dt, this.belt, moved / dt); soak.value += (0.55 - soak.value) * Math.min(1, dt / 9); soak.value = Math.min(1, soak.value + 0.012 * hit); water.update(dt, this.belt);
      },
      read: () => ({ drops: splash.live.length, soak: +soak.value.toFixed(2), soles: wets.map((w) => +w.value.toFixed(2)) }),
      dispose() { Stride.prototype.dispose.call(this); water.dispose(); splash.dispose(); floor.dispose(); stage.scene.remove(row); row.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); },
    });
  },
};
