// Prints the synthetic gait for comparison with the motion capture: node tools/check_gait.mjs
import { readFileSync } from 'node:fs'; import { Matrix4 } from 'three';
import { rootPose, footPitch, shoePitch, heelSlip, STRIDE } from '../src/gait.js';
const h = JSON.parse(readFileSync(new URL('../public/assets/shoefit.json', import.meta.url)));
for (const [k, g, slip] of [['maryjane', { up: 0.72, down: 0.50, bend: 27 }, 3.4], ['loafer', { up: 0.80, down: 0.72, bend: 31 }, 4.6]]) {
  const s = h.shoes[k], geo = { ...g, zb: s.zb, zt: s.zt, zPivot: h.mtp[2] + 0.04, hy: s.h0, hz: h.mtp[2] };
  console.log(k, 'stride', STRIDE.toFixed(2), '\n   p  foot  shoe  bend  lift(mm)  shoeHeelY(mm)  z(mm)  clear(mm)'); let pz = null, worst = 0;
  for (let i = 0; i <= 200; i++) {
    const p = i / 200 % 1, r = rootPose(p, geo, new Matrix4()), e = r.m.elements, z = e[14]; if (pz !== null) worst = Math.max(worst, Math.abs(z - pz)); pz = z; if (i % 8) continue;
    const c = Math.cos(r.beta), q = Math.sin(r.beta), y0 = -geo.hy, z0 = geo.zb + 0.006 - geo.hz, hy = e[5] * (c * y0 - q * z0 + geo.hy) + e[9] * (q * y0 + c * z0 + geo.hz) + e[13];
    console.log([p.toFixed(2), footPitch(p, geo).toFixed(1), shoePitch(p, geo).toFixed(1), (r.beta * 57.3).toFixed(1), (Math.sin(heelSlip(p, slip) / 57.3) * 136).toFixed(1), (hy * 1000).toFixed(1), (z * 1000).toFixed(0), (r.clear * 1000).toFixed(1)].map((x) => x.padStart(6)).join(' '));
  }
  console.log('largest z step per 0.5% cycle (mm)', (worst * 1000).toFixed(1));
}
