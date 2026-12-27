// Deterministic, independent of the renderer and camera. No writes to docs/.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Vector3 } from 'three';
import { decodeAssets } from '../src/core/assets.js';
import { Leg } from '../src/foot/leg.js';
import { FitProbe, SETTLE_STEPS } from '../src/foot/fit.js';
import { heatLook } from '../src/materials/index.js';
import { PERIOD, STANCE } from '../src/foot/gait.js';

const root = new URL('../', import.meta.url), read = (path) => readFileSync(new URL(path, root));
const hash = (...buffers) => buffers.reduce((h, b) => h.update(b), createHash('sha256')).digest('hex');
const header = read('public/assets/shoefit.json'), { bin } = JSON.parse(header), data = read('public/assets/' + bin.file);
if (hash(data) !== bin.sha256) throw Error(bin.file + ' does not match its header');
const head = decodeAssets(JSON.parse(header), data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
const src = readdirSync(new URL('src/', root), { recursive: true }).filter((p) => p.endsWith('.js')).sort();
const seed = 7, samples = 84, start = 0.25, warm = 50, dt = PERIOD / samples;
const settings = { fit: 'force', mu: 0.3, slack: 0, slip: 1, speed: 1 };
const protocol = {
  source: hash(...src.flatMap((p) => [p, read('src/' + p)]), readFileSync(new URL(import.meta.url)), read('pnpm-lock.yaml')),
  assets: hash(header, data), seed, settings, dt, start, samples, settle: SETTLE_STEPS, warm, node: process.version,
  units: { length: 'mm', kPa: 'kPa', area: 'cm²', held: 'fraction', tension: 'fraction', dt: 's' },
};
const wrap = (p) => ((p % 1) + 1) % 1, mm = (x) => x * 1000;
const metrics = [], fit = [], contact = [];
for (const shoe of ['maryjane', 'loafer']) {
  for (const foot of ['thin', 'thick', 'bare']) {
    for (const phase of [0.62, 0.25, 0.5]) {
      const l = new Leg(head, 1);
      l.build(foot, shoe);
      for (let i = warm; i >= 0; i--) l.update(wrap(phase - i / samples), dt, settings);
      metrics.push({ shoe, foot, phase, gap: mm(l.heelGap()), press: mm(l.outer.maxPen),
        buckle: mm(l.strap?.travel() ?? 0), tension: l.strap?.tension ?? 0, lobes: l.lobes.map((b) => mm(b.a)) });
      l.dispose();
    }
    if (foot === 'bare') continue;
    const l = new Leg(head, 1);
    l.anchor = { x: 0, z: 0 };
    l.build(foot, shoe, heatLook().look);
    const q = new FitProbe(l);
    q.settle(settings);
    let peak = 0;
    for (let i = 0; i <= samples; i++) {
      const phase = start + i / samples, p = wrap(phase);
      l.update(p, dt, settings);
      q.trace(p, false, phase);
      peak = Math.max(peak, l.heelGap());
      if (i < samples && q.read().peak !== null) throw Error('partial cycle');
    }
    const r = q.read();
    if (r.peak !== peak || r.standPhase !== start) throw Error('incomplete cycle');
    for (const k of ['peak', 'toe', 'arch', 'ball', 'rim']) r[k] = mm(r[k]);
    fit.push({ shoe, foot, ...r });
    l.dispose();
  }
  // A second outsole probes whether support follows the geometry. Read the
  // actual mesh after the shader's bend, independently of the support table.
  const meshes = { ...head.meshes }, angle = ((Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32 * 2 * Math.PI;
  for (const part of ['sole', 'heel']) {
    const key = shoe + '.' + part, pos = meshes[key].pos.slice();
    for (let i = 0; i < pos.length; i += 3) pos[i + 1] += 0.00125 * Math.cos(22 * pos[i + 2] + angle) + 0.0005 * Math.sin(48 * pos[i] + angle);
    meshes[key] = { ...meshes[key], pos };
  }
  for (const model of [head, { ...head, meshes }]) {
    const l = new Leg(model, 1), v = new Vector3();
    l.build('thin', shoe);
    let frames = 0, maxError = 0, missed = 0;
    for (let i = 0; i / samples <= STANCE; i++) {
      l.pose(i / samples);
      l.group.updateMatrixWorld(true);
      let low = Infinity;
      for (const part of [l.parts.sole, l.parts.heel]) {
        const { position, aS } = part.geometry.attributes, h = l.U.uHinge.value;
        for (let j = 0; j < position.count; j++) {
          const { x, y, z } = v.fromBufferAttribute(position, j);
          const b = l.beta * aS.getX(j), c = Math.cos(b), s = Math.sin(b);
          v.set(x, h.x + (y - h.x) * c - (z - h.y) * s, h.y + (y - h.x) * s + (z - h.y) * c);
          low = Math.min(low, mm(v.applyMatrix4(part.matrixWorld).y));
        }
      }
      frames++;
      maxError = Math.max(maxError, Math.abs(low));
      if (low > 1) missed++;
    }
    contact.push({ shoe, perturbed: model !== head, frames, maxError, missed });
    l.dispose();
  }
}
console.log(JSON.stringify({ protocol, metrics, fit, contact }, (k, v) => {
  if (typeof v === 'number' && !Number.isFinite(v)) throw Error('non-finite ' + k);
  return v;
}, 2));
