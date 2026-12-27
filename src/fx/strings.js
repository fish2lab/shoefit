import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage,
  Mesh, ShaderMaterial, Vector3,
} from 'three';

const MAX_STRANDS = 52;
const SEGS = 22;          // smooth catenary rings along each strand
const RAD = 8;            // smooth circular cross section per ring
const RING_V = RAD;
const STRAND_V = (SEGS + 1) * RING_V;
const STRAND_I = SEGS * RAD * 6;
const MAX_DROPS = 32;

const _p = new Vector3(), _n = new Vector3(), _v0 = new Vector3(), _v1 = new Vector3();
const _a = new Vector3(), _b = new Vector3(), _mid = new Vector3(), _tan = new Vector3();
const _u = new Vector3(), _v = new Vector3(), _pt = new Vector3(), _nm = new Vector3();

/** Evaluate any dynamic surface anchor into world-space position and outward normal.
 *  Matches materials/patch.js toBend() + legged() + root.matrixWorld to sub-millimetre accuracy. */
export function evalAnchor(anc, outPos, outNrm) {
  if (!anc) return false;
  if (anc.type === 'world' || anc.type === 'pointer') {
    outPos.copy(anc.pos);
    if (outNrm) outNrm.copy(anc.normal || _nm.set(0, 1, 0));
    return true;
  }
  if (anc.type === 'leg') {
    const { leg, layer, idx, bary } = anc;
    if (!leg?.root || !layer?.p) return false;
    const { p, nr, s } = layer;
    const hy = leg.U.uHinge.value.x, hz = leg.U.uHinge.value.y, beta = leg.beta || 0;
    const m0 = leg.U.uLeg.value[0].elements, m1 = leg.U.uLeg.value[1].elements;
    let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0;
    const addV = (vi, w) => {
      const k = vi * 3;
      let x = p[k], y = p[k + 1], z = p[k + 2];
      let ux = nr[k], uy = nr[k + 1], uz = nr[k + 2];
      const aS = s[vi];
      if (aS > 1.5) {
        const t = aS - 2, it = 1 - t;
        const x0 = m0[0] * x + m0[4] * y + m0[8] * z + m0[12];
        const y0 = m0[1] * x + m0[5] * y + m0[9] * z + m0[13];
        const z0 = m0[2] * x + m0[6] * y + m0[10] * z + m0[14];
        const x1 = m1[0] * x + m1[4] * y + m1[8] * z + m1[12];
        const y1 = m1[1] * x + m1[5] * y + m1[9] * z + m1[13];
        const z1 = m1[2] * x + m1[6] * y + m1[10] * z + m1[14];
        x = t * x0 + it * x1; y = t * y0 + it * y1; z = t * z0 + it * z1;
        const nx0 = m0[0] * ux + m0[4] * uy + m0[8] * uz;
        const ny0 = m0[1] * ux + m0[5] * uy + m0[9] * uz;
        const nz0 = m0[2] * ux + m0[6] * uy + m0[10] * uz;
        const nx1 = m1[0] * ux + m1[4] * uy + m1[8] * uz;
        const ny1 = m1[1] * ux + m1[5] * uy + m1[9] * uz;
        const nz1 = m1[2] * ux + m1[6] * uy + m1[10] * uz;
        ux = t * nx0 + it * nx1; uy = t * ny0 + it * ny1; uz = t * nz0 + it * nz1;
      }
      const ang = beta * (aS > 1 ? 1 : aS);
      if (ang) {
        const c = Math.cos(ang), sn = Math.sin(ang);
        const dy = y - hy, dz = z - hz;
        y = c * dy - sn * dz + hy; z = sn * dy + c * dz + hz;
        const rny = c * uy - sn * uz, rnz = sn * uy + c * uz;
        uy = rny; uz = rnz;
      }
      px += x * w; py += y * w; pz += z * w;
      nx += ux * w; ny += uy * w; nz += uz * w;
    };
    if (bary) { addV(idx[0], bary[0]); addV(idx[1], bary[1]); addV(idx[2], bary[2]); }
    else addV(idx, 1);
    leg.root.updateWorldMatrix(true, false);
    outPos.set(px, py, pz).applyMatrix4(leg.root.matrixWorld);
    if (outNrm) outNrm.set(nx, ny, nz).transformDirection(leg.root.matrixWorld).normalize();
    return true;
  }
  if (anc.type === 'part') {
    const { leg, mesh, idx, bary } = anc;
    if (!leg?.root || !mesh?.geometry) return false;
    const pos = mesh.geometry.attributes.position.array;
    const nrm = mesh.geometry.attributes.normal.array;
    const s = mesh.geometry.attributes.aS?.array;
    const hy = leg.U.uHinge.value.x, hz = leg.U.uHinge.value.y, beta = leg.beta || 0;
    let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0;
    const addV = (vi, w) => {
      const k = vi * 3;
      let x = pos[k], y = pos[k + 1], z = pos[k + 2];
      let ux = nrm[k], uy = nrm[k + 1], uz = nrm[k + 2];
      const aS = s ? s[vi] : 0;
      const ang = beta * (aS > 1 ? 1 : aS);
      if (ang) {
        const c = Math.cos(ang), sn = Math.sin(ang);
        const dy = y - hy, dz = z - hz;
        y = c * dy - sn * dz + hy; z = sn * dy + c * dz + hz;
        const rny = c * uy - sn * uz, rnz = sn * uy + c * uz;
        uy = rny; uz = rnz;
      }
      px += x * w; py += y * w; pz += z * w;
      nx += ux * w; ny += uy * w; nz += uz * w;
    };
    if (bary) { addV(idx[0], bary[0]); addV(idx[1], bary[1]); addV(idx[2], bary[2]); }
    else addV(idx, 1);
    mesh.updateWorldMatrix(true, false);
    outPos.set(px, py, pz).applyMatrix4(mesh.matrixWorld);
    if (outNrm) outNrm.set(nx, ny, nz).transformDirection(mesh.matrixWorld).normalize();
    return true;
  }
  return false;
}

const STRING_VERT = /* glsl */`
  attribute vec4 aCol;
  attribute float aThin;
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vCol;
  varying float vThin;
  void main() {
    vCol = aCol;
    vThin = aThin;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWPos = wp.xyz;
    vWNrm = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const STRING_FRAG = /* glsl */`
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vCol;
  varying float vThin;
  void main() {
    vec3 N = normalize(vWNrm);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = max(dot(N, V), 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - ndv, 3.6);
    vec3 R = reflect(-V, N);

    // Three studio light directions matching Stage lighting + tall grazing window reflection
    vec3 L1 = normalize(vec3(0.32, 0.91, 0.25));
    vec3 L2 = normalize(vec3(-0.65, 0.55, -0.52));
    vec3 L3 = normalize(vec3(0.34, 0.14, 0.93));
    float spec1 = pow(max(dot(R, L1), 0.0), 140.0) * 2.8;
    float spec2 = pow(max(dot(R, L2), 0.0), 64.0) * 0.9;
    float spec3 = pow(max(dot(R, L3), 0.0), 90.0) * 1.65;
    float wrap = 0.45 + 0.55 * max(dot(N, L1), 0.0);

    // Glassy jewel-like liquid thread shading: translucent center, rich tinted rim + bright specular highlight spine
    float body = mix(0.22, 0.92, clamp(vThin, 0.0, 1.0));
    vec3 tint = vCol.rgb;
    vec3 deep = tint * tint * 0.60;
    vec3 core = mix(tint * 0.55, deep, 1.0 - ndv) + tint * pow(1.0 - ndv, 2.0) * 0.55;
    vec3 sheen = mix(vec3(1.0), tint * 0.25 + vec3(0.75), 0.3) * (spec1 * 1.45 + spec2 + spec3 * 1.35 + fres * 0.95);
    vec3 col = core * (0.55 + 0.45 * wrap) + sheen;
    float alpha = clamp(vCol.a * (0.16 + 0.46 * body * (1.0 - 0.55 * ndv) + 0.68 * fres) + clamp(spec1 + spec3, 0.0, 1.0) * 0.85, 0.12, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * 3D Viscous Filament Stringing Engine (拉丝).
 * Renders up to 52 dynamic catenary + necking liquid strands in a single draw call,
 * complete with flared wet meniscus cones, Plateau-Rayleigh beading, snap recoil, and pinch-off droplets.
 */
export class Strings {
  constructor() {
    this.strands = [];
    this.drops = [];
    this.prevBelt = 0;
    this.autoCool = 0;

    const totalV = MAX_STRANDS * STRAND_V + MAX_DROPS * 26;
    const totalI = MAX_STRANDS * STRAND_I + MAX_DROPS * 48;
    this.pos = new Float32Array(totalV * 3);
    this.nrm = new Float32Array(totalV * 3);
    this.col = new Float32Array(totalV * 4);
    this.thin = new Float32Array(totalV);
    const idx = new Uint32Array(totalI);

    // Pre-build static topology for all strand tubes
    let io = 0;
    for (let s = 0; s < MAX_STRANDS; s++) {
      const base = s * STRAND_V;
      for (let r = 0; r < SEGS; r++) {
        for (let k = 0; k < RAD; k++) {
          const kn = (k + 1) % RAD;
          const a = base + r * RAD + k, b = base + r * RAD + kn;
          const c = base + (r + 1) * RAD + k, d = base + (r + 1) * RAD + kn;
          idx[io++] = a; idx[io++] = b; idx[io++] = d;
          idx[io++] = a; idx[io++] = d; idx[io++] = c;
        }
      }
    }
    // Pre-build octahedral diamond droplets for snap pinch-off
    const dVert = MAX_STRANDS * STRAND_V;
    const octF = [
      [0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 2],
      [1, 3, 2], [1, 4, 3], [1, 5, 4], [1, 2, 5],
    ];
    for (let d = 0; d < MAX_DROPS; d++) {
      const base = dVert + d * 6;
      for (const [f0, f1, f2] of octF) { idx[io++] = base + f0; idx[io++] = base + f1; idx[io++] = base + f2; }
    }

    const g = this.geometry = new BufferGeometry();
    const dyn = (arr, n) => new BufferAttribute(arr, n).setUsage(DynamicDrawUsage);
    g.setAttribute('position', dyn(this.pos, 3));
    g.setAttribute('normal', dyn(this.nrm, 3));
    g.setAttribute('aCol', dyn(this.col, 4));
    g.setAttribute('aThin', dyn(this.thin, 1));
    g.setIndex(new BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);

    this.material = new ShaderMaterial({
      vertexShader: STRING_VERT, fragmentShader: STRING_FRAG,
      transparent: true, depthWrite: false, side: DoubleSide,
    });
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.userData.noAO = true;
  }

  get active() { return this.strands.length > 0 || this.drops.length > 0; }

  /** Spawn a viscous filament connecting anchor a and anchor b. */
  spawn(a, b, {
    color = [1.0, 0.78, 0.26], opacity = 0.85,
    radius = 0.0022, maxLen = 0.14, sag = 0.018, life = 9,
  } = {}) {
    if (!evalAnchor(a, _a) || !evalAnchor(b, _b)) return null;
    if (this.strands.length >= MAX_STRANDS) this.strands.shift();
    const mid = _a.clone().add(_b).multiplyScalar(0.5);
    const strand = {
      a, b, color: new Color().setRGB(color[0], color[1], color[2]), opacity,
      radius, restLen: Math.max(0.006, _a.distanceTo(_b)), maxLen, sag, life, age: 0,
      mid, midVel: new Vector3(),
      snapped: false, snapT: 0, breakS: 0.4 + Math.random() * 0.2,
      phase: Math.random() * 6.28,
    };
    this.strands.push(strand);
    return strand;
  }

  /** Spawn a tiny falling recoil droplet at world pos */
  spawnDrop(pos, vel, color, opacity, r = 0.0022) {
    if (this.drops.length >= MAX_DROPS) this.drops.shift();
    this.drops.push({ pos: pos.clone(), vel: vel.clone(), color: color.clone(), opacity, r, age: 0 });
  }

  /** Automatic viscous stringing on heel-slip, lifting sticky feet, and separating toes */
  autoSpawn(legs, gel, medium, dt, belt = 0) {
    if (!medium || medium.stringy < 0.25) return;
    this.autoCool = Math.max(0, this.autoCool - dt);
    if (this.autoCool > 0 || this.strands.length >= MAX_STRANDS - 6) return;
    const style = {
      color: medium.gelColor || [1.0, 0.76, 0.24],
      opacity: Math.max(0.68, medium.gelOpacity || 0.78),
      radius: 0.0014 + 0.0012 * medium.stringy,
      maxLen: 0.075 + 0.10 * medium.stringy,
      sag: 0.014,
    };

    // 1. Bridge gel blobs attached to legs with the floor when lifting off
    if (gel?.blobs?.length) {
      for (const bl of gel.blobs) {
        if (!bl.attached || bl.anchor?.type !== 'leg' || bl.stringCool > 0) continue;
        if (!evalAnchor(bl.anchor, _a, _n)) continue;
        if (_a.y > 0.006 && _a.y < 0.068 && Math.random() < 0.28) {
          bl.stringCool = 1.4;
          this.spawn(bl.anchor, { type: 'world', pos: new Vector3(_a.x, 0.001, _a.z), normal: new Vector3(0, 1, 0), scrolls: true }, {
            ...style, color: bl.colorArr, radius: Math.min(0.0032, bl.radius * 0.22), maxLen: 0.145,
          });
          this.autoCool = 0.16;
          return;
        }
      }
    }

    // 2. Heel-slip & toe-box stringing inside shoes when heel lifts!
    for (const leg of legs) {
      if (!leg?.outer) continue;
      if (leg.last && leg.slip > 0.04 && leg.parts?.lining && Math.random() < 0.35) {
        // Find a heel vertex on outer layer and a nearby vertex on shoe lining/upper
        const p = leg.outer.p, n = leg.outer.n;
        let bestI = -1, bestD = 9;
        for (let i = 0; i < n; i += 7) {
          const z = p[i * 3 + 2], y = p[i * 3 + 1];
          if (z < 0.045 && y > 0.015 && y < 0.055) {
            const d = Math.abs(p[i * 3]) + Math.abs(z - 0.025);
            if (d < bestD) { bestD = d; bestI = i; }
          }
        }
        const mesh = leg.parts.lining || leg.parts.upper;
        const mp = mesh?.geometry?.attributes?.position?.array;
        if (bestI >= 0 && mp) {
          let bestJ = -1, bestJD = 9;
          for (let j = 0; j < mp.length / 3; j += 11) {
            const z = mp[j * 3 + 2], y = mp[j * 3 + 1];
            if (z < 0.048 && y > 0.006 && y < 0.032) {
              const d = Math.abs(mp[j * 3]) + Math.abs(z - 0.025);
              if (d < bestJD) { bestJD = d; bestJ = j; }
            }
          }
          if (bestJ >= 0) {
            this.spawn(
              { type: 'leg', leg, layer: leg.outer, idx: bestI },
              { type: 'part', leg, mesh, idx: bestJ },
              { ...style, radius: 0.0014, maxLen: 0.055, sag: 0.006, life: 4.5 },
            );
            this.autoCool = 0.45;
            return;
          }
        }
      }
    }
  }

  clear() {
    this.strands.length = 0;
    this.drops.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  update(dt, belt = 0) {
    const dBelt = belt - this.prevBelt;
    this.prevBelt = belt;
    const h = Math.min(Math.max(dt, 1e-4), 0.04);

    // Scroll floor anchors with the walking belt & advance strand physics
    let keep = 0;
    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      if (dBelt) {
        if (s.a.scrolls) s.a.pos.z -= dBelt;
        if (s.b.scrolls) s.b.pos.z -= dBelt;
      }
      if (!evalAnchor(s.a, _a) || !evalAnchor(s.b, _b)) continue;
      s.age += h;
      const dist = _a.distanceTo(_b);
      if (!s.snapped) {
        // Trigger Plateau-Rayleigh snap if overstretched or expired
        if (dist > s.maxLen || s.age > s.life) {
          s.snapped = true;
          s.snapT = 0;
          // Pinch off 1-2 sparkling micro-droplets near the break point
          _pt.lerpVectors(_a, _b, s.breakS);
          _pt.y -= s.sag * 4 * s.breakS * (1 - s.breakS);
          this.spawnDrop(_pt, new Vector3((Math.random() - 0.5) * 0.14, 0.08 + Math.random() * 0.1, (Math.random() - 0.5) * 0.14), s.color, s.opacity, s.radius * 0.72);
        } else {
          // Damped catenary midpoint with gravity sag + velocity inertia
          const target = _v0.lerpVectors(_a, _b, 0.5);
          const sagAmt = Math.min(0.06, s.sag * (dist / 0.07) + 0.004 * Math.sin(s.age * 4.5 + s.phase));
          target.y -= sagAmt;
          s.midVel.addScaledVector(_v1.subVectors(target, s.mid), 85 * h);
          s.midVel.multiplyScalar(Math.exp(-9.5 * h));
          s.mid.addScaledVector(s.midVel, h);
        }
      } else {
        s.snapT += h / 0.22;
        if (s.snapT >= 1) continue;
      }
      this.strands[keep++] = s;
    }
    this.strands.length = keep;

    // Update falling pinch-off droplets
    let dKeep = 0;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      d.age += h;
      d.vel.y -= 9.81 * h;
      d.pos.addScaledVector(d.vel, h);
      if (dBelt) d.pos.z -= dBelt;
      if (d.pos.y <= 0.001 || d.age > 2.2) continue;
      this.drops[dKeep++] = d;
    }
    this.drops.length = dKeep;

    // Rebuild batched vertex buffers for active strands
    const { pos, nrm, col, thin } = this;
    for (let sIdx = 0; sIdx < this.strands.length; sIdx++) {
      const s = this.strands[sIdx];
      evalAnchor(s.a, _a); evalAnchor(s.b, _b);
      const dist = Math.max(1e-4, _a.distanceTo(_b));
      const stretch = Math.max(0.5, dist / Math.max(s.restLen, 0.012));
      const nearSnap = Math.max(0, (dist / s.maxLen - 0.65) / 0.35);
      const baseV = sIdx * STRAND_V;

      // Quadratic Bezier control point matching s.mid: B(0.5) = 0.25*A + 0.5*C + 0.25*B = s.mid => C = 2*mid - 0.5*(A+B)
      _mid.copy(s.mid).multiplyScalar(2).addScaledVector(_a, -0.5).addScaledVector(_b, -0.5);

      for (let r = 0; r <= SEGS; r++) {
        let t = r / SEGS;
        let fade = 1;
        let rScale = 1;

        if (s.snapped) {
          // Recoil both halves rapidly back toward their anchors
          const u = s.snapT * s.snapT;
          if (t < s.breakS) {
            t *= (1 - u);
            rScale = 1 + 0.7 * u * (1 - t / Math.max(s.breakS, 0.05));
            fade = 1 - u;
          } else {
            t = 1 - (1 - t) * (1 - u);
            rScale = 1 + 0.7 * u * ((t - s.breakS) / Math.max(1 - s.breakS, 0.05));
            fade = 1 - u;
          }
          // Pin break gap to zero radius right at the split ring
          if (Math.abs(r / SEGS - s.breakS) < 1.1 / SEGS) rScale = 0;
        }

        const it = 1 - t;
        // Position on quadratic Bezier
        _pt.set(
          it * it * _a.x + 2 * it * t * _mid.x + t * t * _b.x,
          it * it * _a.y + 2 * it * t * _mid.y + t * t * _b.y,
          it * it * _a.z + 2 * it * t * _mid.z + t * t * _b.z,
        );
        // Tangent on quadratic Bezier
        _tan.set(
          2 * it * (_mid.x - _a.x) + 2 * t * (_b.x - _mid.x),
          2 * it * (_mid.y - _a.y) + 2 * t * (_b.y - _mid.y),
          2 * it * (_mid.z - _a.z) + 2 * t * (_b.z - _mid.z),
        );
        if (_tan.lengthSq() < 1e-10) _tan.set(0, 1, 0);
        else _tan.normalize();

        // Orthonormal frame around tangent
        if (Math.abs(_tan.y) < 0.92) _u.set(0, 1, 0).cross(_tan).normalize();
        else _u.set(1, 0, 0).cross(_tan).normalize();
        _v.crossVectors(_tan, _u).normalize();

        // Delicate glossy meniscus cones at ends + taut necking waist + Plateau-Rayleigh pearls before snap
        const endFlare = 1.45 * Math.exp(-11.0 * t) + 1.45 * Math.exp(-11.0 * (1 - t));
        const waist = 1 / Math.pow(stretch, 0.72);
        const bead = nearSnap > 0 ? 1 + 0.38 * nearSnap * Math.sin(t * 30 + s.phase) : 1;
        const rad = s.radius * 0.68 * (waist * 0.48 * bead + 0.52 * endFlare) * rScale;
        const thickNorm = Math.min(1, rad / Math.max(s.radius * 1.4, 1e-5));

        for (let k = 0; k < RAD; k++) {
          const ang = (k / RAD) * Math.PI * 2;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const nx = _u.x * ca + _v.x * sa;
          const ny = _u.y * ca + _v.y * sa;
          const nz = _u.z * ca + _v.z * sa;
          const vi = baseV + r * RAD + k;
          const v3 = vi * 3, v4 = vi * 4;
          pos[v3] = _pt.x + nx * rad;
          pos[v3 + 1] = _pt.y + ny * rad;
          pos[v3 + 2] = _pt.z + nz * rad;
          nrm[v3] = nx; nrm[v3 + 1] = ny; nrm[v3 + 2] = nz;
          col[v4] = s.color.r; col[v4 + 1] = s.color.g; col[v4 + 2] = s.color.b; col[v4 + 3] = s.opacity * fade;
          thin[vi] = thickNorm;
        }
      }
    }

    // Write falling droplets at the end of the strand range (compact draw call: draw active strands + collapse unused gap? Better: collapse unused strand slots to degenerate or draw via separate drops geometry — wait: we can zero-radius unused strands between active and drops, OR simply pack drops right after MAX_STRANDS and zero out inactive strand vertices if drops > 0)
    if (this.drops.length > 0) {
      // Zero unused strand slots cleanly so one single draw call covers strands + drops
      for (let sIdx = this.strands.length; sIdx < MAX_STRANDS; sIdx++) {
        const start = sIdx * STRAND_V * 3;
        pos.fill(0, start, start + STRAND_V * 3);
      }
      const dBase = MAX_STRANDS * STRAND_V;
      const dirs = [[0, 1.35, 0], [0, -1.1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]];
      for (let dIdx = 0; dIdx < this.drops.length; dIdx++) {
        const d = this.drops[dIdx];
        for (let k = 0; k < 6; k++) {
          const vi = dBase + dIdx * 6 + k, v3 = vi * 3, v4 = vi * 4;
          const [dx, dy, dz] = dirs[k];
          pos[v3] = d.pos.x + dx * d.r; pos[v3 + 1] = d.pos.y + dy * d.r; pos[v3 + 2] = d.pos.z + dz * d.r;
          const l = Math.hypot(dx, dy, dz) || 1;
          nrm[v3] = dx / l; nrm[v3 + 1] = dy / l; nrm[v3 + 2] = dz / l;
          col[v4] = d.color.r; col[v4 + 1] = d.color.g; col[v4 + 2] = d.color.b; col[v4 + 3] = d.opacity;
          thin[vi] = 1;
        }
      }
      this.geometry.setDrawRange(0, MAX_STRANDS * STRAND_I + this.drops.length * 24);
    } else {
      this.geometry.setDrawRange(0, this.strands.length * STRAND_I);
    }

    if (this.strands.length > 0 || this.drops.length > 0) {
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.normal.needsUpdate = true;
      this.geometry.attributes.aCol.needsUpdate = true;
      this.geometry.attributes.aThin.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
