// Acceptance numbers of docs/AUDIT-codex-2026-12-27.md that need no GPU. node tools/accept.mjs [--root dir]   One JSON line per item, exit 1 if a limit is missed.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { Vector3 } from 'three';

const root = parseArgs({ options: { root: { type: 'string' } } }).values.root ?? fileURLToPath(new URL('..', import.meta.url)), url = (p) => pathToFileURL(`${root}/${p}`).href;
globalThis.fetch = async (u) => { const b = readFileSync(`${root}/public${u}`); return { json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
const [{ loadAssets }, { Leg }, { FitProbe }, { heatLook }, gait, { Stand }] = await Promise.all(['src/core/assets.js', 'src/foot/leg.js', 'src/foot/fit.js', 'src/materials/index.js', 'src/foot/gait.js', 'src/scenes/stand.js'].map((p) => import(url(p))));
const head = await loadAssets(), { PERIOD, STRIDE, STANCE, load } = gait, O = { fit: 'force', mu: 0.3, slip: 1, slack: 0, speed: 1 }, mm = (x) => +(x * 1000).toFixed(3), wrap = (p) => ((p % 1) + 1) % 1;
let bad = 0; const say = (item, ok, r) => { if (!ok) bad++; console.log(JSON.stringify({ item, ok, ...r })); };

// 1  over half a body weight the lowest point of the bent outsole is on the ground, and the patch that carries does not travel over it
for (const shoe of ['maryjane', 'loafer']) {
  const l = new Leg(head, 1), v = new Vector3(), frames = []; l.build('thin', shoe);
  for (let i = 0; i / 84 <= STANCE; i++) {
    const p = i / 84; if (load(p) < 0.5) continue; l.pose(p); l.group.updateMatrixWorld(true); const pts = [];
    for (const part of [l.parts.sole, l.parts.heel]) { const { position: q, aS } = part.geometry.attributes, h = l.U.uHinge.value; for (let j = 0; j < q.count; j++) { const b = l.beta * aS.getX(j), c = Math.cos(b), s = Math.sin(b), y = q.getY(j) - h.x, z = q.getZ(j) - h.y; v.set(q.getX(j), h.x + y * c - z * s, h.y + y * s + z * c).applyMatrix4(part.matrixWorld); pts.push([v.x, v.y, v.z + STRIDE * p]); } }
    frames.push(pts);
  }
  // consecutive frames, the same vertices, both times within 0.3 mm of the ground
  let low = 0, slip = 0, sx = 0, sz = 0; frames.forEach((f, k) => { low = Math.max(low, Math.abs(Math.min(...f.map((q) => q[1])))); if (!k) return; const d = []; f.forEach((q, j) => { const o = frames[k - 1][j]; if (Math.abs(q[1]) < 3e-4 && Math.abs(o[1]) < 3e-4) d.push([q[0] - o[0], q[2] - o[2]]); }); if (!d.length) return; const med = (c) => d.map((e) => e[c]).sort((a, b) => a - b)[d.length >> 1]; sx += med(0); sz += med(1); slip = Math.max(slip, Math.hypot(sx, sz)); });
  say(1, low < 3e-4 && slip < 1e-3, { shoe, frames: frames.length, lowMM: mm(low), driftMM: mm(slip) }); l.dispose();
}
// 3  two standing feet share one body, also while a step is taken
{
  const stand = Object.create(Stand.prototype), legs = [1, -1].map((side) => { const l = new Leg(head, side); l.build('thick', 'none'); l.anchor = {}; return l; });
  Object.assign(stand, { S: { phase: 0 }, legs, steps: [{ leg: 0, at: 1.4, take: 1.8, dz: 0.10, turn: 0.30 }], loop: 5, x: 0.066, yaw0: 0.13 });
  let sum = 0, jump = 0, lifted = 0, was = null; for (let t = 0; t < 5; t += 1 / 60) { stand.S.phase = t / PERIOD; stand.place(); const w = legs.map((l) => l.weight(l.now)); sum = Math.max(sum, Math.abs(w[0] + w[1] - 1)); if (was != null) jump = Math.max(jump, Math.abs(w[0] - was)); was = w[0]; if (legs[0].now > STANCE && legs[0].now < 1) lifted = Math.max(lifted, w[0]); }
  stand.S.phase = 0; stand.place(); const N = legs.map((l) => { for (let i = 0; i < 20; i++) l.update(wrap(l.now), 1 / 60, O); return l.soleOf.solve(l.now); });
  say(3, sum < 1e-9 && lifted < 1e-9 && jump < 0.1, { N: N.map((r) => +r.N.toFixed(2)), kPa: N.map((r) => +(r.peak / 1000).toFixed(1)), sumError: sum, inTheAir: lifted, largestStepPerFrame: +jump.toFixed(3) }); legs.forEach((l) => l.dispose());
}
// 5  the peak on the card is the peak of the last whole cycle of this configuration, however it is sampled
{
  const l = new Leg(head, 1), q = (l.anchor = { x: 0, z: 0 }, l.build('thick', 'maryjane', heatLook().look), new FitProbe(l)), lap = (n, o, from) => { let m = 0; for (let i = 1; i <= n; i++) { const p = from + i / n; l.update(wrap(p), PERIOD / n, o); q.trace(wrap(p), false, p); m = Math.max(m, l.heelGap()); } return m; };
  q.settle({ ...O, fit: 'curve' }); lap(84, { ...O, fit: 'curve' }, 0.25); const old = q.read().peak, rows = []; let at = 1.25, first;
  for (const n of [42, 84, 168]) { lap(n, O, at++); if (first === undefined) first = q.read().peak; const m = lap(n, O, at++); rows.push({ n, shown: mm(q.read().peak), own: mm(m) }); }
  say(5, rows.every((r) => Math.abs(r.shown - r.own) < 0.01), { curve: mm(old), rows }); l.dispose();
}
// 7  the buckle moves alike at any frame rate
{
  const peak = [30, 60, 120].map((hz) => { const l = new Leg(head, 1); l.build('thin', 'maryjane'); const n = Math.round(PERIOD * hz); let m = -1; for (let i = 0; i <= 2 * n; i++) { l.update(wrap(i / n), PERIOD / n, O); if (i > n) m = Math.max(m, l.strap.travel()); } l.dispose(); return m; });
  say(7, Math.max(...peak) - Math.min(...peak) < 2e-4, { hz: [30, 60, 120], buckleMM: peak.map(mm) });
}
// 16  the peak is a mean over exactly 100 mm2: a uniform field gives itself back and a finer mesh the same number
{
  const l = new Leg(head, 1); l.build('thin', 'maryjane'); for (let i = 0; i < 20; i++) l.update(0.25, 1 / 60, O); const s = l.soleOf, r = s.solve(0.25), F = r.N, at = s.at, { area, bn: N, p: P } = l.outer, give = (f) => { s.p.fill(0); for (const i of at) s.p[i] = f(P[i * 3], P[i * 3 + 2]); return s.sum(F, F, 0, 0, 0); };
  const flat = give(() => 1e5), spots = give((x, z) => 2e5 * (Math.exp(-(x * x + (z - 0.03) ** 2) / 8e-5) + Math.exp(-(x * x + (z - 0.15) ** 2) / 8e-5)));
  // each sample cut into four
  const four = Object.create(s, { at: { value: [...at, ...at, ...at, ...at] }, leg: { value: { outer: { area: area.map((a) => a / 4), bn: N, base: l.outer.base } } } }), fine = four.sum(F, F, 0, 0, 0);
  say(16, Math.abs(r.covered - 1e-4) < 1e-9 && Math.abs(flat.peak - 1e5) < 1 && Math.abs(fine.peak / spots.peak - 1) < 1e-6, { coveredMM2: +(r.covered * 1e6).toFixed(3), kPa: +(r.peak / 1000).toFixed(2), uniform: flat.peak / 1000, twoSpots: +(spots.peak / 1000).toFixed(3), cutInFour: +(fine.peak / 1000).toFixed(3) }); l.dispose();
}
process.exitCode = bad ? 1 : 0;
