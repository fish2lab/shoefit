import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh,
  ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import { SHOES, partGeometry } from './index.js';
import { Last } from './last.js';
import { buckleGeometry, keeperGeometry } from './hardware.js';
import { footUniforms, shoeMaterials, makeMetal, depthMaterial, clearDepthMaterial } from '../materials/index.js';
import { NO_REFLECT } from '../env/floor.js';

const POOL_NX = 15, POOL_NZ = 44;
const _v = new Vector3(), _loc = new Vector3(), _n = new Vector3();

const POOL_VERT = /* glsl */`
  attribute vec4 aPool; // x: uAcross (-1..1), y: zNorm (0..1), z: wallDist (0..1), w: seatY
  uniform float uFill, uTime;
  uniform vec2 uOrigin;
  uniform vec4 uRipples[4]; // x, z (shoe local), age, amp
  varying vec3 vWPos, vRest;
  varying vec4 vPool;
  varying float vWave, vDepth;

  void main() {
    vPool = aPool;
    vec3 p = position;
    // Conformal hydrostatic rise inside the hollow insole cavity (strictly inside walls!)
    float fillH = 0.0005 + uFill * 0.0072;
    float edgeMeniscus = (1.0 - smoothstep(0.0, 0.30, aPool.z)) * 0.00075 * smoothstep(0.03, 0.35, uFill);
    float flatLevel = 0.0115 + uFill * 0.0145;
    float ySurf = max(aPool.w + 0.0006 + fillH * 0.45, min(aPool.w + fillH + 0.0032, flatLevel));
    // Gentle organic surface undulation so curved viscous crests catch studio highlights even from steep top-down views!
    float swell = (sin(p.x * 95.0 + p.z * 62.0) * 0.5 + cos(p.z * 110.0 - p.x * 75.0) * 0.5) * 0.00045 * smoothstep(0.02, 0.30, uFill) * aPool.z;
    float wave = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 rp = uRipples[i];
      if (rp.w > 0.001) {
        float d = length(p.xz - rp.xy);
        float front = rp.z * 0.16;
        float ring = exp(-pow((d - front) / 0.012, 2.0)) * exp(-rp.z * 2.4);
        wave += sin((d - front) * 240.0) * ring * rp.w * 0.0016;
      }
    }
    p.y = ySurf + edgeMeniscus + swell + wave;
    vWave = wave;
    vDepth = max(0.0, p.y - aPool.w);
    vRest = p;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const POOL_FRAG = /* glsl */`
  uniform float uFill, uSpread, uTime, uOpacity;
  uniform vec2 uOrigin;
  uniform vec3 uColor;
  varying vec3 vWPos, vRest;
  varying vec4 vPool;
  varying float vWave, vDepth;

  float pH(vec2 p){ vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float pN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(pH(i), pH(i + vec2(1., 0.)), f.x), mix(pH(i + vec2(0., 1.)), pH(i + 1.), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.52; for (int i = 0; i < 4; i++) { s += a * pN(p); p = p * 2.05 + vec2(1.9, 3.3); a *= 0.5; } return s; }

  void main() {
    if (uFill < 0.002) discard;
    // Multi-lobe organic viscous spread radiating from impact points (never floods uniformly like flat paint!)
    vec2 dp = (vRest.xz - uOrigin) * vec2(1.35, 0.82);
    float swirl = fbm(vRest.xz * 32.0 + vec2(0.0, -uTime * 0.03));
    float ribbons = fbm(vRest.xz * 62.0 + vec2(swirl * 2.2, -swirl * 1.6));
    float dist = length(dp) - (swirl - 0.48) * 0.042;
    float reach = 0.016 + uSpread * 0.165;
    float cov = (1.0 - smoothstep(reach * 0.52, reach, dist)) * smoothstep(0.0, 0.18, vPool.z);
    if (cov < 0.02) discard;

    // Analytic rippled surface normal + crisp viscous ridge bevels for top-down specular sheen (Ref 4 & 6!)
    vec3 gx = dFdx(vWPos), gy = dFdy(vWPos);
    vec3 N = normalize(cross(gx, gy));
    if (N.y < 0.0) N = -N;
    float eps = 0.0022;
    float rC = fbm(vRest.xz * 56.0 + vec2(swirl * 1.8));
    float rX = fbm((vRest.xz + vec2(eps, 0.0)) * 56.0 + vec2(swirl * 1.8));
    float rZ = fbm((vRest.xz + vec2(0.0, eps)) * 56.0 + vec2(swirl * 1.8));
    vec3 slopeN = vec3((rC - rX) * 2.2, 0.0, (rC - rZ) * 2.2);
    N = normalize(N + slopeN * (0.30 + 0.70 * cov));

    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = max(dot(N, V), 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - ndv, 3.2);
    vec3 R = reflect(-V, N);

    vec3 L1 = normalize(vec3(0.28, 0.92, 0.26));
    vec3 L2 = normalize(vec3(-0.62, 0.62, -0.48));
    vec3 L3 = normalize(vec3(0.32, 0.42, 0.85));
    float spec1 = pow(max(dot(R, L1), 0.0), 240.0) * 5.6;
    float spec2 = pow(max(dot(R, L2), 0.0), 95.0) * 1.65;
    float spec3 = pow(max(dot(R, L3), 0.0), 170.0) * 3.6;
    float glint = pow(max(dot(R, L1), 0.0), 660.0) * 8.0;
    // Overhead studio softbox bar reflecting smoothly off the rippled viscous pool surface
    vec3 bZ = normalize(vec3(0.24, 0.94, 0.24)), bX = normalize(cross(vec3(0.0, 0.0, 1.0), bZ)), bY = cross(bZ, bX);
    vec2 bA = vec2(dot(R, bX) / 0.24, dot(R, bY) / 0.085); bA *= bA;
    float boxBar = dot(R, bZ) > 0.0 ? exp(-bA.x * bA.x - bA.y * bA.y) * 2.8 : 0.0;
    float broad = pow(max(dot(R, L1), 0.0), 24.0) * 0.28;

    // Rich multi-density swirling translucency inside hollow shoe insole cavity:
    //  - Thin glazed patches: glassy semi-clear letting warm tan leather insole show right through
    //  - Thick creamy pooled swirls: warm glowing pearl-ivory / deep amber-honey Beer-Lambert depth
    float milk = smoothstep(0.62, 0.88, dot(uColor, vec3(0.3, 0.5, 0.2)));
    float density = smoothstep(0.18, 0.84, ribbons * 0.72 + swirl * 0.38);
    float fillScale = 0.38 + 0.62 * smoothstep(0.04, 0.72, uFill);
    float thick = clamp((vDepth * 120.0) * (0.16 + 0.95 * density) * fillScale * cov, 0.0, 1.0);
    float wallMeniscus = (1.0 - smoothstep(0.0, 0.30, vPool.z)) * smoothstep(0.06, 0.40, uFill);
    float edgeHighlight = smoothstep(0.08, 0.40, cov) * (1.0 - smoothstep(0.45, 0.86, cov));

    float wrap = 0.56 + 0.44 * max(dot(N, L1), 0.0);
    vec3 warmPearl = mix(vec3(0.83, 0.77, 0.68), uColor * 1.05, 0.26 + 0.74 * thick) * wrap;
    vec3 jewelDeep = uColor * mix(vec3(0.48), uColor * 0.66, 0.5);
    vec3 jewelBody = mix(uColor * 0.56, jewelDeep, 0.45 + 0.48 * thick) * wrap + uColor * pow(1.0 - ndv, 2.0) * 0.52;
    vec3 body = mix(jewelBody, warmPearl, milk);

    // Soft refractive shadow along lining wall meniscus + blazing wet studio highlights & softbox ribbon
    body *= 1.0 - wallMeniscus * 0.30;
    vec3 sheen = vec3(1.0, 0.995, 0.985) * (spec1 + spec2 + spec3 + glint + boxBar * (0.40 + 0.60 * fres) + broad + edgeHighlight * 0.50)
               + mix(vec3(0.95, 0.98, 1.0), uColor, 0.14 * (1.0 - milk)) * fres * 1.0;
    vec3 col = body + sheen;

    float baseA = mix(0.10, 0.86, smoothstep(0.05, 0.92, thick)) * uOpacity;
    float alpha = clamp((baseA + wallMeniscus * 0.18 + fres * 0.38 + clamp(spec1 + spec3 + glint + boxBar * 0.55, 0.0, 1.0) * 0.94) * smoothstep(0.0, 0.26, cov), 0.0, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

/** Build a strictly interior conformal 3D liquid pool geometry clipped cleanly inside a shoe's baked Last SDF cavity (ZERO protrusion behind heel!). */
function buildShoePool(last) {
  // Scan exact interior Z range where the shoe cavity actually exists at insole + 8..16 mm (never uses out-of-cavity z0!)
  let zStart = 0.015, zEnd = 0.195;
  const hasCavityAt = (z) => {
    const sy = last.insole(z);
    for (let x = -0.024; x <= 0.024; x += 0.003) {
      if (last.sample(x, sy + 0.009, z) < -0.0045 && last.sample(x, sy + 0.016, z) < -0.0030) return true;
    }
    return false;
  };
  for (let z = 0.0; z <= 0.12; z += 0.002) { if (hasCavityAt(z)) { zStart = z + 0.004; break; } }
  for (let z = 0.23; z >= 0.10; z -= 0.002) { if (hasCavityAt(z)) { zEnd = z - 0.006; break; } }

  const pos = new Float32Array(POOL_NX * POOL_NZ * 3);
  const poolAttr = new Float32Array(POOL_NX * POOL_NZ * 4);
  const idx = [];

  for (let j = 0; j < POOL_NZ; j++) {
    const tz = j / (POOL_NZ - 1);
    const z = zStart + (zEnd - zStart) * tz;
    const seatY = last.insole(z);
    const yLo = seatY + 0.0085, yHi = seatY + 0.0155;

    // Scan cavity centerline & exact inner left/right walls strictly inside BOTH lower and upper pool heights!
    let cx = 0, bestD = 9;
    for (let x = -0.025; x <= 0.025; x += 0.002) {
      const d = Math.max(last.sample(x, yLo, z), last.sample(x, yHi, z));
      if (d < bestD) { bestD = d; cx = x; }
    }
    let xL = cx, xR = cx;
    for (let x = cx; x >= -0.055; x -= 0.0012) {
      if (last.sample(x, yLo, z) < -0.0026 && last.sample(x, yHi, z) < -0.0018) xL = x;
      else break;
    }
    for (let x = cx; x <= 0.055; x += 0.0012) {
      if (last.sample(x, yLo, z) < -0.0026 && last.sample(x, yHi, z) < -0.0018) xR = x;
      else break;
    }
    const tipPinch = Math.sin(Math.min(1, tz / 0.10) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - tz) / 0.10) * Math.PI * 0.5);
    const mid = 0.5 * (xL + xR);
    const half = Math.max(0.001, 0.5 * (xR - xL) * tipPinch);

    for (let i = 0; i < POOL_NX; i++) {
      const tx = i / (POOL_NX - 1);
      const u = tx * 2 - 1;
      const x = mid + u * half;
      const wallDist = Math.min(1 - Math.abs(u), tz * 5.5, (1 - tz) * 5.5);
      const vi = j * POOL_NX + i;
      pos[vi * 3] = x;
      pos[vi * 3 + 1] = seatY + 0.0006;
      pos[vi * 3 + 2] = z;
      poolAttr[vi * 4] = u;
      poolAttr[vi * 4 + 1] = tz;
      poolAttr[vi * 4 + 2] = Math.max(0, Math.min(1, wallDist));
      poolAttr[vi * 4 + 3] = seatY;
    }
  }

  for (let j = 0; j < POOL_NZ - 1; j++) {
    for (let i = 0; i < POOL_NX - 1; i++) {
      const a = j * POOL_NX + i, b = a + 1;
      const c = (j + 1) * POOL_NX + i, d = c + 1;
      idx.push(a, c, d, a, d, b);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aPool', new BufferAttribute(poolAttr, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new ShaderMaterial({
    vertexShader: POOL_VERT, fragmentShader: POOL_FRAG,
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: {
      uFill: { value: 0 },
      uSpread: { value: 0 },
      uTime: { value: 0 },
      uOrigin: { value: new Vector2(0, 0.085) },
      uColor: { value: new Color(0.985, 0.968, 0.925) },
      uOpacity: { value: 0.86 },
      uRipples: { value: Array.from({ length: 4 }, () => new Vector4(0, 0.085, 10, 0)) },
    },
  });

  const mesh = new Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  return { mesh, mat, geo, fillMl: 0, targetSpread: 0, rippleIdx: 0 };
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

  /** Place the resting shoes naturally for the active scene. */
  place(sceneId, visible) {
    const allowed = visible && ['shoe', 'seat', 'ink', 'tile', 'foam'].includes(sceneId);
    this.group.visible = allowed;
    if (!allowed || this.pairs.length < 2) return;

    if (sceneId === 'shoe') {
      // Center-stage standalone hero pair with generous clean separation (ZERO toe-to-vamp clipping!)
      this.pairs[0].group.position.set(0.082, 0, -0.095);
      this.pairs[0].group.rotation.set(0, -0.15, 0);
      this.pairs[1].group.position.set(-0.090, 0, -0.125);
      this.pairs[1].group.rotation.set(0, 0.16, 0);
    } else if (sceneId === 'seat' || sceneId === 'ink') {
      // Right shoe rests cleanly beneath the hanging right foot (catches drips!), left shoe cleanly separated beside it
      this.pairs[0].group.position.set(0.072, 0, 0.030);
      this.pairs[0].group.rotation.set(0, -0.16, 0);
      this.pairs[1].group.position.set(-0.145, 0, 0.050);
      this.pairs[1].group.rotation.set(0, 0.22, 0);
    } else if (sceneId === 'tile' || sceneId === 'foam') {
      this.pairs[0].group.position.set(-0.24, 0, 0.04);
      this.pairs[0].group.rotation.set(0, 0.30, 0);
      this.pairs[1].group.position.set(-0.14, 0, -0.09);
      this.pairs[1].group.rotation.set(0, 0.06, 0);
    } else {
      this.pairs[0].group.position.set(-0.24, 0, -0.04);
      this.pairs[0].group.rotation.set(0, 0.22, 0);
      this.pairs[1].group.position.set(-0.14, 0, -0.15);
      this.pairs[1].group.rotation.set(0, -0.10, 0);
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

  /** Deposit liquid directly INTO a shoe's hollow insole cavity (rises pool level, blends tint, triggers splash ripple!). */
  addLiquid(shoeIdx, worldPt, colorArr = [0.985, 0.968, 0.925], opacity = 0.84, volumeMl = 2.0) {
    const pair = this.pairs[shoeIdx];
    if (!pair) return false;
    pair.group.updateMatrixWorld(true);
    const inv = pair.group.matrixWorld.clone().invert();
    _loc.copy(worldPt).applyMatrix4(inv);

    const { pool } = pair;
    const u = pool.mat.uniforms;
    const prevMl = pool.fillMl;
    pool.fillMl = Math.min(20, pool.fillMl + volumeMl);
    pool.targetSpread = Math.min(1.0, Math.max(pool.targetSpread, 0.16 + (pool.fillMl / 14) * 0.84));

    // Blend pool color smoothly toward newly poured liquid
    const blend = prevMl < 0.1 ? 1.0 : Math.min(0.65, volumeMl / (pool.fillMl + 0.5));
    u.uColor.value.lerp(new Color(colorArr[0], colorArr[1], colorArr[2]), blend);
    u.uOpacity.value = Math.min(0.94, Math.max(0.55, opacity + 0.10));
    if (prevMl < 0.1) {
      u.uOrigin.value.set(Math.max(-0.032, Math.min(0.032, _loc.x)), Math.max(0.02, Math.min(0.185, _loc.z)));
    } else {
      u.uOrigin.value.lerp(new Vector2(Math.max(-0.032, Math.min(0.032, _loc.x)), Math.max(0.02, Math.min(0.185, _loc.z))), 0.25);
    }
    const rSlot = u.uRipples.value[pool.rippleIdx++ % 4];
    rSlot.set(_loc.x, _loc.z, 0, Math.min(1.4, 0.55 + volumeMl * 0.35));
    return true;
  }

  /** Check whether a falling droplet / world point lands inside the open mouth of any resting shoe! */
  hitTestDrop(worldPt, colorArr, opacity, volumeMl = 0.28) {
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

  /** Advance smooth viscous pool spreading, ripple decay, and optional hairdryer evaporation. */
  update(dt, { drying = false, fog = 0.42 } = {}) {
    if (!this.group.visible) return;
    const h = Math.min(Math.max(dt, 1e-4), 0.04);
    for (const p of this.pairs) {
      const { pool, U } = p;
      const u = pool.mat.uniforms;
      u.uTime.value += h;
      if (drying && pool.fillMl > 0) {
        pool.fillMl = Math.max(0, pool.fillMl - h * 2.8);
      }
      const wantFill = Math.min(1, pool.fillMl / 14);
      u.uFill.value += (wantFill - u.uFill.value) * Math.min(1, h * 4.5);
      u.uSpread.value += (pool.targetSpread - u.uSpread.value) * Math.min(1, h * 1.8);
      if (pool.fillMl <= 0.01) pool.targetSpread *= Math.exp(-h * 3);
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
        const targetBuild = drying ? 0.02 : Math.min(0.85, 0.20 + u.uFill.value * 0.65);
        U.uFogBuild.value += (targetBuild - U.uFogBuild.value) * Math.min(1, h * 0.8);
      }
    }
  }

  /** Clear all pooled liquid inside the shoes. */
  clearLiquid() {
    for (const p of this.pairs) {
      p.pool.fillMl = 0;
      p.pool.targetSpread = 0;
      p.pool.mat.uniforms.uFill.value = 0;
      p.pool.mat.uniforms.uSpread.value = 0;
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
