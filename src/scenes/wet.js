import { Color, Group, Matrix4, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import { makeFloor } from '../env/floor.js';
import { wetFinish } from '../env/wetfloor.js';
import { Water } from '../fx/water.js';
import { clearWater, Splash } from '../fx/splash.js';
import { Drip } from '../fx/drip.js';
import { WATER } from '../fx/physics.js';
import { Soak } from '../fx/soak.js';
import { makeSkin, shoeMaterials } from '../materials/index.js';
import { rootPose, STRIDE } from '../foot/gait.js';
import { Stand } from './stand.js';
import { Stride, STRIDE_CAMS } from './stride.js';

const cams = {
  hero: { ...STRIDE_CAMS.hero },
  low: { name: '贴地', from: [0.80, 0.105, 0.30], at: [0, 0.050, 0.130], path: true },
  upper: { name: '鞋面', from: [0.26, 0.17, 0.30], at: [0.006, 0.050, 0.150] },
  prints: { name: '水印', from: [1.02, 0.66, -0.42], at: [0.0, 0, -0.20], path: true },
  wick: { name: '袜面', from: [0.52, 0.135, 0.22], at: [0.055, 0.040, 0.015], path: true },
  out: { name: '走出去', from: [1.12, 0.78, 0.30], at: [0.0, 0, 0.44], path: true },
};
// stands in the water while it climbs, walks out on dry stone, waits there while the prints dry, and comes back
const OUT = [{ leg: 0, at: 14, take: 1.3, dz: 0.36 }, { leg: 1, at: 15.4, take: 1.4, dz: 0.64 }, { leg: 0, at: 16.9, take: 1.4, dz: 0.56 }, { leg: 0, at: 29, take: 1.5, dz: -0.56 }, { leg: 1, at: 30.6, take: 1.5, dz: -0.64 }, { leg: 0, at: 32.2, take: 1.4, dz: -0.36 }], LOOP = 36;
const LENGTH = 3 * STRIDE;                            // three strides, so the walk loops together with the floor

/** puddles as [z, x, half length, half width, how full]. One long one the walker crosses in two steps, a shallow one further on, the rest scattered beside the path. z0 = where the near foot first lands */
const crossing = (z0) => [[z0 + 0.30, 0.02, 0.56, 0.34, 1.25], [z0 + 2.02, 0.10, 0.24, 0.20, 0.85], [z0 + 1.30, -0.62, 0.42, 0.24, 1.1], [z0 + 2.40, -0.95, 0.60, 0.22, 1.1], [z0 + 0.45, -0.98, 0.35, 0.16, 1.0]];
/** one to stand in, with dry stone in front of it */
const ROUND = [[-0.05, 0.0, 0.31, 0.36, 1.35], [0.25, -0.72, 0.42, 0.24, 1.1], [1.25, -0.95, 0.60, 0.22, 1.1]];
/** depth of the standing water, mm */
function ponds(blob) {
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }, S = (t) => t * t * (3 - 2 * t);
  const noise = (z, x, f) => { const n = Math.round(LENGTH * f), u = z / LENGTH * n, v = x * f, i = Math.floor(u), j = Math.floor(v), a = S(u - i), b = S(v - j), h = (p, q) => hash(((p % n) + n) % n, q); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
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
  id: 'wet', name: '湿地面', cams, cam: 'hero', panel: ['wet', 'shoe-off'],
  create(ctx) {
    const { stage, S, step } = ctx, leather = [{ value: 0 }, { value: 0 }], wets = [{ value: 0 }, { value: 0 }], bare = () => S.shoe === 'none', still = S.wade === 'stand'; let soaks = null, drips = null;
    // without shoes the sock or the skin itself gets wet: its water is solved, and what it leaves on the stone it no longer has
    const look = (i) => (bare() ? { sock: (U, cuff, sock) => sock.material(U, cuff, soaks[i].uniforms), skin: (U, veiled, back) => makeSkin(U, veiled, back, S.foot === 'bare' ? soaks[i].uniforms : null) } : { shoe: (n, U) => shoeMaterials(n, U, leather[i]) }), walk = still ? new Stand(ctx, { cams, steps: OUT, loop: LOOP, look }) : new Stride(ctx, { cams, both: true, look });
    const { build, update, dispose } = walk;
    let water, splash, floor, row, from = null;
    // what falls off a sock joins the puddle, or lies on the stone
    const depth = (p) => water.at(p.z, p.x, walk.belt), onto = { at: (p) => depth(p) / 1000, land: (p, V) => water.pour(p.x, p.z, walk.belt, V, depth(p) > 0.3 ? 1.6 : 0) };
    const dry = () => { drips?.forEach((d) => d.dispose()); soaks?.forEach((s) => s.dispose()); drips = soaks = null; };
    function ground() {
      const z0 = still ? 0 : rootPose(0.25, walk.legs[0].geo, new Matrix4()).m.elements[14] + 0.25 * STRIDE;
      water = new Water(stage.renderer, { length: LENGTH, center: -0.35, depth: ponds(still ? ROUND : crossing(z0)), step });
      splash = new Splash(stage.scene, water); floor = makeFloor(wetFinish(water)); row = lights();
      floor.glow.value = 0.8; stage.scene.add(row); stage.dress({ floor });
      Object.assign(walk, { water, splash });
    }
    return Object.assign(walk, {
      build() {
        if (!bare()) dry(); else if (!soaks) { soaks = [0, 1].map(() => new Soak(stage.renderer, { reach: 0.30, film: true, liquid: WATER })); drips = soaks.map((s) => new Drip(stage.scene, s, { onto, material: clearWater() })); }
        build.call(this);
        if (!water) ground();
        this.soaks = soaks; this.drips = drips; drips?.forEach((d) => d.reset());
        this.legs.forEach((l, i) => {
          soaks?.[i].wear(l);
          wets[i].value = 0; leather[i].value = S.leather ?? 0.75;
        });
        water.wade(this.legs, wets, soaks ?? undefined); splash.wade(this.legs, wets, !!soaks);
      },
      update(dt) {
        update.call(this, dt); for (const l of this.legs) l.group.updateMatrixWorld(true);
        const moved = from === null ? 0 : this.belt - from; from = this.belt; if (Math.abs(moved) > 0.2 || moved < -1e-6) { splash.reset(); drips?.forEach((d) => d.reset()); }
        splash.update(dt, this.belt, dt ? moved / dt : 0);
        leather.forEach((w, i) => {
          w.value += (0.55 - w.value) * Math.min(1, dt / 9);
          w.value = Math.min(1, w.value + 0.012 * splash.legs[i].hit);
        });
        if (bare()) this.legs.forEach((l, i) => { const k = soaks[i]; if (l.sock) { l.soleOf.solve(l.lastP, false); k.load.set(l.soleOf.p); k.geometry.attributes.aLoad.needsUpdate = true; } k.wade(water, this.belt); k.update(dt); drips[i].update(dt, { sync: !!S.manual }); });
        water.update(dt, this.belt);
      },
      /** soaked: water in and on each sock or foot, ml; print: thickest film left on dry stone, um */
      read: () => ({ drops: splash.live.length, soak: +Math.max(...leather.map((w) => w.value)).toFixed(2), leather: bare() ? null : leather.map((w) => +w.value.toFixed(3)), soles: wets.map((w) => +w.value.toFixed(2)), ...(bare() ? { soaked: soaks.map((k) => { const r = k.read(); return +(r.film + r.held).toFixed(3); }), dripped: +drips.reduce((s, d) => s + d.read().shed, 0).toFixed(3) } : {}) }),
      dispose() { dispose.call(this); dry(); water.dispose(); splash.dispose(); floor.dispose(); stage.scene.remove(row); row.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); },
    });
  },
};
