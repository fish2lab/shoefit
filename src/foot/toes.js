import { ss } from './layer.js';
/**
 * Ten toes that move one by one. The big toe has two hinges (ball, middle), the others three.
 *
 * A pose is applied to the bind shape before the four big bones, by turning each vertex about the hinges in front of it, from the tip back.
 * The angle, not the position, is blended across a hinge, so a bent toe keeps its girth where linear skinning would pinch it. At rest nothing
 * runs and the bind arrays are used as they are: an idle foot keeps its fitted pad contours.
 *   flex    [toe][ball, middle, distal] rad, + = curl
 *   fan     [toe] rad about the vertical at the ball, + = toward the little toe
 * Which toe a vertex follows is baked (tools/toes.py). Hinge positions are proportions, not measurements.
 */
const BAND = [[0.0100, 0.0070], [0.0095, 0.0050, 0.0036], [0.0090, 0.0050, 0.0036], [0.0085, 0.0047, 0.0034], [0.0080, 0.0042, 0.0032]];      // half width of the bending zone at each hinge, m
/** how far each hinge goes at full curl, at full lift (rad), and how far each toe goes sideways when they spread */
const CURL = [[0.16, 0.80], [0.14, 0.76, 0.52], [0.15, 0.78, 0.54], [0.15, 0.76, 0.52], [0.13, 0.66, 0.44]], LIFT = [[-0.52, -0.05], [-0.46, 0.10, 0.02], [-0.43, 0.12, 0.02], [-0.40, 0.12, 0.02], [-0.36, 0.12, 0.02]], FAN = [-0.16, -0.045, 0.035, 0.10, 0.19];
const SPRING = 21, SLOW = [0.84, 0.95, 1, 0.96, 0.90, 1];      // rad/s of the critically damped drive; the big and little toe follow a little later
const BARE = { room: 1, tie: 0, t: 0 };
const APART = [1.9, 0.75, 0.75, 0.75];      // how far two neighbours can part, in units of the pose: toes 2-5 share one flexor and one extensor muscle, the big toe has its own
const bell = (x) => Math.exp(-x * x), TOES = 5;

/** pose names the panel and the film use: per toe -1 (lifted) .. 1 (curled), and the spread */
export const POSES = {
  rest: { name: '放松', toe: [0, 0, 0, 0, 0], fan: 0 }, curl: { name: '卷曲', toe: [1, 1, 1, 1, 1], fan: 0 }, lift: { name: '抬起', toe: [-1, -1, -1, -1, -1], fan: 0.35 }, open: { name: '张开', toe: [-0.25, -0.15, -0.12, -0.15, -0.25], fan: 1 },
  split: { name: '拇趾独抬', toe: [-1, 0.75, 0.75, 0.7, 0.6], fan: 0 }, wave: { name: '依次', toe: null, fan: 0 },
};
/** a slow run through the poses, then a ripple from the little toe to the big one. t in seconds, repeats after WAVE */
export const WAVE = 12;
export function waveAt(t) {
  const u = ((t % WAVE) + WAVE) % WAVE, on = (a, b, c, d) => ss(a, b, u) * (1 - ss(c, d, u)), toe = [];
  for (let d = 0; d < TOES; d++) toe.push(1.0 * on(0.6, 1.9, 2.9, 3.9) - 1.0 * on(4.2, 5.3, 6.1, 7.0) + 0.9 * on(7.6 + 0.24 * (4 - d), 8.3 + 0.24 * (4 - d), 8.6 + 0.24 * (4 - d), 9.5 + 0.24 * (4 - d)));
  return { toe, fan: 0.9 * on(4.4, 5.4, 6.2, 7.2) };
}

/** what the state asks for: a pose by name, `wave` at time t, or `hand`: the sliders' own values */
export const poseOf = ({ toes = 'rest', toe = [0, 0, 0, 0, 0], fan = 0 }, t) => (typeof toes === 'object' ? toes : toes === 'wave' ? waveAt(t) : toes === 'hand' ? { toe, fan } : POSES[toes]);

export class Toes {
  constructor(head) {
    this.rays = head.toes.map((r, d) => ({ dx: r.dir[0], dz: r.dir[2], at: r.joints.map(([x, y, z]) => [x / 1000, y / 1000, z / 1000]), band: BAND[d], pulp: [], tip: r.tip.map((v) => v / 1000) }));
    for (const r of this.rays) { r.s = r.at.map(([x, , z]) => (x - r.at[0][0]) * r.dx + (z - r.at[0][2]) * r.dz); r.len = (r.tip[0] - r.at[0][0]) * r.dx + (r.tip[2] - r.at[0][2]) * r.dz; r.web = r.s[1] - (r.band.length > 2 ? 0.006 : 0.004); }
    this.flex = this.rays.map((r) => r.at.map(() => 0)); this.fan = new Float32Array(TOES); this.shift = new Float32Array(TOES);
    this.x = new Float32Array(TOES + 1); this.v = new Float32Array(TOES + 1); this.want = new Float32Array(TOES + 1); this.version = 0; this.rest = true; this.bend = BAND.map((b) => b.slice());
  }
  /**
   * pose: {toe: [5] in -1..1, fan}. snap: be there at once. room: share of the travel a toe box leaves, [curling, lifting]. ground 0..1: standing on them
   * knit: {room, tie, t}: a sock of thickness t lets toes move less and pulls them along with each other (tie 0..1)
   */
  drive(pose, dt, { room = [1, 1], ground = 0, snap = false, knit = BARE, floor = null } = {}) {
    const { x, v, want } = this, mean = pose.toe.reduce((a, b) => a + b) / TOES; for (let d = 0; d < TOES; d++) want[d] = pose.toe[d] + (mean - pose.toe[d]) * knit.tie; want[TOES] = pose.fan || 0; for (let k = 0; k < 6; k++) for (let d = 0; d < 4; d++) { const g = want[d] - want[d + 1], m = APART[d] * (1 - knit.tie), o = Math.abs(g) - m; if (o > 0) { want[d] -= Math.sign(g) * o / 2; want[d + 1] += Math.sign(g) * o / 2; } } let still = true;
    for (let d = 0; d <= TOES; d++) {
      if (snap) { x[d] = want[d]; v[d] = 0; } else if (dt > 0) { const w = SPRING * SLOW[d], e = x[d] - want[d], q = (v[d] + w * e) * dt, k = Math.exp(-w * dt); x[d] = want[d] + (e + q) * k; v[d] = (v[d] - w * q) * k; }
      if (Math.abs(x[d] - want[d]) + Math.abs(v[d]) * 0.05 < 2e-4) { x[d] = want[d]; v[d] = 0; } if (x[d]) still = false;
    }
    ground = Math.round(ground * 16) / 16; const give = room.map((r) => r * knit.room), key = [...x, ...give, still ? 0 : ground, still || !floor ? 0 : floor.map((v) => v.toFixed(4))].join(); if (key === this.key) return; this.key = key; this.version++; this.rest = still; this.shift.fill(0);
    for (let d = 0; d < TOES; d++) { const a = x[d], T = a > 0 ? CURL[d] : LIFT[d], hold = a > 0 ? 1 - 0.5 * ground : 1; for (let j = 0; j < T.length; j++) this.flex[d][j] = T[j] * Math.abs(a) * give[a > 0 ? 0 : 1] * hold; this.fan[d] = FAN[d] * x[TOES] * give[0]; }
    if (!still && floor) this.stand(floor, this.sheath ?? knit.t);
    // the inside of a bend of angle a, h from its axis, shortens by a h: spread over less than this it would fold through itself
    this.rays.forEach((r, d) => r.at.forEach(([, y], j) => { this.bend[d][j] = Math.max(r.band[j], (knit.t ? 1.6 : 0.98) * Math.abs(this.flex[d][j]) * (y + knit.t)); }));
  }
  /** a toe cannot go through the floor: it opens a little and the ball hinge gives until the pulp rests on it no deeper than it does flat. floor: [a, b, c], height = a + b y + c z */
  stand([h0, hy, hz], t) {
    const H = (q) => h0 + hy * q[1] + hz * q[2];
    for (let d = 0; d < TOES; d++) { const { pulp } = this.rays[d], f = this.flex[d]; if (!pulp.length) continue; const flat = Math.min(t, ...pulp.map(H)) - 0.0003, low = (a) => { const was = f[0]; f[0] = a; let m = 1; for (const q of pulp) { this.turn(d, q, O); m = Math.min(m, H(O)); } f[0] = was; return m - flat; };
      const deep = -low(f[0]); if (deep <= 0) continue; for (let j = 1; j < f.length; j++) f[j] *= 1 - 0.35 * ss(0, 0.006, deep); if (low(f[0]) >= 0) continue; let a = f[0] - 0.9, b = f[0]; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (low(m) < 0) b = m; else a = m; } f[0] = a; }
  }
  /** point q of toe d (metres, bind) turned about its hinges -> out */
  turn(d, q, out) {
    const r = this.rays[d], f = this.flex[d], [x0, , z0] = r.at[0], X = q[0] - x0, Z = q[2] - z0, s0 = X * r.dx + Z * r.dz, l = X * r.dz - Z * r.dx; let s = s0, y = q[1];
    for (let j = f.length - 1; j >= 0; j--) { const b = this.bend[d][j], k = ss(r.s[j] - b, r.s[j] + b, s0); if (!k || !f[j]) continue; const a = f[j] * k, c = Math.cos(a), n = Math.sin(a), u = s - r.s[j], h = y - r.at[j][1]; s = r.s[j] + u * c + h * n; y = r.at[j][1] - u * n + h * c; }
    const k = ss(-r.band[0], r.band[0], s0), a = this.fan[d] * k, c = Math.cos(a), n = Math.sin(a), S = s * c - l * n, L = s * n + l * c + this.shift[d] * ss(r.web - 0.012, r.web + 0.004, s0);
    out[0] = x0 + S * r.dx + L * r.dz; out[1] = y; out[2] = z0 + S * r.dz - L * r.dx; return out;
  }
  /** curl of each toe tip against the foot, degrees, and the deepest fold under a toe, mm */
  read() { return { toe: this.flex.map((f) => Math.round(f.reduce((a, b) => a + b) * 57.3)), fold: +(1000 * (this.depth || 0)).toFixed(2) }; }
  /** for the skin shader (materials/skin.js): per toe, bend at the middle and end hinge, lift at the ball, all rad */
  uniforms(U) { this.rays.forEach((r, d) => { const f = this.flex[d]; U.uToe.value[d].set(f[1], f[2] || 0, Math.max(0, -f[0]), this.pull(d)); }); }
  /** tension of the long extensor of each toe, 0..1: it stands out when the toe lifts and, less, when it curls hard */
  pull(d) { const x = this.x[d]; return Math.min(1, x < 0 ? -x : 0.25 * x); }
}
const O = [0, 0, 0], Q = [0, 0, 0];

/** The part of one skin or sock surface that follows the toes. */
export class ToeSkin {
  /** under: the ToeSkin of the skin this knit covers. wall: the knit is thick enough to bridge a crease */
  constructor(toes, layer, mesh, { skin = false, under = null, wall = false } = {}) {
    this.toes = toes; this.layer = layer; this.skin = skin; this.under = under; this.version = -1; const { base: { pos: B, nrm: N }, idx, used } = layer, n = B.length / 3, W = new Float32Array(n * TOES);
    for (let k = 0; k < mesh.toeAt.length; k++) for (let d = 0; d < TOES; d++) W[mesh.toeAt[k] * TOES + d] = mesh.toeW[k * TOES + d];
    // tendons fan out over the dorsum: distance from the line between the ankle retinaculum and each head
    this.cord = []; const active = new Uint8Array(n), from = [-15, -8, -3, 3, 9]; const to = toes.rays.map((r) => r.at[0]);
    for (let i = 0; i < n; i++) {
      if (!used[i]) continue; const x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2]; let front = false; for (let d = 0; d < TOES; d++) if (W[i * TOES + d] > 1e-4) { const r = toes.rays[d]; if ((x - r.at[0][0]) * r.dx + (z - r.at[0][2]) * r.dz > -r.band[0] && y < 0.05) front = true; else W[i * TOES + d] = 0; } if (front) active[i] = 1;
      if (N[i * 3 + 1] < 0.25 || y < 0.018 || z < 0.078 || z > 0.178) continue;
      for (let d = 0; d < TOES; d++) { const u = (z - 0.082) / (to[d][2] - 0.082); if (u < -0.05 || u > 1.25) continue; const line = from[d] / 1000 + (to[d][0] - from[d] / 1000) * u, k = bell((x - line) / 0.0036) * ss(-0.05, 0.35, u) * (1 - ss(0.95, 1.25, u)) * ss(0.25, 0.6, N[i * 3 + 1]); if (k > 0.03) { this.cord.push([i, d, k]); active[i] = 1; } }
    }
    this.W = W; this.at = Uint32Array.from([...active.keys()].filter((i) => active[i])); this.pos = B.slice(); this.nrm = N.slice(); const t = []; for (let k = 0; k < idx.length; k += 3) if (active[idx[k]] || active[idx[k + 1]] || active[idx[k + 2]]) t.push(idx[k], idx[k + 1], idx[k + 2]); this.tri = Uint32Array.from(t);
    if (skin) { this.links(); this.share(10, this.web); this.walls(); } else if (under) { this.links(); this.cover(); } else this.soles();
    if (wall) { const e = []; for (let k = 0; k < this.tri.length; k += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) e.push(this.tri[k + a] * 3, this.tri[k + b] * 3); this.edges = Uint32Array.from(e); this.turned = new Float32Array(n * 3); this.sum = new Float32Array(n * 3); this.count = new Float32Array(n); }
  }
  /** facing flanks of neighbouring toes and the pulp of each, thinned out: enough to keep them apart and off the floor */
  walls() {
    const { toes, W, at, layer: { base: { pos: B, nrm: N } } } = this; this.flanks = [0, 1, 2, 3].map(() => [[], []]); this.pairs = [0, 1, 2, 3].map(() => [[], []]); 
    for (const i of at) for (let d = 0; d < TOES; d++) {
      if (W[i * TOES + d] < 0.45) continue; const r = toes.rays[d], q = [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]], s = (q[0] - r.at[0][0]) * r.dx + (q[2] - r.at[0][2]) * r.dz; if (s < r.web - 0.006) continue; const side = N[i * 3] * r.dz - N[i * 3 + 2] * r.dx;
      if (W[i * TOES + d] > 0.85 || (W[i * TOES + d] > 0.5 && Math.abs(side) > 0.7)) { if (side > 0.1 && d < 4) this.flanks[d][0].push(i, side); if (side < -0.1 && d > 0) this.flanks[d - 1][1].push(i, -side); }
      if (W[i * TOES + d] < 0.85) continue; if (N[i * 3 + 1] < -0.5 && s > r.len - 0.016 && i % 3 === 0) r.pulp.push(q); if (Math.abs(side) > 0.45 && i % 2 === 0) { if (side > 0 && d < 4) this.pairs[d][0].push(q); if (side < 0 && d > 0) this.pairs[d - 1][1].push(q); }
    }
    toes.pairs = this.pairs; toes.clear = this.pairs.map((_, d) => gap(this.pairs[d], (_, q) => q, d));      // how close they are at rest: never ask for more
  }
  /** no skin drawn under this knit: it stands on its own underside */
  soles() { const { toes, W, at, layer: { base: { pos: B, nrm: N } } } = this; for (const i of at) for (let d = 0; d < TOES; d++) { const r = toes.rays[d], q = [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]]; if (W[i * TOES + d] > 0.6 && N[i * 3 + 1] < -0.3 && (q[0] - r.at[0][0]) * r.dx + (q[2] - r.at[0][2]) * r.dz > r.len - 0.016) r.pulp.push(q); } toes.sheath = 0; }
  /** neighbours of each moving vertex (slots into `at`; a vertex with a neighbour outside is left out, it is where the still foot begins) */
  links() {
    const { at, tri, layer: { n } } = this, slot = new Int32Array(n).fill(-1), sets = [...at].map(() => new Set()), edge = new Uint8Array(at.length); at.forEach((i, m) => { slot[i] = m; });
    for (let t = 0; t < tri.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = slot[tri[t + a]], q = slot[tri[t + b]]; if (p < 0) edge[q] = 1; else if (q < 0) edge[p] = 1; else { sets[p].add(q); sets[q].add(p); } }
    this.first = new Uint32Array(at.length + 1); const list = []; sets.forEach((s, m) => { if (!edge[m]) list.push(...s); this.first[m + 1] = list.length; }); this.link = Uint32Array.from(list);
    // the web between two toes: skin that belongs to both, and the feet of the walls that rise from it
    this.web = new Float32Array(at.length); at.forEach((i, m) => { let top = 0, sum = 0; for (let d = 0; d < TOES; d++) { const w = this.W[i * TOES + d]; top = Math.max(top, w); sum += w; } if (sum > 0.5) this.web[m] = 1 - ss(0.9, 1, top / sum); }); for (let p = 0; p < 5; p++) { const w = this.web.slice(); for (let m = 0; m < at.length; m++) for (let k = this.first[m]; k < this.first[m + 1]; k++) w[m] = Math.max(w[m], this.web[this.link[k]] - 0.08); this.web = w; }
  }
  /** average the toe weights over neighbours, by mask: a web is carried by both toes. Done to the weights and not to the moved points,
   *  because averaging points on either side of a turned toe flattens it. (A knit's weights are smooth in space already, see tools/toes.py.) */
  share(passes, mask) {
    const { at, first, link, W } = this, n = at.length; let D = new Float32Array(n * TOES), E = D.slice(); at.forEach((i, m) => { for (let d = 0; d < TOES; d++) D[m * TOES + d] = W[i * TOES + d]; });
    for (let p = 0; p < passes; p++) { for (let m = 0; m < n; m++) { const c = first[m + 1] - first[m], w = c ? 0.7 * mask[m] : 0; for (let d = 0; d < TOES; d++) { let x = 0; if (w) for (let k = first[m]; k < first[m + 1]; k++) x += D[link[k] * TOES + d]; E[m * TOES + d] = D[m * TOES + d] * (1 - w) + (w ? x * w / c : 0); } } [D, E] = [E, D]; }
    at.forEach((i, m) => { for (let d = 0; d < TOES; d++) W[i * TOES + d] = D[m * TOES + d]; });
  }
  /** nearest skin points under each knit vertex, and how far above them it lies at rest */
  cover() {
    const { at, layer: { base: { pos: B } } } = this, { pos: P, nrm: M } = this.under.layer.base, cell = 0.004, grid = new Map(), key = (x, y, z) => Math.floor(x / cell + 500) * 1e6 + Math.floor(y / cell + 500) * 1e3 + Math.floor(z / cell + 500); this.near = new Int32Array(at.length * 6).fill(-1); this.free = new Float32Array(at.length);
    for (const i of this.under.at) { const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); grid.has(k) ? grid.get(k).push(i) : grid.set(k, [i]); }
    at.forEach((i, m) => { const c = [], x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2]; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let e = -1; e < 2; e++) for (const j of grid.get(key(x + a * cell, y + b * cell, z + e * cell)) || []) c.push([(P[j * 3] - x) ** 2 + (P[j * 3 + 1] - y) ** 2 + (P[j * 3 + 2] - z) ** 2, j]); c.sort((p, q) => p[0] - q[0]); c.slice(0, 6).forEach(([, j], k) => { this.near[m * 6 + k] = j; }); this.free[m] = this.height(m, B, P, M); });
  }
  height(m, S, P, N) { const i = this.at[m] * 3; let h = 1; for (let k = 0; k < 6; k++) { const j = this.near[m * 6 + k] * 3; if (j < 0) break; const dx = S[i] - P[j], dy = S[i + 1] - P[j + 1], dz = S[i + 2] - P[j + 2]; h = Math.min(h, dx * N[j] + dy * N[j + 1] + dz * N[j + 2]); } return h; }

  /** bring this surface up to date with the pose; true if it moved */
  update() {
    const { toes, layer, at, W, pos: P, nrm: M, tri } = this; if (this.version === toes.version) return false; this.version = toes.version; if (toes.rest) { layer.posed = null; toes.depth = 0; return true; }
    const { pos: B, nrm: N } = layer.base; if (this.skin) this.part();
    for (const i of at) {
      const a = i * 3; Q[0] = B[a]; Q[1] = B[a + 1]; Q[2] = B[a + 2]; let x = 0, y = 0, z = 0; for (let d = 0; d < TOES; d++) { const w = W[i * TOES + d]; if (w < 1e-4) continue; toes.turn(d, Q, O); x += w * (O[0] - Q[0]); y += w * (O[1] - Q[1]); z += w * (O[2] - Q[2]); }
      P[a] = B[a] + x; P[a + 1] = B[a + 1] + y; P[a + 2] = B[a + 2] + z;
    }
    if (this.skin) { this.squash(); this.crease(); } for (const [i, d, k] of this.cord) { const h = 0.0017 * k * toes.pull(d) * (this.skin ? 1 : 0.8), a = i * 3; P[a] += N[a] * h; P[a + 1] += N[a + 1] * h; P[a + 2] += N[a + 2] * h; }
    if (this.under) this.clear();
    for (const i of at) M[i * 3] = M[i * 3 + 1] = M[i * 3 + 2] = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const k of [a, b, c]) { M[k] += x; M[k + 1] += y; M[k + 2] += z; }
    }
    for (const i of at) { const a = i * 3, l = 1 / (Math.hypot(M[a], M[a + 1], M[a + 2]) || 1); M[a] *= l; M[a + 1] *= l; M[a + 2] *= l; }
    if (this.edges) this.bridge();
    layer.posed = this; return true;
  }
  /** The wall is laid out along these directions. Where two toes bend unequally the hollow between them is tighter than the wall is thick, and
   *  plain normals meet inside it. Turn each direction with the cloth around it. Only the turn is averaged, so a foot leaving rest does not jump. */
  bridge() {
    const { at, nrm: M, edges, turned: D, sum: S, count: c, layer: { base: { nrm: N } } } = this; for (const i of at) for (let a = i * 3; a < i * 3 + 3; a++) D[a] = M[a] - N[a];
    for (let p = 0; p < 2; p++) {
      for (const i of at) { c[i] = 1; S[i * 3] = D[i * 3]; S[i * 3 + 1] = D[i * 3 + 1]; S[i * 3 + 2] = D[i * 3 + 2]; }
      for (let k = 0; k < edges.length; k += 2) { const a = edges[k], b = edges[k + 1]; S[a] += D[b]; S[a + 1] += D[b + 1]; S[a + 2] += D[b + 2]; c[a / 3]++; }
      for (const i of at) for (let a = i * 3; a < i * 3 + 3; a++) D[a] = S[a] / c[i];
    }
    for (const i of at) { const a = i * 3, x = N[a] + D[a], y = N[a + 1] + D[a + 1], z = N[a + 2] + D[a + 2], l = 1 / (Math.hypot(x, y, z) || 1); M[a] = x * l; M[a + 1] = y * l; M[a + 2] = z * l; }
  }
  /** keep neighbours from passing through each other: push a pair apart by what their flanks overlap, along the row (after the chain projection in humanoit foot-rig.js) */
  part() {
    const { toes } = this, { shift, clear, pairs } = toes; shift.fill(0); const need = pairs.map((p, d) => Math.min(clear[d], 0) - 0.001 - gap(p, (e, q) => toes.turn(e, q, [0, 0, 0]), d));
    for (let pass = 0; pass < 12; pass++) for (let j = 0; j < 4; j++) { const d = pass & 1 ? 3 - j : j, o = need[d] + shift[d] - shift[d + 1]; if (o > 0) { const k = d === 0 ? 0.3 : 0.5; shift[d] -= o * k; shift[d + 1] += o * (1 - k); } }
  }
  /** neighbours still in each other's way by up to a millimetre flatten against each other: both flanks give half of the overlap */
  squash() {
    const { pos: P, flanks } = this, H = 48, L = 84, cell = 0.001, y0 = -0.012, z0 = 0.150, R = this.R ||= new Float32Array(H * L), Q = this.Q ||= new Float32Array(H * L), T = this.T ||= new Float32Array(H * L), at = (i) => { const u = ((P[i * 3 + 1] - y0) / cell) | 0, v = ((P[i * 3 + 2] - z0) / cell) | 0; return u > 0 && v > 0 && u < H - 1 && v < L - 1 ? u * L + v : -1; }; this.pressed = 0;
    for (const [a, b] of flanks) {
      R.fill(-1); Q.fill(1); let any = false; for (let k = 0; k < a.length; k += 2) { const c = at(a[k]), x = P[a[k] * 3]; if (c >= 0) for (const e of [0, 1, -1, L, -L]) if (R[c + e] < x) R[c + e] = x; } for (let k = 0; k < b.length; k += 2) { const c = at(b[k]), x = P[b[k] * 3]; if (c >= 0) for (const e of [0, 1, -1, L, -L]) if (Q[c + e] > x) Q[c + e] = x; }
      for (let c = 0; c < R.length; c++) { const o = R[c] > -1 && Q[c] < 1 ? R[c] - Q[c] + 0.0009 : 0; T[c] = o > 0 ? Math.min(o, 0.004) : 0; if (o > 0) any = true; this.pressed = Math.max(this.pressed, T[c]); } if (!any) continue;
      for (const [list, s] of [[a, -0.5], [b, 0.5]]) for (let k = 0; k < list.length; k += 2) { const c = at(list[k]); if (c < 0) continue; let m = T[c]; for (const e of [1, -1, L, -L]) m = Math.max(m, T[c + e]); P[list[k] * 3] += s * m * ss(0.1, 0.4, list[k + 1]); }
    }
  }
  /** where the sole of a bent toe is squeezed, the skin folds in at the hinge and wells up on both sides */
  crease() {
    const { toes, at, W, pos: P, layer: { base: { pos: B, nrm: N } } } = this; toes.depth = 0;
    for (const i of at) for (let d = 0; d < TOES; d++) {
      const w = W[i * TOES + d]; if (w < 0.5) continue; const a = i * 3, r = toes.rays[d], s = (B[a] - r.at[0][0]) * r.dx + (B[a + 2] - r.at[0][2]) * r.dz; let h = 0;
      for (let j = 1; j < r.at.length; j++) { const f = toes.flex[d][j]; if (f <= 0.05) continue; const u = (s - r.s[j]) * 1000, under = ss(0.0015, -0.0025, B[a + 1] - r.at[j][1]) * ss(0.1, -0.35, N[a + 1]); h += f * under * (0.62 * bell((u - 3) / 1.9) + 0.62 * bell((u + 3) / 1.9) - 1.15 * bell(u / 1.25)); }
      if (h) { h *= 0.001 * w; P[a] += N[a] * h; P[a + 1] += N[a + 1] * h; P[a + 2] += N[a + 2] * h; toes.depth = Math.max(toes.depth, -h); }
    }
  }
  /** the knit stays outside the skin where that is drawn: pushed out as a sheet, never point by point */
  clear() {
    const { at, pos: P, under, free, near, first, link } = this, { pos: S, nrm: M } = under, n = at.length; let D = this.D ||= new Float32Array(n * 3), E = this.E ||= new Float32Array(n * 3);
    for (let round = 0; round < 4; round++) {
      let any = false; this.over = 1; for (let m = 0; m < n; m++) { const h = this.height(m, P, S, M), o = Math.min(free[m], 0.0001) - h, j = near[m * 6] * 3, a = m * 3; this.over = Math.min(this.over, j < 0 ? 1 : h - Math.min(0, free[m])); if (o <= 0 || o > 0.004 || j < 0) { D[a] = D[a + 1] = D[a + 2] = 0; continue; } any = true; for (let k = 0; k < 3; k++) D[a + k] = M[j + k] * o * 1.2; }
      if (!any || round === 3) break;
      for (let p = 0; p < 4; p++) { for (let m = 0; m < n; m++) { const a = m * 3, c = first[m + 1] - first[m]; let x = D[a], y = D[a + 1], z = D[a + 2]; for (let k = first[m]; k < first[m + 1]; k++) { const j = link[k] * 3; x += D[j]; y += D[j + 1]; z += D[j + 2]; } const q = 1 / (c + 1); E[a] = x * q; E[a + 1] = y * q; E[a + 2] = z * q; } [D, E] = [E, D]; }
      for (let m = 0; m < n; m++) for (let k = 0; k < 3; k++) P[at[m] * 3 + k] += D[m * 3 + k];
    }
  }
}
/** smallest distance across the row between flank points that face each other, m */
function gap([A, B], at, d) {
  const a = A.map((q) => at(d, q)), b = B.map((q) => at(d + 1, q)); let m = 1; b.sort((p, q) => p[2] - q[2]);
  for (const p of a) { let lo = 0, hi = b.length; while (lo < hi) { const c = (lo + hi) >> 1; if (b[c][2] < p[2] - 0.0014) lo = c + 1; else hi = c; } for (; lo < b.length && b[lo][2] < p[2] + 0.0014; lo++) if (Math.abs(b[lo][1] - p[1]) < 0.0014) m = Math.min(m, b[lo][0] - p[0]); }
  return m;
}
