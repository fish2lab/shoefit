import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage,
  Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion,
  ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { evalAnchor } from './strings.js';

const MAX_JETS = 8;
const J_SEGS = 20;
const J_RAD = 10;
const JET_V = (J_SEGS + 1) * J_RAD;
const JET_I = J_SEGS * J_RAD * 6;

const MAX_RIVULETS = 36;
const R_SEGS = 16;          // smooth longitudinal profile from feathered smear -> curved vein -> plump teardrop bulb
const R_RAD = 9;            // open convex arch (0..PI) hugging the curved skin/sock/shoe surface with zero gap
const RIV_V = (R_SEGS + 1) * R_RAD;
const RIV_I = R_SEGS * (R_RAD - 1) * 6;

const MAX_SPLATS = 96;
const MAX_SPARKS = 48;

const G_JET = 9.81;
const UP = new Vector3(0, 1, 0);
const _p = new Vector3(), _n = new Vector3(), _v = new Vector3(), _tan = new Vector3();
const _u = new Vector3(), _w = new Vector3(), _t1 = new Vector3(), _t2 = new Vector3();
const _pt = new Vector3(), _sc = new Vector3(), _q = new Quaternion(), _m = new Matrix4();
const _pA = new Vector3(), _pB = new Vector3(), _nA = new Vector3(), _nB = new Vector3();

/** Preset liquid styles for the single-shot ~2 mL squirt jet tool. */
export const GEL_STYLES = {
  cream: { name: '半透粘液', color: [0.97, 0.955, 0.935], opacity: 0.74, slump: 0.54, stringy: 1.00, soakId: 'cream' },
  jelly: { name: '樱花啫喱', color: [1.0, 0.42, 0.66],   opacity: 0.68, slump: 0.48, stringy: 0.95, soakId: 'jelly' },
  honey: { name: '琥珀蜂蜜', color: [0.95, 0.46, 0.03],  opacity: 0.78, slump: 0.58, stringy: 1.00, soakId: 'honey' },
  clear: { name: '晶透清水', color: [0.84, 0.95, 1.0],   opacity: 0.42, slump: 0.92, stringy: 0.15, soakId: 'water' },
  ink:   { name: '蓝黑墨水', color: [0.03, 0.08, 0.28],  opacity: 0.88, slump: 0.88, stringy: 0.25, soakId: 'ink'   },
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
    float sp1 = pow(max(dot(R, L1), 0.0), 280.0) * 4.8;
    float sp2 = pow(max(dot(R, L2), 0.0), 160.0) * 3.0;
    float sp3 = pow(max(dot(R, L3), 0.0), 90.0) * 1.1;
    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.55)), 0.0), 2.4) * 1.1;

    vec3 tint = vCol.rgb;
    float milk = smoothstep(0.62, 0.88, dot(tint, vec3(0.3, 0.5, 0.2)));
    float isDark = smoothstep(0.84, 0.92, vCol.a) * (1.0 - milk);
    float wrap = 0.52 + 0.48 * max(dot(N, L1), 0.0);

    vec3 clearBody = tint * (0.36 + 0.54 * (1.0 - ndv)) + tint * caustic * 0.65;
    vec3 pearlBody = tint * (0.76 + 0.24 * wrap) + vec3(0.98, 0.96, 0.94) * fres * 0.22;
    vec3 darkBody  = tint * (0.50 + 0.50 * wrap);
    vec3 body = mix(mix(clearBody, darkBody, isDark), pearlBody, milk);

    vec3 col = body
             + vec3(1.0, 0.995, 0.99) * (sp1 + sp2 + sp3)
             + mix(vec3(0.94, 0.98, 1.0), tint, 0.24) * fres * 0.85;

    float alpha = mix(vCol.a * (0.32 + 0.62 * (1.0 - ndv * 0.45)), vCol.a, max(isDark, milk * 0.65));
    alpha = clamp(alpha + fres * 0.46 + clamp(sp1 + sp2, 0.0, 1.0) * 0.88, 0.20, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

/* ---------------- Shader 2: Continuous Surface-Hugging Organic 3D Rivulet Ribbon ----------------
 * Matches Reference Images 1-3:
 *  - Feathered translucent upper smear & thin side margins (glassy wet sheen, skin/stocking visible through)
 *  - Thick raised convex veins & plump hanging teardrop bulbs (pearlescent milky / glowing jewel translucency)
 *  - Soft dark refractive/contact undercut shadow beneath the downward-facing bulb belly (N.y < 0)
 *  - Razor-sharp pure-white dielectric specular highlight streaks & pinpoint catchlights along the convex crest! */
const RIV_VERT = /* glsl */`
  attribute vec4 aCol;
  attribute vec2 aThick; // x: local physical thickness (0=feathered margin, 1=plump bulb), y: smooth edge feather (0..1)
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vCol;
  varying vec2 vThick;
  void main() {
    vCol = aCol;
    vThick = aThick;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWPos = wp.xyz;
    vWNrm = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RIV_FRAG = /* glsl */`
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vCol;
  varying vec2 vThick;
  void main() {
    vec3 N = normalize(vWNrm);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = max(dot(N, V), 0.0);
    float fres = pow(1.0 - ndv, 3.0);
    vec3 R = reflect(-V, N);

    vec3 L1 = normalize(vec3(0.28, 0.92, 0.26));
    vec3 L2 = normalize(vec3(-0.68, 0.52, -0.52));
    vec3 L3 = normalize(vec3(0.36, 0.16, 0.92));
    // Razor-sharp wet crest highlight streaks + pinpoint teardrop catchlights
    float spec1 = pow(max(dot(R, L1), 0.0), 340.0) * 5.6;
    float spec2 = pow(max(dot(R, L2), 0.0), 120.0) * 1.1;
    float spec3 = pow(max(dot(R, L3), 0.0), 220.0) * 3.4;
    float broad = pow(max(dot(R, L1), 0.0), 38.0) * 0.24 + pow(max(dot(R, L3), 0.0), 30.0) * 0.20;

    float thick = clamp(vThick.x, 0.0, 1.0);
    float feather = clamp(vThick.y, 0.0, 1.0);
    vec3 tint = vCol.rgb;
    float milk = smoothstep(0.62, 0.88, dot(tint, vec3(0.3, 0.5, 0.2)));
    float isDark = smoothstep(0.84, 0.92, vCol.a) * (1.0 - milk);

    // Soft refractive/contact undercut shadow along the downward-facing belly of thick veins & teardrop bulbs!
    float under = smoothstep(0.18, -0.58, N.y) * smoothstep(0.22, 0.85, thick);
    float sideUndercut = smoothstep(0.32, 0.04, feather) * smoothstep(0.30, 0.88, thick) * (0.35 + 0.65 * max(0.0, -N.y + 0.25));
    float undercutDark = clamp(under * 0.42 + sideUndercut * 0.28, 0.0, 0.52);

    float wrap = 0.54 + 0.46 * max(dot(N, L1), 0.0);
    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.52)), 0.0), 2.5) * 1.1;

    // Opalescent pearl-milk (Ref 1-3) vs translucent jewel (honey/jelly) vs ink
    vec3 pearlCol = mix(vec3(0.84, 0.78, 0.75), tint * 1.02, wrap) * (1.0 - undercutDark);
    vec3 deepJewel = tint * mix(vec3(0.54), tint * 0.70, 0.5);
    vec3 jewelCol = (mix(tint * 0.50, deepJewel, pow(1.0 - ndv, 1.4) * 0.75 + thick * 0.30) + tint * caustic * 0.72) * (1.0 - undercutDark);
    vec3 darkCol = tint * (0.48 + 0.52 * wrap);
    vec3 baseCol = mix(mix(jewelCol, darkCol, isDark), pearlCol, milk);

    // Pure-white dielectric wet reflection streaks independent of fluid tint
    vec3 specCol = vec3(1.0, 0.995, 0.99) * (spec1 + spec2 + spec3)
                 + mix(vec3(0.96, 0.98, 1.0), tint, 0.16 * (1.0 - milk)) * (fres * 0.92 + broad);
    vec3 col = baseCol + specCol;

    // Thickness-graded translucency: feathered upper smear & margins stay glassy clear; thick vein & bulb pool softly opalescent (never chalk!)
    float thickOp = smoothstep(0.06, 0.92, thick);
    float bodyA = mix(vCol.a * (0.12 + 0.68 * thickOp), vCol.a * (0.14 + 0.66 * thickOp), milk);
    float shadowA = undercutDark * 0.54;
    float specA = clamp(spec1 + spec3, 0.0, 1.0) * 0.94 + fres * 0.38;
    float alpha = clamp((bodyA + shadowA + specA) * feather, 0.0, 0.94);
    if (alpha < 0.015) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

/* ---------------- Shader 3: Thin Glossy Surface Splash & Micro-Droplets ---------------- */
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
    float spec1 = pow(max(dot(R, L1), 0.0), 340.0) * 5.4;
    float spec2 = pow(max(dot(R, L2), 0.0), 110.0) * 1.1;
    float spec3 = pow(max(dot(R, L3), 0.0), 200.0) * 3.1;
    float card = pow(max(dot(R, L1), 0.0), 34.0) * 0.26 + pow(max(dot(R, L3), 0.0), 28.0) * 0.22;

    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.55)), 0.0), 2.6) * 1.1;
    vec3 tint = vTint.rgb;
    float milk = smoothstep(0.62, 0.88, dot(tint, vec3(0.3, 0.5, 0.2)));
    float isDark = smoothstep(0.84, 0.92, vTint.a) * (1.0 - milk);
    float wrap = 0.54 + 0.46 * max(dot(N, L1), 0.0);
    float under = smoothstep(0.16, -0.55, N.y) * smoothstep(0.18, 0.82, vThick) * 0.36;

    vec3 deepTint = tint * mix(vec3(0.56), tint * 0.70, 0.5);
    vec3 clearCol = (mix(tint * 0.46, deepTint, rim * 0.72 + vEdge * 0.32) + tint * caustic * 0.72) * (1.0 - under);
    vec3 pearlCol = mix(vec3(0.85, 0.81, 0.78), tint * 1.02, wrap) * (1.0 - under);
    vec3 darkCol  = tint * (0.48 + 0.52 * wrap);
    vec3 baseCol = mix(mix(clearCol, darkCol, isDark), pearlCol, milk) * mix(0.74, 1.0, smoothstep(0.0, 0.22, vThick));

    vec3 specCol = vec3(1.0, 0.995, 0.99) * (spec1 + spec2 + spec3)
                 + mix(vec3(0.95, 0.98, 1.0), tint, 0.20 * (1.0 - milk)) * (fres * 1.0 + card);
    vec3 col = baseCol + specCol;

    float clearA = mix(vTint.a * 0.22, min(0.86, vTint.a * 0.90), rim * 0.68 + vEdge * 0.32);
    float pearlA = vTint.a * (0.24 + 0.68 * vThick);
    float alpha = mix(mix(clearA, vTint.a * (0.72 + 0.28 * vThick), isDark), pearlA, milk);
    float feather = 1.0 - smoothstep(0.76, 1.0, vEdge) * 0.68 * vSplat;
    alpha = clamp((alpha + under * 0.45 + fres * 0.48 + clamp(spec1 + spec3, 0.0, 1.0) * 0.90) * feather, 0.04, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * High-performance Single-Shot ~2 mL Liquid Jet, Surface-Hugging Organic Rivulets & Wet Splash System.
 * Zero per-frame mesh raycasting (< 0.2 ms/frame CPU, 3 batched draw calls total):
 *  - Each click fires ONE coherent ~2 mL arched liquid column gliding along an exact ballistic parabola.
 *  - On landing, pours into Soak (when active), traces 1-2 continuous surface-hugging 3D organic rivulet
 *    ribbons (feathered upper smear -> raised glossy vein -> plump hanging teardrop bulb slowly creeping
 *    downward along gravity), and spawns hanging vertical pendant drips & U-shaped catenary loops beneath
 *    suspended feet/heels/toes!
 */
export class GelSystem {
  constructor() {
    this.jets = [];
    this.rivulets = [];
    this.splats = [];
    this.sparks = [];
    this.blobs = this.splats; // compatibility alias for Strings.autoSpawn & QA
    this.prevBelt = 0;

    this.group = new Group();
    this.mesh = this.group;

    // 1. Batched continuous tubular jet geometry (1 draw call)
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
      transparent: true, depthWrite: true, side: DoubleSide,
    });
    this.jetMesh = new Mesh(jGeo, this.jetMat);
    this.jetMesh.frustumCulled = false;
    this.jetMesh.renderOrder = 7;
    this.jetMesh.userData.noAO = true;
    this.group.add(this.jetMesh);

    // 2. Batched surface-hugging 3D organic rivulet ribbons (1 draw call for up to 36 creeping rivulets!)
    const totalRV = MAX_RIVULETS * RIV_V;
    this.rPos = new Float32Array(totalRV * 3);
    this.rNrm = new Float32Array(totalRV * 3);
    this.rCol = new Float32Array(totalRV * 4);
    this.rThick = new Float32Array(totalRV * 2);
    const rIdx = new Uint32Array(MAX_RIVULETS * RIV_I);
    let rio = 0;
    for (let rv = 0; rv < MAX_RIVULETS; rv++) {
      const base = rv * RIV_V;
      for (let r = 0; r < R_SEGS; r++) {
        for (let k = 0; k < R_RAD - 1; k++) {
          const a = base + r * R_RAD + k, b = a + 1;
          const c = base + (r + 1) * R_RAD + k, d = c + 1;
          rIdx[rio++] = a; rIdx[rio++] = c; rIdx[rio++] = d;
          rIdx[rio++] = a; rIdx[rio++] = d; rIdx[rio++] = b;
        }
      }
    }
    const rGeo = this.rivGeo = new BufferGeometry();
    rGeo.setAttribute('position', new BufferAttribute(this.rPos, 3).setUsage(DynamicDrawUsage));
    rGeo.setAttribute('normal', new BufferAttribute(this.rNrm, 3).setUsage(DynamicDrawUsage));
    rGeo.setAttribute('aCol', new BufferAttribute(this.rCol, 4).setUsage(DynamicDrawUsage));
    rGeo.setAttribute('aThick', new BufferAttribute(this.rThick, 2).setUsage(DynamicDrawUsage));
    rGeo.setIndex(new BufferAttribute(rIdx, 1));
    rGeo.setDrawRange(0, 0);

    this.rivMat = new ShaderMaterial({
      vertexShader: RIV_VERT, fragmentShader: RIV_FRAG,
      transparent: true, depthWrite: false, side: DoubleSide,
    });
    this.rivMesh = new Mesh(rGeo, this.rivMat);
    this.rivMesh.frustumCulled = false;
    this.rivMesh.renderOrder = 6;
    this.rivMesh.userData.noAO = true;
    this.group.add(this.rivMesh);

    // 3. Instanced glossy wet splashes + tiny ballistic splash micro-droplets (1 draw call)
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

    // Reusable per-frame spine scratch arrays for rivulet mesh construction
    this._spPos = Array.from({ length: R_SEGS + 1 }, () => new Vector3());
    this._spNrm = Array.from({ length: R_SEGS + 1 }, () => new Vector3());
  }

  get active() {
    return this.jets.length > 0 || this.rivulets.length > 0 || this.splats.length > 0 || this.sparks.length > 0;
  }

  /**
   * Fire ONE single crisp ~2 mL arched liquid column from nozzle `origin` to `target` (or `anchor`).
   * Volume check: r = 1.9 mm, L = 16.5 cm => V = pi * 1.9^2 * 165 = 1.87 mL (~2 mL!).
   */
  squirt(origin, target, styleId = 'cream', {
    anchor = null, hitUv = null, normal = null, speed = 2.35, volumeMl = 2.0, onHit = null,
  } = {}) {
    const st = GEL_STYLES[styleId] || GEL_STYLES.cream;
    if (this.jets.length >= MAX_JETS) this.jets.shift();
    const tgt = target.clone();
    const dist = Math.max(0.08, origin.distanceTo(tgt));
    const flightT = Math.min(0.28, Math.max(0.11, dist / speed));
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
      phase: Math.random() * 6.28,
      onHit,
    };
    this.jets.push(jet);
    return jet;
  }

  launch(origin, target, styleId = 'cream', opts = {}) {
    return this.squirt(origin, target, styleId, opts);
  }

  /** Directly attach a sleek wet liquid patch + optional creeping rivulet onto an anchor (fluid dab tool). */
  attach(anchor, styleId = 'cream', { radius = 0.007, soak = null, strings = null, hitUv = null, splashDir = null, runlet = false } = {}) {
    const st = GEL_STYLES[styleId] || GEL_STYLES.cream;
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
      radius: runlet ? radius * 0.52 : radius * 0.72,
      streak: runlet ? (1.9 + Math.random() * 0.6) : (1.28 + Math.random() * 0.45),
      height: Math.min(0.0014, radius * 0.16),
      splatT: 0.28, slump: runlet ? 0.40 : 0.10, age: 0, stringCool: 0.35,
      seed: Math.random() * 6.28, irreg: 0.38 + Math.random() * 0.3,
    });

    const hasSoak = !!(soak && anchor.type === 'leg' && soak.leg === anchor.leg && hitUv);
    if (hasSoak) {
      soak.splat(hitUv.u, hitUv.v, Math.max(0.0045, radius * 0.8), 0.08);
    } else if ((anchor.type === 'leg' || anchor.type === 'part') && Math.random() < 0.65) {
      this._spawnRivulet(anchor, styleId, st, { length: 0.036 + Math.random() * 0.028, width: 0.0028 + Math.random() * 0.0011, sway: (Math.random() - 0.5) * 0.45 });
    }

    if (strings && st.stringy > 0.55 && this.splats.length >= 2) {
      const prev = this.splats[this.splats.length - 2];
      if (prev && prev !== sp && prev.anchor && prev.pos.distanceTo(_p) < 0.085 && prev.pos.distanceTo(_p) > 0.015) {
        strings.spawn(prev.anchor, anchor, {
          color: st.color, opacity: Math.min(0.84, st.opacity + 0.08),
          radius: 0.0013, maxLen: 0.115, sag: _p.y > 0.06 ? 0.024 : 0.012,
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

  /** Snap a nearby world point onto the closest live deformed surface vertex of a leg or shoe part (called ONCE at impact time!). */
  _snapAnchor(anchor, worldTarget) {
    if (anchor?.type === 'leg' && anchor.leg?.outer?.p) {
      const { leg, layer } = anchor;
      leg.root.updateWorldMatrix(true, false);
      const inv = leg.root.matrixWorld.clone().invert();
      const want = worldTarget.clone().applyMatrix4(inv);
      const p = layer.p, s = layer.s, used = layer.used, n = layer.n;
      const hy = leg.U.uHinge.value.x, hz = leg.U.uHinge.value.y, beta = leg.beta || 0;
      const m0 = leg.U.uLeg.value[0].elements, m1 = leg.U.uLeg.value[1].elements;
      let best = -1, bestD = 0.00045; // within ~21 mm
      for (let i = 0; i < n; i += 2) {
        if (used && !used[i]) continue;
        const k = i * 3;
        let x = p[k], y = p[k + 1], z = p[k + 2];
        const aS = s[i];
        if (aS > 1.5) {
          const t = aS - 2, it = 1 - t;
          const x0 = m0[0] * x + m0[4] * y + m0[8] * z + m0[12];
          const y0 = m0[1] * x + m0[5] * y + m0[9] * z + m0[13];
          const z0 = m0[2] * x + m0[6] * y + m0[10] * z + m0[14];
          const x1 = m1[0] * x + m1[4] * y + m1[8] * z + m1[12];
          const y1 = m1[1] * x + m1[5] * y + m1[9] * z + m1[13];
          const z1 = m1[2] * x + m1[6] * y + m1[10] * z + m1[14];
          x = t * x0 + it * x1; y = t * y0 + it * y1; z = t * z0 + it * z1;
        }
        const ang = beta * (aS > 1 ? 1 : aS);
        if (ang) {
          const c = Math.cos(ang), sn = Math.sin(ang);
          const dy = y - hy, dz = z - hz;
          y = c * dy - sn * dz + hy; z = sn * dy + c * dz + hz;
        }
        const dx = x - want.x, dy = y - want.y, dz = z - want.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD) { bestD = d2; best = i; }
      }
      return best >= 0 ? { type: 'leg', leg, layer, idx: best } : null;
    }
    if (anchor?.type === 'part' && anchor.mesh?.geometry?.attributes?.position) {
      const { leg, mesh } = anchor;
      mesh.updateWorldMatrix(true, false);
      const inv = mesh.matrixWorld.clone().invert();
      const want = worldTarget.clone().applyMatrix4(inv);
      const p = mesh.geometry.attributes.position.array;
      const s = mesh.geometry.attributes.aS?.array;
      const hy = leg.U.uHinge.value.x, hz = leg.U.uHinge.value.y, beta = leg.beta || 0;
      const n = p.length / 3;
      let best = -1, bestD = 0.00045;
      for (let i = 0; i < n; i += 2) {
        const k = i * 3;
        let x = p[k], y = p[k + 1], z = p[k + 2];
        const aS = s ? s[i] : 0;
        const ang = beta * (aS > 1 ? 1 : aS);
        if (ang) {
          const c = Math.cos(ang), sn = Math.sin(ang);
          const dy = y - hy, dz = z - hz;
          y = c * dy - sn * dz + hy; z = sn * dy + c * dz + hz;
        }
        const dx = x - want.x, dy = y - want.y, dz = z - want.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD) { bestD = d2; best = i; }
      }
      return best >= 0 ? { type: 'part', leg, mesh, idx: best } : null;
    }
    return null;
  }

  /** Trace a continuous curved 10-node surface-hugging spine following gravity down the leg/foot/shoe. */
  _spawnRivulet(startAnchor, styleId, st, {
    length = 0.056, width = 0.0034, sway = 0, sideBias = 0, startProgress = 0.14,
  } = {}) {
    if (!evalAnchor(startAnchor, _p, _n)) return null;
    const nodes = [startAnchor];
    let curAnc = startAnchor;
    let curPos = _p.clone();
    let curNrm = _n.clone();
    const nSteps = 9;
    const stepLen = length / nSteps;
    const seed = Math.random() * 6.28;

    for (let s = 1; s <= nSteps; s++) {
      // Gravity -Y projected onto local surface tangent, plus subtle organic meander / fork divergence
      const down = new Vector3(0, -1, 0).addScaledVector(curNrm, curNrm.y);
      if (down.lengthSq() < 0.025) {
        // Near horizontal top of foot/instep: drift forward/sideways toward the sloped edge!
        down.set(sideBias || (Math.random() - 0.5) * 0.6, -0.35, 0.85).addScaledVector(curNrm, -0.35);
      }
      down.normalize();
      const side = new Vector3().crossVectors(curNrm, down);
      if (side.lengthSq() > 1e-6) side.normalize();
      const bend = sway * Math.sin(s * 0.72 + seed) + sideBias * Math.exp(-s * 0.45);
      const nextPt = curPos.clone()
        .addScaledVector(down, stepLen)
        .addScaledVector(side, stepLen * bend);

      const snapped = this._snapAnchor(curAnc, nextPt);
      if (!snapped || !evalAnchor(snapped, _pA, _nA)) break;
      if (_pA.distanceTo(curPos) < 0.0022) break; // reached mesh boundary / bottom tip!
      nodes.push(snapped);
      curAnc = snapped;
      curPos.copy(_pA);
      curNrm.copy(_nA);
      if (curPos.y <= 0.004) break;
    }

    if (nodes.length < 3) return null;
    if (this.rivulets.length >= MAX_RIVULETS) this.rivulets.shift();
    const riv = {
      styleId, st,
      colorArr: st.color.slice(), opacity: st.opacity,
      nodes,
      width,
      height: Math.min(0.0024, width * 0.54),
      progress: startProgress,
      speed: 0.24 + st.slump * 0.34,
      age: 0,
      seed,
      tipPos: curPos.clone(),
      tipNrm: curNrm.clone(),
      tipAnchor: nodes[nodes.length - 1],
      pendantDone: false,
      loopDone: false,
    };
    this.rivulets.push(riv);
    return riv;
  }

  _spawnImpact(jet, hitPos, hitNrm, hitVel, { soak, strings }) {
    const { st, styleId, anchor, hitUv } = jet;
    const tanV = hitVel.clone().addScaledVector(hitNrm, -hitVel.dot(hitNrm));
    const tanLen = tanV.length();
    if (tanLen > 0.15) tanV.divideScalar(tanLen);
    else {
      tanV.set(0, -1, 0).addScaledVector(hitNrm, hitNrm.y);
      if (tanV.lengthSq() < 1e-5) tanV.set(1, 0, 0);
      else tanV.normalize();
    }

    const hasSoak = !!(soak && anchor.type === 'leg' && soak.leg === anchor.leg && hitUv);

    // 1. Compact glossy splash hub at impact point (when rivulets are spawned on legs/shoes, keep hub ultra-thin & feathered so no "mushroom cap" hides the rivulet smear!)
    const spawnsRiv = !hasSoak && (anchor.type === 'leg' || anchor.type === 'part');
    const main = this._pushSplat({
      styleId, st,
      colorArr: st.color.slice(), opacity: spawnsRiv ? st.opacity * 0.36 : st.opacity,
      attached: true, anchor,
      pos: hitPos.clone(), nrm: hitNrm.clone(), tanDir: tanV.clone(),
      radius: hasSoak ? 0.0036 : (spawnsRiv ? (0.0038 + Math.random() * 0.0010) : (0.0052 + Math.random() * 0.0014)),
      streak: hasSoak ? 1.20 : (1.32 + Math.random() * 0.25),
      height: spawnsRiv ? 0.00032 : (hasSoak ? 0.00095 : 0.00125),
      splatT: 0.35, slump: 0.12, age: 0, stringCool: 0.4,
      seed: Math.random() * 6.28, irreg: 0.36,
    });

    // 2. Continuous surface-hugging organic 3D rivulet(s) ending in plump hanging teardrop bulbs (Ref 1!)
    if (!hasSoak && (anchor.type === 'leg' || anchor.type === 'part')) {
      const mainRiv = this._spawnRivulet(anchor, styleId, st, {
        length: 0.048 + Math.random() * 0.032,
        width: 0.0032 + Math.random() * 0.0011,
        sway: (Math.random() - 0.5) * 0.55,
      });
      // 65% chance of an organic Y-forked secondary rivulet branch (like left side of Reference Image 1!)
      if (mainRiv && Math.random() < 0.65) {
        const forkBias = (Math.random() < 0.5 ? 1 : -1) * (0.65 + Math.random() * 0.35);
        this._spawnRivulet(anchor, styleId, st, {
          length: 0.030 + Math.random() * 0.022,
          width: 0.0024 + Math.random() * 0.0008,
          sway: (Math.random() - 0.5) * 0.4,
          sideBias: forkBias,
        });
      }
    }

    // 3. Connect nearby viscous impacts with a delicate 3D U-shaped catenary loop (Ref 2!)
    if (strings && st.stringy > 0.50 && this.splats.length >= 2) {
      for (let k = this.splats.length - 2; k >= Math.max(0, this.splats.length - 8); k--) {
        const prev = this.splats[k];
        if (!prev || prev === main || prev.anchor === anchor) continue;
        const d = prev.pos.distanceTo(hitPos);
        if (d > 0.016 && d < 0.092) {
          const hanging = hitPos.y > 0.055 && prev.pos.y > 0.055;
          strings.spawn(prev.anchor, anchor, {
            color: st.color, opacity: Math.min(0.84, st.opacity + 0.08),
            radius: 0.0013, maxLen: 0.125, sag: hanging ? (0.022 + Math.random() * 0.014) : 0.010,
          });
          break;
        }
      }
    }

    // 4. Spawn 6 tiny sparkling splash micro-droplets (analytic ballistic -> floor y=0, ZERO raycasts!)
    _t1.copy(tanV);
    _t2.crossVectors(hitNrm, _t1).normalize();
    for (let k = 0; k < 6; k++) {
      if (this.sparks.length >= MAX_SPARKS) this.sparks.shift();
      const ang = (k / 6) * Math.PI * 2 + (Math.random() - 0.5) * 0.7;
      const spd = 0.32 + Math.random() * 0.62;
      const vel = new Vector3()
        .addScaledVector(_t1, Math.cos(ang) * spd)
        .addScaledVector(_t2, Math.sin(ang) * spd)
        .addScaledVector(hitNrm, 0.16 + Math.random() * 0.26);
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
    this.rivulets.length = 0;
    this.splats.length = 0;
    this.sparks.length = 0;
    this.jetGeo.setDrawRange(0, 0);
    this.rivGeo.setDrawRange(0, 0);
    this.splatMesh.count = 0;
  }

  _jetPoint(jet, targetPos, u, out) {
    const T = jet.flightT;
    const t = u * T;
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
        _v.subVectors(jet.target, jet.origin).divideScalar(jet.flightT);
        _v.y -= 0.5 * G_JET * jet.flightT;
        this._spawnImpact(jet, jet.target, _n, _v, { soak, strings });
      }
      if (jet.landed && jet.age < jet.flightT + jet.dur && soak && jet.anchor.type === 'leg' && soak.leg === jet.anchor.leg && jet.hitUv) {
        const share = Math.min(1, h / jet.dur);
        soak.splat(jet.hitUv.u, jet.hitUv.v, 0.0060, jet.volumeMl * 0.35 * share);
      }
      if (jet.age < jet.flightT + jet.dur) this.jets[jKeep++] = jet;
    }
    this.jets.length = jKeep;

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
          const f = r / J_SEGS;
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

          const tailTaper = Math.min(1, f / 0.16);
          const headCap = f > 0.92 ? Math.sqrt(Math.max(0, 1 - ((f - 0.92) / 0.08) ** 2)) : 1;
          const headBulb = 1 + 0.32 * Math.exp(-(((f - 0.88) / 0.10) ** 2));
          const wave = 1 + 0.13 * Math.sin(f * 24 - jet.age * 52 + jet.phase);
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

    // ---- 2. Advance & build continuous surface-hugging 3D organic rivulet ribbons ----
    let rKeep = 0;
    const { rPos, rNrm, rCol, rThick, _spPos, _spNrm } = this;
    for (let i = 0; i < this.rivulets.length; i++) {
      const riv = this.rivulets[i];
      if (!evalAnchor(riv.nodes[0], _pA, _nA)) continue;
      riv.age += h;
      // Smooth decelerating viscous downward creep along the pre-snapped surface spine
      const remain = 1 - riv.progress;
      riv.progress = Math.min(1, riv.progress + remain * riv.speed * h * 2.1 + h * 0.045);

      const nCount = riv.nodes.length;
      const maxSpan = (nCount - 1) * riv.progress;
      let valid = true;

      // Evaluate current animated world-space spine points & normals
      for (let r = 0; r <= R_SEGS; r++) {
        const f = r / R_SEGS;
        const idxF = f * maxSpan;
        const i0 = Math.min(nCount - 2, Math.floor(idxF));
        const frac = idxF - i0;
        if (!evalAnchor(riv.nodes[i0], _pA, _nA) || !evalAnchor(riv.nodes[i0 + 1], _pB, _nB)) {
          valid = false;
          break;
        }
        _spPos[r].lerpVectors(_pA, _pB, frac);
        _spNrm[r].lerpVectors(_nA, _nB, frac).normalize();
      }
      if (!valid) continue;

      riv.tipPos.copy(_spPos[R_SEGS]);
      riv.tipNrm.copy(_spNrm[R_SEGS]);

      // Spawn Reference 2 & 3 hanging vertical pendant drip ONLY from genuine downward-facing underside surfaces (heel, arch, sole edge, toes — NEVER mid-shin!)
      if (strings && riv.st.stringy > 0.45 && riv.progress >= 0.78 && riv.tipPos.y > 0.055) {
        if (!riv.pendantDone && riv.tipNrm.y < -0.06) {
          riv.pendantDone = true;
          strings.spawnPendant(riv.tipAnchor, {
            color: riv.colorArr, opacity: Math.min(0.84, riv.opacity + 0.08),
            radius: Math.min(0.0020, riv.width * 0.46),
            length: 0.030 + Math.random() * 0.036,
            life: 13,
          });
        }
        if (!riv.loopDone && riv.tipNrm.y < 0.06 && this.rivulets.length >= 2) {
          for (let j = 0; j < rKeep; j++) {
            const other = this.rivulets[j];
            const d = other.tipPos.distanceTo(riv.tipPos);
            if (d > 0.018 && d < 0.082 && other.tipPos.y > 0.055 && other.tipNrm.y < 0.10) {
              riv.loopDone = true;
              strings.spawn(other.tipAnchor, riv.tipAnchor, {
                color: riv.colorArr, opacity: Math.min(0.84, riv.opacity + 0.08),
                radius: 0.0014, maxLen: 0.125, sag: 0.022 + Math.random() * 0.016, life: 13,
              });
              break;
            }
          }
        }
      }

      // Build arched half-dome ribbon along the curved surface spine
      const baseV = rKeep * RIV_V;
      const c = riv.colorArr, op = riv.opacity;
      for (let r = 0; r <= R_SEGS; r++) {
        const f = r / R_SEGS;
        const P = _spPos[r], N = _spNrm[r];
        const prevP = _spPos[Math.max(0, r - 1)], nextP = _spPos[Math.min(R_SEGS, r + 1)];
        _tan.subVectors(nextP, prevP);
        _tan.addScaledVector(N, -_tan.dot(N));
        if (_tan.lengthSq() < 1e-10) _tan.set(0, -1, 0).addScaledVector(N, N.y);
        if (_tan.lengthSq() < 1e-10) _tan.set(1, 0, 0);
        _tan.normalize();
        _u.crossVectors(N, _tan).normalize();

        // Iconic Reference 1 profile:
        //  f = 0.00..0.20 : wide feathered thin upper smear
        //  f = 0.20..0.76 : slender curved raised convex vein
        //  f = 0.76..0.95 : plump rounded hanging teardrop bulb!
        //  f = 0.95..1.00 : smooth hemispherical tip closure
        const topSmear = 0.72 * Math.exp(-(((f - 0.06) / 0.14) ** 2));
        const veinWave = 0.56 * (1 + 0.13 * Math.sin(f * 15 + riv.seed));
        const bulbW = 0.68 * Math.exp(-(((f - 0.87) / 0.095) ** 2));
        const tipCap = f > 0.93 ? Math.sqrt(Math.max(0, 1 - ((f - 0.93) / 0.07) ** 2)) : 1;
        const halfW = riv.width * (topSmear + veinWave + bulbW) * tipCap;

        const topThin = Math.min(1, f / 0.26);
        const bulbH = 1 + 0.96 * Math.exp(-(((f - 0.88) / 0.095) ** 2));
        const domeH = riv.height * (0.10 + 0.56 * topThin) * bulbH * tipCap;

        const topFeather = Math.min(1, f / 0.24);
        // Downward normal tilt right on the bottom belly of the plump teardrop bulb (creates Reference 1's undercut shadow!)
        const tipTilt = f > 0.86 ? ((f - 0.86) / 0.14) * 0.92 : (f < 0.14 ? -0.35 * (1 - f / 0.14) : 0);
        const slopeRatio = Math.min(2.2, (domeH / Math.max(halfW, 1e-4)) * 1.55);

        for (let k = 0; k < R_RAD; k++) {
          const s = k / (R_RAD - 1);
          const ang = s * Math.PI;
          const cx = -Math.cos(ang); // -1..+1 across rivulet width
          const sy = Math.sin(ang);  // 0 at margins, 1 at crest
          const lift = domeH * Math.pow(sy, 0.78) - 0.00018 * (1 - sy); // tucked 0.18 mm at margins for zero gap

          let nx = _u.x * (cx * slopeRatio) + N.x * Math.max(0.16, sy) + _tan.x * tipTilt;
          let ny = _u.y * (cx * slopeRatio) + N.y * Math.max(0.16, sy) + _tan.y * tipTilt;
          let nz = _u.z * (cx * slopeRatio) + N.z * Math.max(0.16, sy) + _tan.z * tipTilt;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;

          const vi = baseV + r * R_RAD + k;
          const v3 = vi * 3, v4 = vi * 4, v2 = vi * 2;
          rPos[v3] = P.x + _u.x * (cx * halfW) + N.x * lift;
          rPos[v3 + 1] = P.y + _u.y * (cx * halfW) + N.y * lift;
          rPos[v3 + 2] = P.z + _u.z * (cx * halfW) + N.z * lift;
          rNrm[v3] = nx; rNrm[v3 + 1] = ny; rNrm[v3 + 2] = nz;
          rCol[v4] = c[0]; rCol[v4 + 1] = c[1]; rCol[v4 + 2] = c[2]; rCol[v4 + 3] = op;
          rThick[v2] = Math.min(1, (domeH / 0.0021) * (0.28 + 0.72 * sy));
          rThick[v2 + 1] = topFeather * Math.min(1, sy / 0.24) * (f > 0.97 ? (1 - f) / 0.03 : 1);
        }
      }

      this.rivulets[rKeep++] = riv;
    }
    this.rivulets.length = rKeep;
    if (rKeep > 0) {
      this.rivGeo.setDrawRange(0, rKeep * RIV_I);
      this.rivGeo.attributes.position.needsUpdate = true;
      this.rivGeo.attributes.normal.needsUpdate = true;
      this.rivGeo.attributes.aCol.needsUpdate = true;
      this.rivGeo.attributes.aThick.needsUpdate = true;
    } else {
      this.rivGeo.setDrawRange(0, 0);
    }

    // ---- 3. Update surface-hugging wet splashes ----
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
        sp.slump = Math.min(0.85, sp.slump + h * sp.st.slump * slope * 0.24);
      }

      const down = _t1.set(0, -1, 0).addScaledVector(_n, _n.y);
      if (down.lengthSq() > 0.04) {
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
      const ht = sp.height * (1.18 - 0.18 * sp.splatT);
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

    // ---- 4. Update tiny sparkling splash micro-droplets (analytic gravity -> floor y=0, zero raycasts) ----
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
    this.rivGeo.dispose(); this.rivMat.dispose();
    this.splatGeo.dispose(); this.splatMat.dispose();
  }
}
