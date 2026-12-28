import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage,
  Mesh, ShaderMaterial, Vector3,
} from 'three';

const MAX_STRANDS = 64;   // unified pool for both two-anchor catenary loops & single-anchor vertical hanging pendants
const SEGS = 22;          // smooth catenary / pendant rings along each filament
const RAD = 12;           // smooth round cross section per ring (zero polygonal facets even in macro close-up!)
const RING_V = RAD;
const STRAND_V = (SEGS + 1) * RING_V;
const STRAND_I = SEGS * RAD * 6;
const MAX_DROPS = 32;

const _p = new Vector3(), _n = new Vector3(), _v0 = new Vector3(), _v1 = new Vector3();
const _a = new Vector3(), _b = new Vector3(), _mid = new Vector3(), _tan = new Vector3();
const _u = new Vector3(), _v = new Vector3(), _pt = new Vector3(), _nm = new Vector3();

/** Evaluate any dynamic surface anchor into world-space position and outward normal.
 *  Supports world/pointer points, skinned leg surfaces, worn shoe parts, and standalone solid shoe meshes! */
export function evalAnchor(anc, outPos, outNrm) {
  if (!anc) return false;
  if (anc.type === 'world' || anc.type === 'pointer') {
    outPos.copy(anc.pos);
    if (outNrm) outNrm.copy(anc.normal || _nm.set(0, 1, 0));
    return true;
  }
  if (anc.type === 'mesh') {
    const { mesh, idx, bary } = anc;
    if (!mesh?.geometry || !mesh.visible) return false;
    const pos = mesh.geometry.attributes.position?.array;
    const nrm = mesh.geometry.attributes.normal?.array;
    if (!pos) return false;
    let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0;
    const addV = (vi, w) => {
      const k = vi * 3;
      px += pos[k] * w; py += pos[k + 1] * w; pz += pos[k + 2] * w;
      if (nrm) { nx += nrm[k] * w; ny += nrm[k + 1] * w; nz += nrm[k + 2] * w; }
    };
    if (bary) { addV(idx[0], bary[0]); addV(idx[1], bary[1]); addV(idx[2], bary[2]); }
    else addV(idx, 1);
    mesh.updateWorldMatrix(true, false);
    outPos.set(px, py, pz).applyMatrix4(mesh.matrixWorld);
    if (outNrm) {
      if (nrm) outNrm.set(nx, ny, nz).transformDirection(mesh.matrixWorld).normalize();
      else outNrm.set(0, 1, 0);
      if (anc.flipNormal) outNrm.negate();
    }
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
    const lobes = leg.lobes, lobeU = leg.U?.uLobe?.value, lobeA = leg.U?.uLobeA?.value;
    const useLobes = !!(lobes && lobeU && lobeA && mesh !== leg.parts?.sole && mesh !== leg.parts?.heel && mesh !== leg.parts?.rainbag);
    let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0;
    const addV = (vi, w) => {
      const k = vi * 3;
      let x = pos[k], y = pos[k + 1], z = pos[k + 2];
      let ux = nrm[k], uy = nrm[k + 1], uz = nrm[k + 2];
      if (useLobes) {
        const dx0 = x, dy0 = y - hy - 0.012;
        const dl = Math.hypot(dx0, dy0) || 1;
        const drx = dx0 / dl, dry = dy0 / dl;
        let shift = 0;
        for (let li = 0; li < 4; li++) {
          const a = lobeA[li];
          if (!a) continue;
          const L = lobeU[li];
          const qx = x - L.x, qy = y - L.y, qz = z - L.z;
          shift += a * Math.exp(-(qx * qx + qy * qy + qz * qz) / L.w);
        }
        x += drx * shift; y += dry * shift;
      }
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
    if (outNrm) {
      outNrm.set(nx, ny, nz).transformDirection(mesh.matrixWorld).normalize();
      if (anc.flipNormal) outNrm.negate();
    }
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
    float fres = 0.04 + 0.96 * pow(1.0 - ndv, 3.1);
    vec3 R = reflect(-V, N);

    vec3 L1 = normalize(vec3(0.30, 0.92, 0.25));
    vec3 L2 = normalize(vec3(-0.66, 0.54, -0.52));
    vec3 L3 = normalize(vec3(0.35, 0.16, 0.92));
    float spec1 = pow(max(dot(R, L1), 0.0), 280.0) * 4.8;
    float spec2 = pow(max(dot(R, L2), 0.0), 100.0) * 1.1;
    float spec3 = pow(max(dot(R, L3), 0.0), 185.0) * 3.0;
    float glint = pow(max(dot(R, L1), 0.0), 700.0) * 6.0;
    float wrap = 0.54 + 0.46 * max(dot(N, L1), 0.0);

    float thick = clamp(vThin, 0.0, 1.0);
    vec3 tint = vCol.rgb;
    float milk = smoothstep(0.62, 0.88, dot(tint, vec3(0.3, 0.5, 0.2)));

    // Subtle underside refraction darkening on plump hanging teardrop bulbs (N.y < 0)
    float underShade = smoothstep(0.12, -0.62, N.y) * smoothstep(0.32, 0.95, thick) * 0.28;

    // Warm creamy-ivory opalescent viscous thread (glassy translucent waist -> creamy luminous meniscus & bulb, Ref 0-9!)
    vec3 pearlCore = mix(vec3(0.84, 0.80, 0.75), tint * 1.04, 0.35 + 0.65 * wrap) * (1.0 - underShade)
                   + vec3(1.0, 0.98, 0.94) * pow(1.0 - ndv, 2.0) * 0.24;
    vec3 jewelDeep = tint * mix(vec3(0.52), tint * 0.68, 0.5);
    vec3 jewelCore = mix(tint * 0.58, jewelDeep, 1.0 - ndv) * (0.55 + 0.45 * wrap) * (1.0 - underShade)
                   + tint * pow(max(dot(-V, normalize(L1 + N * 0.48)), 0.0), 2.4) * 0.65;
    vec3 core = mix(jewelCore, pearlCore, milk);

    // Pure-white dielectric wet highlight spine + sparkling pinpoint catchlights
    vec3 sheen = vec3(1.0, 0.995, 0.985) * (spec1 + spec2 * 0.8 + spec3 + glint)
               + mix(vec3(0.95, 0.98, 1.0), tint, 0.18 * (1.0 - milk)) * fres * 0.88;
    vec3 col = core + sheen;

    float baseA = mix(0.22, 0.82, smoothstep(0.06, 0.90, thick) * (0.55 + 0.45 * (1.0 - ndv * 0.45)));
    float alpha = clamp(vCol.a * baseA + fres * 0.46 + clamp(spec1 + spec3 + glint, 0.0, 1.0) * 0.92, 0.16, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * 3D Viscous Filament & Hanging Pendant Engine (拉丝 + 悬垂液滴).
 * Renders up to 64 dynamic two-anchor U-shaped catenary loops AND vertical hanging pendant icicles
 * in a single draw call (depthWrite: true so DOF keeps hanging strands razor-sharp!).
 */
export class Strings {
  constructor() {
    this.strands = [];
    this.drops = [];
    this.prevBelt = 0;
    this.autoCool = 0;

    const totalV = MAX_STRANDS * STRAND_V + MAX_DROPS * 6;
    const totalI = MAX_STRANDS * STRAND_I + MAX_DROPS * 24;
    this.pos = new Float32Array(totalV * 3);
    this.nrm = new Float32Array(totalV * 3);
    this.col = new Float32Array(totalV * 4);
    this.thin = new Float32Array(totalV);
    const idx = new Uint32Array(totalI);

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
      transparent: true, depthWrite: true, side: DoubleSide,
    });
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.userData.noAO = true;
  }

  get active() { return this.strands.length > 0 || this.drops.length > 0; }

  /** Spawn a two-anchor viscous catenary loop / filament connecting anchor a and anchor b. */
  spawn(a, b, {
    color = [0.985, 0.968, 0.925], opacity = 0.78,
    radius = 0.0020, maxLen = 0.16, sag = 0.020, life = 13,
  } = {}) {
    if (!evalAnchor(a, _a) || !evalAnchor(b, _b)) return null;
    if (this.strands.length >= MAX_STRANDS) this.strands.shift();
    const mid = _a.clone().add(_b).multiplyScalar(0.5);
    mid.y -= sag * 0.5;
    const strand = {
      kind: 'bridge',
      a, b, color: new Color().setRGB(color[0], color[1], color[2]), colorArr: color.slice(), opacity,
      radius, restLen: Math.max(0.006, _a.distanceTo(_b)), maxLen, sag, life, age: 0,
      mid, midOff: new Vector3(), midVel: new Vector3(), lastCenter: _a.clone().add(_b).multiplyScalar(0.5),
      snapped: false, snapT: 0, breakS: 0.42 + Math.random() * 0.16,
      phase: Math.random() * 6.28,
    };
    this.strands.push(strand);
    return strand;
  }

  /**
   * Spawn a single-anchor vertical hanging viscous pendant drip (Ref 2, 3, 4, 7/8):
   * flared wet meniscus root -> slender glistening neck -> plump swaying teardrop bulb at the bottom tip!
   */
  spawnPendant(a, {
    color = [0.985, 0.968, 0.925], opacity = 0.80,
    radius = 0.0018, length = 0.044, life = 13,
  } = {}) {
    if (!evalAnchor(a, _a, _n)) return null;
    if (_a.y < 0.020) return null;
    for (const s of this.strands) {
      if (s.kind === 'pendant' && !s.snapped && evalAnchor(s.a, _v0) && _v0.distanceTo(_a) < 0.011) return null;
    }
    if (this.strands.length >= MAX_STRANDS) this.strands.shift();
    const maxClear = Math.max(0.014, _a.y - 0.006);
    const targetLen = Math.min(length, maxClear);
    const tip = _a.clone();
    tip.y -= 0.008;
    const strand = {
      kind: 'pendant',
      a, b: null, color: new Color().setRGB(color[0], color[1], color[2]), colorArr: color.slice(), opacity,
      radius, len: 0.008, targetLen, life, age: 0,
      tip, sway: new Vector3(), tipVel: new Vector3(), lastAnc: _a.clone(),
      bulb: 0.90 + Math.random() * 0.38,
      snapped: false, snapT: 0, pinched: false,
      phase: Math.random() * 6.28,
    };
    this.strands.push(strand);
    return strand;
  }

  /** Spawn a tiny falling recoil/pinch-off droplet at world pos */
  spawnDrop(pos, vel, color, opacity, r = 0.0022, colorArr = null) {
    if (this.drops.length >= MAX_DROPS) this.drops.shift();
    const arr = colorArr ? colorArr.slice() : [color.r, color.g, color.b];
    this.drops.push({ pos: pos.clone(), vel: vel.clone(), color: color.clone(), colorArr: arr, opacity, r, age: 0 });
  }

  /** Automatic viscous stringing: floor liftoff bridges, foot-to-shoe vertical columns & heel-slip filaments */
  autoSpawn(legs, gel, medium, dt, belt = 0) {
    const hasStringyGel = gel?.rivulets?.some((r) => r.st.stringy > 0.45) || gel?.blobs?.some((b) => b.st?.stringy > 0.45);
    if ((!medium || medium.stringy < 0.25) && !hasStringyGel) return;
    this.autoCool = Math.max(0, this.autoCool - dt);
    if (this.autoCool > 0 || this.strands.length >= MAX_STRANDS - 8) return;
    const style = {
      color: medium?.gelColor || [0.985, 0.968, 0.925],
      opacity: Math.max(0.74, medium?.gelOpacity || 0.78),
      radius: 0.0014 + 0.0011 * (medium?.stringy ?? 0.85),
      maxLen: 0.08 + 0.10 * (medium?.stringy ?? 0.85),
      sag: 0.018,
    };

    // 1. Bridge gel blobs attached to legs with the floor ONLY during low sole liftoff (snaps cleanly, never drags off a swinging shin!)
    if (gel?.blobs?.length) {
      for (const bl of gel.blobs) {
        if (!bl.attached || bl.anchor?.type !== 'leg' || bl.stringCool > 0) continue;
        if (!evalAnchor(bl.anchor, _a, _n)) continue;
        if (_a.y > 0.005 && _a.y < 0.040 && _n.y < -0.15 && Math.random() < 0.25) {
          bl.stringCool = 1.6;
          this.spawn(bl.anchor, { type: 'world', pos: new Vector3(_a.x, 0.001, _a.z), normal: new Vector3(0, 1, 0), scrolls: true }, {
            ...style, color: bl.colorArr, opacity: Math.min(0.84, bl.opacity + 0.08),
            radius: Math.min(0.0024, bl.radius * 0.28), maxLen: 0.085, sag: 0.008, life: 4.0,
          });
          this.autoCool = 0.22;
          return;
        }
      }
    }

    // 2. Heel-slip stringing inside shoes when heel lifts!
    if (medium && medium.stringy >= 0.25) {
      for (const leg of legs) {
        if (!leg?.outer) continue;
        if (leg.last && leg.slip > 0.04 && (leg.parts?.lining || leg.parts?.upper) && Math.random() < 0.35) {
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
  }

  clear() {
    this.strands.length = 0;
    this.drops.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  update(dt, belt = 0, { takenOff = null, onDropFloor = null } = {}) {
    const dBelt = belt - this.prevBelt;
    this.prevBelt = belt;
    const h = Math.min(Math.max(dt, 1e-4), 0.04);

    let keep = 0;
    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      if (dBelt) {
        if (s.a.scrolls) s.a.pos.z -= dBelt;
        if (s.b?.scrolls) s.b.pos.z -= dBelt;
      }
      if (s.kind === 'pendant') {
        if (!evalAnchor(s.a, _a, _n)) continue;
        s.age += h;
        const maxClear = Math.max(0.012, _a.y - 0.005);
        const wantLen = Math.min(s.targetLen, maxClear);
        if (!s.snapped) {
          // Track anchor displacement in local coordinates so walking NEVER flings droplets off and snaps them back!
          _v1.subVectors(_a, s.lastAnc);
          const ancSpeed = _v1.length() / h;
          s.len += (wantLen - s.len) * Math.min(1, h * 0.95);
          // Fast limb swing cleanly shears off the hanging droplet into a free falling drop instead of stretching a floating tentacle
          if (ancSpeed > 0.85 && s.len > 0.010) {
            const dropVel = _v1.clone().divideScalar(h).multiplyScalar(0.35);
            dropVel.y = Math.min(dropVel.y, -0.05);
            this.spawnDrop(s.tip, dropVel, s.color, s.opacity, s.radius * 1.15, s.colorArr);
            s.snapped = true;
            s.snapT = 0;
          } else {
            // Bounded anchor-relative pendulum sway (max 7 mm horizontal lag, critically damped)
            s.sway.addScaledVector(_v1, -0.22);
            const targetSwayX = Math.sin(s.age * 2.0 + s.phase) * 0.0010;
            const targetSwayZ = Math.cos(s.age * 1.6 + s.phase) * 0.0010;
            s.tipVel.x += (targetSwayX - s.sway.x) * 140 * h;
            s.tipVel.y += (0 - s.sway.y) * 140 * h;
            s.tipVel.z += (targetSwayZ - s.sway.z) * 140 * h;
            s.tipVel.multiplyScalar(Math.exp(-18 * h));
            s.sway.addScaledVector(s.tipVel, h);
            const maxSway = Math.min(0.007, s.len * 0.24);
            const horiz = Math.hypot(s.sway.x, s.sway.z);
            if (horiz > maxSway) {
              const sc = maxSway / horiz;
              s.sway.x *= sc; s.sway.z *= sc;
              s.tipVel.x *= 0.4; s.tipVel.z *= 0.4;
            }
            s.sway.y = Math.max(-0.004, Math.min(0.004, s.sway.y));
            s.tip.set(_a.x + s.sway.x, Math.max(0.003, _a.y - s.len + s.sway.y), _a.z + s.sway.z);

            // Pinch off a falling droplet once mature (lands into takenOff shoe pool OR spawns a glossy floor puddle!)
            if (!s.pinched && s.age > s.life * 0.48 && s.len > 0.020) {
              s.pinched = true;
              this.spawnDrop(s.tip, new Vector3(s.tipVel.x * 0.25, -0.04, s.tipVel.z * 0.25), s.color, s.opacity, s.radius * 1.25, s.colorArr);
              s.len *= 0.48;
              s.targetLen *= 0.68;
              s.bulb *= 0.78;
            }
            if (s.age > s.life || _a.y < 0.012 || _n.y > 0.15) {
              s.snapped = true;
              s.snapT = 0;
            }
          }
        } else {
          s.snapT += h / 0.22;
          if (s.snapT >= 1) continue;
          s.tip.set(_a.x + s.sway.x, Math.max(0.003, _a.y - s.len + s.sway.y), _a.z + s.sway.z);
        }
        s.lastAnc.copy(_a);
        this.strands[keep++] = s;
        continue;
      }

      if (!evalAnchor(s.a, _a) || !evalAnchor(s.b, _b)) continue;
      s.age += h;
      const dist = _a.distanceTo(_b);
      _v0.lerpVectors(_a, _b, 0.5);
      const sagAmt = Math.min(0.055, s.sag * Math.max(0.65, dist / 0.065) + 0.0020 * Math.sin(s.age * 3.2 + s.phase));
      const baseMidY = Math.max(0.003, _v0.y - sagAmt);
      if (!s.snapped) {
        if (dist > s.maxLen || s.age > s.life) {
          s.snapped = true;
          s.snapT = 0;
          _pt.lerpVectors(_a, _b, s.breakS);
          _pt.y -= s.sag * 4 * s.breakS * (1 - s.breakS);
          this.spawnDrop(_pt, new Vector3((Math.random() - 0.5) * 0.10, 0.05 + Math.random() * 0.06, (Math.random() - 0.5) * 0.10), s.color, s.opacity, s.radius * 0.85, s.colorArr);
        } else {
          // Anchor-relative bounded sag offset: rides rigidly with moving endpoints with only subtle (<= 8 mm) physical sway!
          _v1.subVectors(_v0, s.lastCenter);
          s.midOff.addScaledVector(_v1, -0.20);
          s.midVel.addScaledVector(s.midOff, -160 * h);
          s.midVel.multiplyScalar(Math.exp(-20 * h));
          s.midOff.addScaledVector(s.midVel, h);
          const offLen = s.midOff.length();
          const maxOff = Math.min(0.008, dist * 0.18 + 0.002);
          if (offLen > maxOff) {
            s.midOff.multiplyScalar(maxOff / offLen);
            s.midVel.multiplyScalar(0.4);
          }
          s.mid.set(_v0.x + s.midOff.x, Math.max(0.003, baseMidY + s.midOff.y), _v0.z + s.midOff.z);
        }
      } else {
        s.snapT += h / 0.22;
        if (s.snapT >= 1) continue;
        s.mid.set(_v0.x + s.midOff.x * (1 - s.snapT), Math.max(0.003, baseMidY), _v0.z + s.midOff.z * (1 - s.snapT));
      }
      s.lastCenter.copy(_v0);
      this.strands[keep++] = s;
    }
    this.strands.length = keep;

    // Update falling pinch-off droplets -> deposit into solid shoes OR spawn glossy floor puddles!
    let dKeep = 0;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      d.age += h;
      d.vel.y -= 9.81 * h;
      d.pos.addScaledVector(d.vel, h);
      if (dBelt) d.pos.z -= dBelt;
      if (takenOff && takenOff.hitTestDrop(d.pos, d.colorArr, d.opacity, 0.42) >= 0) continue;
      if (d.pos.y <= 0.0018) {
        onDropFloor?.(d);
        continue;
      }
      if (d.age > 2.2) continue;
      this.drops[dKeep++] = d;
    }
    this.drops.length = dKeep;

    const { pos, nrm, col, thin } = this;
    for (let sIdx = 0; sIdx < this.strands.length; sIdx++) {
      const s = this.strands[sIdx];
      const baseV = sIdx * STRAND_V;

      if (s.kind === 'pendant') {
        evalAnchor(s.a, _a, _n);
        const recoil = s.snapped ? (1 - s.snapT * s.snapT) : 1;
        _b.lerpVectors(_a, s.tip, recoil);
        _mid.lerpVectors(_a, _b, 0.45).addScaledVector(_n, 0.0022 * recoil);
        const fade = s.snapped ? (1 - s.snapT) : Math.min(1, s.age * 5);

        for (let r = 0; r <= SEGS; r++) {
          const t = r / SEGS;
          const it = 1 - t;
          _pt.set(
            it * it * _a.x + 2 * it * t * _mid.x + t * t * _b.x,
            it * it * _a.y + 2 * it * t * _mid.y + t * t * _b.y,
            it * it * _a.z + 2 * it * t * _mid.z + t * t * _b.z,
          );
          _tan.set(
            2 * it * (_mid.x - _a.x) + 2 * t * (_b.x - _mid.x),
            2 * it * (_mid.y - _a.y) + 2 * t * (_b.y - _mid.y),
            2 * it * (_mid.z - _a.z) + 2 * t * (_b.z - _mid.z),
          );
          if (_tan.lengthSq() < 1e-10) _tan.set(0, -1, 0);
          else _tan.normalize();

          if (Math.abs(_tan.y) < 0.92) _u.set(0, 1, 0).cross(_tan).normalize();
          else _u.set(1, 0, 0).cross(_tan).normalize();
          _v.crossVectors(_tan, _u).normalize();

          const rootFlare = 2.45 * Math.exp(-13.5 * t);
          const neck = 0.34 * (1 + 0.18 * Math.sin(t * 22 + s.phase));
          const bulb = s.bulb * 1.52 * Math.exp(-(((t - 0.88) / 0.09) ** 2));
          const tipCap = t > 0.93 ? Math.sqrt(Math.max(0, 1 - ((t - 0.93) / 0.07) ** 2)) : 1;
          const rad = s.radius * (rootFlare + neck + bulb) * tipCap;
          const tipTilt = t > 0.88 ? Math.min(1, (t - 0.88) / 0.12) * 0.84 : (t < 0.12 ? -0.45 * (1 - t / 0.12) : 0);
          const thickNorm = Math.min(1, (rad / Math.max(s.radius * 1.55, 1e-5)) * 0.85 + (bulb > 0.3 ? 0.25 : 0));

          for (let k = 0; k < RAD; k++) {
            const ang = (k / RAD) * Math.PI * 2;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            let nx = _u.x * ca + _v.x * sa;
            let ny = _u.y * ca + _v.y * sa;
            let nz = _u.z * ca + _v.z * sa;
            const vi = baseV + r * RAD + k;
            const v3 = vi * 3, v4 = vi * 4;
            pos[v3] = _pt.x + nx * rad;
            pos[v3 + 1] = _pt.y + ny * rad;
            pos[v3 + 2] = _pt.z + nz * rad;
            if (tipTilt) {
              nx += _tan.x * tipTilt; ny += _tan.y * tipTilt; nz += _tan.z * tipTilt;
              const nl = Math.hypot(nx, ny, nz) || 1;
              nx /= nl; ny /= nl; nz /= nl;
            }
            nrm[v3] = nx; nrm[v3 + 1] = ny; nrm[v3 + 2] = nz;
            col[v4] = s.color.r; col[v4 + 1] = s.color.g; col[v4 + 2] = s.color.b; col[v4 + 3] = s.opacity * fade;
            thin[vi] = thickNorm;
          }
        }
        continue;
      }

      evalAnchor(s.a, _a); evalAnchor(s.b, _b);
      const dist = Math.max(1e-4, _a.distanceTo(_b));
      const stretch = Math.max(0.5, dist / Math.max(s.restLen, 0.012));
      const nearSnap = Math.max(0, (dist / s.maxLen - 0.65) / 0.35);
      _mid.copy(s.mid).multiplyScalar(2).addScaledVector(_a, -0.5).addScaledVector(_b, -0.5);

      for (let r = 0; r <= SEGS; r++) {
        let t = r / SEGS;
        let fade = 1;
        let rScale = 1;

        if (s.snapped) {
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
          if (Math.abs(r / SEGS - s.breakS) < 1.1 / SEGS) rScale = 0;
        }

        const it = 1 - t;
        _pt.set(
          it * it * _a.x + 2 * it * t * _mid.x + t * t * _b.x,
          it * it * _a.y + 2 * it * t * _mid.y + t * t * _b.y,
          it * it * _a.z + 2 * it * t * _mid.z + t * t * _b.z,
        );
        _tan.set(
          2 * it * (_mid.x - _a.x) + 2 * t * (_b.x - _mid.x),
          2 * it * (_mid.y - _a.y) + 2 * t * (_b.y - _mid.y),
          2 * it * (_mid.z - _a.z) + 2 * t * (_b.z - _mid.z),
        );
        if (_tan.lengthSq() < 1e-10) _tan.set(0, 1, 0);
        else _tan.normalize();

        if (Math.abs(_tan.y) < 0.92) _u.set(0, 1, 0).cross(_tan).normalize();
        else _u.set(1, 0, 0).cross(_tan).normalize();
        _v.crossVectors(_tan, _u).normalize();

        const endFlare = 1.75 * Math.exp(-10.5 * t) + 1.75 * Math.exp(-10.5 * (1 - t));
        const troughPool = s.sag > 0.015 ? 0.48 * Math.exp(-(((t - 0.5) / 0.16) ** 2)) : 0;
        const waist = 1 / Math.pow(stretch, 0.68);
        const bead = nearSnap > 0 ? 1 + 0.38 * nearSnap * Math.sin(t * 30 + s.phase) : 1;
        const rad = s.radius * 0.66 * (waist * 0.46 * bead + 0.52 * endFlare + troughPool) * rScale;
        const thickNorm = Math.min(1, rad / Math.max(s.radius * 1.35, 1e-5));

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

    if (this.drops.length > 0) {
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
