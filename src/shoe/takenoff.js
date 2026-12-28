import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh,
  ShaderMaterial, Vector3, Vector4,
} from 'three';
import { SHOES, partGeometry } from './index.js';
import { Last } from './last.js';
import { buckleGeometry, keeperGeometry } from './hardware.js';
import { footUniforms, shoeMaterials, makeMetal, depthMaterial, clearDepthMaterial } from '../materials/index.js';
import { NO_REFLECT } from '../env/floor.js';

const POOL_NX = 24, POOL_NZ = 64, MAX_DEPS = 16;
const _v = new Vector3(), _loc = new Vector3(), _n = new Vector3();

const POOL_VERT = /* glsl */`
  attribute vec4 aPool; // x: uAcross (-1..1), y: wallDist (0..1), z: seatY, w: wallTaperX (dx per m rise)
  attribute float aSlopeZ; // smooth d(seatY)/dz of the insole
  uniform float uWaterY, uTime;
  uniform int uDepCount;
  uniform vec4 uDepA[${MAX_DEPS}]; // x0, z0, x1, z1 (capsule in shoe-local XZ)
  uniform vec4 uDepB[${MAX_DEPS}]; // r0, r1, h0, seed
  uniform vec4 uRipples[4];        // x, z (shoe local), age, amp
  varying vec3 vWPos, vRest, vTanX, vTanZ, vSeatN;
  varying vec4 vPool;
  varying float vHydroH, vDepH;

  float evalDepH(vec2 xz) {
    float hSum = 0.0;
    for (int i = 0; i < ${MAX_DEPS}; i++) {
      if (i >= uDepCount) break;
      vec4 a = uDepA[i], b = uDepB[i];
      vec2 pa = xz - a.xy, ba = a.zw - a.xy;
      float len2 = dot(ba, ba);
      float t = len2 > 1e-8 ? clamp(dot(pa, ba) / len2, 0.0, 1.0) : 0.0;
      float rad = max(0.0025, mix(b.x, b.y, t));
      float d = length(pa - ba * t) / rad;
      if (d < 1.35) {
        float dome = smoothstep(1.16, 0.14, d);
        float h = b.z * pow(dome, 0.70) * (0.85 + 0.15 * t);
        float k = 0.0010;
        float m = max(hSum, h);
        hSum = m + max(k - abs(hSum - h), 0.0) * 0.25;
      }
    }
    return hSum;
  }

  void main() {
    vPool = aPool;
    vec3 p = position;
    float seatY = aPool.z;
    float depH = evalDepH(p.xz);
    float hydroRaw = uWaterY - seatY;
    float hydroH = max(0.0, hydroRaw);

    float hasPool = smoothstep(0.0002, 0.0018, hydroH);
    float edgeMeniscus = (1.0 - smoothstep(0.0, 0.24, aPool.y)) * 0.00075 * hasPool;
    float wave = 0.0;
    if (hasPool > 0.001) {
      for (int i = 0; i < 4; i++) {
        vec4 rp = uRipples[i];
        if (rp.w > 0.001) {
          float d = length(p.xz - rp.xy);
          float front = rp.z * 0.16;
          float ring = exp(-pow((d - front) / 0.011, 2.0)) * exp(-rp.z * 2.5);
          wave += sin((d - front) * 250.0) * ring * rp.w * 0.0012 * hasPool;
        }
      }
    }

    // Surface elevation: localized deposits hug the sloped insole (seatY + depH);
    // hydrostatic basin sits strictly on horizontal plane y = uWaterY ONLY where uWaterY > seatY!
    float yDep = seatY + 0.00035 + depH;
    float yHydro = uWaterY + edgeMeniscus + wave;
    float ySurf = hydroRaw > 0.0 ? max(yDep, yHydro) : yDep;
    float rise = max(0.0, ySurf - seatY);

    // Keep raised liquid strictly inside tapered shoe walls (clamped so toe/heel never over-pinch)
    p.x += aPool.w * min(rise, 0.014);
    p.y = ySurf;
    vHydroH = hydroRaw;
    vDepH = depH;
    vRest = p;
    vTanX = normalize((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
    vTanZ = normalize((modelMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
    // Smooth analytic insole normal in world space (eliminates ALL flat-triangle dFdx/dFdy faceting!)
    vec3 locSeatN = normalize(vec3(0.0, 1.0, -aSlopeZ));
    vSeatN = normalize((modelMatrix * vec4(locSeatN, 0.0)).xyz);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const POOL_FRAG = /* glsl */`
  uniform float uWaterY, uTime, uOpacity;
  uniform int uDepCount;
  uniform vec4 uDepA[${MAX_DEPS}];
  uniform vec4 uDepB[${MAX_DEPS}];
  uniform vec4 uRipples[4];
  uniform vec3 uColor;
  varying vec3 vWPos, vRest, vTanX, vTanZ, vSeatN;
  varying vec4 vPool;
  varying float vHydroH, vDepH;

  float pH(vec2 p){ vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float pN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(pH(i), pH(i + vec2(1., 0.)), f.x), mix(pH(i + vec2(0., 1.)), pH(i + 1.), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.52; for (int i = 0; i < 3; i++) { s += a * pN(p); p = p * 2.05 + vec2(1.9, 3.3); a *= 0.5; } return s; }

  // Per-pixel organic viscous deposit height field (metres) — smooth C1 domes & downhill creeping tongues
  float sampleDep(vec2 xz, float wob) {
    float hSum = 0.0;
    for (int i = 0; i < ${MAX_DEPS}; i++) {
      if (i >= uDepCount) break;
      vec4 a = uDepA[i], b = uDepB[i];
      vec2 pa = xz - a.xy, ba = a.zw - a.xy;
      float len2 = dot(ba, ba);
      float t = len2 > 1e-8 ? clamp(dot(pa, ba) / len2, 0.0, 1.0) : 0.0;
      float rad = max(0.0025, mix(b.x, b.y, t));
      vec2 off = pa - ba * t;
      float ang = atan(off.y, off.x);
      float lobe = 1.0 + 0.14 * sin(ang * 3.0 + b.w) + 0.08 * cos(ang * 5.0 - b.w * 1.7) + (wob - 0.5) * 0.14;
      float d = length(off) / (rad * lobe);
      if (d < 1.12) {
        float dome = smoothstep(1.0, 0.08, d);
        float h = b.z * pow(dome, 0.68) * (0.80 + 0.20 * t);
        float k = 0.0009;
        float m = max(hSum, h);
        hSum = m + max(k - abs(hSum - h), 0.0) * 0.30;
      }
    }
    return hSum;
  }

  void main() {
    if (uDepCount == 0 && uWaterY < -0.5) discard;

    float wallMask = smoothstep(0.0, 0.12, vPool.y);
    if (wallMask < 0.01) discard;

    float wob = fbm(vRest.xz * 44.0 + vec2(1.3, 2.7));
    float depH = uDepCount > 0 ? sampleDep(vRest.xz, wob) : 0.0;
    float depCov = smoothstep(0.00003, 0.00034, depH) * wallMask;

    // True hydrostatic shoreline: ONLY wet where horizontal plane uWaterY lies ABOVE the sloped insole seatY!
    float hydroDepth = vHydroH + (wob - 0.5) * 0.00030;
    float hydroCov = smoothstep(0.0, 0.00085, hydroDepth) * wallMask;

    float cov = max(depCov, hydroCov);
    if (cov < 0.02) discard;

    float localDepth = max(depH, max(0.0, hydroDepth));

    // Smooth analytic C-infinity base normal (NEVER flat-triangle dFdx/dFdy!):
    // localized deposits inherit the smooth curved insole normal; hydrostatic pool uses true flat world UP!
    float hydroBlend = smoothstep(0.0001, 0.0014, hydroDepth);
    vec3 N = normalize(mix(normalize(vSeatN), vec3(0.0, 1.0, 0.0), hydroBlend));

    float eps = 0.0014;
    vec2 grad = vec2(0.0);
    if (depCov > 0.01) {
      float hX = sampleDep(vRest.xz + vec2(eps, 0.0), wob);
      float hZ = sampleDep(vRest.xz + vec2(0.0, eps), wob);
      // Smooth contact-angle meniscus curvature (gives rounded glossy bead edge without harsh facets)
      grad += vec2(depH - hX, depH - hZ) / eps * (1.25 * (1.0 - hydroBlend * 0.7));
    }
    if (hydroCov > 0.01) {
      float rC = fbm(vRest.xz * 52.0 + vec2(0.0, -uTime * 0.028));
      float rX = fbm((vRest.xz + vec2(eps * 1.6, 0.0)) * 52.0 + vec2(0.0, -uTime * 0.028));
      float rZ = fbm((vRest.xz + vec2(0.0, eps * 1.6)) * 52.0 + vec2(0.0, -uTime * 0.028));
      grad += vec2((rC - rX) * 0.75, (rC - rZ) * 0.75) * hydroBlend;
      // Analytic per-pixel impact ripple slope
      for (int i = 0; i < 4; i++) {
        vec4 rp = uRipples[i];
        if (rp.w > 0.001) {
          vec2 dr = vRest.xz - rp.xy;
          float dist = length(dr) + 1e-5;
          float front = rp.z * 0.16;
          float env = exp(-pow((dist - front) / 0.011, 2.0)) * exp(-rp.z * 2.5) * rp.w;
          float dw = cos((dist - front) * 250.0) * env * 0.24;
          grad += (dr / dist) * dw * hydroBlend;
        }
      }
    }
    vec3 wSlope = vTanX * grad.x + vTanZ * grad.y;
    float sLen = length(wSlope);
    if (sLen > 1e-4) N = normalize(N + wSlope * (min(0.68, sLen) / sLen));

    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = max(dot(N, V), 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - ndv, 3.4);
    vec3 R = reflect(-V, N);

    vec3 L1 = normalize(vec3(0.28, 0.92, 0.26));
    vec3 L2 = normalize(vec3(-0.62, 0.62, -0.48));
    vec3 L3 = normalize(vec3(0.32, 0.42, 0.85));
    float spec1 = pow(max(dot(R, L1), 0.0), 220.0) * 4.8;
    float spec2 = pow(max(dot(R, L2), 0.0), 90.0) * 1.35;
    float spec3 = pow(max(dot(R, L3), 0.0), 150.0) * 2.8;
    float glint = pow(max(dot(R, L1), 0.0), 620.0) * 6.5;
    // Overhead studio softbox bar reflecting cleanly across smooth meniscus domes & hydrostatic surface
    vec3 bZ = normalize(vec3(0.24, 0.94, 0.24)), bX = normalize(cross(vec3(0.0, 0.0, 1.0), bZ)), bY = cross(bZ, bX);
    vec2 bA = vec2(dot(R, bX) / 0.23, dot(R, bY) / 0.085); bA *= bA;
    float boxBar = dot(R, bZ) > 0.0 ? exp(-bA.x * bA.x - bA.y * bA.y) * 2.4 : 0.0;
    float broad = pow(max(dot(R, L1), 0.0), 22.0) * 0.22;

    // Beer-Lambert optical translucency driven by REAL physical depth (mm):
    // thin 0.2-0.7 mm rim is glassy semi-clear letting warm tan leather glow through; 1.6-10 mm center is rich silky ivory/jewel!
    float milk = smoothstep(0.62, 0.88, dot(uColor, vec3(0.3, 0.5, 0.2)));
    float swirl = fbm(vRest.xz * 54.0 + vec2(wob * 1.7, -wob * 1.3));
    float depthMM = localDepth * 1000.0;
    float thick = clamp((1.0 - exp(-depthMM * 0.55)) * (0.76 + 0.30 * swirl), 0.0, 1.0);
    float wallMeniscus = (1.0 - smoothstep(0.0, 0.24, vPool.y)) * hydroBlend;
    float rimCatch = smoothstep(0.06, 0.36, cov) * (1.0 - smoothstep(0.52, 0.94, cov));

    float wrap = 0.62 + 0.38 * max(dot(N, L1), 0.0);
    // Creamy warm subsurface glow (not chalky grey!)
    vec3 warmPearl = mix(vec3(0.90, 0.84, 0.76), uColor * 1.06, 0.30 + 0.70 * thick) * wrap;
    vec3 jewelDeep = uColor * mix(vec3(0.46), uColor * 0.66, 0.5);
    vec3 jewelBody = mix(uColor * 0.56, jewelDeep, 0.40 + 0.52 * thick) * wrap + uColor * pow(1.0 - ndv, 2.0) * 0.52;
    vec3 body = mix(jewelBody, warmPearl, milk);

    body *= 1.0 - wallMeniscus * 0.22;
    vec3 sheen = vec3(1.0, 0.995, 0.985) * (spec1 + spec2 + spec3 + glint + boxBar * (0.36 + 0.64 * fres) + broad + rimCatch * 0.32)
               + mix(vec3(0.95, 0.98, 1.0), uColor, 0.14 * (1.0 - milk)) * fres * 0.75;
    vec3 col = body + sheen;

    // Translucent thin rim -> creamy viscous body -> crisp wet specular highlights
    float baseA = mix(0.10, 0.82, smoothstep(0.06, 0.90, thick)) * uOpacity;
    float alpha = clamp((baseA + wallMeniscus * 0.14 + fres * 0.28 + clamp(spec1 + spec3 + glint + boxBar * 0.48, 0.0, 1.0) * 0.90) * smoothstep(0.0, 0.32, cov), 0.0, 0.95);
    gl_FragColor = vec4(col, alpha);
  }
`;

/** Build a strictly interior conformal 3D insole & exact-volume hydrostatic basin geometry clipped to the shoe's baked Last SDF. */
function buildShoePool(last) {
  // Scan exact interior Z range where the shoe cavity exists near the insole (seatY + 3.5 mm)
  let zStart = 0.014, zEnd = 0.205;
  const hasCavityAt = (z) => {
    const sy = last.insole(z);
    for (let x = -0.024; x <= 0.024; x += 0.003) {
      if (last.sample(x, sy + 0.0035, z) < -0.0022 && last.sample(x, sy + 0.0085, z) < -0.0018) return true;
    }
    return false;
  };
  for (let z = 0.0; z <= 0.12; z += 0.002) { if (hasCavityAt(z)) { zStart = z + 0.003; break; } }
  for (let z = 0.23; z >= 0.10; z -= 0.002) { if (hasCavityAt(z)) { zEnd = z - 0.004; break; } }

  const pos = new Float32Array(POOL_NX * POOL_NZ * 3);
  const poolAttr = new Float32Array(POOL_NX * POOL_NZ * 4);
  const slopeAttr = new Float32Array(POOL_NX * POOL_NZ);
  const idx = [];

  // Per-row cavity profile for clamping deposits and integrating exact hydrostatic volume V(y)
  const rowZ = new Float32Array(POOL_NZ);
  const rowSeatY = new Float32Array(POOL_NZ);
  const rowMidX = new Float32Array(POOL_NZ);
  const rowHalfLo = new Float32Array(POOL_NZ);
  const rowHalfHi = new Float32Array(POOL_NZ);
  let minSeatY = 9, zBasinMin = 0.16;

  for (let j = 0; j < POOL_NZ; j++) {
    const tz = j / (POOL_NZ - 1);
    const z = zStart + (zEnd - zStart) * tz;
    const seatY = last.insole(z);
    rowZ[j] = z;
    rowSeatY[j] = seatY;
    if (seatY < minSeatY) { minSeatY = seatY; zBasinMin = z; }

    const yLo = seatY + 0.0035, yHi = seatY + 0.0135;
    let cx = 0, bestD = 9;
    for (let x = -0.025; x <= 0.025; x += 0.002) {
      const d = last.sample(x, yLo, z);
      if (d < bestD) { bestD = d; cx = x; }
    }
    const scanBounds = (y) => {
      let xL = cx, xR = cx;
      for (let x = cx; x >= -0.055; x -= 0.0012) {
        if (last.sample(x, y, z) < -0.0022) xL = x; else break;
      }
      for (let x = cx; x <= 0.055; x += 0.0012) {
        if (last.sample(x, y, z) < -0.0022) xR = x; else break;
      }
      return [xL, xR];
    };
    const [xL0, xR0] = scanBounds(yLo);
    const [xL1, xR1] = scanBounds(yHi);
    const tipPinch = Math.sin(Math.min(1, tz / 0.07) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - tz) / 0.07) * Math.PI * 0.5);
    const mid = 0.5 * (xL0 + xR0);
    const halfLo = Math.max(0.001, 0.5 * (xR0 - xL0) * tipPinch);
    // Smooth roof-aware upper width (avoid sudden toe-box roof step notch!)
    const rawHi = 0.5 * (xR1 - xL1) * tipPinch;
    const halfHi = rawHi > 0.002 ? Math.min(halfLo, rawHi) : halfLo * 0.88;
    rowMidX[j] = mid;
    rowHalfLo[j] = halfLo;
    rowHalfHi[j] = halfHi;
  }

  // Smooth upper-wall taper along Z (monotonically shrinking only — never expands outside cavity walls!)
  for (let pass = 0; pass < 3; pass++) {
    const tmp = Float32Array.from(rowHalfHi);
    for (let j = 1; j < POOL_NZ - 1; j++) {
      rowHalfHi[j] = Math.min(rowHalfLo[j], Math.min(tmp[j], 0.25 * tmp[j - 1] + 0.5 * tmp[j] + 0.25 * tmp[j + 1]));
    }
  }

  for (let j = 0; j < POOL_NZ; j++) {
    const tz = j / (POOL_NZ - 1);
    const z = rowZ[j], seatY = rowSeatY[j], mid = rowMidX[j];
    const halfLo = rowHalfLo[j], halfHi = rowHalfHi[j];
    const taperPerM = (halfHi - halfLo) / 0.010;
    const j0 = Math.max(0, j - 1), j1 = Math.min(POOL_NZ - 1, j + 1);
    const dSeatDz = (rowSeatY[j1] - rowSeatY[j0]) / Math.max(1e-5, rowZ[j1] - rowZ[j0]);

    for (let i = 0; i < POOL_NX; i++) {
      const tx = i / (POOL_NX - 1);
      const u = tx * 2 - 1;
      const x = mid + u * halfLo;
      const wallDist = Math.min(1 - Math.abs(u), tz * 6.5, (1 - tz) * 6.5);
      const vi = j * POOL_NX + i;
      pos[vi * 3] = x;
      pos[vi * 3 + 1] = seatY + 0.0005;
      pos[vi * 3 + 2] = z;
      poolAttr[vi * 4] = u;
      poolAttr[vi * 4 + 1] = Math.max(0, Math.min(1, wallDist));
      poolAttr[vi * 4 + 2] = seatY;
      poolAttr[vi * 4 + 3] = u * taperPerM;
      slopeAttr[vi] = dSeatDz;
    }
  }

  for (let j = 0; j < POOL_NZ - 1; j++) {
    for (let i = 0; i < POOL_NX - 1; i++) {
      const a = j * POOL_NX + i, b = a + 1;
      const c = (j + 1) * POOL_NX + i, d = c + 1;
      idx.push(a, c, d, a, d, b);
    }
  }

  // Exact cumulative hydrostatic volume table V(y) in mL (cm^3) for this shoe's real baked cavity!
  const H_STEPS = 56, H_STEP_M = 0.00075; // 0 .. 41.25 mm above minSeatY
  const volTable = new Float32Array(H_STEPS);
  const dzRow = (zEnd - zStart) / (POOL_NZ - 1);
  for (let k = 1; k < H_STEPS; k++) {
    const yPlane = minSeatY + k * H_STEP_M;
    let volM3 = 0;
    for (let j = 0; j < POOL_NZ; j++) {
      const depth = yPlane - rowSeatY[j];
      if (depth <= 0) continue;
      const hMid = Math.min(0.010, depth * 0.5);
      const half = Math.max(0.001, rowHalfLo[j] + (rowHalfHi[j] - rowHalfLo[j]) * (hMid / 0.010));
      volM3 += depth * (2 * half) * dzRow;
    }
    volTable[k] = volM3 * 1e6;
  }
  const levelForVolume = (ml) => {
    if (ml <= 0.005) return -1;
    let lo = 0, hi = H_STEPS - 1;
    if (ml >= volTable[hi]) return minSeatY + hi * H_STEP_M;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (volTable[mid] <= ml) lo = mid; else hi = mid;
    }
    const span = Math.max(1e-6, volTable[hi] - volTable[lo]);
    const frac = (ml - volTable[lo]) / span;
    return minSeatY + (lo + frac) * H_STEP_M;
  };
  const clampInside = (x, z) => {
    const zc = Math.max(zStart + 0.005, Math.min(zEnd - 0.005, z));
    const fj = Math.max(0, Math.min(POOL_NZ - 1, ((zc - zStart) / (zEnd - zStart)) * (POOL_NZ - 1)));
    const j = Math.round(fj);
    const lim = Math.max(0.004, rowHalfLo[j] - 0.003);
    const xc = Math.max(rowMidX[j] - lim, Math.min(rowMidX[j] + lim, x));
    return [xc, zc, rowSeatY[j], rowHalfLo[j]];
  };

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aPool', new BufferAttribute(poolAttr, 4));
  geo.setAttribute('aSlopeZ', new BufferAttribute(slopeAttr, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const depA = Array.from({ length: MAX_DEPS }, () => new Vector4(0, 0, 0, 0));
  const depB = Array.from({ length: MAX_DEPS }, () => new Vector4(0, 0, 0, 0));
  const mat = new ShaderMaterial({
    vertexShader: POOL_VERT, fragmentShader: POOL_FRAG,
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: {
      uWaterY: { value: -1 },
      uTime: { value: 0 },
      uDepCount: { value: 0 },
      uDepA: { value: depA },
      uDepB: { value: depB },
      uColor: { value: new Color(0.985, 0.968, 0.925) },
      uOpacity: { value: 0.86 },
      uRipples: { value: Array.from({ length: 4 }, () => new Vector4(0, 0.085, 10, 0)) },
    },
  });

  const mesh = new Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  return {
    mesh, mat, geo, last,
    fillMl: 0, basinMl: 0, waterY: -1,
    color: [0.985, 0.968, 0.925], opacity: 0.80, stringy: 0.95, slump: 0.54,
    deposits: [], rippleIdx: 0,
    minSeatY, zBasinMin, zStart, zEnd,
    volTable, levelForVolume, clampInside,
  };
}

/** Build a solid 3D arched resting Mary Jane strap + metal buckle + keeper anchored accurately to the shoe's topline rim. */
function buildStaticStrap(last, mats, U, clear = false) {
  const rim = last.info.rim.map((a) => new Vector3(...a));
  const pick = (side, z) => rim.filter((p) => Math.sign(p.x + 0.004) === side).reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
  const A = pick(-1, 0.062).clone(); A.y -= 0.006; // inner medial anchor
  const B = pick(1, 0.064).clone();  B.y -= 0.008; // outer lateral anchor (buckle side)

  const SEGS = 28, W = 0.0098, TH = 0.0014;
  const makeBand = (open) => {
    const pts = [];
    for (let i = 0; i <= SEGS; i++) {
      const t = i / SEGS;
      const p = new Vector3().lerpVectors(A, B, t);
      if (!open) {
        // Natural crisp arch spanning across the shoe throat (like Ref 4!)
        const arch = Math.sin(t * Math.PI);
        p.y += 0.032 * Math.pow(arch, 0.85);
        p.z += 0.015 * arch;
      } else {
        // Unbuckled strap: arches up from medial rim A, clears cleanly ABOVE lateral collar rim B (+17 mm above B.y = +9 mm above leather topline),
        // then swings outward past B.x BEFORE curving down outside the shoe wall so neither strap nor buckle clips leather!
        if (t <= 0.62) {
          const u = t / 0.62;
          p.lerpVectors(A, B, u);
          p.y = A.y * (1 - u) + (B.y + 0.018) * u + 0.020 * Math.sin(u * Math.PI);
          p.x += 0.008 * u * u;
          p.z += 0.014 * Math.sin(u * Math.PI * 0.88);
        } else {
          const u = (t - 0.62) / 0.38;
          const crestX = B.x + 0.008, crestY = B.y + 0.018, crestZ = B.z + 0.005;
          p.set(
            crestX + Math.sin(u * Math.PI * 0.5) * 0.020 + u * u * 0.014,
            crestY + Math.sin(u * Math.PI * 0.42) * 0.002 - u * u * 0.048,
            crestZ + u * 0.020,
          );
          p.y = Math.max(0.008, p.y);
        }
      }
      pts.push(p);
    }

    // Extrude thin 3D solid leather ribbon (top & bottom faces + side edges)
    const nRing = 4; // 0: top-back, 1: top-front, 2: bot-front, 3: bot-back
    const pos = new Float32Array((SEGS + 1) * nRing * 3);
    const uv = new Float32Array((SEGS + 1) * nRing * 2);
    const aS = new Float32Array((SEGS + 1) * nRing);
    const idx = [];
    let cum = 0;
    const tan = new Vector3(), sideV = new Vector3(), nrm = new Vector3();

    for (let i = 0; i <= SEGS; i++) {
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(SEGS, i + 1)];
      if (i > 0) cum += pts[i].distanceTo(pts[i - 1]);
      tan.subVectors(next, prev).normalize();
      sideV.set(0, -0.58, 0.81).addScaledVector(tan, -tan.dot(new Vector3(0, -0.58, 0.81))).normalize();
      nrm.crossVectors(sideV, tan).normalize();
      if (nrm.y < -0.2 && !open) nrm.negate();

      const offsets = [
        [-W * 0.5, TH * 0.5],
        [W * 0.5, TH * 0.5],
        [W * 0.5, -TH * 0.5],
        [-W * 0.5, -TH * 0.5],
      ];
      for (let k = 0; k < nRing; k++) {
        const vi = i * nRing + k;
        const [sw, nh] = offsets[k];
        pos[vi * 3] = pts[i].x + sideV.x * sw + nrm.x * nh;
        pos[vi * 3 + 1] = pts[i].y + sideV.y * sw + nrm.y * nh;
        pos[vi * 3 + 2] = pts[i].z + sideV.z * sw + nrm.z * nh;
        uv[vi * 2] = (k === 1 || k === 2) ? W * 0.5 : -W * 0.5;
        uv[vi * 2 + 1] = cum;
        aS[vi] = 0;
      }
    }
    for (let i = 0; i < SEGS; i++) {
      for (let k = 0; k < nRing; k++) {
        const kn = (k + 1) % nRing;
        const a = i * nRing + k, b = i * nRing + kn;
        const c = (i + 1) * nRing + k, d = (i + 1) * nRing + kn;
        idx.push(a, c, d, a, d, b);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('uv', new BufferAttribute(uv, 2));
    geo.setAttribute('aS', new BufferAttribute(aS, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    // Buckle placement near the outer end of the strap (guaranteed right-handed orthonormal basis det = +1)
    const bi = Math.round(SEGS * 0.84);
    const bPos = pts[bi].clone();
    const bTan = pts[Math.min(SEGS, bi + 1)].clone().sub(pts[Math.max(0, bi - 1)]).normalize();
    const refSide = new Vector3(0, -0.58, 0.81);
    const bSide = refSide.addScaledVector(bTan, -bTan.dot(refSide)).normalize();
    const bNrm = new Vector3().crossVectors(bTan, bSide).normalize();
    if (bNrm.y < -0.2 && !open) { bNrm.negate(); bSide.negate(); }
    return { geo, bPos, bTan, bSide, bNrm, totalLen: cum };
  };

  const closedBand = makeBand(false);
  const openBand = makeBand(true);
  if (mats.strap.userData.hole) mats.strap.userData.hole.value = closedBand.totalLen * 0.84;

  const strapMesh = new Mesh(closedBand.geo, mats.strap);
  strapMesh.castShadow = !clear;
  strapMesh.receiveShadow = true;
  if (clear) strapMesh.renderOrder = 4;

  const buckleMesh = new Mesh(buckleGeometry(), makeMetal(U, clear));
  buckleMesh.castShadow = true;
  if (clear) buckleMesh.renderOrder = 5;

  const keeperMesh = new Mesh(keeperGeometry(), mats.trim);
  keeperMesh.castShadow = !clear;
  if (clear) keeperMesh.renderOrder = 4;

  const placeHardware = (band) => {
    strapMesh.geometry = band.geo;
    buckleMesh.position.copy(band.bPos).addScaledVector(band.bNrm, 0.0012);
    buckleMesh.matrixAutoUpdate = true;
    const m = buckleMesh.quaternion;
    const basis = new Group().matrix.makeBasis(band.bSide, band.bNrm, band.bTan);
    m.setFromRotationMatrix(basis);
    keeperMesh.position.copy(band.bPos).addScaledVector(band.bTan, -0.011).addScaledVector(band.bNrm, 0.0005);
    keeperMesh.quaternion.copy(m);
  };
  placeHardware(closedBand);

  return {
    strapMesh, buckleMesh, keeperMesh, closedBand, openBand,
    setOpen(isOpen) { placeHardware(isOpen ? openBand : closedBand); },
    dispose() {
      closedBand.geo.dispose(); openBand.geo.dispose();
      buckleMesh.geometry.dispose(); buckleMesh.material.dispose();
      keeperMesh.geometry.dispose();
    },
  };
}

/**
 * First-class Solid Interactive Shoes (`TakenOffShoes`):
 *  - Powers BOTH kicked-off resting shoes beside bare/socked feet (`seat`, `ink`, `tile`, `foam`)
 *    AND the dedicated 360° standalone `实体鞋` showcase scene!
 *  - Complete geometry including solid arched/openable Mary Jane straps & buckles.
 *  - Every mesh part (upper, lining, strap, buckle, sole, heel, trim, saddle, insole pool) is raycastable
 *    and supports 3D surface rivulets, strap/collar catenary filaments, AND a real dynamic conformal 3D
 *    Insole Liquid Pool (`ShoePool`) that fills & ripples when you squirt/drip liquid INTO the shoe!
 */
export class TakenOffShoes {
  constructor(head) {
    this.head = head;
    this.group = new Group();
    this.group.visible = false;
    this.shoeId = null;
    this.pairs = [];    // [{ group, side, last, info, U, parts, pool, strapObj }]
    this.open = false;
    this._openings = [new Vector3(), new Vector3()];
    this._pickCache = [];
  }

  /** Build (or rebuild if shoe style changed) a pair of solid interactive shoes. */
  setShoe(shoeId = 'maryjane') {
    const id = (shoeId && shoeId !== 'none' && shoeId !== 'rainbag' && SHOES[shoeId]) ? shoeId : 'maryjane';
    if (this.shoeId === id && this.pairs.length) return;
    this.dispose(false);
    this.shoeId = id;
    const K = SHOES[id], meshKey = K.mesh || id, info = this.head.shoes[meshKey];
    const m = this.head.meshes, mtpZ = this.head.mtp[2];
    const last = new Last(info);

    for (const side of [1, -1]) {
      const shoeGroup = new Group();
      shoeGroup.scale.x = side;
      const U = footUniforms();
      U.uHinge.value.set(info.h0, mtpZ);
      U.uShoeFog.value = 0.25;
      U.uFogBuild.value = 0.20;
      const mats = shoeMaterials(id, U);
      const parts = {};

      for (const k of info.parts) {
        if (!mats[k]) continue;
        const g = partGeometry(m[`${meshKey}.${k}`], mtpZ);
        g.computeBoundingSphere();
        const o = new Mesh(g, mats[k]);
        o.castShadow = !(K.clear && k !== 'sole' && k !== 'heel');
        o.receiveShadow = true;
        const sign = k === 'sole' || k === 'heel' ? 0 : k === 'lining' ? -1 : 1;
        o.customDepthMaterial = depthMaterial(U, sign);
        if (K.clear) {
          o.renderOrder = (k === 'sole' || k === 'heel') ? 3 : 4;
          if (k !== 'sole' && k !== 'heel') {
            const st = new Mesh(g, clearDepthMaterial(U, sign));
            st.frustumCulled = false; st.castShadow = false; st.receiveShadow = false;
            st.renderOrder = 10; st.userData.noAO = true; st.layers.set(NO_REFLECT);
            shoeGroup.add(st);
          }
        }
        shoeGroup.add(o);
        parts[k] = o;
      }

      // Solid resting/openable Mary Jane strap + buckle!
      let strapObj = null;
      if (K.strap && mats.strap) {
        strapObj = buildStaticStrap(last, mats, U, !!K.clear);
        strapObj.setOpen(this.open);
        shoeGroup.add(strapObj.strapMesh, strapObj.buckleMesh, strapObj.keeperMesh);
        parts.strap = strapObj.strapMesh;
        parts.buckle = strapObj.buckleMesh;
      }

      // Dynamic conformal 3D interior liquid pool inside the hollow insole cavity!
      const pool = buildShoePool(last);
      shoeGroup.add(pool.mesh);
      parts.pool = pool.mesh;

      this.group.add(shoeGroup);
      this.pairs.push({ group: shoeGroup, side, last, info, U, parts, pool, strapObj });
    }
    this._rebuildPickCache();
  }

  _rebuildPickCache() {
    this._pickCache.length = 0;
    this.pairs.forEach((pair, shoeIdx) => {
      for (const [part, mesh] of Object.entries(pair.parts)) {
        if (!mesh?.isMesh) continue;
        this._pickCache.push({
          mesh, shoeIdx, pair, part,
          isInside: part === 'lining' || part === 'pool',
          isBuckle: part === 'buckle',
        });
      }
    });
  }

  /** Toggle open/closed strap on Mary Jane / Crystal Mary Jane solid shoes. */
  setOpen(isOpen) {
    this.open = !!isOpen;
    for (const p of this.pairs) p.strapObj?.setOpen(this.open);
  }

  /** Return all raycastable mesh descriptors when solid shoes are currently visible. */
  pickables() {
    if (!this.group.visible) return [];
    this.group.updateMatrixWorld(true);
    return this._pickCache;
  }

  /** Resting world poses `[{x,y,z,ry}, {x,y,z,ry}]` for kicked-off shoes in a given scene (single source of truth for placement & wear/remove choreography). */
  restPose(sceneId) {
    if (sceneId === 'shoe') {
      // Center-stage standalone hero pair with generous clean separation (ZERO toe-to-vamp clipping!)
      return [
        { x: 0.082, y: 0, z: -0.095, ry: -0.15 },
        { x: -0.090, y: 0, z: -0.125, ry: 0.16 },
      ];
    }
    if (sceneId === 'seat' || sceneId === 'ink') {
      // Right shoe rests cleanly beneath the hanging right foot (catches drips!), left shoe cleanly separated beside it
      return [
        { x: 0.072, y: 0, z: 0.030, ry: -0.16 },
        { x: -0.145, y: 0, z: 0.050, ry: 0.22 },
      ];
    }
    if (sceneId === 'mirror') {
      // Neatly kicked off on the dressing-room floor beside the feet: cleanly clear of all stepping poses,
      // well in front of the tilted mirror glass/frame, and visible both directly and in the mirror reflection!
      return [
        { x: -0.245, y: 0, z: 0.065, ry: 0.14 },
        { x: -0.368, y: 0, z: 0.015, ry: 0.03 },
      ];
    }
    // `tile` / `foam` / fallback: neatly kicked off to the -X side, strictly outside full stand/walk left-foot sweep
    const baseY = sceneId === 'foam' ? 0.007 : 0;
    return [
      { x: -0.262, y: baseY, z: 0.075, ry: 0.18 },
      { x: -0.252, y: baseY, z: -0.215, ry: -0.05 },
    ];
  }

  /** Place the resting shoes naturally for the active scene. */
  place(sceneId, visible) {
    const allowed = visible && ['shoe', 'seat', 'ink', 'tile', 'foam', 'mirror'].includes(sceneId);
    this.group.visible = allowed;
    if (!allowed || this.pairs.length < 2) return;
    const poses = this.restPose(sceneId);
    for (let i = 0; i < 2; i++) {
      const p = poses[i];
      this.pairs[i].group.position.set(p.x, p.y, p.z);
      this.pairs[i].group.rotation.set(0, p.ry, 0);
    }
    this.group.updateMatrixWorld(true);
  }

  /** World-space bounding center of the shoe pair (for camera presets & double-click focus). */
  center(out = new Vector3()) {
    if (!this.pairs.length) return out.set(0, 0.04, 0.04);
    out.set(0, 0, 0);
    for (const p of this.pairs) {
      _v.set(0, 0.045, 0.095).applyMatrix4(p.group.matrixWorld);
      out.add(_v);
    }
    return out.divideScalar(this.pairs.length);
  }

  /** World-space center of a specific shoe (0 or 1). */
  shoeCenter(idx = 0, out = new Vector3()) {
    const p = this.pairs[idx] || this.pairs[0];
    if (!p) return out.set(0, 0.04, 0.08);
    return out.set(0, 0.045, 0.095).applyMatrix4(p.group.matrixWorld);
  }

  /** Deposit liquid directly INTO a shoe's hollow insole cavity (volume & rheology conserving local puddles + gravity downhill creep into true hydrostatic basin). */
  addLiquid(shoeIdx, worldPt, colorArr = [0.985, 0.968, 0.925], opacity = 0.84, volumeMl = 2.0, { slump = null, stringy = null } = {}) {
    const pair = this.pairs[shoeIdx];
    if (!pair || volumeMl <= 0) return false;
    pair.group.updateMatrixWorld(true);
    const inv = pair.group.matrixWorld.clone().invert();
    _loc.copy(worldPt).applyMatrix4(inv);

    const { pool } = pair;
    const u = pool.mat.uniforms;
    const [lx, lz, seatY] = pool.clampInside(_loc.x, _loc.z);
    const prevMl = pool.fillMl;
    const addMl = Math.min(Math.max(0, 180 - prevMl), volumeMl);
    if (addMl <= 1e-4) return true;

    const effSlump = slump ?? (opacity < 0.48 ? 0.90 : 0.54);
    const effStringy = stringy ?? (effSlump > 0.78 ? 0.18 : 0.95);

    // Blend liquid color & rheology strictly weighted by actual volume
    const blend = prevMl < 0.05 ? 1.0 : Math.min(0.75, addMl / (prevMl + addMl));
    u.uColor.value.lerp(new Color(colorArr[0], colorArr[1], colorArr[2]), blend);
    pool.color = [u.uColor.value.r, u.uColor.value.g, u.uColor.value.b];
    pool.opacity = prevMl < 0.05 ? opacity : (pool.opacity + (opacity - pool.opacity) * blend);
    pool.slump = prevMl < 0.05 ? effSlump : (pool.slump + (effSlump - pool.slump) * blend);
    pool.stringy = prevMl < 0.05 ? effStringy : (pool.stringy + (effStringy - pool.stringy) * blend);
    u.uOpacity.value = Math.min(0.94, Math.max(0.36, pool.opacity + 0.06));

    // If the landing spot is ALREADY submerged beneath the hydrostatic water plane, add straight to the basin + ripple!
    const curWaterY = pool.levelForVolume(pool.basinMl);
    if (curWaterY > seatY + 0.0005) {
      pool.basinMl += addMl;
      const rSlot = u.uRipples.value[pool.rippleIdx++ % 4];
      rSlot.set(lx, lz, 0, Math.min(1.4, 0.45 + addMl * 0.28));
    } else {
      // Otherwise create or coalesce into a volume- & rheology-conserving localized 3D deposit right where it landed!
      let merged = null, bestD2 = 0.016 * 0.016;
      for (const dep of pool.deposits) {
        const dx = dep.x0 - lx, dz = dep.z0 - lz;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; merged = dep; }
      }
      if (merged) {
        const tot = merged.volMl + addMl;
        const w = addMl / tot;
        merged.x0 += (lx - merged.x0) * w;
        merged.z0 += (lz - merged.z0) * w;
        merged.slump += (effSlump - merged.slump) * w;
        merged.stringy += (effStringy - merged.stringy) * w;
        merged.volMl = tot;
        merged.age = Math.min(merged.age, 0.2);
      } else {
        if (pool.deposits.length >= MAX_DEPS) {
          const old = pool.deposits.shift();
          pool.basinMl += old.volMl;
        }
        pool.deposits.push({
          x0: lx, z0: lz, x1: lx, z1: lz,
          volMl: addMl, age: 0,
          seed: Math.random() * 6.283,
          slump: effSlump,
          stringy: effStringy,
        });
      }
      if (curWaterY > seatY - 0.004) {
        const rSlot = u.uRipples.value[pool.rippleIdx++ % 4];
        rSlot.set(lx, lz, 0, Math.min(1.0, 0.35 + addMl * 0.22));
      }
    }

    let depSum = 0;
    for (const dep of pool.deposits) depSum += dep.volMl;
    pool.fillMl = Math.min(180, pool.basinMl + depSum);
    return true;
  }

  /** Export per-shoe liquid state (used by `命令穿上` / `命令脱下` to preserve exact liquid volume, tint, rheology & deposits). */
  exportState() {
    return this.pairs.map((p) => ({
      ml: p.pool.fillMl,
      basinMl: p.pool.basinMl,
      color: p.pool.color.slice(),
      opacity: p.pool.opacity,
      stringy: p.pool.stringy,
      slump: p.pool.slump,
      deposits: p.pool.deposits.map((d) => ({ ...d })),
    }));
  }

  /** Restore leftover liquid state back onto kicked-off shoes (e.g. after `命令脱下`). */
  importState(states) {
    if (!Array.isArray(states)) return;
    this.pairs.forEach((p, i) => {
      const s = states[i];
      const { pool } = p, u = pool.mat.uniforms;
      pool.deposits.length = 0;
      pool.basinMl = 0;
      pool.fillMl = 0;
      pool.waterY = -1;
      if (!s || s.ml <= 0.02) {
        u.uWaterY.value = -1;
        u.uDepCount.value = 0;
        return;
      }
      pool.color = s.color.slice();
      pool.opacity = s.opacity;
      pool.stringy = s.stringy;
      pool.slump = s.slump;
      u.uColor.value.setRGB(pool.color[0], pool.color[1], pool.color[2]);
      u.uOpacity.value = Math.min(0.94, Math.max(0.36, pool.opacity + 0.06));
      if (s.deposits?.length) {
        let sum = 0;
        for (const d of s.deposits) {
          if (d.volMl > 0.02) { pool.deposits.push({ ...d }); sum += d.volMl; }
        }
        pool.basinMl = Math.max(0, s.ml - sum);
      } else {
        // Synthesize realistic smeared insole pockets from remaining shoe cavity volume
        const locSpots = [[0.0, 0.058, 0.32], [0.004, 0.105, 0.36], [-0.004, 0.148, 0.32]];
        const depCap = Math.min(s.ml, 4.2);
        for (const [ox, oz, frac] of locSpots) {
          const [cx, cz] = pool.clampInside(ox, oz);
          const v = depCap * frac;
          if (v > 0.06) pool.deposits.push({ x0: cx, z0: cz, x1: cx, z1: Math.min(pool.zEnd - 0.01, cz + 0.010), volMl: v, age: 1.5, seed: Math.random() * 6.28, slump: pool.slump, stringy: pool.stringy });
        }
        pool.basinMl = Math.max(0, s.ml - depCap);
      }
      let depSum = 0;
      for (const d of pool.deposits) depSum += d.volMl;
      pool.fillMl = Math.min(180, pool.basinMl + depSum);
      pool.waterY = pool.levelForVolume(pool.basinMl);
      u.uWaterY.value = pool.waterY;
    });
  }

  /** Check whether a falling droplet / world point lands inside the open mouth of any resting shoe! */
  hitTestDrop(worldPt, colorArr, opacity, volumeMl = 0.20) {
    if (!this.group.visible) return -1;
    for (let i = 0; i < this.pairs.length; i++) {
      const p = this.pairs[i];
      const inv = p.group.matrixWorld.clone().invert();
      _loc.copy(worldPt).applyMatrix4(inv);
      if (_loc.y < 0.008 || _loc.y > 0.075) continue;
      if (_loc.z < 0.012 || _loc.z > 0.165 || Math.abs(_loc.x) > 0.042) continue;
      const d = p.last.sample(_loc.x, Math.max(p.last.insole(_loc.z) + 0.006, _loc.y), _loc.z);
      if (d < 0.004) {
        this.addLiquid(i, worldPt, colorArr, opacity, volumeMl);
        return i;
      }
    }
    return -1;
  }

  /** Advance volume-conserving downhill viscous creep, hydrostatic basin accumulation, ripples, and drying. */
  update(dt, { drying = false, fog = 0.42 } = {}) {
    if (!this.group.visible) return;
    const h = Math.min(Math.max(dt, 1e-4), 0.04);
    for (const p of this.pairs) {
      const { pool, U } = p;
      const u = pool.mat.uniforms;
      u.uTime.value += h;

      // Hairdryer evaporates localized deposits & hydrostatic basin proportionally
      if (drying && pool.fillMl > 0) {
        const evap = h * 3.0;
        if (pool.basinMl > 0) pool.basinMl = Math.max(0, pool.basinMl - evap * 0.7);
        for (let i = pool.deposits.length - 1; i >= 0; i--) {
          pool.deposits[i].volMl -= evap * 0.35;
          if (pool.deposits[i].volMl <= 0.01) pool.deposits.splice(i, 1);
        }
      }

      // Compute exact hydrostatic water elevation from accumulated basin volume
      const targetWaterY = pool.levelForVolume(pool.basinMl);
      if (targetWaterY < 0) {
        pool.waterY = -1;
      } else if (pool.waterY < 0) {
        pool.waterY = targetWaterY;
      } else {
        pool.waterY += (targetWaterY - pool.waterY) * Math.min(1, h * 5.0);
      }

      // Update each localized deposit: rheology-driven gravity creep down the sloped insole & drainage into the low basin
      let depSum = 0;
      const waterRefY = pool.waterY > 0 ? pool.waterY : pool.minSeatY + 0.0012;
      for (let i = pool.deposits.length - 1; i >= 0; i--) {
        const d = pool.deposits[i];
        d.age += h;
        const slump = d.slump ?? 0.54; // 0.48 = firm jelly, 0.54 = cream, 0.58 = honey, 0.88..0.92 = ink / water
        const runniness = Math.max(0, Math.min(1, (slump - 0.44) / 0.48));
        const seatHead = pool.last.insole(d.z1);
        const slope = (pool.last.insole(Math.max(pool.zStart, d.z1 - 0.006)) - pool.last.insole(Math.min(pool.zEnd, d.z1 + 0.006))) / 0.012;
        // Firm jelly retains ~1.4 mL in place; cream ~0.9 mL; watery ink/clear runs downhill above ~0.22 mL!
        const retainMl = 1.45 - 1.23 * runniness;

        // Downhill viscous tongue creep when volume exceeds capillary retention on a slope
        if (d.volMl > retainMl && Math.abs(slope) > 0.035 && seatHead > waterRefY) {
          const excess = d.volMl - retainMl;
          const speed = Math.min(0.052, (0.0045 + 0.042 * runniness * runniness) * Math.abs(slope) * (0.55 + excess * 0.45));
          const dirZ = slope > 0 ? 1 : -1;
          const nextZ = Math.max(pool.zStart + 0.008, Math.min(pool.zEnd - 0.008, d.z1 + dirZ * speed * h));
          const [cx, cz] = pool.clampInside(d.x1, nextZ);
          d.x1 += (cx - d.x1) * Math.min(1, h * 4.0);
          d.z1 = cz;
        }

        // Drain mobile excess into the hydrostatic basin ONLY once the tongue reaches the low pocket / waterline
        const inBasin = pool.last.insole(d.z1) <= waterRefY + 0.0015;
        const drainThresh = inBasin ? (1.65 - 1.38 * runniness) : 999;
        if (d.volMl > drainThresh) {
          const drainRate = (0.55 + 3.2 * runniness) * Math.min(2.5, d.volMl - drainThresh);
          const flow = Math.min(d.volMl - drainThresh, drainRate * h);
          d.volMl -= flow;
          pool.basinMl += flow;
        }

        // If the rising hydrostatic basin completely submerges a deposit, absorb its volume cleanly into the basin
        if (pool.waterY > 0 && pool.last.insole(d.z0) < pool.waterY - 0.0005) {
          pool.basinMl += d.volMl;
          pool.deposits.splice(i, 1);
          continue;
        }

        // Pack exact volume-conserving capsule geometry into shader uniforms:
        // V_m3 = h0 * (0.65 * pi * r^2 + 1.35 * r * span)  => solve quadratic for r!
        // Firm jelly forms a taller compact convex bead; watery clear/ink spreads thinner!
        const V = Math.max(1e-8, d.volMl * 1e-6);
        const hBase = 0.00110 - 0.00058 * runniness;
        const hGain = 0.00115 - 0.00058 * runniness;
        const h0 = Math.min(0.0030 - 0.0014 * runniness, Math.max(0.0005, hBase + hGain * Math.cbrt(d.volMl)));
        const span = Math.hypot(d.x1 - d.x0, d.z1 - d.z0);
        const A = 0.65 * Math.PI, B = 1.35 * span, C = -V / h0;
        const rEq = (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A);
        const spreadT = 0.60 + 0.40 * (1 - Math.exp(-d.age * (5.0 + 7.0 * runniness)));
        const [, , , halfW] = pool.clampInside(d.x0, d.z0);
        const rBase = Math.min(halfW * 0.92, Math.max(0.004, rEq * spreadT));
        const rHead = span > 0.004 ? Math.min(halfW * 0.94, rBase * 1.12) : rBase;
        const rTail = span > 0.004 ? Math.max(0.0032, rBase * 0.72) : rBase;

        depSum += d.volMl;
        d._r0 = rTail; d._r1 = rHead; d._h0 = h0;
      }

      const nDep = Math.min(MAX_DEPS, pool.deposits.length);
      u.uDepCount.value = nDep;
      for (let i = 0; i < nDep; i++) {
        const d = pool.deposits[i];
        u.uDepA.value[i].set(d.x0, d.z0, d.x1, d.z1);
        u.uDepB.value[i].set(d._r0, d._r1, d._h0, d.seed);
      }

      pool.fillMl = Math.min(180, pool.basinMl + depSum);
      u.uWaterY.value = pool.waterY;

      for (const rp of u.uRipples.value) {
        if (rp.w > 0.001) {
          rp.z += h;
          if (rp.z > 1.8) rp.w = 0;
        }
      }
      // Subtle interior warmth condensation on crystal/amber standalone shoes
      if (U) {
        U.uShoeFog.value = fog;
        U.uFogTime.value += h;
        const fillNorm = Math.min(1, pool.fillMl / 60);
        const targetBuild = drying ? 0.02 : Math.min(0.85, 0.20 + fillNorm * 0.65);
        U.uFogBuild.value += (targetBuild - U.uFogBuild.value) * Math.min(1, h * 0.8);
      }
    }
  }

  /** Clear all pooled liquid inside the shoes. */
  clearLiquid() {
    for (const p of this.pairs) {
      p.pool.fillMl = 0;
      p.pool.basinMl = 0;
      p.pool.waterY = -1;
      p.pool.deposits.length = 0;
      p.pool.mat.uniforms.uWaterY.value = -1;
      p.pool.mat.uniforms.uDepCount.value = 0;
      for (const rp of p.pool.mat.uniforms.uRipples.value) rp.w = 0;
    }
  }

  /** World-space positions of the warm hollow shoe openings (for subtle rising insole steam). */
  openings() {
    if (!this.group.visible || this.pairs.length < 2) return [];
    this.pairs.forEach((p, i) => {
      this._openings[i].set(0, 0.052, 0.075).applyMatrix4(p.group.matrixWorld);
    });
    return this._openings;
  }

  dispose(removeSelf = true) {
    for (const p of this.pairs) {
      p.strapObj?.dispose();
      p.pool.geo.dispose();
      p.pool.mat.dispose();
      p.group.removeFromParent();
      p.group.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
        o.customDepthMaterial?.dispose();
      });
    }
    this.pairs.length = 0;
    this._pickCache.length = 0;
    this.shoeId = null;
    if (removeSelf) this.group.removeFromParent();
  }
}
