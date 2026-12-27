// Headless read-outs of the solved foot, sock and shoe: no browser, no GPU. node tools/measure.mjs [--root dir] [--job walk:maryjane:thin] [--frames 28]
// Without --job it runs every job, and every pose in --toes, in parallel processes and prints one JSON line each.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { bend, selfIntersections } from './mesh.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, ROOT = arg('root', fileURLToPath(new URL('..', import.meta.url))), FRAMES = +arg('frames', 28), mm = (v, d = 2) => +(v * 1000).toFixed(d);
const TOES = arg('toes');                 // poses from src/foot/toes.js, comma separated, `wave`, or `any`: seeded random poses, a new one every frame
const SHOES = ['maryjane', 'loafer', 'none'], FEET = ['thin', 'thick', 'bare'], JOBS = ['walk', 'seat'].flatMap((m) => SHOES.flatMap((s) => FEET.map((f) => `${m}:${s}:${f}`)));

if (!arg('job')) {
  const poses = TOES?.split(',') || [undefined], todo = JOBS.filter((j) => new RegExp(arg('only', '')).test(j)).flatMap((j) => poses.map((t) => [j, t])), rest = process.argv.slice(2).filter((_, i, a) => a[i] !== '--toes' && a[i - 1] !== '--toes');
  const next = () => { const [j, t] = todo.shift() || []; return j && new Promise((r) => spawn(process.execPath, [fileURLToPath(import.meta.url), ...rest, ...(t && t !== 'rest' ? ['--toes', t] : []), '--job', j], { stdio: ['ignore', 'inherit', 'inherit'] }).on('exit', r)).then(next); };
  await Promise.all(Array.from({ length: Math.min(12, cpus().length) }, next)); process.exit(0);
}
if (TOES !== undefined && !TOES) throw Error('--toes needs a pose name');
const url = (p) => pathToFileURL(`${ROOT}/${p}`).href;
globalThis.fetch = async (u) => { const b = readFileSync(`${ROOT}/public${u}`); return { json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
const { loadAssets } = await import(url('src/core/assets.js')), { Leg } = await import(url('src/foot/leg.js')), { Swing } = await import(url('src/foot/swing.js'));
const head = await loadAssets(), [mode, shoe, foot] = arg('job').split(':'), S = { fit: 'force', mu: 0.3, slip: 1, slack: 0 }, leg = new Leg(head, 1), low = 0.16;
if (mode === 'seat') leg.anchor = { x: 0.082, z: 0 }; leg.build(foot, shoe); if (mode === 'seat') { leg.motion = new Swing(leg, { knee: 0.7, amp: 0.33, yaw: 0.12, seed: 1 }); leg.motion.settle(leg, S); }
const toes = TOES && (await import(url('src/foot/toes.js'))); let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pose = (i) => (!TOES ? undefined : TOES === 'wave' ? toes.waveAt(i / 84 * toes.WAVE) : TOES === 'any' ? { toe: [0, 0, 0, 0, 0].map(() => rnd() * 2 - 1), fan: rnd() } : toes.POSES[TOES]);
const r = { job: arg('job'), cross: 0, crossAt: null, frames: 0, worst: 0, through: 0, poke: 0, gap: 0, press: 0 }, layers = [['sock', leg.sock], ['skin', leg.skin]].filter(([, l]) => l);
const outside = () => { let m = 0; const { p, used } = leg.outer; for (let k = 0; k < p.length; k += 3) { if (!used[k / 3] || p[k + 1] > low || leg.last.rim(p[k], p[k + 1], p[k + 2]) > -0.002) continue; let d = leg.last.sample(p[k], p[k + 1], p[k + 2]); for (const b of leg.lobes) d -= b.a * Math.exp(-((p[k] - b.x) ** 2 + (p[k + 1] - b.y) ** 2 + (p[k + 2] - b.z) ** 2) / b.r2); m = Math.max(m, d); } return m; };
let cpu = 0; const every = Math.max(1, Math.round(84 / FRAMES));
for (let i = -20; i < 84; i++) {
  if (mode === 'seat') leg.motion.update(1 / 60); const t = performance.now(); leg.update(mode === 'seat' ? 0.15 : ((i / 84) % 1 + 1) % 1, 1 / 60, { ...S, toes: pose(Math.max(0, i)), snap: !!TOES }); if (i >= 0) cpu += performance.now() - t; if (i < 0) continue;
  if (TOES) for (const t of leg.toeSkins) if (t.layer.posed) for (const v of t.at) r.moved = Math.max(r.moved || 0, Math.hypot(...[0, 1, 2].map((k) => t.pos[v * 3 + k] - t.layer.bind[v * 3 + k])));
  if (TOES) r.over = Math.min(r.over ?? 1, leg.toeSkins[leg.toeSkins.length - 1].over ?? 1);
  r.press = Math.max(r.press, leg.outer.maxPen); if (leg.last) { r.gap = Math.max(r.gap, leg.heelGap()); r.through = Math.max(r.through, outside()); } if (i % every) continue; r.frames++; let here = 0;
  for (const [name, l] of layers) { const P = bend(l.p, l.s, leg.beta, leg.U.uHinge.value.x, leg.U.uHinge.value.y), x = selfIntersections(P, l.idx, (v) => l.bind[v * 3 + 1] < low); here += x.count; if (x.count && x.count > r.worst) r.crossAt = [name, i, ...x.at.slice(0, 3)]; }
  r.cross += here; r.worst = Math.max(r.worst, here);
}
console.log(JSON.stringify({ ...r, through: mm(r.through), gap: mm(r.gap), press: mm(r.press), poke: undefined, left: mm(leg.skin?.left || 0), ...(TOES && { toes: TOES, movedMM: mm(r.moved || 0), moved: undefined, over: mm(r.over ?? 0) }), cpuMs: +(cpu / 84).toFixed(2) }));
