import { Float32BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three';
import { makeFloor } from '../env/floor.js';
import { Leg } from '../foot/leg.js';
import { heatLook } from '../materials/index.js';
import walk from '../scenes/walk.js';
import wet from '../scenes/wet.js';
import tile from '../scenes/tile.js';
import seat from '../scenes/seat.js';
import mirror from '../scenes/mirror.js';
import { seedNoise } from './camera.js';

// What a shot is filmed in. Each world is {legs, near, S, go(dphase, dt), layers?, dispose()}; the walking ones are the page's own scenes.
const state = (o) => ({ foot: 'thin', shoe: 'maryjane', pair: 'both', cam: 'hero', phase: 0, speed: 1, fit: 'force', mu: 0.3, slip: 1, slack: 0, open: false, tick: 1 / 120, ...o }), wrap = (p) => ((p % 1) + 1) % 1;

const scene = (def) => (ctx, o) => {
  const S = state(o), act = def.create({ ...ctx, S, set() {}, step: 1 / 960 }); act.build(); ctx.stage.wall.visible = o.wall !== false; ctx.stage.props.group.visible = !!o.props; if (act.splash) act.splash.mesh.material.depthWrite = true;      // so that the lens knows how far away a drop is
  return { act, S, legs: act.legs, near: act.legs[0], go(dp, dt) { S.phase += dp; act.update(dt); }, dispose: () => act.dispose() };
};
/** one empty shoe standing on the floor. spread(t) in 0..1 per part lifts it out of the shoe */
const PARTS = { heel: [0, -0.066, -0.010], sole: [0, -0.036, 0], lining: [0, 0.002, 0], upper: [0, 0.056, 0], saddle: [0, 0.096, 0.012], trim: [0, 0.088, 0], strap: [0, 0.104, 0], buckle: [0.040, 0.112, 0] };
/** the baked sole and heel are open where the upper sits on them; close the rim with a board so they can be shown on their own */
function board(q, dy) {
  const P = q.pos, id = new Map(), key = (i) => [0, 1, 2].map((k) => Math.round(P[i * 3 + k] * 1e5)).join(), at = [...Array(P.length / 3).keys()].map((i) => { const k = key(i); if (!id.has(k)) id.set(k, i); return id.get(k); }), edges = new Map();
  for (let t = 0; t < q.idx.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const i = at[q.idx[t + a]], j = at[q.idx[t + b]], k = i < j ? i + '_' + j : j + '_' + i; edges.set(k, (edges.get(k) || 0) + 1); }
  const rim = [...new Set([...edges].filter(([, n]) => n === 1).flatMap(([k]) => k.split('_').map(Number)))].map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), z0 = Math.min(...rim.map((p) => p[2])), z1 = Math.max(...rim.map((p) => p[2])), mid = rim.reduce((s, p) => s + p[0], 0) / rim.length, N = 64, pos = [], idx = [];
  for (let i = 0; i <= N; i++) { const z = z0 + (z1 - z0) * (0.5 - 0.5 * Math.cos(Math.PI * i / N)); for (const s of [-1, 1]) { let w = 0, x = 0, y = 0; for (const p of rim) if (Math.sign(p[0] - mid) === s || i === 0 || i === N) { const k = Math.exp(-(((p[2] - z) / 0.0016) ** 2)) + 1e-9; w += k; x += p[0] * k; y += p[1] * k; } pos.push(x / w, y / w - dy, z); } if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('aS', new Float32BufferAttribute(new Float32Array(pos.length / 3), 1)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function still({ stage, head }, o) {
  const S = state(o), floor = makeFloor(), leg = new Leg(head, 1); leg.anchor = { x: 0, z: -0.11 }; leg.build('thin', S.shoe); stage.scene.add(leg.group); stage.dress({ floor, wall: o.wall !== false });
  for (let i = 0; i < 40; i++) leg.update(0.17, 1 / 60, S); for (const k of ['skin', 'sock']) for (const m of leg.root.children) if (leg[k] && m.geometry === leg[k].geometry) m.visible = false; leg.capPivot.visible = false;
  for (const k of ['sole', 'heel']) { const b = new Mesh(board(head.meshes[`${S.shoe}.${k}`], k === 'sole' ? 0.0015 : 0.0005), leg.parts[k].material.clone()); b.material.onBeforeCompile = leg.parts[k].material.onBeforeCompile; b.material.customProgramCacheKey = leg.parts[k].material.customProgramCacheKey; b.material.side = 2; b.receiveShadow = true; b.frustumCulled = false; leg.parts[k].add(b); }
  const straps = leg.strap ? leg.root.children.filter((m) => leg.strap.meshes.some((q) => q.geometry === m.geometry)) : [], pivot = leg.bucklePivot?.matrix.clone();
  const set = (m, k, u, lift) => m.position.set(...PARTS[k].map((v, i) => v * u + (i === 1 ? lift : 0)));
  return { S, legs: [leg], near: leg, go() {}, open(spread, lift = 0, turn = 0) {
    for (const k in leg.parts) set(leg.parts[k], k, spread(k), lift); for (const m of straps) set(m, 'strap', spread('strap'), lift);
    if (pivot && leg.strap) { const q = PARTS.buckle, u = spread('buckle'); leg.bucklePivot.matrix.copy(pivot); leg.bucklePivot.matrix.elements[12] += q[0] * u; leg.bucklePivot.matrix.elements[13] += q[1] * u + lift; leg.bucklePivot.matrix.elements[14] += q[2] * u; leg.bucklePivot.matrixWorldNeedsUpdate = true; }
    leg.group.rotation.y = turn; leg.group.updateMatrixWorld(true);
  }, dispose() { leg.dispose(); leg.group.removeFromParent(); floor.dispose(); } };
}
/** the walk, and the same walk behind the scan plane: layer 0 as worn, layer 1 the clearance under the leather, or the same foot wearing `over` */
function scan(ctx, o) {
  const w = scene(walk)(ctx, o), { S } = w, { look, show } = heatLook(0.30); show(o.heat || 'gap');
  const ghosts = [1, -1].map((side) => { const l = new Leg(ctx.head, side); l.build(o.over || S.foot, S.shoe, o.over ? {} : look); ctx.stage.scene.add(l.group); return l; });
  const see = (real) => { w.legs.forEach((l) => { l.group.visible = real; }); ghosts.forEach((l) => { l.group.visible = !real; }); };
  return { ...w, layers: [() => see(true), () => see(false)], go(dp, dt) { w.go(dp, dt); ghosts.forEach((l, i) => l.update(wrap(S.phase + i * 0.5), dt, S)); }, dispose() { w.dispose(); for (const l of ghosts) { l.dispose(); l.group.removeFromParent(); } } };
}
/** everyone in step: four pairs, repeated by sharing geometry and materials, seen from the ceiling */
function march({ stage, head }, o) {
  const S = state(o), { look, show } = heatLook(), floor = makeFloor(), legs = [], copies = []; show('gap'); stage.dress({ floor, wall: false }); const DX = 0.30, DZ = 0.40, NX = [-2, -1, 0, 1, 2], NZ = [-3, -2, -1, 0, 1, 2, 3];
  ['maryjane', 'loafer'].forEach((shoe, a) => ['thin', 'thick'].forEach((foot, b) => { for (const side of [1, -1]) { const l = new Leg(head, side); l.build(foot, shoe, look); l.anchor = { x: a * DX + side * 0.062, z: b * DZ - 0.11 }; l.lead = side > 0 ? 0 : 0.5; stage.scene.add(l.group); legs.push(l); } }));
  for (const l of legs) for (const i of NX) for (const j of NZ) if (i || j) { const c = l.group.clone(), from = [], to = []; l.group.traverse((q) => from.push(q)); c.traverse((q) => to.push(q)); from.forEach((q, k) => { to[k].customDepthMaterial = q.customDepthMaterial; }); stage.scene.add(c); copies.push({ c, from, to, l, x: i * 2 * DX, z: j * 2 * DZ }); }
  const sync = () => { for (const { c, from, to, x, z } of copies) { for (let k = 1; k < from.length; k++) { const q = from[k], r = to[k]; r.visible = q.visible; if (q.matrixAutoUpdate) { r.position.copy(q.position); r.quaternion.copy(q.quaternion); } else { r.matrix.copy(q.matrix); r.matrixWorldNeedsUpdate = true; } } c.position.copy(from[0].position); c.position.x += x; c.position.z += z; c.updateMatrixWorld(true); } };
  return { S, legs, near: legs[0], go(dp, dt) { S.phase += dp; for (const l of legs) l.update(wrap(S.phase + l.lead), dt, S); sync(); }, dispose() { for (const { c } of copies) c.removeFromParent(); for (const l of legs) { l.dispose(); l.group.removeFromParent(); } floor.dispose(); } };
}
export const WORLDS = { walk: scene(walk), wet: scene(wet), tile: scene(tile), seat: scene(seat), mirror: scene(mirror), still, scan, march };

/** film quality mirror and noise for whatever floor the world brought */
export function polish(floor, w, h) { const m = floor.mesh.material, base = m.onBeforeCompile; floor.mesh.getRenderTarget().setSize(w, h); m.onBeforeCompile = (s, r) => { base(s, r); s.fragmentShader = seedNoise(s.fragmentShader); }; }
/** world position of the buckle */
export const buckleAt = (leg, out = new Vector3()) => { leg.group.updateWorldMatrix(true, true); return leg.buckle ? out.setFromMatrixPosition(leg.buckle.matrixWorld) : out.set(0, 0, 0); };
/** world position of the middle of the toes */
export const toesAt = (leg, out = new Vector3()) => { leg.group.updateWorldMatrix(true, true); return leg.root.localToWorld(out.set(0, 0.014, 0.186)); };
