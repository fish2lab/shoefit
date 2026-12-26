import { BufferGeometry, BufferAttribute, DynamicDrawUsage } from 'three';
const ss = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
const POSE = { h: 0.0025 };

/** Bend parameter shared by foot, sock, shoe and strap: 0 on the forefoot, 1 behind the ball. */
export const bendWeight = (z, mz) => 1 - ss(mz - 0.034, mz + 0.022, z);

/** A deformable skin or sock surface: CPU skinning + pressure against the last, evaluated in shoe rest space. */
export class Layer {
  constructor(mesh, head, filter, opt = {}) {
    let { pos, idx, w, nrm, knit } = mesh; const n = pos.length / 3;
    if (filter) { const t = []; for (let i = 0; i < idx.length; i += 3) if (filter(pos, idx[i] * 3) && filter(pos, idx[i + 1] * 3) && filter(pos, idx[i + 2] * 3)) t.push(idx[i], idx[i + 1], idx[i + 2]); idx = Uint32Array.from(t); }
    this.n = n; this.bind = pos; this.bn = nrm; this.w = w; this.idx = idx; this.knit = knit; this.head = head;
    this.area = new Float32Array(n);       // m^2 per vertex, for contact forces
    for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), v = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]); const A = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 6; for (const q of [a, b, c]) this.area[q / 3] += A; }
    this.used = new Uint8Array(n); for (const i of idx) this.used[i] = 1;
    this.p = new Float32Array(n * 3); this.nr = new Float32Array(n * 3); this.press = new Float32Array(n); this.sn = new Float32Array(n * 3);   // sn: skinned bind normals. Contact uses these, never the dented surface's own normals (that feeds back)
    this.s = new Float32Array(n);
    const g = this.geometry = new BufferGeometry(); const dyn = (a, k) => new BufferAttribute(a, k).setUsage(DynamicDrawUsage);
    g.setAttribute('position', dyn(this.p, 3)); g.setAttribute('normal', dyn(this.nr, 3)); g.setAttribute('aPress', dyn(this.press, 1));
    g.setAttribute('aS', dyn(this.s, 1)); g.setAttribute('aRest', new BufferAttribute(pos, 3));
    if (knit) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = Math.cos(knit[i * 2]); c[i * 3 + 1] = Math.sin(knit[i * 2]); c[i * 3 + 2] = knit[i * 2 + 1]; } g.setAttribute('aKnit', new BufferAttribute(c, 3)); }
    // opt.probe: per vertex [clearance to the shoe (+ gap, - squeezed), distance below the topline (< 0 covered)], metres
    if (opt.probe) { this.fit = new Float32Array(n * 2); g.setAttribute('aFit', dyn(this.fit, 2)); }
    g.setIndex(new BufferAttribute(idx, 1));
    // the calf is nearly rigid: only triangles near the foot need their normals rebuilt (thick socks keep all, their cuff is a real step)
    this.calf = opt.rigidCalf ? 0.2 : 9; const lo = []; for (let i = 0; i < idx.length; i += 3) if (Math.min(pos[idx[i] * 3 + 1], pos[idx[i + 1] * 3 + 1], pos[idx[i + 2] * 3 + 1]) < this.calf) lo.push(idx[i], idx[i + 1], idx[i + 2]); this.nidx = Uint32Array.from(lo);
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
  /** static thickness / squeeze per vertex, plus the shape change of an unloaded sole (heel pad rounds out, arch lifts off the insole) */
  bakeOffsets(off) {
    const B = this.bind; this.o0 = new Float32Array(this.n); this.sole = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { this.o0[i] = off(i); const y = B[i * 3 + 1], z = B[i * 3 + 2]; if (y < 0.024) this.sole[i] = (1 - y / 0.024) * (0.0008 * Math.exp(-(((z - 0.034) / 0.020) ** 2)) - 0.0050 * Math.exp(-(((z - 0.098) / 0.030) ** 2))); }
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
      const depth = Math.max(0, -h-c*dy);
      p[a+1] += dy + depth/c;
      press[i] = depth;
    }
  }
  /**
   * bones: 4 row-major 3x4 matrices (thigh, shin, foot, toes)
   * o: {last, relax, clear, soft, heelLoad, flex, strap}
   */
  update(bones, o) {
    const { n, bind: B, bn: N, w: W, p: P, press: S, s: BS, sn: SN, used, head } = this, mz = head.mtp[2], last = o.last, F = this.fit, M = bones, O0 = this.o0, SO = this.sole, WR = o.wrinkle ? this.wr : null, wrk = o.wrinkle || 0, rlx = o.relax; let maxPen = 0;
    const lobes = o.lobes; if (lobes) for (const l of lobes) { l.sum = 0; l.cnt = 0; }
    for (let i = 0; i < n; i++) {
      if (!used[i]) continue;
      const a = i * 3, b = i * 4; let x = B[a], y = B[a + 1], z = B[a + 2]; let nx = N[a], ny = N[a + 1], nz = N[a + 2];
      const t = O0[i] + SO[i] * rlx + (WR ? WR[i] * wrk : 0); x += nx * t; y += ny * t; z += nz * t;
      let X = 0, Y = 0, Z = 0, U = 0, V = 0, Q = 0;
      for (let k = 0; k < 4; k++) { const wt = W[b + k]; if (wt < 1e-4) continue; const m = M[k];
        X += wt * (m[0] * x + m[1] * y + m[2] * z + m[3]); Y += wt * (m[4] * x + m[5] * y + m[6] * z + m[7]); Z += wt * (m[8] * x + m[9] * y + m[10] * z + m[11]);
        U += wt * (m[0] * nx + m[1] * ny + m[2] * nz); V += wt * (m[4] * nx + m[5] * ny + m[6] * nz); Q += wt * (m[8] * nx + m[9] * ny + m[10] * nz); }
      let pr = 0; if (F) { F[i * 2] = 0; F[i * 2 + 1] = 1; }
      if (last && Y < 0.17 && W[b + 2] + W[b + 3] > 0.01) {
        const c = last.rim(X, Y, Z);
        if (c < 0.026) {
          const d = last.sample(X, Y, Z), g = last.g; let lift = 0;
          if (lobes) for (const l of lobes) { const q = ((X - l.x) ** 2 + (Y - l.y) ** 2 + (Z - l.z) ** 2) / l.r2; if (q < 6) lift += l.a * Math.exp(-q); }
          const edge = c / 0.0035, lim = lift - o.clear - o.dent * Math.exp(-edge * edge), pen = d - lim; if (F) { F[i * 2] = -pen; F[i * 2 + 1] = c; }
          if (pen > 0) {
            const inside = 1 - ss(-0.002, 0.024, c); const m = pen * inside; X -= g[0] * m; Y -= g[1] * m; Z -= g[2] * m;
            // pressure = stiffness x overlap (taken before the upper gives way); the insole is left out, it only stops the heel at zero
            const f = o.force; if (f && Z < f.z && g[1] > -0.6) { const q = (pen + lift) * inside * this.area[i], ry = Y - f.y, rz = Z - f.z; f.moment -= (ry * g[2] - rz * g[1]) * q; f.grip += Math.hypot(ry, rz) * q; }
            pr = m; if (m > maxPen && g[1] > -0.5) { maxPen = m; this.maxAt = [X, Y, Z]; }
            if (lobes) for (const l of lobes) { const q = ((X - l.x) ** 2 + (Y - l.y) ** 2 + (Z - l.z) ** 2) / l.r2; if (q < 1.5 && c < 0) { l.sum += pen + lift; l.cnt++; } }
          }
          // heel pad / ball spread sideways under load
          const seat = Y - last.insole(Z); if (o.load > 0 && seat < 0.03) { const e = o.load * o.spread * Math.exp(-(((seat - 0.012) / 0.008) ** 2)) * (1 - Math.abs(V)) * (d < -0.0004 ? Math.min(1, -d / 0.001) : 0); X += U * e; Y += V * e; Z += Q * e; }
        }
      }
      P[a] = X; P[a + 1] = Y; P[a + 2] = Z; S[i] = pr; SN[a] = U; SN[a + 1] = V; SN[a + 2] = Q;
      BS[i] = Math.max(bendWeight(Z, mz), W[b] + W[b + 1]);   // same function of position as the shoe, so bending cannot create penetration
    }
    this.maxPen = maxPen;
  }
  finish() {
    const { p: P, nr: N, nidx: I, bind: B, sn: SN, calf } = this; N.fill(0);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2];
      const ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
    }
    for (let i = 0; i < N.length; i += 3) { if (B[i + 1] >= calf) { N[i] = SN[i]; N[i + 1] = SN[i + 1]; N[i + 2] = SN[i + 2]; } const l = 1 / (Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]) || 1); N[i] *= l; N[i + 1] *= l; N[i + 2] *= l; }
    const A = this.geometry.attributes; A.position.needsUpdate = A.normal.needsUpdate = A.aPress.needsUpdate = A.aS.needsUpdate = true; if (this.fit) A.aFit.needsUpdate = true;
  }
}
export { ss, POSE };
