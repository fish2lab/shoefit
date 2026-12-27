import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage,
  Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion,
  ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { evalAnchor } from './strings.js';

const MAX_JETS = 8;
const J_SEGS = 20;
const J_RAD = 10;
const JET_V = (J_SEGS + 1) * J_RAD;
const JET_I = J_SEGS * J_RAD * 6;
const MAX_SPLATS = 96;
const MAX_SPARKS = 48;

const G_JET = 9.81;
const UP = new Vector3(0, 1, 0);
const _p = new Vector3(), _n = new Vector3(), _v = new Vector3(), _tan = new Vector3();
const _u = new Vector3(), _w = new Vector3(), _t1 = new Vector3(), _t2 = new Vector3();
const _pt = new Vector3(), _sc = new Vector3(), _q = new Quaternion(), _m = new Matrix4();

/** Preset liquid styles for the single-shot ~2 mL squirt jet tool. */
export const GEL_STYLES = {
  clear: { name: '晶透清水', color: [0.84, 0.95, 1.0],  opacity: 0.44, slump: 0.92, stringy: 0.15, soakId: 'water' },
  jelly: { name: '樱花啫喱', color: [1.0, 0.42, 0.66],  opacity: 0.68, slump: 0.46, stringy: 0.92, soakId: 'jelly' },
  honey: { name: '琥珀蜂蜜', color: [0.95, 0.46, 0.03], opacity: 0.78, slump: 0.58, stringy: 1.00, soakId: 'honey' },
  cream: { name: '丝滑乳液', color: [0.98, 0.96, 0.91], opacity: 0.90, slump: 0.36, stringy: 0.68, soakId: 'jelly' },
  ink:   { name: '蓝黑墨水', color: [0.03, 0.08, 0.28], opacity: 0.88, slump: 0.88, stringy: 0.25, soakId: 'ink'   },
};

/* ---------------- Shader 1: Continuous Sleek ~2 mL Tubular Liquid Jet Stream ---------------- */
const JET_VERT = /* glsl */`
  attribute vec4 aCol;
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vCol;
  void main() {
    vCol = aCol;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWPos = wp.xyz;
    vWNrm = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const JET_FRAG = /* glsl */`
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vCol;
  void main() {
    vec3 N = normalize(vWNrm);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = max(dot(N, V), 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - ndv, 3.0);
    vec3 R = reflect(-V, N);

    vec3 L1 = normalize(vec3(0.30, 0.92, 0.24));
    vec3 L2 = normalize(vec3(0.35, 0.14, 0.92));
    vec3 L3 = normalize(vec3(-0.68, 0.52, -0.52));
    float sp1 = pow(max(dot(R, L1), 0.0), 220.0) * 4.5;
    float sp2 = pow(max(dot(R, L2), 0.0), 120.0) * 2.6;
    float sp3 = pow(max(dot(R, L3), 0.0), 80.0) * 1.1;
    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.55)), 0.0), 2.4) * 1.1;

    vec3 tint = vCol.rgb;
    float isOpaque = smoothstep(0.84, 0.94, vCol.a);
    vec3 clearBody = tint * (0.35 + 0.55 * (1.0 - ndv)) + tint * caustic * 0.65;
    vec3 opaqueBody = tint * (0.55 + 0.45 * max(dot(N, L1), 0.0));
    vec3 col = mix(clearBody, opaqueBody, isOpaque)
             + vec3(1.0, 0.99, 0.97) * (sp1 + sp2 + sp3)
             + mix(vec3(0.92, 0.97, 1.0), tint, 0.28) * fres * 0.95;

    float alpha = mix(vCol.a * (0.30 + 0.68 * (1.0 - ndv)), vCol.a, isOpaque);
    alpha = clamp(alpha + fres * 0.52 + clamp(sp1 + sp2, 0.0, 1.0) * 0.85, 0.18, 0.97);
    gl_FragColor = vec4(col, alpha);
  }
`;

/* ---------------- Shader 2: Ultra-Thin Glossy Surface Splash & Gravity Runlet ---------------- */
const SPLAT_VERT = /* glsl */`
  attribute vec4 aTint;
  attribute vec4 aState; // x: splat progress (0=micro spark, 1=flat wet splash), y: runlet slump, z: seed, w: irregular amp
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vTint;
  varying float vThick;
  varying float vSplat;
  varying float vEdge;

  vec3 deform(vec3 p, vec4 st) {
    float sp = st.x;
    float yFlat = mix(p.y, max(p.y, -0.02) * 0.55 + 0.015, sp);
    float rXZ = length(p.xz);
    float ang = atan(p.z, p.x);
    float tail = mix(1.0, 0.66 + 0.42 * smoothstep(-0.9, 0.7, p.x), sp);
    float rip = 1.0 + st.w * sp * (
      0.16 * sin(ang * 2.0 + st.z) +
      0.11 * sin(ang * 4.0 + st.z * 1.7) +
      0.06 * cos(ang * 6.0 - st.z)
    ) * smoothstep(0.18, 0.96, rXZ);
    vec3 q = vec3(p.x * rip, yFlat, p.z * rip * tail);
    // Delicate gravity runlet elongation along local +X (downward slope)
    float run = st.y * sp;
    q.x += run * smoothstep(-0.35, 0.95, p.x) * (0.35 + 0.65 * smoothstep(-0.01, 0.55, q.y));
    q.y *= 1.0 + 0.22 * clamp(run * 0.35, 0.0, 1.0) * smoothstep(0.25, 0.95, p.x);
    return q;
  }

  void main() {
    vTint = aTint;
    vSplat = aState.x;
    vec3 p = deform(position, aState);
    vec3 n0 = normalize(position);
    vec3 tA = normalize(abs(n0.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), n0) : cross(vec3(1.0, 0.0, 0.0), n0));
    vec3 tB = cross(n0, tA);
    float eps = 0.04;
    vec3 dA = deform(normalize(position + tA * eps), aState) - p;
    vec3 dB = deform(normalize(position + tB * eps), aState) - p;
    vec3 nLoc = normalize(cross(dA, dB));
    if (dot(nLoc, n0) < 0.0) nLoc = -nLoc;

    vThick = smoothstep(0.0, 0.52, p.y);
    vEdge = smoothstep(0.45, 0.98, length(position.xz));
    vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
    vWPos = wp.xyz;
    vWNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * nLoc);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SPLAT_FRAG = /* glsl */`
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vTint;
  varying float vThick;
  varying float vSplat;
  varying float vEdge;

  void main() {
    vec3 N = normalize(vWNrm);
    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = max(dot(N, V), 0.0);
    float fres = pow(1.0 - ndv, 3.2);
    float rim = pow(1.0 - ndv, 1.55);
    vec3 R = reflect(-V, N);

    vec3 L1 = normalize(vec3(0.30, 0.92, 0.24));
    vec3 L2 = normalize(vec3(-0.70, 0.50, -0.50));
    vec3 L3 = normalize(vec3(0.35, 0.14, 0.92));
    float spec1 = pow(max(dot(R, L1), 0.0), 300.0) * 5.0;
    float spec2 = pow(max(dot(R, L2), 0.0), 110.0) * 1.1;
    float spec3 = pow(max(dot(R, L3), 0.0), 170.0) * 2.8;
    float card = pow(max(dot(R, L1), 0.0), 32.0) * 0.30 + pow(max(dot(R, L3), 0.0), 26.0) * 0.24;

    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.55)), 0.0), 2.6) * 1.15;
    vec3 tint = vTint.rgb;
    vec3 deepTint = tint * mix(vec3(0.58), tint * 0.72, 0.5);
    float isOpaque = smoothstep(0.84, 0.94, vTint.a);
    vec3 clearCol = mix(tint * 0.45, deepTint, rim * 0.75 + vEdge * 0.32) + tint * caustic * 0.72;
    vec3 opaqueCol = tint * (0.54 + 0.46 * max(dot(N, L1), 0.0));
    vec3 baseCol = mix(clearCol, opaqueCol, isOpaque) * mix(0.65, 1.0, smoothstep(0.0, 0.25, vThick));

    vec3 specCol = vec3(1.0, 0.99, 0.98) * (spec1 + spec2 + spec3) + mix(vec3(0.95, 0.98, 1.0), tint, 0.24) * (fres * 1.1 + card);
    vec3 col = baseCol + specCol;

    float clearA = mix(vTint.a * 0.24, min(0.86, vTint.a * 0.92), rim * 0.70 + vEdge * 0.36);
    float alpha = mix(clearA, vTint.a * (0.72 + 0.28 * vThick), isOpaque);
    float feather = 1.0 - smoothstep(0.84, 1.0, vEdge) * 0.48 * vSplat;
    alpha = clamp((alpha + fres * 0.52 + clamp(spec1 + spec3, 0.0, 1.0) * 0.88) * feather, 0.06, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * High-performance Single-Shot ~2 mL Liquid Jet & Wet Splash System.
 * Zero per-frame mesh raycasting (< 0.12 ms/frame CPU, 2 draw calls total):
 *  - Each click launches ONE coherent ~2 mL arched liquid column (~3.8 mm dia x ~16 cm long)
 *    rendered as a continuous smooth tubular mesh gliding along an exact ballistic parabola.
 *  - Impact lands directly on the already-picked surface anchor (or floor), pours ~2 mL into
 *    Soak when active, and spawns 1 sleek thin wet splash patch + 2 delicate gravity runlets +
 *    6 tiny sparkling ballistic splash micro-droplets + optional viscous filaments.
 */
export class GelSystem {
  constructor() {
    this.jets = [];
    this.splats = [];
    this.sparks = [];
    this.blobs = this.splats; // compatibility alias for Strings.autoSpawn & QA
    this.prevBelt = 0;

    this.group = new Group();
    this.mesh = this.group; // compatibility alias for main.js scene.add

    // 1. Batched continuous tubular jet geometry (1 draw call for up to MAX_JETS concurrent ~2 mL streams)
    const totalJV = MAX_JETS * JET_V;
    this.jPos = new Float32Array(totalJV * 3);
    this.jNrm = new Float32Array(totalJV * 3);
    this.jCol = new Float32Array(totalJV * 4);
    const jIdx = new Uint32Array(MAX_JETS * JET_I);
    let io = 0;
    for (let j = 0; j < MAX_JETS; j++) {
      const base = j * JET_V;
      for (let r = 0; r < J_SEGS; r++) {
        for (let k = 0; k < J_RAD; k++) {
          const kn = (k + 1) % J_RAD;
          const a = base + r * J_RAD + k, b = base + r * J_RAD + kn;
          const c = base + (r + 1) * J_RAD + k, d = base + (r + 1) * J_RAD + kn;
          jIdx[io++] = a; jIdx[io++] = b; jIdx[io++] = d;
          jIdx[io++] = a; jIdx[io++] = d; jIdx[io++] = c;
        }
      }
    }
    const jGeo = this.jetGeo = new BufferGeometry();
    jGeo.setAttribute('position', new BufferAttribute(this.jPos, 3).setUsage(DynamicDrawUsage));
    jGeo.setAttribute('normal', new BufferAttribute(this.jNrm, 3).setUsage(DynamicDrawUsage));
    jGeo.setAttribute('aCol', new BufferAttribute(this.jCol, 4).setUsage(DynamicDrawUsage));
    jGeo.setIndex(new BufferAttribute(jIdx, 1));
    jGeo.setDrawRange(0, 0);

    this.jetMat = new ShaderMaterial({
      vertexShader: JET_VERT, fragmentShader: JET_FRAG,
      transparent: true, depthWrite: false, side: DoubleSide,
    });
    this.jetMesh = new Mesh(jGeo, this.jetMat);
    this.jetMesh.frustumCulled = false;
    this.jetMesh.renderOrder = 6;
    this.jetMesh.userData.noAO = true;
    this.group.add(this.jetMesh);

    // 2. Instanced thin wet splash patches + tiny flying/landed splash micro-droplets (1 draw call)
    const cap = MAX_SPLATS + MAX_SPARKS;
    const sGeo = this.splatGeo = new SphereGeometry(1, 18, 14);
    this.aTint = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    this.aState = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    sGeo.setAttribute('aTint', this.aTint);
    sGeo.setAttribute('aState', this.aState);

    this.splatMat = new ShaderMaterial({
      vertexShader: SPLAT_VERT, fragmentShader: SPLAT_FRAG,
      transparent: true, depthWrite: false,
    });
    this.splatMesh = new InstancedMesh(sGeo, this.splatMat, cap);
    this.splatMesh.count = 0;
    this.splatMesh.frustumCulled = false;
    this.splatMesh.renderOrder = 5;
    this.splatMesh.userData.noAO = true;
    this.group.add(this.splatMesh);
  }

  get active() { return this.jets.length > 0 || this.splats.length > 0 || this.sparks.length > 0; }

  /**
   * Fire ONE single crisp ~2 mL arched liquid column from nozzle `origin` to `target` (or `anchor`).
   * Volume check: r = 1.9 mm, L = 16.5 cm => V = pi * 1.9^2 * 165 = 1.87 mL (~2 mL!).
   */
  squirt(origin, target, styleId = 'jelly', {
    anchor = null, hitUv = null, normal = null, speed = 2.35, volumeMl = 2.0, onHit = null,
  } = {}) {
    const st = GEL_STYLES[styleId] || GEL_STYLES.jelly;
    if (this.jets.length >= MAX_JETS) this.jets.shift();
    const tgt = target.clone();
    const dist = Math.max(0.08, origin.distanceTo(tgt));
    const flightT = Math.min(0.28, Math.max(0.11, dist / speed));
    // 2.0 mL through ~3.9 mm liquid column => ~16.5 cm long coherent arched stream (~70 ms nozzle squeeze)
    const radius = 0.0020 * Math.cbrt(volumeMl / 2.0);
    const streamLen = (volumeMl * 1e-6) / (Math.PI * radius * radius);
    const dur = Math.min(0.095, Math.max(0.048, streamLen / speed));

    const jet = {
      styleId, st,
      origin: origin.clone(),
      target: tgt,
      anchor: anchor || { type: 'world', pos: tgt.clone(), normal: (normal || UP).clone(), scrolls: true },
      hitUv: hitUv || null,
      flightT, dur,
      radius, volumeMl,
      age: 0,
      landed: false,
      soakFed: 0,
      phase: Math.random() * 6.28,
      onHit,
    };
    this.jets.push(jet);
    return jet;
  }

  /** Alias for compatibility. */
  launch(origin, target, styleId = 'jelly', opts = {}) {
    return this.squirt(origin, target, styleId, opts);
  }

  /** Directly attach a sleek wet liquid patch onto an anchor (used by fluid dab tool). */
  attach(anchor, styleId = 'jelly', { radius = 0.008, soak = null, strings = null, hitUv = null, splashDir = null, runlet = false } = {}) {
    const st = GEL_STYLES[styleId] || GEL_STYLES.jelly;
    if (!evalAnchor(anchor, _p, _n)) return null;
    const dir = (splashDir ? splashDir.clone() : new Vector3((Math.random() - 0.5) * 0.4, -1, (Math.random() - 0.5) * 0.4));
    dir.addScaledVector(_n, -dir.dot(_n));
    if (dir.lengthSq() < 1e-6) dir.set(0, -1, 0).addScaledVector(_n, _n.y);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();

    const sp = this._pushSplat({
      styleId, st,
      colorArr: st.color.slice(), opacity: st.opacity,
      attached: true, anchor,
      pos: _p.clone(), nrm: _n.clone(), tanDir: dir,
      radius: runlet ? radius * 0.52 : radius,
      streak: runlet ? (2.1 + Math.random() * 0.9) : (1.35 + Math.random() * 0.75),
      height: Math.min(0.0014, radius * (runlet ? 0.14 : 0.11)),
      splatT: 0.25, slump: runlet ? 0.45 : 0.08, age: 0, stringCool: 0.35,
      seed: Math.random() * 6.28, irreg: 0.45 + Math.random() * 0.4,
    });

    if (soak && anchor.type === 'leg' && soak.leg === anchor.leg && hitUv) {
      soak.splat(hitUv.u, hitUv.v, Math.max(0.0045, radius * 0.8), 0.08);
    }
    if (strings && st.stringy > 0.55 && this.splats.length >= 2) {
      const prev = this.splats[this.splats.length - 2];
      if (prev && prev !== sp && prev.anchor && prev.pos.distanceTo(_p) < 0.085 && prev.pos.distanceTo(_p) > 0.014) {
        strings.spawn(prev.anchor, anchor, {
          color: st.color, opacity: Math.min(0.86, st.opacity + 0.10),
          radius: 0.0012, maxLen: 0.11, sag: 0.010,
        });
      }
    }
    return sp;
  }

  _pushSplat(sp) {
    if (this.splats.length >= MAX_SPLATS) this.splats.shift();
    this.splats.push(sp);
    return sp;
  }

  /** Find a surface vertex on the same leg slightly offset along world displacement (so trickle beads hug curved ankles with zero overhang). */
  _offsetLegAnchor(anchor, worldDelta) {
    if (anchor?.type !== 'leg' || !anchor.leg?.outer?.p) return null;
    const { leg, layer } = anchor;
    if (!evalAnchor(anchor, _p)) return null;
    const want = _p.clone().add(worldDelta);
    const inv = leg.root.matrixWorld.clone().invert();
    want.applyMatrix4(inv);
    const p = layer.p, n = layer.n;
    let best = -1, bestD = 0.0005; // within ~22 mm
    for (let i = 0; i < n; i += 3) {
      const dx = p[i * 3] - want.x, dy = p[i * 3 + 1] - want.y, dz = p[i * 3 + 2] - want.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD) { bestD = d2; best = i; }
    }
    return best >= 0 ? { type: 'leg', leg, layer, idx: best } : null;
  }

  _spawnImpact(jet, hitPos, hitNrm, hitVel, { soak, strings }) {
    const { st, styleId, anchor, hitUv } = jet;
    // Tangent splash direction from incoming liquid velocity
    const tanV = hitVel.clone().addScaledVector(hitNrm, -hitVel.dot(hitNrm));
    const tanLen = tanV.length();
    if (tanLen > 0.15) tanV.divideScalar(tanLen);
    else {
      tanV.set(0, -1, 0).addScaledVector(hitNrm, hitNrm.y);
      if (tanV.lengthSq() < 1e-5) tanV.set(1, 0, 0);
      else tanV.normalize();
    }

    // 1. Tightly-conforming glossy wet impact bead/patch (compact 4.5-6 mm radius so it hugs curved ankles seamlessly, never protruding!)
    const hasSoak = !!(soak && anchor.type === 'leg' && soak.leg === anchor.leg && hitUv);
    const main = this._pushSplat({
      styleId, st,
      colorArr: st.color.slice(), opacity: st.opacity,
      attached: true, anchor,
      pos: hitPos.clone(), nrm: hitNrm.clone(), tanDir: tanV.clone(),
      radius: hasSoak ? 0.0038 : (0.0048 + Math.random() * 0.0014),
      streak: hasSoak ? 1.25 : (1.28 + Math.random() * 0.25),
      height: 0.00125,
      splatT: 0.22, slump: 0.10, age: 0, stringCool: 0.4,
      seed: Math.random() * 6.28, irreg: 0.35,
    });

    // 2. Surface-conforming downward trickle trail along curved leg/shin (2-3 graduated glossy beads snapped directly onto leg vertices!)
    const slope = Math.sqrt(Math.max(0, 1 - hitNrm.y * hitNrm.y));
    if (!hasSoak && slope > 0.24) {
      const down = new Vector3(0, -1, 0).addScaledVector(hitNrm, hitNrm.y).normalize();
      const side = new Vector3().crossVectors(hitNrm, down).normalize();
      for (let k = 1; k <= 3; k++) {
        const dropDist = k * 0.0095 + Math.random() * 0.003;
        const wiggle = (Math.random() - 0.5) * 0.004;
        const off = down.clone().multiplyScalar(dropDist).addScaledVector(side, wiggle);
        const beadAnc = this._offsetLegAnchor(anchor, off);
        if (!beadAnc) continue;
        const rBead = (0.0034 - k * 0.0005) * (0.85 + Math.random() * 0.3);
        this._pushSplat({
          styleId, st,
          colorArr: st.color.slice(), opacity: st.opacity * (0.95 - k * 0.06),
          attached: true, anchor: beadAnc,
          pos: hitPos.clone().add(off), nrm: hitNrm.clone(), tanDir: down.clone(),
          radius: Math.max(0.0016, rBead),
          streak: 1.45 + k * 0.15,
          height: Math.min(0.0011, rBead * 0.34),
          splatT: 0.35, slump: 0.35 + k * 0.15, age: 0, stringCool: 0.9,
          seed: Math.random() * 6.28, irreg: 0.28,
        });
      }
    }

    // 3. Connect nearby viscous impacts with a delicate 3D filament
    if (strings && st.stringy > 0.55 && this.splats.length >= 3) {
      for (let k = this.splats.length - 3; k >= Math.max(0, this.splats.length - 8); k--) {
        const prev = this.splats[k];
        if (!prev || prev === main || prev.anchor === anchor) continue;
        const d = prev.pos.distanceTo(hitPos);
        if (d > 0.018 && d < 0.095) {
          strings.spawn(prev.anchor, anchor, {
            color: st.color, opacity: Math.min(0.86, st.opacity + 0.10),
            radius: 0.0011, maxLen: 0.12, sag: 0.010,
          });
          break;
        }
      }
    }

    // 4. Spawn 6 tiny sparkling splash micro-droplets (analytic ballistic -> floor y=0, ZERO mesh raycasting!)
    _t1.copy(tanV);
    _t2.crossVectors(hitNrm, _t1).normalize();
    for (let k = 0; k < 6; k++) {
      if (this.sparks.length >= MAX_SPARKS) this.sparks.shift();
      const ang = (k / 6) * Math.PI * 2 + (Math.random() - 0.5) * 0.7;
      const spd = 0.34 + Math.random() * 0.65;
      const vel = new Vector3()
        .addScaledVector(_t1, Math.cos(ang) * spd)
        .addScaledVector(_t2, Math.sin(ang) * spd)
        .addScaledVector(hitNrm, 0.16 + Math.random() * 0.28);
      this.sparks.push({
        colorArr: st.color.slice(), opacity: st.opacity * 0.92,
        pos: hitPos.clone().addScaledVector(hitNrm, 0.002),
        vel,
        radius: 0.0010 + Math.random() * 0.0011,
        age: 0,
        landed: false,
        seed: Math.random() * 6.28,
      });
    }

    // 5. Initial Soak hit pulse if leg has active lubrication solver
    if (hasSoak) {
      soak.splat(hitUv.u, hitUv.v, 0.0068, Math.min(0.95, jet.volumeMl * 0.45));
    }

    jet.onHit?.(main, anchor);
  }

  clear() {
    this.jets.length = 0;
    this.splats.length = 0;
    this.sparks.length = 0;
    this.jetGeo.setDrawRange(0, 0);
    this.splatMesh.count = 0;
  }

  /** Evaluate ballistic point along jet parabola for normalized progress u in [0, 1]. */
  _jetPoint(jet, targetPos, u, out) {
    const T = jet.flightT;
    const t = u * T;
    // Solve initial velocity v0 so p(T) = targetPos under gravity G_JET:
    // p(t) = origin + (target - origin) * u + 0.5 * G_JET * T * t * (1 - u) * Y_up
    out.lerpVectors(jet.origin, targetPos, u);
    out.y += 0.5 * G_JET * T * T * u * (1 - u);
    return out;
  }

  update(dt, { soak = null, strings = null, belt = 0 } = {}) {
    const dBelt = belt - this.prevBelt;
    this.prevBelt = belt;
    const h = Math.min(Math.max(dt, 1e-4), 0.035);

    // ---- 1. Advance flying ~2 mL continuous tubular jets (ZERO raycasts!) ----
    let jKeep = 0;
    for (let i = 0; i < this.jets.length; i++) {
      const jet = this.jets[i];
      if (dBelt && jet.anchor?.scrolls) jet.anchor.pos.z -= dBelt;
      if (evalAnchor(jet.anchor, _p, _n)) jet.target.copy(_p);
      else _n.copy(UP);

      jet.age += h;
      if (!jet.landed && jet.age >= jet.flightT) {
        jet.landed = true;
        // Exact impact tangent velocity
        _v.subVectors(jet.target, jet.origin).divideScalar(jet.flightT);
        _v.y -= 0.5 * G_JET * jet.flightT;
        this._spawnImpact(jet, jet.target, _n, _v, { soak, strings });
      }
      // Continue gently pouring remaining ~2 mL dose into Soak while the liquid column finishes landing!
      if (jet.landed && jet.age < jet.flightT + jet.dur && soak && jet.anchor.type === 'leg' && soak.leg === jet.anchor.leg && jet.hitUv) {
        const share = Math.min(1, h / jet.dur);
        soak.splat(jet.hitUv.u, jet.hitUv.v, 0.0060, jet.volumeMl * 0.35 * share);
      }
      if (jet.age < jet.flightT + jet.dur) this.jets[jKeep++] = jet;
    }
    this.jets.length = jKeep;

    // Build continuous curved tubular mesh for every active ~2 mL jet
    if (jKeep > 0) {
      const { jPos, jNrm, jCol } = this;
      for (let jIdx = 0; jIdx < jKeep; jIdx++) {
        const jet = this.jets[jIdx];
        const uHead = Math.min(1, jet.age / jet.flightT);
        const uTail = Math.max(0, (jet.age - jet.dur) / jet.flightT);
        const span = Math.max(1e-4, uHead - uTail);
        const baseV = jIdx * JET_V;
        const c = jet.st.color, op = jet.st.opacity;

        for (let r = 0; r <= J_SEGS; r++) {
          const f = r / J_SEGS; // 0 = tail, 1 = leading head
          const u = uTail + span * f;
          this._jetPoint(jet, jet.target, u, _pt);
          const uNext = Math.min(1, u + 0.015), uPrev = Math.max(0, u - 0.015);
          this._jetPoint(jet, jet.target, uNext, _t1);
          this._jetPoint(jet, jet.target, uPrev, _t2);
          _tan.subVectors(_t1, _t2);
          if (_tan.lengthSq() < 1e-10) _tan.set(0, 0, 1);
          else _tan.normalize();

          if (Math.abs(_tan.y) < 0.92) _u.set(0, 1, 0).cross(_tan).normalize();
          else _u.set(1, 0, 0).cross(_tan).normalize();
          _w.crossVectors(_tan, _u).normalize();

          // Sleek teardrop head + undulating ~3.8 mm liquid column + tapered pinch tail
          const tailTaper = Math.min(1, f / 0.16);
          const headCap = f > 0.92 ? Math.sqrt(Math.max(0, 1 - ((f - 0.92) / 0.08) ** 2)) : 1;
          const headBulb = 1 + 0.32 * Math.exp(-(((f - 0.88) / 0.10) ** 2));
          const wave = 1 + 0.13 * Math.sin(f * 24 - jet.age * 52 + jet.phase);
          // Slight flare right as the stream kisses the impact surface
          const kiss = (jet.landed && f > 0.85) ? (1 + 0.45 * ((f - 0.85) / 0.15)) : 1;
          const rad = jet.radius * tailTaper * headCap * headBulb * wave * kiss;

          for (let k = 0; k < J_RAD; k++) {
            const ang = (k / J_RAD) * Math.PI * 2;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            const nx = _u.x * ca + _w.x * sa;
            const ny = _u.y * ca + _w.y * sa;
            const nz = _u.z * ca + _w.z * sa;
            const vi = baseV + r * J_RAD + k;
            const v3 = vi * 3, v4 = vi * 4;
            jPos[v3] = _pt.x + nx * rad;
            jPos[v3 + 1] = _pt.y + ny * rad;
            jPos[v3 + 2] = _pt.z + nz * rad;
            jNrm[v3] = nx; jNrm[v3 + 1] = ny; jNrm[v3 + 2] = nz;
            jCol[v4] = c[0]; jCol[v4 + 1] = c[1]; jCol[v4 + 2] = c[2]; jCol[v4 + 3] = op;
          }
        }
      }
      this.jetGeo.setDrawRange(0, jKeep * JET_I);
      this.jetGeo.attributes.position.needsUpdate = true;
      this.jetGeo.attributes.normal.needsUpdate = true;
      this.jetGeo.attributes.aCol.needsUpdate = true;
    } else {
      this.jetGeo.setDrawRange(0, 0);
    }

    // ---- 2. Update surface-hugging wet splashes & delicate gravity runlets ----
    const tint = this.aTint.array, state = this.aState.array;
    let outN = 0, sKeep = 0;
    for (let i = 0; i < this.splats.length; i++) {
      const sp = this.splats[i];
      if (dBelt && sp.anchor?.scrolls) sp.anchor.pos.z -= dBelt;
      if (!evalAnchor(sp.anchor, _p, _n)) continue;
      sp.age += h;
      sp.stringCool = Math.max(0, sp.stringCool - h);
      sp.pos.copy(_p);
      sp.nrm.copy(_n);
      sp.splatT = Math.min(1, sp.splatT + h * 12);

      const slope = Math.sqrt(Math.max(0, 1 - _n.y * _n.y));
      if (slope > 0.22 && sp.st.slump > 0.01) {
        sp.slump = Math.min(0.95, sp.slump + h * sp.st.slump * slope * 0.28);
      }

      // Surface-aligned basis: +X = runlet down-slope/splash axis, +Y = surface normal
      const down = _t1.set(0, -1, 0).addScaledVector(_n, _n.y);
      const hasSlope = down.lengthSq() > 0.04;
      if (hasSlope) {
        down.normalize();
        down.lerp(sp.tanDir, Math.exp(-sp.slump * 1.1));
        down.addScaledVector(_n, -down.dot(_n));
        if (down.lengthSq() > 1e-6) down.normalize();
      } else {
        down.copy(sp.tanDir).addScaledVector(_n, -sp.tanDir.dot(_n));
        if (down.lengthSq() < 1e-6) down.set(1, 0, 0);
        else down.normalize();
      }
      _t2.crossVectors(down, _n).normalize();

      const rW = sp.radius * (0.76 + 0.24 * sp.splatT);
      const rL = rW * (1.0 + (sp.streak - 1.0) * sp.splatT);
      const ht = sp.height * (1.2 - 0.2 * sp.splatT);
      _pt.copy(_p).addScaledVector(_n, -0.0002);
      _m.makeBasis(down.multiplyScalar(rL), _v.copy(_n).multiplyScalar(ht), _t2.multiplyScalar(rW * 0.84));
      _m.setPosition(_pt);
      this.splatMesh.setMatrixAt(outN, _m);

      const o = outN * 4;
      tint[o] = sp.colorArr[0]; tint[o + 1] = sp.colorArr[1]; tint[o + 2] = sp.colorArr[2]; tint[o + 3] = sp.opacity;
      state[o] = sp.splatT; state[o + 1] = sp.slump; state[o + 2] = sp.seed; state[o + 3] = sp.irreg;
      outN++;
      this.splats[sKeep++] = sp;
    }
    this.splats.length = sKeep;

    // ---- 3. Update tiny sparkling splash micro-droplets (analytic gravity -> floor y=0, zero raycasts) ----
    let spkKeep = 0;
    for (let i = 0; i < this.sparks.length; i++) {
      const k = this.sparks[i];
      k.age += h;
      if (k.age > 3.5) continue;
      if (!k.landed) {
        k.vel.y -= G_JET * h;
        k.pos.addScaledVector(k.vel, h);
        if (dBelt) k.pos.z -= dBelt;
        if (k.pos.y <= 0.0008) {
          k.pos.y = 0.0006;
          k.landed = true;
          k.vel.set(0, 0, 0);
        }
      } else if (dBelt) {
        k.pos.z -= dBelt;
      }

      if (!k.landed) {
        const spd = k.vel.length();
        const stretch = 1.15 + Math.min(2.2, spd * 0.55);
        const inv = 1 / Math.sqrt(stretch);
        if (spd > 1e-4) _q.setFromUnitVectors(UP, _v.copy(k.vel).divideScalar(spd));
        else _q.identity();
        _sc.set(k.radius * inv, k.radius * stretch, k.radius * inv);
        _m.compose(k.pos, _q, _sc);
      } else {
        const fade = k.age > 2.5 ? Math.max(0.05, 1 - (k.age - 2.5)) : 1;
        _q.identity();
        _sc.set(k.radius * 1.45 * fade, k.radius * 0.25 * fade, k.radius * 1.45 * fade);
        _m.compose(k.pos, _q, _sc);
      }

      this.splatMesh.setMatrixAt(outN, _m);
      const o = outN * 4;
      tint[o] = k.colorArr[0]; tint[o + 1] = k.colorArr[1]; tint[o + 2] = k.colorArr[2]; tint[o + 3] = k.opacity;
      state[o] = k.landed ? 1.0 : 0.0; state[o + 1] = 0; state[o + 2] = k.seed; state[o + 3] = 0.2;
      outN++;
      this.sparks[spkKeep++] = k;
    }
    this.sparks.length = spkKeep;

    this.splatMesh.count = outN;
    if (outN > 0) {
      this.splatMesh.instanceMatrix.needsUpdate = true;
      this.aTint.needsUpdate = true;
      this.aState.needsUpdate = true;
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.jetGeo.dispose(); this.jetMat.dispose();
    this.splatGeo.dispose(); this.splatMat.dispose();
  }
}
