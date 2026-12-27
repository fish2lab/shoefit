// Headless read-outs of the solved foot, sock and shoe: no browser, no GPU. node tools/measure.mjs [--root dir] [--job walk:maryjane:thin] [--frames 28]
// Without --job it runs every job, and every pose in --toes, in parallel processes and prints one JSON line each.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { bend, selfIntersections } from './mesh.mjs';

const { values: args } = parseArgs({ options: Object.fromEntries(['root', 'frames', 'job', 'only', 'toes'].map((k) => [k, { type: 'string' }])) });
const ROOT = args.root ?? fileURLToPath(new URL('..', import.meta.url)), FRAMES = Number(args.frames ?? 28), mm = (v, d = 2) => {
  if (!Number.isFinite(v)) throw Error('non-finite measurement');
  return +(v * 1000).toFixed(d);
};
if (!Number.isInteger(FRAMES) || FRAMES < 1 || FRAMES > 84) throw Error('--frames must be 1..84');
const TOES = args.toes;
const SHOES = ['maryjane', 'loafer', 'none'], FEET = ['thin', 'thick', 'bare'], JOBS = ['walk', 'seat'].flatMap((m) => SHOES.flatMap((s) => FEET.map((f) => `${m}:${s}:${f}`)));

if (args.job === undefined) {
  const poses = TOES?.split(',') ?? ['rest'], filter = new RegExp(args.only ?? '');
  if (poses.includes('') || new Set(poses).size !== poses.length) throw Error('empty or duplicate pose');
  const todo = JOBS.filter((job) => filter.test(job)).flatMap((job) => poses.map((pose) => ({ job, pose })));
  if (!todo.length) throw Error('no jobs selected');
  async function run() {
    while (todo.length) {
      const { job, pose } = todo.shift();
      const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--root', ROOT, '--frames', String(FRAMES), '--job', job, '--toes', pose], { stdio: ['ignore', 'pipe', 'inherit'] });
      let output = ''; child.stdout.on('data', (s) => { output += s; });
      await new Promise((resolve, reject) => child.on('error', reject).on('close', (code, signal) => {
        if (code === 0) resolve(); else reject(Error(`${job} ${pose} failed: ${signal || code}`));
      }));
      const r = JSON.parse(output);
      if (r.job !== job || (r.toes ?? 'rest') !== pose || r.frames !== FRAMES) throw Error('incomplete measurement');
      console.log(output.trim());
    }
  }
  const workers = await Promise.allSettled(Array.from({ length: Math.min(16, availableParallelism(), todo.length) }, run));
  for (const r of workers) if (r.status === 'rejected') throw r.reason;
} else {
  if (!JOBS.includes(args.job)) throw Error('unknown job ' + args.job);
  const url = (p) => pathToFileURL(`${ROOT}/${p}`).href;
  globalThis.fetch = async (u) => { const b = readFileSync(`${ROOT}/public${u}`); return { json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  const { loadAssets } = await import(url('src/core/assets.js')), { Leg } = await import(url('src/foot/leg.js')), { Swing } = await import(url('src/foot/swing.js'));
  const toes = await import(url('src/foot/toes.js'));
  if (TOES != null && TOES !== 'any' && !Object.hasOwn(toes.POSES, TOES)) throw Error('unknown pose ' + TOES);
  const active = TOES && TOES !== 'rest';
  const head = await loadAssets(), [mode, shoe, foot] = args.job.split(':'), S = { fit: 'force', mu: 0.3, slip: 1, slack: 0 }, leg = new Leg(head, 1), low = 0.16;
  if (mode === 'seat') leg.anchor = { x: 0.082, z: 0 }; leg.build(foot, shoe); if (mode === 'seat') { leg.motion = new Swing(leg, { knee: 0.7, amp: 0.33, yaw: 0.12, seed: 1 }); leg.motion.settle(leg, S); }
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pose = (i) => (!active ? undefined : TOES === 'wave' ? toes.waveAt(i / 84 * toes.WAVE) : TOES === 'any' ? { toe: [0, 0, 0, 0, 0].map(() => rnd() * 2 - 1), fan: rnd() } : toes.POSES[TOES]);
  const r = { job: args.job, cross: 0, crossAt: null, frames: 0, worst: 0, through: 0, poke: 0, gap: 0, press: 0 }, layers = [['sock', leg.sock], ['skin', leg.skin]].filter(([, l]) => l);
  const outside = () => { let m = 0; const { p, used } = leg.outer; for (let k = 0; k < p.length; k += 3) { if (!used[k / 3] || p[k + 1] > low || leg.last.rim(p[k], p[k + 1], p[k + 2]) > -0.002) continue; let d = leg.last.sample(p[k], p[k + 1], p[k + 2]); for (const b of leg.lobes) d -= b.a * Math.exp(-((p[k] - b.x) ** 2 + (p[k + 1] - b.y) ** 2 + (p[k + 2] - b.z) ** 2) / b.r2); m = Math.max(m, d); } return m; };
  let cpu = 0;
  for (let i = -20; i < 84; i++) {
    if (mode === 'seat') leg.motion.update(1 / 60); const t = performance.now(); leg.update(mode === 'seat' ? 0.15 : ((i / 84) % 1 + 1) % 1, 1 / 60, { ...S, toes: pose(Math.max(0, i)), snap: !!active }); if (i >= 0) cpu += performance.now() - t; if (i < 0) continue;
    if (active) for (const t of leg.toeSkins) if (t.layer.posed) for (const v of t.at) r.moved = Math.max(r.moved || 0, Math.hypot(...[0, 1, 2].map((k) => t.pos[v * 3 + k] - t.layer.bind[v * 3 + k])));
    const over = leg.toeSkins.at(-1)?.over;
    if (active && over != null && over !== 1) r.over = Math.min(r.over ?? Infinity, over);
    r.press = Math.max(r.press, leg.outer.maxPen); if (leg.last) { r.gap = Math.max(r.gap, leg.heelGap()); r.through = Math.max(r.through, outside()); } if (i !== Math.floor(r.frames * 84 / FRAMES)) continue; r.frames++; let here = 0;
    for (const [name, l] of layers) { if (!l.p.every(Number.isFinite)) throw Error('non-finite vertex');
      const P = bend(l.p, l.s, leg.beta, leg.U.uHinge.value.x, leg.U.uHinge.value.y), x = selfIntersections(P, l.idx, (v) => l.bind[v * 3 + 1] < low); here += x.count; if (x.count && x.count > r.worst) r.crossAt = [name, i, ...x.at.slice(0, 3)]; }
    r.cross += here; r.worst = Math.max(r.worst, here);
  }
  if (r.frames !== FRAMES || !Object.values(r).every((v) => typeof v !== 'number' || Number.isFinite(v))) throw Error('invalid measurement');
  console.log(JSON.stringify({ ...r, through: mm(r.through), gap: mm(r.gap), press: mm(r.press), poke: undefined, left: mm(leg.skin?.left ?? 0), ...(active && { toes: TOES, movedMM: mm(r.moved ?? 0), moved: undefined, over: r.over == null ? null : mm(r.over) }), cpuMs: +(cpu / 84).toFixed(2) }));
}
