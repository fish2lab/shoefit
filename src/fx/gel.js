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

const MAX_RIVULETS = 44;
const R_SEGS = 22;          // smooth spline longitudinal profile: wispy smear -> beaded organic vein -> plump teardrop bulb
const R_RAD = 9;            // open convex arch (0..PI) hugging curved skin, stocking, or glossy leather with zero gap
const RIV_V = (R_SEGS + 1) * R_RAD;
const RIV_I = R_SEGS * (R_RAD - 1) * 6;

const MAX_SPLATS = 112;     // includes glossy multi-lobed floor puddles & splash hubs
const MAX_SPARKS = 48;

const G_JET = 9.81;
const UP = new Vector3(0, 1, 0);
const _p = new Vector3(), _n = new Vector3(), _v = new Vector3(), _tan = new Vector3();
const _u = new Vector3(), _w = new Vector3(), _t1 = new Vector3(), _t2 = new Vector3();
const _pt = new Vector3(), _sc = new Vector3(), _q = new Quaternion(), _m = new Matrix4();
const _pA = new Vector3(), _pB = new Vector3(), _nA = new Vector3(), _nB = new Vector3();
const _p0 = new Vector3(), _p3 = new Vector3();

/** True when two anchors belong to the same moving leg surface (should stay surface-hugging, never bridged by mid-air ropes). */
const sameLegSurface = (a, b) => !!(a && b && a.type === 'leg' && b.type === 'leg' && a.leg === b.leg);

/** Resolve the matching Soak instance for a leg (supports both single `act.soak` in `ink` and array `act.soaks` in `wet`). */
const soakForLeg = (soak, soaks, leg) => {
  if (!leg) return null;
  if (soak && soak.leg === leg) return soak;
  if (soaks) for (const s of soaks) if (s?.leg === leg) return s;
  return null;
};

/** Compute a surface-locked local tangent direction for an anchor so splat ovals never shear/twist when a leg walks or turns. */
function surfaceTangent(anchor, pos, nrm, out) {
  if (anchor?.type === 'leg' && anchor.leg?.root) {
    // Project the leg's own anatomical down axis (-Y in shoe-rest/root space) onto the local tangent plane
    const e = anchor.leg.root.matrixWorld.elements;
    out.set(-e[4], -e[5], -e[6]);
  } else if (anchor?.type === 'part' && anchor.mesh) {
    const e = anchor.mesh.matrixWorld.elements;
    out.set(-e[4], -e[5], -e[6]);
  } else if (anchor?.type === 'mesh' && anchor.mesh) {
    const e = anchor.mesh.matrixWorld.elements;
    out.set(-e[4], -e[5], -e[6]);
  } else {
    out.set(0, -1, 0);
  }
  out.addScaledVector(nrm, -out.dot(nrm));
  if (out.lengthSq() < 1e-5) {
    out.set(0, -1, 0).addScaledVector(nrm, nrm.y);
  }
  if (out.lengthSq() < 1e-5) out.set(1, 0, 0).addScaledVector(nrm, -nrm.x);
  return out.normalize();
}

/** Preset liquid styles for the single-shot ~2 mL squirt jet tool. */
export const GEL_STYLES = {
  cream: { name: '半透粘液', color: [0.985, 0.968, 0.925], opacity: 0.76, slump: 0.54, stringy: 1.00, soakId: 'cream' },
  jelly: { name: '樱花啫喱', color: [1.0, 0.42, 0.66],     opacity: 0.68, slump: 0.48, stringy: 0.95, soakId: 'jelly' },
  honey: { name: '琥珀蜂蜜', color: [0.95, 0.46, 0.03],    opacity: 0.78, slump: 0.58, stringy: 1.00, soakId: 'honey' },
  clear: { name: '晶透清水', color: [0.84, 0.95, 1.0],     opacity: 0.42, slump: 0.92, stringy: 0.15, soakId: 'water' },
  ink:   { name: '蓝黑墨水', color: [0.03, 0.08, 0.28],    opacity: 0.88, slump: 0.88, stringy: 0.25, soakId: 'ink'   },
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
    float sp1 = pow(max(dot(R, L1), 0.0), 300.0) * 5.0;
    float sp2 = pow(max(dot(R, L2), 0.0), 170.0) * 3.2;
    float sp3 = pow(max(dot(R, L3), 0.0), 90.0) * 1.1;
    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.55)), 0.0), 2.4) * 1.1;

    vec3 tint = vCol.rgb;
    float milk = smoothstep(0.62, 0.88, dot(tint, vec3(0.3, 0.5, 0.2)));
    float isDark = smoothstep(0.84, 0.92, vCol.a) * (1.0 - milk);
    float wrap = 0.54 + 0.46 * max(dot(N, L1), 0.0);

    vec3 clearBody = tint * (0.36 + 0.54 * (1.0 - ndv)) + tint * caustic * 0.65;
    vec3 pearlBody = mix(vec3(0.85, 0.81, 0.76), tint * 1.03, wrap) + vec3(1.0, 0.98, 0.94) * fres * 0.24;
    vec3 darkBody  = tint * (0.50 + 0.50 * wrap);
    vec3 body = mix(mix(clearBody, darkBody, isDark), pearlBody, milk);

    vec3 col = body
             + vec3(1.0, 0.995, 0.985) * (sp1 + sp2 + sp3)
             + mix(vec3(0.94, 0.98, 1.0), tint, 0.20 * (1.0 - milk)) * fres * 0.88;

    float alpha = mix(vCol.a * (0.32 + 0.62 * (1.0 - ndv * 0.45)), vCol.a, max(isDark, milk * 0.68));
    alpha = clamp(alpha + fres * 0.46 + clamp(sp1 + sp2, 0.0, 1.0) * 0.88, 0.20, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

/* ---------------- Shader 2: Continuous Surface-Hugging Multi-Lobe Organic 3D Rivulet Ribbon ----------------
 * Directly models the optical cues across Reference Images 0-9:
 *  - Wispy, smoky-clear feathered upper tail & edges (silky fade with zero scissor-cut border even on black patent leather!)
 *  - Warm creamy-ivory luminous core concentrated in swollen intermediate lobes & overhanging teardrop bulbs (Ref 0, 4, 9)
 *  - Soft dark refractive contact undercut shadow beneath overhanging lower lips (N.y < 0)
 *  - Blazing pure-white wet crest reflection streaks + razor-sharp pinpoint catchlights! */
const RIV_VERT = /* glsl */`
  attribute vec4 aCol;
  attribute vec2 aThick; // x: local physical thickness (0=wispy smear, 1=plump bulb), y: smooth edge feather (0..1)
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
    float fres = pow(1.0 - ndv, 2.9);
    vec3 R = reflect(-V, N);

    vec3 L1 = normalize(vec3(0.28, 0.92, 0.26));
    vec3 L2 = normalize(vec3(-0.68, 0.52, -0.52));
    vec3 L3 = normalize(vec3(0.36, 0.16, 0.92));
    float spec1 = pow(max(dot(R, L1), 0.0), 340.0) * 5.8;
    float spec2 = pow(max(dot(R, L2), 0.0), 120.0) * 1.15;
    float spec3 = pow(max(dot(R, L3), 0.0), 210.0) * 3.6;
    float pinGlint = pow(max(dot(R, L1), 0.0), 760.0) * 7.6;
    // Elongated studio softbox & side-window reflection ribbons for photographic glossy liquid relief
    vec3 wZ = normalize(vec3(0.34, 0.12, 0.93)), wX = normalize(cross(vec3(0.0, 1.0, 0.0), wZ));
    vec2 wA = vec2(dot(R, wX), R.y - wZ.y) / vec2(0.065, 0.28); wA *= wA;
    float winRibbon = dot(R, wZ) > 0.0 ? exp(-wA.x * wA.x - wA.y * wA.y) * 2.4 : 0.0;
    vec3 bZ = normalize(vec3(0.24, 0.94, 0.24)), bX = normalize(cross(vec3(0.0, 0.0, 1.0), bZ)), bY = cross(bZ, bX);
    vec2 bA = vec2(dot(R, bX) / 0.20, dot(R, bY) / 0.075); bA *= bA;
    float boxRibbon = dot(R, bZ) > 0.0 ? exp(-bA.x * bA.x - bA.y * bA.y) * 2.8 : 0.0;
    float broad = pow(max(dot(R, L1), 0.0), 36.0) * 0.26 + pow(max(dot(R, L3), 0.0), 28.0) * 0.22;

    float thick = clamp(vThick.x, 0.0, 1.0);
    // Double-smooth feathering for silky wispy edge fade (crucial on black patent leather & dark stockings!)
    float feather = smoothstep(0.0, 1.0, clamp(vThick.y, 0.0, 1.0));
    float softEdge = feather * (0.45 + 0.55 * feather);

    vec3 tint = vCol.rgb;
    float milk = smoothstep(0.62, 0.88, dot(tint, vec3(0.3, 0.5, 0.2)));
    float isDark = smoothstep(0.84, 0.92, vCol.a) * (1.0 - milk);

    // Rich dark refractive/contact undercut shadow beneath downward-facing bulging lobes & meniscus edges (makes rivulets pop over white stockings too!)
    float under = smoothstep(0.22, -0.56, N.y) * smoothstep(0.20, 0.85, thick);
    float sideUndercut = smoothstep(0.42, 0.05, feather) * smoothstep(0.22, 0.85, thick) * (0.42 + 0.58 * max(0.0, -N.y + 0.30));
    float undercutDark = clamp(under * 0.52 + sideUndercut * 0.38, 0.0, 0.64);

    float wrap = 0.54 + 0.46 * max(dot(N, L1), 0.0);
    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.52)), 0.0), 2.5) * 1.25;

    // Warm creamy-ivory luminous core vs misty-translucent thin film
    vec3 pearlEdge = vec3(0.84, 0.82, 0.79);
    vec3 pearlCore = mix(vec3(0.86, 0.80, 0.72), tint * 1.04, wrap);
    vec3 pearlCol = mix(pearlEdge, pearlCore, smoothstep(0.14, 0.76, thick)) * (1.0 - undercutDark);

    vec3 deepJewel = tint * mix(vec3(0.50), tint * 0.68, 0.5);
    vec3 jewelCol = (mix(tint * 0.48, deepJewel, pow(1.0 - ndv, 1.4) * 0.75 + thick * 0.34) + tint * caustic * 0.78) * (1.0 - undercutDark);
    vec3 darkCol = tint * (0.48 + 0.52 * wrap);
    vec3 baseCol = mix(mix(jewelCol, darkCol, isDark), pearlCol, milk);

    // Pure-white dielectric wet highlight streaks + studio softbox ribbons + pinpoint sparkles
    vec3 specCol = vec3(1.0, 0.995, 0.985) * (spec1 + spec2 + spec3 + pinGlint + (winRibbon + boxRibbon) * (0.35 + 0.65 * fres))
                 + mix(vec3(0.96, 0.98, 1.0), tint, 0.14 * (1.0 - milk)) * (fres * 1.02 + broad);
    vec3 col = baseCol + specCol;

    float thickOp = smoothstep(0.06, 0.90, thick);
    float bodyA = mix(vCol.a * (0.10 + 0.72 * thickOp), vCol.a * (0.12 + 0.74 * thickOp), milk);
    float shadowA = undercutDark * 0.58;
    float specA = clamp(spec1 + spec3 + pinGlint + (winRibbon + boxRibbon) * 0.55, 0.0, 1.0) * 0.96 + fres * 0.44;
    float alpha = clamp((bodyA + shadowA + specA) * softEdge, 0.0, 0.95);
    if (alpha < 0.012) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

/* ---------------- Shader 3: Glossy Multi-Lobed Floor Puddles (Ref 5, 7, 8!), Splash Hubs & Micro-Droplets ---------------- */
const SPLAT_VERT = /* glsl */`
  attribute vec4 aTint;
  attribute vec4 aState; // x: splat progress (0=flying spark, 1=landed), y: runlet slump OR negative = puddle flag!, z: seed, w: irregular amp
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vTint;
  varying float vThick;
  varying float vSplat;
  varying float vEdge;
  varying float vPuddle;

  vec3 deform(vec3 p, vec4 st) {
    float sp = st.x;
    float isPud = step(st.y, -0.5);
    float run = max(0.0, st.y) * sp;
    float yFlat = mix(p.y, max(p.y, -0.02) * (isPud > 0.5 ? 0.42 : 0.55) + 0.012, sp);
    float rXZ = length(p.xz);
    float ang = atan(p.z, p.x);
    float tail = isPud > 0.5 ? 1.0 : mix(1.0, 0.66 + 0.42 * smoothstep(-0.9, 0.7, p.x), sp);
    float rip = 1.0 + st.w * sp * (
      0.18 * sin(ang * 2.0 + st.z) +
      0.13 * sin(ang * 3.0 - st.z * 1.3) +
      0.09 * sin(ang * 5.0 + st.z * 2.1)
    ) * smoothstep(0.15, 0.96, rXZ);
    vec3 q = vec3(p.x * rip, yFlat, p.z * rip * tail);
    // Floor puddle: silky flat meniscus pillow (smooth dome + subtle curved rim lip, NO hard crater wall!)
    if (isPud > 0.5) {
      float dome = max(0.0, 1.0 - rXZ * rXZ * 0.85);
      float rimLip = exp(-pow((rXZ - 0.86) / 0.14, 2.0)) * 0.10 * sp;
      float coreDome = exp(-rXZ * rXZ * 3.8) * 0.24 * sp;
      q.y = max(0.0, q.y) * (0.46 + dome * 0.32 + rimLip + coreDome);
    } else {
      q.x += run * smoothstep(-0.35, 0.95, p.x) * (0.35 + 0.65 * smoothstep(-0.01, 0.55, q.y));
      q.y *= 1.0 + 0.22 * clamp(run * 0.35, 0.0, 1.0) * smoothstep(0.25, 0.95, p.x);
    }
    return q;
  }

  void main() {
    vTint = aTint;
    vSplat = aState.x;
    vPuddle = step(aState.y, -0.5);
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
    vEdge = smoothstep(0.28, 0.98, length(position.xz));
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
  varying float vPuddle;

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
    float spec1 = pow(max(dot(R, L1), 0.0), 340.0) * 5.6;
    float spec2 = pow(max(dot(R, L2), 0.0), 110.0) * 1.1;
    float spec3 = pow(max(dot(R, L3), 0.0), 210.0) * 3.4;
    float pinGlint = pow(max(dot(R, L1), 0.0), 760.0) * 7.4;
    vec3 bZ = normalize(vec3(0.24, 0.94, 0.24)), bX = normalize(cross(vec3(0.0, 0.0, 1.0), bZ)), bY = cross(bZ, bX);
    vec2 bA = vec2(dot(R, bX) / 0.22, dot(R, bY) / 0.08); bA *= bA;
    float boxStrip = dot(R, bZ) > 0.0 ? exp(-bA.x * bA.x - bA.y * bA.y) * 2.5 : 0.0;
    float card = pow(max(dot(R, L1), 0.0), 34.0) * 0.26 + pow(max(dot(R, L3), 0.0), 28.0) * 0.22;

    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.55)), 0.0), 2.6) * 1.18;
    vec3 tint = vTint.rgb;
    float milk = smoothstep(0.62, 0.88, dot(tint, vec3(0.3, 0.5, 0.2)));
    float isDark = smoothstep(0.84, 0.92, vTint.a) * (1.0 - milk);
    float wrap = 0.54 + 0.46 * max(dot(N, L1), 0.0);
    float under = smoothstep(0.18, -0.55, N.y) * smoothstep(0.16, 0.82, vThick) * 0.44;

    // Special glassy floor puddle optics:
    // Translucent dark-wet glossy basin + cloudy pooled center + razor-thin directional crescent rim highlight
    float pudCore = smoothstep(0.68, 0.08, vEdge);
    float pudRimBand = smoothstep(0.76, 0.90, vEdge) * (1.0 - smoothstep(0.92, 0.99, vEdge));
    vec2 rimDir = normalize(vec2(N.x, N.z) + vec2(1e-4, 0.0));
    float arcFront = pow(max(0.0, dot(rimDir, normalize(vec2(0.38, 0.92)))), 5.0);
    float arcBack  = pow(max(0.0, dot(rimDir, normalize(vec2(-0.55, -0.83)))), 7.0) * 0.55;
    float crescent = pudRimBand * (arcFront * 1.45 + arcBack);

    vec3 deepTint = tint * mix(vec3(0.52), tint * 0.68, 0.5);
    vec3 clearCol = (mix(tint * 0.44, deepTint, rim * 0.72 + vEdge * 0.34) + tint * caustic * 0.76) * (1.0 - under);
    vec3 pearlCol = mix(vec3(0.85, 0.80, 0.74), tint * 1.03, wrap) * (1.0 - under);
    vec3 darkCol  = tint * (0.48 + 0.52 * wrap);
    vec3 baseCol = mix(mix(clearCol, darkCol, isDark), pearlCol, milk) * mix(0.74, 1.0, smoothstep(0.0, 0.22, vThick));
    if (vPuddle > 0.5) {
      baseCol = mix(baseCol * 0.45, baseCol * 1.04, pudCore);
    }

    vec3 specCol = vec3(1.0, 0.995, 0.985) * (spec1 + spec2 + spec3 + pinGlint + boxStrip * (0.35 + 0.65 * fres) + crescent * vPuddle * 2.2)
                 + mix(vec3(0.95, 0.98, 1.0), tint, 0.18 * (1.0 - milk)) * (fres * (vPuddle > 0.5 ? 0.54 : 1.08) + card);
    vec3 col = baseCol + specCol;

    float clearA = mix(vTint.a * 0.22, min(0.86, vTint.a * 0.90), rim * 0.68 + vEdge * 0.32);
    float pearlA = vTint.a * (vPuddle > 0.5 ? (0.07 + 0.64 * pudCore * pudCore) : (0.20 + 0.68 * vThick));
    float alpha = mix(mix(clearA, vTint.a * (0.72 + 0.28 * vThick), isDark), pearlA, milk);
    float feather = 1.0 - smoothstep(0.72, 1.0, vEdge) * (vPuddle > 0.5 ? 0.96 : 0.72) * vSplat;
    float rimSpecA = clamp(spec1 + spec3 + pinGlint + crescent * vPuddle * 1.4, 0.0, 1.0) * 0.94;
    alpha = clamp((alpha + under * 0.45 + fres * (vPuddle > 0.5 ? 0.18 : 0.48)) * feather + rimSpecA * (1.0 - smoothstep(0.94, 1.0, vEdge)), 0.01, 0.95);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * High-performance Single-Shot ~2 mL Liquid Jet, Surface-Hugging Multi-Lobe Organic Rivulets,
 * Glossy Floor Puddles & Solid-Shoe Liquid Interaction System.
 * Zero per-frame raycasts (< 0.25 ms/frame CPU, 3 batched draw calls total).
 */
export class GelSystem {
  constructor() {
    this.jets = [];
    this.rivulets = [];
    this.splats = [];
    this.sparks = [];
    this.blobs = this.splats;
    this.prevBelt = 0;

    this.group = new Group();
    this.mesh = this.group;

    // 1. Batched continuous tubular jet geometry (depthWrite: true so mid-flight streams stay sharp in DOF!)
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

    // 2. Batched surface-hugging multi-lobe 3D organic rivulet ribbons (up to 44 smooth creeping rivulets!)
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

    // 3. Instanced glossy floor puddles, impact splashes & ballistic splash micro-droplets
    const cap = MAX_SPLATS + MAX_SPARKS;
    const sGeo = this.splatGeo = new SphereGeometry(1, 20, 14);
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

    this._spPos = Array.from({ length: R_SEGS + 1 }, () => new Vector3());
    this._spNrm = Array.from({ length: R_SEGS + 1 }, () => new Vector3());
    this._rawPos = Array.from({ length: 12 }, () => new Vector3());
    this._rawNrm = Array.from({ length: 12 }, () => new Vector3());
  }

  get active() {
    return this.jets.length > 0 || this.rivulets.length > 0 || this.splats.length > 0 || this.sparks.length > 0;
  }

  /** Fire ONE crisp ~2 mL arched liquid column from nozzle `origin` to `target` (or `anchor`). */
  squirt(origin, target, styleId = 'cream', {
    anchor = null, hitUv = null, normal = null, shoeHit = null, mirrorHit = null, speed = 2.35, volumeMl = 2.0, onHit = null,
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
      shoeHit: shoeHit || null,
      mirrorHit: mirrorHit || null,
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

  /** Spawn a glassy multi-lobed floor puddle with bright crescent meniscus rim (Ref 0, 5, 7, 8!). */
  spawnFloorPuddle(pos, colorArr = [0.985, 0.968, 0.925], opacity = 0.78, radius = 0.018) {
    // Coalesce into an existing nearby puddle instead of cluttering!
    for (const sp of this.splats) {
      if (sp.isPuddle && sp.pos.distanceTo(pos) < sp.radius * 0.85 + radius * 0.65) {
        sp.radius = Math.min(0.048, Math.hypot(sp.radius, radius * 0.65));
        sp.height = Math.min(0.0022, sp.height + 0.00025);
        return sp;
      }
    }
    const anc = { type: 'world', pos: new Vector3(pos.x, 0.0005, pos.z), normal: new Vector3(0, 1, 0), scrolls: true };
    return this._pushSplat({
      styleId: 'cream', st: GEL_STYLES.cream,
      colorArr: colorArr.slice(), opacity,
      attached: true, anchor: anc, isPuddle: true,
      pos: anc.pos.clone(), nrm: UP.clone(), tanDir: new Vector3(1, 0, 0),
      radius, streak: 1.05 + Math.random() * 0.25,
      height: Math.min(0.0018, 0.0009 + radius * 0.025),
      splatT: 0.25, slump: -1, age: 0, stringCool: 1.0,
      seed: Math.random() * 6.28, irreg: 0.52 + Math.random() * 0.35,
    });
  }

  /** Directly attach wet liquid onto any anchor (legs, worn shoes, solid TakenOffShoes, or floor). */
  attach(anchor, styleId = 'cream', { radius = 0.007, soak = null, soaks = null, strings = null, takenOff = null, shoeHit = null, hitUv = null, splashDir = null, runlet = false } = {}) {
    const st = GEL_STYLES[styleId] || GEL_STYLES.cream;
    if (!evalAnchor(anchor, _p, _n)) return null;

    // Pouring/painting inside a solid shoe creates a realistic localized volume-conserving insole deposit (no duplicate splat!)
    if (shoeHit?.isInside && takenOff) {
      takenOff.addLiquid(shoeHit.shoeIdx, _p, st.color, st.opacity, 0.28, { slump: st.slump, stringy: st.stringy });
      return null;
    }

    if (anchor.type === 'world') {
      return this.spawnFloorPuddle(_p, st.color, st.opacity, Math.max(0.013, radius * 2.0));
    }

    const dir = surfaceTangent(anchor, _p, _n, new Vector3());

    const sp = this._pushSplat({
      styleId, st,
      colorArr: st.color.slice(), opacity: shoeHit?.isInside ? st.opacity * 0.55 : st.opacity * 0.72,
      attached: true, anchor, isPuddle: false,
      pos: _p.clone(), nrm: _n.clone(), tanDir: dir,
      radius: runlet ? radius * 0.50 : radius * 0.65,
      streak: runlet ? (1.8 + Math.random() * 0.5) : (1.25 + Math.random() * 0.40),
      height: Math.min(0.0010, radius * 0.12),
      splatT: 0.32, slump: runlet ? 0.35 : 0.10, age: 0, stringCool: 0.35,
      seed: Math.random() * 6.28, irreg: 0.38 + Math.random() * 0.3,
    });

    const legSoak = anchor.type === 'leg' ? soakForLeg(soak, soaks, anchor.leg) : null;
    const hasSoak = !!(legSoak && hitUv);
    if (hasSoak) {
      legSoak.splat(hitUv.u, hitUv.v, Math.max(0.0045, radius * 0.8), 0.08);
    }
    const needRiv = !shoeHit?.isInside && (anchor.type === 'leg' || anchor.type === 'part' || anchor.type === 'mesh')
      && (!hasSoak || (legSoak.mediumId === 'water' && styleId !== 'clear'));
    if (needRiv && Math.random() < 0.72) {
      this._spawnRivulet(anchor, styleId, st, { length: 0.034 + Math.random() * 0.026, width: 0.0026 + Math.random() * 0.0010, sway: (Math.random() - 0.5) * 0.45 });
    }

    if (strings && st.stringy > 0.50 && this.splats.length >= 2) {
      const prev = this.splats[this.splats.length - 2];
      if (prev && prev !== sp && prev.anchor && !prev.isPuddle && !sameLegSurface(prev.anchor, anchor)
        && prev.pos.distanceTo(_p) < 0.090 && prev.pos.distanceTo(_p) > 0.015) {
        strings.spawn(prev.anchor, anchor, {
          color: st.color, opacity: Math.min(0.84, st.opacity + 0.08),
          radius: 0.0013, maxLen: 0.12, sag: _p.y > 0.045 ? 0.018 : 0.010,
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

  /** Snap a nearby world point onto the closest surface vertex with compatible normal (called ONCE at impact!). */
  _snapAnchor(anchor, worldTarget, refNrm = null, maxRadius = 0.016) {
    const maxD2 = maxRadius * maxRadius;
    if (anchor?.type === 'mesh' && anchor.mesh?.geometry?.attributes?.position) {
      const { mesh } = anchor;
      mesh.updateWorldMatrix(true, false);
      const inv = mesh.matrixWorld.clone().invert();
      const want = worldTarget.clone().applyMatrix4(inv);
      const p = mesh.geometry.attributes.position.array;
      const n = p.length / 3;
      const step = n > 2400 ? 2 : 1;
      let best = -1, bestD = maxD2;
      for (let i = 0; i < n; i += step) {
        const k = i * 3;
        const dx = p[k] - want.x, dy = p[k + 1] - want.y, dz = p[k + 2] - want.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD) { bestD = d2; best = i; }
      }
      return best >= 0 ? { type: 'mesh', mesh, idx: best, flipNormal: anchor.flipNormal } : null;
    }
    if (anchor?.type === 'leg' && anchor.leg?.outer?.p) {
      const { leg, layer } = anchor;
      leg.root.updateWorldMatrix(true, false);
      const inv = leg.root.matrixWorld.clone().invert();
      const want = worldTarget.clone().applyMatrix4(inv);
      const refLoc = refNrm ? refNrm.clone().transformDirection(inv).normalize() : null;
      const p = layer.p, nr = layer.nr, s = layer.s, used = layer.used, n = layer.n;
      const hy = leg.U.uHinge.value.x, hz = leg.U.uHinge.value.y, beta = leg.beta || 0;
      const m0 = leg.U.uLeg.value[0].elements, m1 = leg.U.uLeg.value[1].elements;
      let best = -1, bestD = maxD2;
      for (let i = 0; i < n; i++) {
        if (used && !used[i]) continue;
        const k = i * 3;
        let x = p[k], y = p[k + 1], z = p[k + 2];
        let ux = nr[k], uy = nr[k + 1], uz = nr[k + 2];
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
          if (refLoc) {
            const nx0 = m0[0] * ux + m0[4] * uy + m0[8] * uz;
            const ny0 = m0[1] * ux + m0[5] * uy + m0[9] * uz;
            const nz0 = m0[2] * ux + m0[6] * uy + m0[10] * uz;
            const nx1 = m1[0] * ux + m1[4] * uy + m1[8] * uz;
            const ny1 = m1[1] * ux + m1[5] * uy + m1[9] * uz;
            const nz1 = m1[2] * ux + m1[6] * uy + m1[10] * uz;
            ux = t * nx0 + it * nx1; uy = t * ny0 + it * ny1; uz = t * nz0 + it * nz1;
          }
        }
        const ang = beta * (aS > 1 ? 1 : aS);
        if (ang) {
          const c = Math.cos(ang), sn = Math.sin(ang);
          const dy = y - hy, dz = z - hz;
          y = c * dy - sn * dz + hy; z = sn * dy + c * dz + hz;
          if (refLoc) {
            const rny = c * uy - sn * uz, rnz = sn * uy + c * uz;
            uy = rny; uz = rnz;
          }
        }
        const dx = x - want.x, dy = y - want.y, dz = z - want.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= bestD) continue;
        if (refLoc && (ux * refLoc.x + uy * refLoc.y + uz * refLoc.z) < 0.35) continue;
        bestD = d2; best = i;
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
      let best = -1, bestD = maxD2;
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
      return best >= 0 ? { type: 'part', leg, mesh, idx: best, flipNormal: anchor.flipNormal } : null;
    }
    return null;
  }

  /** Trace a continuous curved 10-node surface-hugging spine following gravity down skin, sock, or solid shoe. */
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
      const down = new Vector3(0, -1, 0).addScaledVector(curNrm, curNrm.y);
      if (down.lengthSq() < 0.025) {
        down.set(sideBias || (Math.random() - 0.5) * 0.6, -0.35, 0.85).addScaledVector(curNrm, -0.35);
      }
      down.normalize();
      const side = new Vector3().crossVectors(curNrm, down);
      if (side.lengthSq() > 1e-6) side.normalize();
      const bend = sway * Math.sin(s * 0.78 + seed) + sideBias * Math.exp(-s * 0.42);
      const nextPt = curPos.clone()
        .addScaledVector(down, stepLen)
        .addScaledVector(side, stepLen * bend);

      const snapped = this._snapAnchor(curAnc, nextPt, curNrm, Math.max(0.010, stepLen * 1.6));
      if (!snapped || !evalAnchor(snapped, _pA, _nA)) break;
      const dStep = _pA.distanceTo(curPos);
      if (dStep < 0.0020 || dStep > stepLen * 2.2) break;
      nodes.push(snapped);
      curAnc = snapped;
      curPos.copy(_pA);
      curNrm.copy(_nA);
      if (curPos.y <= 0.0035) break;
    }

    if (nodes.length < 3) return null;
    if (this.rivulets.length >= MAX_RIVULETS) this.rivulets.shift();
    const riv = {
      styleId, st,
      colorArr: st.color.slice(), opacity: st.opacity,
      nodes,
      width,
      height: Math.min(0.0025, width * 0.56),
      progress: startProgress,
      speed: 0.24 + st.slump * 0.34,
      age: 0,
      seed,
      // Asymmetric intermediate viscous lobes along the meandering vein (Ref 9!)
      lobe1: 0.36 + Math.random() * 0.14,
      lobe2: 0.62 + Math.random() * 0.12,
      lobeAmp: 0.35 + Math.random() * 0.35,
      tipPos: curPos.clone(),
      tipNrm: curNrm.clone(),
      tipAnchor: nodes[nodes.length - 1],
      pendantDone: false,
      loopDone: false,
    };
    this.rivulets.push(riv);
    return riv;
  }

  _spawnImpact(jet, hitPos, hitNrm, hitVel, { soak, soaks, strings, takenOff }) {
    const { st, styleId, anchor, hitUv, shoeHit, mirrorHit } = jet;
    const tanV = surfaceTangent(anchor, hitPos, hitNrm, new Vector3());

    // ---- Case 0: Hit the dressing mirror glass -> refractive sliding mirror droplets + sparks! ----
    if (mirrorHit?.mirror) {
      mirrorHit.mirror.splash(mirrorHit.x, mirrorHit.y, st.color, st.opacity, 0.0052 + Math.random() * 0.0028, st.slump);
      this._spawnSparks(hitPos, hitNrm, tanV, st, 4, true);
      jet.onHit?.(null, anchor);
      return;
    }

    // ---- Case A: Hit the floor -> glossy multi-lobed translucent floor puddle (Ref 0, 5, 7, 8!) ----
    if (anchor.type === 'world') {
      const pud = this.spawnFloorPuddle(hitPos, st.color, st.opacity, 0.019 + Math.random() * 0.009);
      this._spawnSparks(hitPos, hitNrm, tanV, st);
      jet.onHit?.(pud, anchor);
      return;
    }

    // ---- Case B: Hit INSIDE a solid shoe (lining / insole cavity) -> volume-conserving insole deposit + wall rivulet + strap filament ----
    if (shoeHit?.isInside && takenOff) {
      // If hitting high on the inner leather wall (lining), part clings as a wall rivulet and the rest runs onto the insole below
      const highWall = shoeHit.part === 'lining' && hitPos.y > 0.036;
      takenOff.addLiquid(shoeHit.shoeIdx, hitPos, st.color, st.opacity, highWall ? jet.volumeMl * 0.65 : jet.volumeMl, { slump: st.slump, stringy: st.stringy });
      if (highWall) {
        this._spawnRivulet(anchor, styleId, st, { length: 0.026, width: 0.0026, sway: (Math.random() - 0.5) * 0.4 });
      }
      // If the shoe has a Mary Jane strap, spin a gleaming filament from the strap across the open mouth (Ref 4!)
      const strapMesh = shoeHit.pair?.parts?.strap;
      if (strings && strapMesh && st.stringy > 0.5 && Math.random() < 0.65) {
        const strapAnc = this._snapAnchor({ type: 'mesh', mesh: strapMesh }, hitPos.clone().add(new Vector3(0, 0.035, 0)));
        if (strapAnc) {
          strings.spawn(strapAnc, anchor, {
            color: st.color, opacity: Math.min(0.86, st.opacity + 0.08),
            radius: 0.0014, maxLen: 0.13, sag: 0.014, life: 16,
          });
        }
      }
      this._spawnSparks(hitPos, UP, tanV, st, 4, true);
      jet.onHit?.(null, anchor);
      return;
    }

    const legSoak = anchor.type === 'leg' ? soakForLeg(soak, soaks, anchor.leg) : null;
    const hasSoak = !!(legSoak && hitUv);
    const spawnsRiv = (anchor.type === 'leg' || anchor.type === 'part' || anchor.type === 'mesh')
      && (!hasSoak || (legSoak.mediumId === 'water' && styleId !== 'clear'));

    // 1. Subtle ultra-thin splash hub (never forms a chalk mushroom cap over feathered rivulets!)
    const main = this._pushSplat({
      styleId, st,
      colorArr: st.color.slice(), opacity: spawnsRiv ? st.opacity * 0.34 : st.opacity,
      attached: true, anchor, isPuddle: false,
      pos: hitPos.clone(), nrm: hitNrm.clone(), tanDir: tanV.clone(),
      radius: hasSoak ? 0.0036 : (spawnsRiv ? (0.0036 + Math.random() * 0.0010) : (0.0052 + Math.random() * 0.0014)),
      streak: hasSoak ? 1.20 : (1.32 + Math.random() * 0.25),
      height: spawnsRiv ? 0.00030 : (hasSoak ? 0.00095 : 0.00125),
      splatT: 0.35, slump: 0.12, age: 0, stringCool: 0.4,
      seed: Math.random() * 6.28, irreg: 0.36,
    });

    // 2. Continuous surface-hugging multi-lobe 3D rivulets down legs OR glossy solid shoe leather/straps!
    if (spawnsRiv) {
      const onShoe = anchor.type === 'mesh' || anchor.type === 'part';
      const baseLen = onShoe ? (0.034 + Math.random() * 0.026) : (0.050 + Math.random() * 0.034);
      const mainRiv = this._spawnRivulet(anchor, styleId, st, {
        length: baseLen,
        width: (onShoe ? 0.0029 : 0.0033) + Math.random() * 0.0011,
        sway: (Math.random() - 0.5) * 0.65,
      });
      if (mainRiv && Math.random() < 0.68) {
        const forkBias = (Math.random() < 0.5 ? 1 : -1) * (0.65 + Math.random() * 0.35);
        this._spawnRivulet(anchor, styleId, st, {
          length: baseLen * 0.65,
          width: 0.0023 + Math.random() * 0.0008,
          sway: (Math.random() - 0.5) * 0.45,
          sideBias: forkBias,
        });
      }

      // Special Mary Jane strap interaction (Ref 4!): hitting the strap hangs a gleaming drip/catenary straight off the strap AND drips a splash into the insole pool below!
      if (shoeHit?.part === 'strap' && takenOff) {
        if (strings && st.stringy > 0.45) {
          strings.spawnPendant(anchor, {
            color: st.color, opacity: Math.min(0.86, st.opacity + 0.08),
            radius: 0.0017, length: 0.024 + Math.random() * 0.020, life: 15,
          });
        }
        // Secondary trickle into the insole directly under the strap
        takenOff.addLiquid(shoeHit.shoeIdx, hitPos.clone().setY(0.025), st.color, st.opacity, jet.volumeMl * 0.35, { slump: st.slump, stringy: st.stringy });
      } else if (shoeHit && hitPos.y > 0.045 && takenOff) {
        // Splashing right on the upper collar rim spills a little over into the insole too (Ref 4 & 6!)
        takenOff.addLiquid(shoeHit.shoeIdx, hitPos.clone().setY(0.025), st.color, st.opacity, jet.volumeMl * 0.20, { slump: st.slump, stringy: st.stringy });
      }
    }

    // 3. Connect nearby viscous impacts across distinct/stationary surfaces (NEVER bridge two points on the same moving leg shin!)
    if (strings && st.stringy > 0.50 && hitPos.y > 0.028 && shoeHit?.part !== 'sole' && this.splats.length >= 2) {
      for (let k = this.splats.length - 2; k >= Math.max(0, this.splats.length - 8); k--) {
        const prev = this.splats[k];
        if (!prev || prev === main || prev.isPuddle || prev.anchor === anchor || prev.pos.y < 0.028) continue;
        if (sameLegSurface(prev.anchor, anchor)) continue;
        const d = prev.pos.distanceTo(hitPos);
        if (d > 0.016 && d < 0.095) {
          const hanging = hitPos.y > 0.042 && prev.pos.y > 0.042;
          strings.spawn(prev.anchor, anchor, {
            color: st.color, opacity: Math.min(0.86, st.opacity + 0.08),
            radius: 0.0013, maxLen: 0.13, sag: hanging ? (0.016 + Math.random() * 0.012) : 0.008, life: 14,
          });
          break;
        }
      }
    }

    // 4. Sparkling ballistic micro-droplets
    this._spawnSparks(hitPos, hitNrm, tanV, st);

    // 5. Soak lubrication deposit when hitting active Soak leg (both ink and wet scenes!)
    if (hasSoak) {
      const wetScale = (legSoak.mediumId === 'water' && styleId !== 'clear') ? 0.10 : 0.45;
      legSoak.splat(hitUv.u, hitUv.v, 0.0068, Math.min(0.95, jet.volumeMl * wetScale));
    }

    jet.onHit?.(main, anchor);
  }

  /** Public helper to spawn a custom-colored 3D surface rivulet (used by dirty-shoe rim overflow & foot coating). */
  spawnCustomRivulet(startAnchor, { color = [0.985, 0.968, 0.925], opacity = 0.78, slump = 0.54, stringy = 0.95, length = 0.048, width = 0.0032, sway = 0, sideBias = 0, startProgress = 0.18 } = {}) {
    const st = { color, opacity, slump, stringy };
    return this._spawnRivulet(startAnchor, 'custom', st, { length, width, sway, sideBias, startProgress });
  }

  _spawnSparks(hitPos, hitNrm, tanV, st, count = 6, fromInside = false) {
    _t1.copy(tanV);
    _t2.crossVectors(hitNrm, _t1);
    if (_t2.lengthSq() < 1e-6) _t2.set(1, 0, 0);
    else _t2.normalize();
    for (let k = 0; k < count; k++) {
      if (this.sparks.length >= MAX_SPARKS) this.sparks.shift();
      const ang = (k / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.7;
      const spd = 0.28 + Math.random() * 0.55;
      const vel = new Vector3()
        .addScaledVector(_t1, Math.cos(ang) * spd)
        .addScaledVector(_t2, Math.sin(ang) * spd)
        .addScaledVector(hitNrm, 0.14 + Math.random() * 0.24);
      this.sparks.push({
        colorArr: st.color.slice(), opacity: st.opacity * 0.92,
        pos: hitPos.clone().addScaledVector(hitNrm, 0.002),
        vel,
        radius: 0.0010 + Math.random() * 0.0011,
        age: 0,
        landed: false,
        seed: Math.random() * 6.28,
        fromInside,
      });
    }
  }

  /** Clear shoe/leg-attached splats & rivulets while preserving floor puddles (used on `命令脱下`). */
  clearAttached() {
    this.jets.length = 0;
    this.rivulets.length = 0;
    this.splats = this.splats.filter((s) => s.isPuddle);
    this.jetGeo.setDrawRange(0, 0);
    this.rivGeo.setDrawRange(0, 0);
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
    out.lerpVectors(jet.origin, targetPos, u);
    out.y += 0.5 * G_JET * T * T * u * (1 - u);
    return out;
  }

  /** Catmull-Rom smooth vector interpolation between P1 and P2 given neighbors P0 and P3. */
  _catmull(p0, p1, p2, p3, t, out) {
    const t2 = t * t, t3 = t2 * t;
    out.set(
      0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
      0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
    );
    return out;
  }

  update(dt, { soak = null, soaks = null, strings = null, takenOff = null, belt = 0 } = {}) {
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
        this._spawnImpact(jet, jet.target, _n, _v, { soak, soaks, strings, takenOff });
      }
      const legSoak = jet.anchor.type === 'leg' ? soakForLeg(soak, soaks, jet.anchor.leg) : null;
      if (jet.landed && jet.age < jet.flightT + jet.dur && legSoak && jet.hitUv) {
        const share = Math.min(1, h / jet.dur);
        const wetScale = (legSoak.mediumId === 'water' && jet.styleId !== 'clear') ? 0.08 : 0.35;
        legSoak.splat(jet.hitUv.u, jet.hitUv.v, 0.0060, jet.volumeMl * wetScale * share);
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

    // ---- 2. Advance & build smooth Catmull-Rom multi-lobe surface-hugging 3D rivulets ----
    let rKeep = 0;
    const { rPos, rNrm, rCol, rThick, _spPos, _spNrm, _rawPos, _rawNrm } = this;
    for (let i = 0; i < this.rivulets.length; i++) {
      const riv = this.rivulets[i];
      const nCount = riv.nodes.length;
      let valid = true;
      for (let nIdx = 0; nIdx < nCount; nIdx++) {
        if (!evalAnchor(riv.nodes[nIdx], _rawPos[nIdx], _rawNrm[nIdx])) {
          valid = false;
          break;
        }
      }
      if (!valid) continue;

      riv.age += h;
      const remain = 1 - riv.progress;
      riv.progress = Math.min(1, riv.progress + remain * riv.speed * h * 2.1 + h * 0.045);

      const maxSpan = (nCount - 1) * riv.progress;
      for (let r = 0; r <= R_SEGS; r++) {
        const f = r / R_SEGS;
        const idxF = f * maxSpan;
        const i1 = Math.min(nCount - 2, Math.floor(idxF));
        const frac = idxF - i1;
        const i0 = Math.max(0, i1 - 1);
        const i2 = i1 + 1;
        const i3 = Math.min(nCount - 1, i1 + 2);
        this._catmull(_rawPos[i0], _rawPos[i1], _rawPos[i2], _rawPos[i3], frac, _spPos[r]);
        _spNrm[r].lerpVectors(_rawNrm[i1], _rawNrm[i2], frac).normalize();
      }

      const prevTipSpeed = riv.tipPos.distanceTo(_spPos[R_SEGS]) / h;
      riv.tipPos.copy(_spPos[R_SEGS]);
      riv.tipNrm.copy(_spNrm[R_SEGS]);

      // Spawn hanging vertical pendant ONLY from genuine downward-facing underside features (sole/heel/arch/toes/strap, N.y < -0.45)
      // when NOT whipping fast during walking; NEVER spawn mid-air loops between two points on the same moving leg!
      if (strings && riv.st.stringy > 0.45 && riv.progress >= 0.80 && riv.tipPos.y > 0.032) {
        if (!riv.pendantDone && riv.tipNrm.y < -0.45 && prevTipSpeed < 0.35) {
          riv.pendantDone = true;
          strings.spawnPendant(riv.tipAnchor, {
            color: riv.colorArr, opacity: Math.min(0.86, riv.opacity + 0.08),
            radius: Math.min(0.0020, riv.width * 0.46),
            length: Math.min(riv.tipPos.y - 0.01, 0.028 + Math.random() * 0.026),
            life: 12,
          });
        }
        if (!riv.loopDone && riv.tipNrm.y < -0.25 && this.rivulets.length >= 2) {
          for (let j = 0; j < rKeep; j++) {
            const other = this.rivulets[j];
            if (sameLegSurface(other.tipAnchor, riv.tipAnchor)) continue;
            const d = other.tipPos.distanceTo(riv.tipPos);
            if (d > 0.018 && d < 0.085 && other.tipPos.y > 0.035 && other.tipNrm.y < -0.15) {
              riv.loopDone = true;
              strings.spawn(other.tipAnchor, riv.tipAnchor, {
                color: riv.colorArr, opacity: Math.min(0.86, riv.opacity + 0.08),
                radius: 0.0014, maxLen: 0.12, sag: 0.018 + Math.random() * 0.014, life: 12,
              });
              break;
            }
          }
        }
      }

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

        // Multi-lobe viscous organic profile (Ref 0, 1, 9!):
        //  - Wispy feathered upper smear (f = 0..0.28)
        //  - Asymmetric swollen tear-beads along meandering mid-vein (lobe1 & lobe2)
        //  - Plump rounded overhanging teardrop bulb at lower head (f = 0.78..0.96)
        const topSmear = 0.76 * Math.exp(-(((f - 0.05) / 0.15) ** 2));
        const lobe1 = riv.lobeAmp * 0.44 * Math.exp(-(((f - riv.lobe1) / 0.085) ** 2));
        const lobe2 = riv.lobeAmp * 0.52 * Math.exp(-(((f - riv.lobe2) / 0.090) ** 2));
        const veinBase = 0.44 * (1 + 0.14 * Math.sin(f * 16 + riv.seed));
        const bulbW = 0.74 * Math.exp(-(((f - 0.87) / 0.095) ** 2));
        const tipCap = f > 0.93 ? Math.sqrt(Math.max(0, 1 - ((f - 0.93) / 0.07) ** 2)) : 1;
        const halfW = riv.width * (topSmear + veinBase + lobe1 + lobe2 + bulbW) * tipCap;

        const topThin = Math.min(1, f / 0.30);
        const lobeH = 1 + (lobe1 + lobe2) * 0.95 + 1.02 * Math.exp(-(((f - 0.88) / 0.095) ** 2));
        const domeH = riv.height * (0.08 + 0.52 * topThin) * lobeH * tipCap;

        const topFeather = Math.min(1, f / 0.28);
        const tipTilt = f > 0.85 ? ((f - 0.85) / 0.15) * 0.95 : (f < 0.16 ? -0.35 * (1 - f / 0.16) : 0);
        const slopeRatio = Math.min(2.3, (domeH / Math.max(halfW, 1e-4)) * 1.65);

        for (let k = 0; k < R_RAD; k++) {
          const s = k / (R_RAD - 1);
          const ang = s * Math.PI;
          const cx = -Math.cos(ang);
          const sy = Math.sin(ang);
          const lift = domeH * Math.pow(sy, 0.76) - 0.00018 * (1 - sy);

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
          rThick[v2] = Math.min(1, (domeH / 0.0021) * (0.24 + 0.76 * sy));
          rThick[v2 + 1] = topFeather * Math.min(1, sy / 0.28) * (f > 0.97 ? (1 - f) / 0.03 : 1);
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

    // ---- 3. Update surface splashes & glossy floor puddles ----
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
      sp.splatT = Math.min(1, sp.splatT + h * (sp.isPuddle ? 4.5 : 12));

      if (!sp.isPuddle) {
        const slope = Math.sqrt(Math.max(0, 1 - _n.y * _n.y));
        if (slope > 0.22 && sp.st.slump > 0.01) {
          sp.slump = Math.min(0.85, sp.slump + h * sp.st.slump * slope * 0.24);
        }
      }

      // Surface-locked tangent basis: follows the deformed mesh frame rigidly during walking/turning (zero twist/drift!)
      const down = surfaceTangent(sp.anchor, _p, _n, _t1);
      if (sp.isPuddle) {
        down.copy(sp.tanDir).addScaledVector(_n, -sp.tanDir.dot(_n));
        if (down.lengthSq() < 1e-6) down.set(1, 0, 0);
        else down.normalize();
      }
      _t2.crossVectors(down, _n).normalize();

      const grow = sp.isPuddle ? (0.45 + 0.55 * sp.splatT) : (0.76 + 0.24 * sp.splatT);
      const rW = sp.radius * grow;
      const rL = rW * (1.0 + (sp.streak - 1.0) * sp.splatT);
      const ht = sp.height * (sp.isPuddle ? 1.0 : (1.18 - 0.18 * sp.splatT));
      _pt.copy(_p).addScaledVector(_n, sp.isPuddle ? 0.0001 : -0.0002);
      _m.makeBasis(down.multiplyScalar(rL), _v.copy(_n).multiplyScalar(ht), _t2.multiplyScalar(rW * (sp.isPuddle ? 0.94 : 0.84)));
      _m.setPosition(_pt);
      this.splatMesh.setMatrixAt(outN, _m);

      const o = outN * 4;
      tint[o] = sp.colorArr[0]; tint[o + 1] = sp.colorArr[1]; tint[o + 2] = sp.colorArr[2]; tint[o + 3] = sp.opacity;
      state[o] = sp.splatT; state[o + 1] = sp.isPuddle ? -1.0 : sp.slump; state[o + 2] = sp.seed; state[o + 3] = sp.irreg;
      outN++;
      this.splats[sKeep++] = sp;
    }
    this.splats.length = sKeep;

    // ---- 4. Update sparkling splash micro-droplets ----
    let spkKeep = 0;
    for (let i = 0; i < this.sparks.length; i++) {
      const k = this.sparks[i];
      k.age += h;
      if (k.age > 3.5) continue;
      if (!k.landed) {
        k.vel.y -= G_JET * h;
        k.pos.addScaledVector(k.vel, h);
        if (dBelt) k.pos.z -= dBelt;
        if (!k.fromInside && takenOff && takenOff.hitTestDrop(k.pos, k.colorArr, k.opacity, 0.12) >= 0) continue;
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
        _sc.set(k.radius * 1.55 * fade, k.radius * 0.25 * fade, k.radius * 1.55 * fade);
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
