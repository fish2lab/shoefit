import { plantarShape } from './pads.js';
import { ANGLES, pointed, tendons } from './tendon.js';
import { BufferGeometry, BufferAttribute, DynamicDrawUsage } from 'three';
const ss = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
const POSE = { h: 0.0025 }, REACH = 0.003, FACING = 0.4;

/** Bend parameter shared by foot, sock, shoe and strap: 0 on the forefoot, 1 behind the ball. */
export const bendWeight = (z, mz) => 1 - ss(mz - 0.034, mz + 0.022, z);

/** A deformable skin or sock surface: CPU skinning + pressure against the last, evaluated in shoe rest space. */
export class Layer {
  constructor(mesh, head, filter, opt = {}) {
    // Keep the material coordinates and offset directions from the bake.
    // finish() rebuilds the rendered normals on the actual deformed surface.
    let { idx, w, nrm, knit } = mesh;
    const pos = plantarShape(mesh, head, opt.thickness), n = pos.length / 3;
    if (filter) { const t = []; for (let i = 0; i < idx.length; i += 3) if (filter(pos, idx[i] * 3) && filter(pos, idx[i + 1] * 3) && filter(pos, idx[i + 2] * 3)) t.push(idx[i], idx[i + 1], idx[i + 2]); idx = Uint32Array.from(t); }
    this.n = n; this.bind = pos; this.bn = nrm; this.w = w; this.idx = idx; this.knit = knit; this.head = head;
    this.area = new Float32Array(n);       // m^2 per vertex, for contact forces
    for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), v = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]); const A = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 6; for (const q of [a, b, c]) this.area[q / 3] += A; }
    this.used = new Uint8Array(n); for (const i of idx) this.used[i] = 1; this.rows = mesh.rows; this.cols = mesh.cols;
    this.span = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { let a = 4, b = 0; for (let k = 0; k < 4; k++) if (w[i * 4 + k] >= 1e-4) { a = Math.min(a, k); b = k + 1; } this.span[i * 2] = a; this.span[i * 2 + 1] = b; }      // first and last bone that holds each vertex
    this.base = { pos, nrm };              // the shape the bones move: the bake, or for a veiled foot the bake drawn in (shrink)
    this.posed = null;                     // {pos, nrm}: base with the toes turned, see toes.js; null = toes at rest
    this.p = new Float32Array(n * 3); this.nr = new Float32Array(n * 3); this.lays = 0; this.sent = 0; this.press = new Float32Array(n); this.sn = new Float32Array(n * 3);   // sn: skinned bind normals. Contact uses these, never the dented surface's own normals (that feeds back)
    this.s = new Float32Array(n);
    const g = this.geometry = new BufferGeometry(); const dyn = (a, k) => new BufferAttribute(a, k).setUsage(DynamicDrawUsage);
    g.setAttribute('position', dyn(this.p, 3)); g.setAttribute('normal', dyn(this.nr, 3)); g.setAttribute('aPress', dyn(this.press, 1));
    g.attributes.position.onUpload(() => { this.sent = this.lays; });
    g.setAttribute('aS', dyn(this.s, 1)); g.setAttribute('aRest', new BufferAttribute(mesh.pos, 3));
    if (knit) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = Math.cos(knit[i * 2]); c[i * 3 + 1] = Math.sin(knit[i * 2]); c[i * 3 + 2] = knit[i * 2 + 1]; } g.setAttribute('aKnit', new BufferAttribute(c, 3)); }
    if (mesh.thick) g.setAttribute('aThick', new BufferAttribute(mesh.thick, 1));      // flesh behind each point, metres
    // opt.probe: per vertex [clearance to the shoe (+ gap, - squeezed), distance below the topline (< 0 covered)], metres
    if (opt.probe) { this.fit = new Float32Array(n * 2); g.setAttribute('aFit', dyn(this.fit, 2)); }
    g.setIndex(new BufferAttribute(idx, 1));
    // the calf is nearly rigid: only triangles near the foot need their normals rebuilt (thick socks keep all, their cuff is a real step)
    this.calf = opt.rigidCalf ? 0.17 : 9; const lo = []; for (let i = 0; i < idx.length; i += 3) if (Math.min(pos[idx[i] * 3 + 1], pos[idx[i + 1] * 3 + 1], pos[idx[i + 2] * 3 + 1]) < this.calf) lo.push(idx[i], idx[i + 1], idx[i + 2]); this.nidx = Uint32Array.from(lo);
    // above that nothing touches the leg: two bones carry it, and the vertex shader can do that (toBend in materials/patch.js).
    const held = this.held = new Uint8Array(n); for (let i = 0; i < n; i++) held[i] = pos[i * 3 + 1] < this.calf; for (const i of this.nidx) held[i] = 1;
    this.deep = null; this.shown = idx.length; this.all = false; this.sort();
    // per-vertex static wrinkle field for socks: front of the ankle and behind the achilles
    if (knit) {
      this.wr = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = pos[i * 3] - head.ankle[0], y = pos[i * 3 + 1], z = pos[i * 3 + 2] - head.ankle[2];
        const front = Math.exp(-(((y - 0.098 + (z - 0.03) * 0.5) / 0.024) ** 2)) * ss(-0.005, 0.03, z);
        const v = y - 0.35 * z + 0.004 * Math.sin(x * 90 + 1) + 0.003 * Math.sin(x * 210); this.wr[i] = front * (Math.sin(v * 620) + 0.45 * Math.sin(v * 1130 + x * 60));
      }
    }
  }
  /** which vertices are solved here: `live`; `far` are left to the vertex shader */
  sort() {
    const { n, used, held, all, deep, idx } = this, on = deep && !this.bared ? new Uint8Array(n) : used, live = [], far = []; if (on !== used) for (let t = 0; t < this.shown; t++) on[idx[t]] = 1;
    for (let i = 0; i < n; i++) if (used[i]) { if (!all && !held[i]) far.push(i); else if (on[i]) live.push(i); } this.live = Uint32Array.from(live); this.far = Uint32Array.from(far); this.laid = null;
    this.solid = on === used ? this.nidx : this.nidx.filter((_, k, I) => { const t = k - k % 3; return on[I[t]] && on[I[t + 1]] && on[I[t + 2]]; });
  }
  /** solve every vertex here from now on: for whoever reads the calf, or the skin inside a shoe, off this.p */
  whole() { if (!this.all) { this.all = true; this.bare(true); this.sort(); } return this; }
  /** deep[i]: vertex i is never seen, being well inside a shoe. Triangles of such points only go last in the index, and are neither solved nor drawn */
  bury(deep) {
    const { idx } = this, seen = [], rest = []; for (let t = 0; t < idx.length; t += 3) (deep[idx[t]] && deep[idx[t + 1]] && deep[idx[t + 2]] ? rest : seen).push(idx[t], idx[t + 1], idx[t + 2]);
    this.idx = Uint32Array.from(seen.concat(rest)); this.shown = seen.length; this.deep = deep; this.bared = this.all; this.geometry.setIndex(new BufferAttribute(this.idx, 1)); this.geometry.setDrawRange(0, this.bared ? Infinity : this.shown); this.sort();
  }
  /** draw and solve the buried part too, or not */
  bare(on) { on ||= this.all; if (!this.deep || on === this.bared) return; this.bared = on; this.geometry.setDrawRange(0, on ? Infinity : this.shown); this.sort(); }
  /** the far part, once: as worn, before the bones; aS = 2 + the thigh's share tells the shader */
  lay() {
    const { far, p: P, nr: R, s, base: { pos: B, nrm: N }, o0, w } = this; for (const i of far) { const a = i * 3; for (let k = 0; k < 3; k++) { P[a + k] = B[a + k] + N[a + k] * o0[i]; R[a + k] = N[a + k]; } s[i] = 2 + w[i * 4]; if (this.fit) this.fit[i * 2 + 1] = 1; }
    this.laid = B; this.lays++; this.geometry.boundingSphere = null; this.geometry.boundingBox = null; let lo = Infinity, hi = 0; for (const i of this.live) { lo = Math.min(lo, i); hi = Math.max(hi, i); } this.range = [lo, hi - lo + 1];      // all of it goes up once after each lay(), then only this stretch
  }
  /** static thickness / squeeze per vertex, plus the shape change of an unloaded sole (heel pad rounds out, arch lifts off the insole) */
  bakeOffsets(off) {
    const B = this.bind; this.o0 = new Float32Array(this.n); this.sole = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { this.o0[i] = off(i); const y = B[i * 3 + 1], z = B[i * 3 + 2]; if (y < 0.024) this.sole[i] = (1 - y / 0.024) * (0.0008 * Math.exp(-(((z - 0.034) / 0.020) ** 2)) - 0.0050 * Math.exp(-(((z - 0.098) / 0.030) ** 2))); }
  }
  /** average a displacement field (3 per vertex) over neighbouring vertices of the toes, in place of itself */
  blurToes(D, passes) {
    const { n, bind: B, idx, used } = this; if (!this.toeEdges) { this.onToe = new Uint8Array(n); for (let i = 0; i < n; i++) this.onToe[i] = used[i] && B[i * 3 + 2] > 0.150 && B[i * 3 + 1] < 0.045; const e = []; for (let t = 0; t < idx.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) if (this.onToe[idx[t + a]] && this.onToe[idx[t + b]]) e.push(idx[t + a] * 3, idx[t + b] * 3); this.toeEdges = Uint32Array.from(e); }
    const { toeEdges: e, onToe: at } = this, S = new Float32Array(n * 3), c = new Float32Array(n); for (let p = 0; p < passes; p++) { S.set(D); c.fill(1); for (let k = 0; k < e.length; k += 2) { const a = e[k], b = e[k + 1]; S[a] += D[b]; S[a + 1] += D[b + 1]; S[a + 2] += D[b + 2]; c[a / 3]++; } for (let i = 0; i < n; i++) if (at[i]) for (let q = 0; q < 3; q++) D[i * 3 + q] = S[i * 3 + q] / c[i]; } return D;
  }
  /** Draw the skin in under a knit once, in the bind shape. Along the plain normals the two lips of a nail fold would pass through each
   *  other, so on the toes the direction is averaged over the neighbouring skin first. */
  shrink() { const { bind: B, bn: N, o0 } = this, D = this.blurToes(Float32Array.from(N, (v, k) => v * o0[(k / 3) | 0]), 24); this.base = { pos: B.map((v, k) => v + D[k]), nrm: N }; this.o0 = new Float32Array(this.n); }
  /** Toes in a toe box hardly move against it, so they take its shape once, evenly: projecting them point by point from the free shape every
   *  frame folds the clefts and nail edges over. keep: leave it at that, for skin under a knit, which the knit's own contact covers. */
  mould(bones, o, keep, passes = 8) {
    const { n, w: W, p: P, used } = this, B = this.base.pos.slice(), m = bones[3], D = new Float32Array(n * 3); this.base = { pos: B, nrm: this.base.nrm }; this.moulded = null; const share = new Float32Array(n); for (let i = 0; i < n; i++) share[i] = ss(0.6, 0.98, W[i * 4 + 3]) * ss(0.156, 0.174, this.bind[i * 3 + 2]);
    for (let k = 0; k < passes; k++) { this.update(bones, { ...o, load: 0 }); D.fill(0); this.left = 0; for (let i = 0; i < n; i++) { if (!used[i] || W[i * 4 + 3] < 0.98 || !this.press[i]) continue; const a = i * 3; D[a] = P[a] - B[a] - m[3]; D[a + 1] = P[a + 1] - B[a + 1] - m[7]; D[a + 2] = P[a + 2] - B[a + 2] - m[11]; this.left = Math.max(this.left, Math.hypot(D[a], D[a + 1], D[a + 2])); } this.blurToes(D, 14); for (let i = 0; i < n; i++) if (used[i]) for (let q = 0; q < 3; q++) B[i * 3 + q] += D[i * 3 + q] * share[i]; }
    const even = this.blurToes(B.slice(), 3); for (let i = 0; i < n; i++) if (used[i]) for (let q = 0; q < 3; q++) B[i * 3 + q] += (even[i * 3 + q] - B[i * 3 + q]) * share[i];      // nail grooves pressed shut
    this.moulded = keep ? share : null; this.room = null;
  }
  /** share of the sideways spread under load that is open to each point: none where a neighbouring toe faces it within 3 mm.
   *  A lifted toe faces another part of its neighbour, so this belongs to the pose and not to the foot. */
  sortRoom() {
    const { n, used, bind } = this, { pos: B, nrm: N } = this.posed || this.base, room = (this.room ||= new Float32Array(n)).fill(1); this.roomAt = this.posed?.version;
    const at = this.facing ||= Uint32Array.from([...used.keys()].filter((i) => used[i] && bind[i * 3 + 2] > 0.140 && bind[i * 3 + 1] < 0.045)), m = at.length; this.cells = null; if (!m) return;
    // cells of one reach over the forefoot, with an empty one all round. Points are copied out in cell order: this runs on every frame a toe moves
    const lo = [1, 1, 1], hi = [-1, -1, -1]; for (const i of at) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], B[i * 3 + k]); hi[k] = Math.max(hi[k], B[i * 3 + k]); }
    const [l, h, w] = lo.map((v, k) => ((hi[k] - v) / REACH | 0) + 3), start = new Uint32Array(l * h * w + 1), slot = new Uint32Array(m), P = new Float32Array(m * 6);
    for (let k = 0; k < m; k++) { const a = at[k] * 3; slot[k] = ((((B[a] - lo[0]) / REACH | 0) + 1) * h + ((B[a + 1] - lo[1]) / REACH | 0) + 1) * w + ((B[a + 2] - lo[2]) / REACH | 0) + 1; start[slot[k]]++; }
    for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
    for (let k = 0; k < m; k++) { const a = at[k] * 3, o = --start[slot[k]] * 6; for (let q = 0; q < 3; q++) { P[o + q] = B[a + q]; P[o + 3 + q] = N[a + q]; } }
    const of = this.slotOf ||= new Int32Array(n); for (let k = 0; k < m; k++) { of[at[k]] = slot[k]; room[at[k]] = -1; } 
    // per cell: mean normal, and how far a normal may point away from it before some point in there could face it (dot <= FACING)
    const cone = new Float32Array((start.length - 1) * 4); for (let c = 0; c < start.length - 1; c++) {
      const p = start[c] * 6, q = start[c + 1] * 6; if (p === q) continue; let x = 0, y = 0, z = 0, least = 1; for (let o = p; o < q; o += 6) { x += P[o + 3]; y += P[o + 4]; z += P[o + 5]; }
      const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); x *= l; y *= l; z *= l; for (let o = p; o < q; o += 6) least = Math.min(least, x * P[o + 3] + y * P[o + 4] + z * P[o + 5]);
      const spare = Math.acos(FACING) - Math.acos(Math.max(-1, least)); cone[c * 4] = x; cone[c * 4 + 1] = y; cone[c * 4 + 2] = z; cone[c * 4 + 3] = spare > 0 ? Math.cos(spare) + 1e-5 : 2;
    }
    this.cells = { h, w, start, cone, P, B, N };
  }
  /** found when asked for: only a loaded sole that does not touch the upper wants to know */
  roomOf(i) {
    const { room, cells } = this; if (room[i] >= 0) return room[i]; const { h, w, start, cone, P, B, N } = cells, s = this.slotOf[i], a = i * 3, x0 = B[a], y0 = B[a + 1], z0 = B[a + 2], nx = N[a], ny = N[a + 1], nz = N[a + 2]; let near = REACH * REACH;
    for (let u = -h; u <= h; u += h) for (let v = -1; v < 2; v++) for (let c = s + (u + v) * w - 1, end = c + 3; c < end; c++) {
      const e = start[c + 1] * 6; let o = start[c] * 6; if (o === e || nx * cone[c * 4] + ny * cone[c * 4 + 1] + nz * cone[c * 4 + 2] > cone[c * 4 + 3]) continue;
      for (; o < e; o += 6) {
        const x = P[o] - x0, y = P[o + 1] - y0, z = P[o + 2] - z0, d2 = x * x + y * y + z * z; if (d2 >= near) continue;
        const out = x * nx + y * ny + z * nz; if (out > 0 && out * out > 0.01 * d2 && nx * P[o + 3] + ny * P[o + 4] + nz * P[o + 5] <= FACING) near = d2;
      } if (near < 6.4e-7) return room[i] = 0;
    }
    return room[i] = ss(0.0008, REACH, Math.sqrt(near));
  }
  /** Ground response for the unshod foot. Precompute the compliant
   * regions once, in bind space, shared by the sock and underlying skin. */
  bindFloor() {
    const field = this.floor = new Float32Array(this.n * 3);
    for (let i = 0; i < field.length; i += 3) {
      const x = this.bind[i], y = this.bind[i+1], z = this.bind[i+2];
      const low = 1 - ss(.012, .043, y);
      const toes = ss(.153, .203, z), ball = ss(.10, .15, z);
      field[i] = low * ball * (x + .002) * (.018 + .039 * toes);
      field[i+1] = low * Math.exp(-(((z-.094)/.032)**2)) * (1 - .7*ss(-.015,.023,x));
      field[i+2] = low * (1 - ss(.038,.074,z)) * (x + .004) * .042;
    }
  }
  /**
   * Project the loaded pads onto the floor in the same pitched frame
   * as the shader. At the toe break, the pitch varies per vertex.
   */
  plant(leg, weight, heel) {
    const { p, bind, floor, s, press, used } = this, mz = leg.M.z;
    const front = leg.rootM.elements, rear = leg.world.elements;
    const pitch = Math.atan2(-front[9],front[5]);
    const pivotY = front[13] + front[9]*mz;
    // Even a compressed knit separates skin and floor. Projecting both
    // triangulations onto the same plane creates hundreds of false crossings.
    const floorY = this === leg.under ? leg.Sock.t * 0.5 : 0;
    for (let i = 0; i < this.n; i++) {
      const a = i*3;
      if (!used[i] || bind[a+1] > .043) continue;
      const b = s[i], angle = pitch + leg.beta*b;
      const c = b === 0 ? front[5] : b === 1 ? rear[5] : Math.cos(angle);
      const r = b === 0 ? front[9] : b === 1 ? rear[9] : -Math.sin(angle);
      const h = pivotY + c*p[a+1] + r*(p[a+2]-mz);
      const near = 1 - ss(.003,.024,h);
      const pressIn = weight * near;
      p[a] += floor[a]*pressIn + floor[a+2]*heel;
      const arch = floor[a+1]*(.0018-.0033*weight);
      const dy = arch - .00115*pressIn*(1-b);
      const depth = Math.max(0, floorY-h-c*dy);
      p[a+1] += dy + depth/c;
      press[i] = depth;
    }
  }
  /**
   * bones: 4 row-major 3x4 matrices (thigh, shin, foot, toes)
   * o: {last, relax, clear, soft, heelLoad, flex, strap}
   */
  update(bones, o) {
    if (this.laid !== this.base.pos) this.lay(); if (o.last && o.load > 0 && !(this.room && (this.moulded || this.roomAt === this.posed?.version))) this.sortRoom(); const { n, live, w: W, p: P, press: S, s: BS, sn: SN, head, span } = this, mz = head.mtp[2], last = o.last, F = this.fit, fixed = this.moulded, M = bones, O0 = this.o0, SO = this.sole, WR = o.wrinkle ? this.wr : null, wrk = o.wrinkle || 0, rlx = o.relax, brim = o.topline, tally = o.tally, high = last ? last.high : 0, low = last ? last.low : 0, { clear, dent, force: f } = o; let maxPen = 0;
    const { pos: B, nrm: N } = this.posed || this.base, lobes = o.lobes, shin = M[1], foot = M[2], [ta, tb, strain] = pointed(Math.atan2(foot[9], foot[5]) - Math.atan2(shin[9], shin[5])), TD = strain > 0 ? (this.taut ||= tendons(head, this.bind, W)) : null, TK = ANGLES.length; this.along = TD ? [shin[6], shin[10]] : null; if (TD) this.shift ||= new Float32Array(n); const L = lobes ? lobes.length * 5 : 0, LB = this.lob ||= new Float64Array(40), up = lobes?.some((l) => l.a !== 0); if (lobes) lobes.forEach((l, k) => { l.sum = 0; l.cnt = 0; LB[k * 5] = l.x; LB[k * 5 + 1] = l.y; LB[k * 5 + 2] = l.z; LB[k * 5 + 3] = l.r2; LB[k * 5 + 4] = l.a; });
    for (let j = 0; j < live.length; j++) {
      const i = live[j], a = i * 3, b = i * 4; let x = B[a], y = B[a + 1], z = B[a + 2]; let nx = N[a], ny = N[a + 1], nz = N[a + 2];
      const t = O0[i] + SO[i] * rlx + (WR ? WR[i] * wrk : 0); x += nx * t; y += ny * t; z += nz * t;
      let X = 0, Y = 0, Z = 0, U = 0, V = 0, Q = 0;
      const k0 = span[i * 2], k1 = span[i * 2 + 1];
      if (k1 - k0 === 1) {
        const wt = W[b + k0];
        if (wt >= 1e-4) {
          const m = M[k0];
          X = wt * (m[0] * x + m[1] * y + m[2] * z + m[3]); Y = wt * (m[4] * x + m[5] * y + m[6] * z + m[7]); Z = wt * (m[8] * x + m[9] * y + m[10] * z + m[11]);
          U = wt * (m[0] * nx + m[1] * ny + m[2] * nz); V = wt * (m[4] * nx + m[5] * ny + m[6] * nz); Q = wt * (m[8] * nx + m[9] * ny + m[10] * nz);
        }
      } else {
        for (let k = k0; k < k1; k++) { const wt = W[b + k]; if (wt < 1e-4) continue; const m = M[k];
          X += wt * (m[0] * x + m[1] * y + m[2] * z + m[3]); Y += wt * (m[4] * x + m[5] * y + m[6] * z + m[7]); Z += wt * (m[8] * x + m[9] * y + m[10] * z + m[11]);
          U += wt * (m[0] * nx + m[1] * ny + m[2] * nz); V += wt * (m[4] * nx + m[5] * ny + m[6] * nz); Q += wt * (m[8] * nx + m[9] * ny + m[10] * nz); }
      }
      let pr = 0, out = 1; if (F) { F[i * 2] = 0; F[i * 2 + 1] = 1; }
      if (last && Y < high && W[b + 2] + W[b + 3] > 0.01) {
        const c = last.rim(X, Y, Z); if (TD) out = ss(0, 0.012, c);
        if (c < 0.026) {
          const d = last.sample(X, Y, Z), g = last.g; let lift = 0;
          if (up) for (let k = 0; k < L; k += 5) { const u = X - LB[k], v = Y - LB[k + 1], w = Z - LB[k + 2], d2 = u * u + v * v + w * w; if (d2 < 6 * LB[k + 3] && LB[k + 4] !== 0) lift += LB[k + 4] * Math.exp(-d2 / LB[k + 3]); }
          const edge = c / 0.0035, lim = lift - clear - (edge < -7 ? 0 : dent * Math.exp(-edge * edge)), pen = d - lim; if (F) { F[i * 2] = -pen; F[i * 2 + 1] = c; }
          if (pen > 0) {
            // A hard projection collapses neighbouring points of a curled pad
            // onto the same plane. Retain depth order within 50 µm of the
            // clearance allowance (at least 300 µm), keeping pressure intact.
            const give = 0.00005 * ss(mz, mz + 0.025, Z) / (0.001 + pen);
            const inside = 1 - ss(-0.002, 0.024, c), m = pen * (1 - give) * inside * (fixed ? 1 - fixed[i] : 1); X -= g[0] * m; Y -= g[1] * m; Z -= g[2] * m;
            // pressure = stiffness x overlap (taken before the upper gives way); the insole is left out, it only stops the heel at zero
            if (f && Z < f.z && g[1] > -0.6) { const q = (pen + lift) * inside * this.area[i], ry = Y - f.y, rz = Z - f.z; f.moment -= (ry * g[2] - rz * g[1]) * q; f.grip += Math.hypot(ry, rz) * q; }
            pr = pen * inside; if (m > maxPen && g[1] > -0.5) { maxPen = m; this.maxAt = [X, Y, Z]; }
            if (c < 0) for (let k = 0; k < L; k += 5) { const u = X - LB[k], v = Y - LB[k + 1], w = Z - LB[k + 2]; if (u * u + v * v + w * w >= 1.5 * LB[k + 3]) continue; const l = lobes[k / 5]; if ((!l.toe || g[1] > 0.35)) { l.sum += pen + lift; l.cnt++; } }
          }
          if (brim) { if (c > 0 && c < 0.014) { const e = brim.rise(X, Z, c); X += U * e; Y += V * e; Z += Q * e; } else if (tally && pen > 0 && c < 0 && c > -0.010) brim.add(X, Z, pen + lift, this.area[i]); }
          // heel pad / ball spread sideways under load
          const seat = o.load > 0 && Y < low ? Y - last.insole(Z) : 1; if (seat < 0.03) { const e = o.load * o.spread * Math.exp(-(((seat - 0.012) / 0.008) ** 2)) * (1 - Math.abs(V)) * (d < -0.0004 ? Math.min(1, -d / 0.001) : 0); if (e) { const f = e * this.roomOf(i) * (fixed ? 1 - fixed[i] : 1); X += U * f; Y += V * f; Z += Q * f; } }
        }
      }
      if (TD) { const q = i * TK + ta, e = this.shift[i] = out * strain * (TD[q] + (TD[q + 1] - TD[q]) * tb); Y += shin[6] * e; Z += shin[10] * e; }      // the shoe, not the tendon, shapes what is inside it
      P[a] = X; P[a + 1] = Y; P[a + 2] = Z; S[i] = pr; SN[a] = U; SN[a + 1] = V; SN[a + 2] = Q;
      BS[i] = Z <= mz - 0.034 ? 1 : Math.max(bendWeight(Z, mz), W[b] + W[b + 1]);   // same function of position as the shoe, so bending cannot create penetration
    }
    this.maxPen = maxPen;
  }
  finish() {
    const { p: P, nr: N, solid: I, live, bind: B, sn: SN, calf } = this; for (let j = 0; j < live.length; j++) { const a = live[j] * 3; N[a] = N[a + 1] = N[a + 2] = 0; }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2];
      const ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
    }
    const checkCalf = this.all && calf < 1;
    for (let j = 0; j < live.length; j++) {
      const i = live[j] * 3;
      if (checkCalf && B[i + 1] >= calf) { N[i] = SN[i]; N[i + 1] = SN[i + 1]; N[i + 2] = SN[i + 2]; }
      const nx = N[i], ny = N[i + 1], nz = N[i + 2];
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      N[i] = nx * l; N[i + 1] = ny * l; N[i + 2] = nz * l;
    }
    if (this.geometry.boundingSphere && this.geometry.boundingSphere.radius < 0.05) this.geometry.boundingSphere = null;
    const A = this.geometry.attributes, [from, count] = this.range; for (const q of [A.position, A.normal, A.aPress, A.aS, A.aFit]) if (q) { q.clearUpdateRanges(); if (this.sent === this.lays) q.addUpdateRange(from * q.itemSize, count * q.itemSize); q.needsUpdate = true; }
  }
}
export { ss, POSE };
