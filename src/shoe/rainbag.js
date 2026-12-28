import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage,
  Mesh, MeshStandardMaterial,
} from 'three';
import { bendWeight, ss } from '../foot/layer.js';
import { patch, P, rgb } from '../materials/patch.js';

const COLS = 60;
const STRIDE = COLS + 1;    // duplicate seam column so vBagRest.x runs 0..1 smoothly with zero dFdx seam spike
const CINCH_Y = 0.258;
const TOP_Y = 0.318;
const BAND_SEGS = 10;

// Height rings from sole bottom up through shoe, ankle, shin, cinch band, and flared pleated cuff (metres, shoe-rest space)
const RING_Y = [
  0.0006, 0.0014, 0.004, 0.009, 0.016, 0.023, 0.030, 0.037,
  0.044, 0.051, 0.058, 0.066, 0.074, 0.082, 0.090, 0.099,
  0.109, 0.120, 0.132, 0.145, 0.158, 0.172, 0.186, 0.200,
  0.214, 0.228, 0.240, 0.249, 0.255, CINCH_Y, 0.262, 0.269,
  0.278, 0.289, 0.303, TOP_Y,
];
const ROWS = RING_Y.length;
const CINCH_ROW = RING_Y.indexOf(CINCH_Y);

/**
 * Procedural Transparent Crinkled Plastic Rain-Cover Bag (透明塑料雨套 + 橡皮筋束口).
 * Conformal dynamic envelope built directly over the actual shoe meshes (`sole`, `heel`, `upper`, `trim`, `strap`)
 * below and tracking the live deformed leg surface (`leg.outer`, bare / thin / thick sock) every frame above,
 * sharing the exact `bendWeight` toe-break on the GPU so walking, turning, bending, and sitting have ZERO clipping.
 */
const RAINBAG_VERT = {
  pars: 'attribute vec3 aBagRest; varying vec3 vBagRest;',
  main: 'vBagRest = aBagRest;',
};

const RAINBAG_FRAG = {
  pars: /* glsl */`
    varying vec3 vBagRest;
    uniform float uShoeFog, uFogBuild, uFogTime;
    float rbH(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
    float rbN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(rbH(i), rbH(i+vec2(1.,0.)), f.x), mix(rbH(i+vec2(0.,1.)), rbH(i+1.), f.x), f.y); }
    // Periodic angular polyethylene crease facets + vertical pleat folds near the rubber band cinch
    float crinkle(vec3 r){
      float ang = r.x * 6.2831853;
      vec2 sc = vec2(cos(ang), sin(ang));
      vec2 p1 = vec2(sc.x * 2.2 + sc.y * 1.4, r.y * 26.0 + sc.y * 1.2);
      vec2 p2 = vec2(sc.x * 4.8 - sc.y * 3.1, r.y * 54.0 + sc.x * 2.0);
      float f1 = abs(rbN(p1) - .5) * 2.;
      float f2 = abs(rbN(p2 + 4.3) - .5) * 2.;
      float pleat = sin(ang * 14. + r.y * 18.) * exp(-pow((r.y - .258) / .042, 2.));
      return (1. - f1) * .54 + (1. - f2) * .30 + pleat * .22;
    }
    // Convex clear water beads on PE film: returns (slope.x, slope.y, domeMask)
    vec3 rbDrops(vec2 p, float scale){
      vec2 q = p * scale, i = floor(q), f = fract(q) - .5;
      float rnd = rbH(i + scale);
      if (rnd < .83) return vec3(0.);
      vec2 c = (vec2(rbH(i + 3.1), rbH(i + 17.7)) - .5) * .52;
      float rad = .08 + .13 * rbH(i + 9.4);
      vec2 d = (f - c) / rad;
      float r2 = dot(d, d);
      if (r2 > 1.) return vec3(0.);
      return vec3(d, smoothstep(1.0, 0.25, sqrt(r2)));
    }
    float gCr, gMist;`,
  color: /* glsl */`
    gCr = crinkle(vBagRest);
    // Strict thermodynamic containment: warm vapor is sealed BELOW the rubber band (y < 0.256 m) and condenses onto the inner plastic wall; ZERO mist above the band!
    {
      float sealed = smoothstep(.022, .085, vBagRest.y) * (1. - smoothstep(.232, .256, vBagRest.y));
      float ang = vBagRest.x * 6.2831853;
      vec2 sc = vec2(cos(ang), sin(ang));
      float cloud = .36 + .64 * rbN(vec2(sc.x * 2.4 + sc.y * 1.8, vBagRest.y * 18. - uFogTime * 0.025));
      float streak = .70 + .30 * rbN(vec2(sc.x * 9.0 - sc.y * 7.5, vBagRest.y * 6.0 - uFogTime * 0.045));
      float beads = .62 + .38 * rbN(vec2(sc.x * 22.0 + sc.y * 19.0, vBagRest.y * 170.));
      float lvl = clamp(uShoeFog * (0.35 + 0.90 * uFogBuild), 0.0, 1.3);
      gMist = clamp(sealed * cloud * streak * beads * lvl * 0.62, 0.0, 0.84);
    }
    diffuseColor.rgb = vec3(.90, .93, .97);`,
  rough: 'roughnessFactor = mix(mix(.040, .17, gCr), .42, gMist);',
  normal: /* glsl */`
    normal = bumpN(-vViewPosition, normal, gCr * .0012 + gMist * (rbN(vec2(vBagRest.x * 84., vBagRest.y * 170.)) - .5) * .00026);`,
  end: /* glsl */`
    {
      vec3 Vv = normalize(vViewPosition);
      vec3 Nv = normalize(normal);
      float ndv = abs(dot(Nv, Vv));
      float fres = pow(1. - ndv, 2.7);
      vec3 wv = inverseTransformDirection(Vv, viewMatrix);
      vec3 wn = inverseTransformDirection(Nv, viewMatrix);
      // Clear exterior rain beads + inner trapped condensation beads tilt local reflection normal (specular glints, no flat rings)
      vec2 cylUv = vec2(vBagRest.x * 0.42, vBagRest.y);
      vec3 d1 = rbDrops(cylUv, 140.), d2 = rbDrops(cylUv + .31, 225.);
      vec3 dr = d1.z > d2.z ? d1 : d2;
      float dropMask = dr.z * smoothstep(.255, .022, vBagRest.y);
      vec3 dn = normalize(wn + vec3(dr.x, dr.y, 0.) * dropMask * 0.68);
      vec3 wr = reflect(-wv, dn);
      float sharp = mix(1.0, 0.42, gMist);
      // Tall studio window + overhead softbox strip reflecting cleanly off crinkled polyethylene facets
      vec3 winZ = normalize(vec3(.34, .10, .94)), winX = normalize(cross(vec3(0., 1., 0.), winZ));
      vec2 winA = vec2(dot(wr, winX), wr.y - winZ.y) / vec2(.065, .28); winA *= winA;
      float winStrip = dot(wr, winZ) > 0. ? exp(-winA.x * winA.x - winA.y * winA.y) * mix(1.0, 0.45, gMist) : 0.;
      float sp1 = pow(max(dot(wr, normalize(vec3(.28, .92, .22))), 0.), mix(140., 300., dropMask) * sharp) * mix(2.6, 4.2, dropMask);
      float sp2 = pow(max(dot(wr, normalize(vec3(.34, .12, .93))), 0.), mix(75., 170., dropMask) * sharp) * mix(1.45, 2.3, dropMask);
      float sp3 = pow(max(dot(wr, normalize(vec3(-.65, .55, -.52))), 0.), 55.) * 0.90;
      // Subtle thin-film polyethylene iridescence along sharp folds & grazing silhouette + trapped condensation mist strictly below band
      float edge = pow(1. - ndv, 4.2);
      vec3 irid = vec3(.95, .98, 1.0) + vec3(.07, .01, -.06) * sin(vBagRest.y * 90. + gCr * 5.2 + ndv * 9.) * (edge + gCr * fres * 0.5);
      vec3 sheen = irid * (fres * .76 + sp1 + sp2 + sp3 + winStrip * (0.95 + 0.85 * fres));
      vec3 mistCol = vec3(.92, .95, .98) * gMist * (0.50 + 0.55 * fres);
      outgoingLight = outgoingLight * .16 + vec3(.86, .91, .97) * (.04 + .26 * fres + .18 * gCr * fres) + mistCol + sheen;
      diffuseColor.a = clamp(.07 + .56 * fres + .14 * gCr * fres + gMist * .52 + clamp(sp1 + sp2 + winStrip * 0.6, 0., 1.) * .54, .06, .92);
    }`,
};

const angBin = (dx, dz) => {
  let a = Math.atan2(dx, dz) / (2 * Math.PI);
  if (a < 0) a += 1;
  return Math.floor(a * COLS) % COLS;
};

/**
 * Conformal dynamic plastic rain-cover bag + matching elastic rubber band.
 * Tracks BOTH the static shoe silhouette and the live deforming leg/sock/strap every frame in shoe rest space.
 */
export class RainBag {
  constructor(leg) {
    const { head, U, M, side, meshKey } = leg;
    this.mtpZ = M.z;
    this.cosA = new Float32Array(COLS);
    this.sinA = new Float32Array(COLS);
    for (let c = 0; c < COLS; c++) {
      const ang = (c / COLS) * Math.PI * 2;
      this.sinA[c] = Math.sin(ang);
      this.cosA[c] = Math.cos(ang);
    }

    // ---- 1. Pre-index static shoe vertices (sole, heel, upper, trim) in shoe rest space ----
    const shoePts = [];
    for (const k of ['sole', 'heel', 'upper', 'trim']) {
      const q = head.meshes[`${meshKey}.${k}`];
      if (!q?.pos) continue;
      const p = q.pos;
      for (let i = 0; i < p.length; i += 3) shoePts.push(p[i], p[i + 1], p[i + 2]);
    }
    this.shoePts = Float32Array.from(shoePts);

    let sx = 0, sz = 0, sc = 0;
    for (let i = 0; i < this.shoePts.length; i += 3) {
      if (this.shoePts[i + 1] < 0.065) { sx += this.shoePts[i]; sz += this.shoePts[i + 2]; sc++; }
    }
    this.shoeCx = sc ? sx / sc : 0;
    this.shoeCz = sc ? sz / sc : 0.115;

    // ---- 2. Bind-pose extremal-hull decimation in y_bind in [0.015, 0.365] ----
    // Keep the outermost vertex in each (8 mm height band × 6° angular sector): <=2.4k exact hull samples instead of ~10k raw vertices.
    const layer = leg.outer;
    const B = layer.bind, used = layer.used;
    const Y_LO = 0.015, Y_HI = 0.365, NB = 44, invBand = NB / (Y_HI - Y_LO);
    const bcx = new Float32Array(NB), bcz = new Float32Array(NB), bcn = new Int32Array(NB);
    for (let i = 0; i < layer.n; i++) {
      if (!used[i]) continue;
      const by = B[i * 3 + 1];
      if (by < Y_LO || by >= Y_HI) continue;
      const b = (by - Y_LO) * invBand | 0;
      bcx[b] += B[i * 3]; bcz[b] += B[i * 3 + 2]; bcn[b]++;
    }
    for (let b = 0; b < NB; b++) if (bcn[b]) { bcx[b] /= bcn[b]; bcz[b] /= bcn[b]; }
    const bestIdx = new Int32Array(NB * COLS).fill(-1);
    const bestR2 = new Float32Array(NB * COLS).fill(-1);
    for (let i = 0; i < layer.n; i++) {
      if (!used[i]) continue;
      const by = B[i * 3 + 1];
      if (by < Y_LO || by >= Y_HI) continue;
      const b = (by - Y_LO) * invBand | 0;
      const dx = B[i * 3] - bcx[b], dz = B[i * 3 + 2] - bcz[b];
      const cell = b * COLS + angBin(dx, dz);
      const r2 = dx * dx + dz * dz;
      if (r2 > bestR2[cell]) { bestR2[cell] = r2; bestIdx[cell] = i; }
    }
    const sampleIdx = [];
    for (let k = 0; k < bestIdx.length; k++) if (bestIdx[k] >= 0) sampleIdx.push(bestIdx[k]);
    this.sampleIdx = Uint32Array.from(sampleIdx);
    this.sockWall = leg.shell ? (leg.Sock.t || 0.0024) : 0;

    // Scratch arrays per frame (zero per-frame GC allocations!)
    this.cx = new Float32Array(ROWS);
    this.cz = new Float32Array(ROWS);
    this.rad = new Float32Array(ROWS * COLS);
    this.req = new Float32Array(ROWS * COLS);
    this.tmp = new Float32Array(COLS);
    this.sumX = new Float32Array(ROWS);
    this.sumZ = new Float32Array(ROWS);
    this.cnt = new Int32Array(ROWS);

    // Precompute decorative crinkle pleat modulation per (row, col)
    this.pleat = new Float32Array(ROWS * COLS);
    this.extra = new Float32Array(ROWS);
    for (let r = 0; r < ROWS; r++) {
      const y = RING_Y[r];
      const nearCinch = Math.exp(-(((y - CINCH_Y) / 0.016) ** 2));
      const aboveCinch = Math.max(0, (y - CINCH_Y) / (TOP_Y - CINCH_Y));
      const ankleBillow = 0.0032 * (1 - nearCinch) * ss(0.055, 0.125, y) * (1 - ss(0.215, CINCH_Y, y));
      const flare = 0.019 * aboveCinch * aboveCinch;
      const baseClear = y < 0.065 ? 0.0018 : (0.0019 + 0.0016 * (1 - nearCinch));
      this.extra[r] = baseClear + ankleBillow + flare;
      const pleatAmp = (0.24 + 0.62 * (1 - nearCinch) + 1.05 * aboveCinch) * ss(0.014, 0.055, y);
      for (let c = 0; c < COLS; c++) {
        const ang = (c / COLS) * Math.PI * 2;
        const wave = 0.0013 * Math.sin(ang * 9 + y * 28) + 0.0009 * Math.cos(ang * 15 - y * 40);
        this.pleat[r * COLS + c] = Math.max(0, (wave + 0.0016) * pleatAmp);
      }
    }

    // ---- 3. Build seam-free bag BufferGeometry (ROWS * (COLS + 1) side rings + 1 bottom cap vertex) ----
    const nV = ROWS * STRIDE + 1;
    const capV = ROWS * STRIDE;
    this.pos = new Float32Array(nV * 3);
    this.nrm = new Float32Array(nV * 3);
    this.aS = new Float32Array(nV);
    const bagRest = new Float32Array(nV * 3);
    for (let r = 0; r < ROWS; r++) {
      const y = RING_Y[r];
      for (let c = 0; c <= COLS; c++) {
        const vi = r * STRIDE + c;
        bagRest[vi * 3] = c / COLS;
        bagRest[vi * 3 + 1] = y;
        bagRest[vi * 3 + 2] = r / (ROWS - 1);
      }
    }
    bagRest[capV * 3] = 0.5; bagRest[capV * 3 + 1] = 0; bagRest[capV * 3 + 2] = 0;

    const idx = [];
    for (let c = 0; c < COLS; c++) idx.push(capV, c + 1, c);
    for (let r = 0; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS; c++) {
        const a = r * STRIDE + c, b = a + 1;
        const d = (r + 1) * STRIDE + c, e = d + 1;
        idx.push(a, b, e, a, e, d);
      }
    }
    this.idx = Uint32Array.from(idx);

    const g = this.geometry = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('normal', new BufferAttribute(this.nrm, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('aS', new BufferAttribute(this.aS, 1).setUsage(DynamicDrawUsage));
    g.setAttribute('aBagRest', new BufferAttribute(bagRest, 3));
    g.setIndex(new BufferAttribute(this.idx, 1));

    const mat = patch(
      P({
        color: rgb(0.92, 0.95, 0.98), roughness: 0.08, metalness: 0.02,
        clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, depthWrite: false, side: DoubleSide,
      }),
      U,
      { key: 'rainbag-pvc', vert: RAINBAG_VERT, frag: RAINBAG_FRAG },
    );
    const bagMesh = this.mesh = new Mesh(g, mat);
    bagMesh.frustumCulled = false;
    bagMesh.castShadow = false;
    bagMesh.receiveShadow = true;
    bagMesh.renderOrder = 5;

    // ---- 4. Conformal elastic rubber band swept along the live shin-perpendicular cinch ring ----
    const bV = COLS * BAND_SEGS;
    this.bPos = new Float32Array(bV * 3);
    this.bNrm = new Float32Array(bV * 3);
    const bS = new Float32Array(bV).fill(1.0);
    const bIdx = [];
    for (let c = 0; c < COLS; c++) {
      const cn = (c + 1) % COLS;
      for (let k = 0; k < BAND_SEGS; k++) {
        const kn = (k + 1) % BAND_SEGS;
        const a = c * BAND_SEGS + k, b = c * BAND_SEGS + kn;
        const d = cn * BAND_SEGS + k, e = cn * BAND_SEGS + kn;
        bIdx.push(a, d, e, a, e, b);
      }
    }
    const bandGeo = this.bandGeo = new BufferGeometry();
    bandGeo.setAttribute('position', new BufferAttribute(this.bPos, 3).setUsage(DynamicDrawUsage));
    bandGeo.setAttribute('normal', new BufferAttribute(this.bNrm, 3).setUsage(DynamicDrawUsage));
    bandGeo.setAttribute('aS', new BufferAttribute(bS, 1));
    bandGeo.setIndex(bIdx);
    const bandColor = side > 0 ? rgb(0.86, 0.72, 0.24) : rgb(0.90, 0.42, 0.56);
    const bandMat = patch(new MeshStandardMaterial({ color: bandColor, roughness: 0.52, metalness: 0.04 }), U, { key: 'rainbag-band' });
    const bandMesh = this.band = new Mesh(bandGeo, bandMat);
    bandMesh.frustumCulled = false;
    bandMesh.castShadow = false;
    bandMesh.renderOrder = 6;

    this.shoeRad = new Float32Array(ROWS * COLS);
    this._bakeShoeEnvelope();
    this.update(leg);
  }

  _bakeShoeEnvelope() {
    const pts = this.shoePts, n = pts.length / 3;
    const scx = this.shoeCx, scz = this.shoeCz;
    this.shoeRad.fill(0);
    for (let r = 0; r < ROWS; r++) {
      const yr = RING_Y[r];
      if (yr > 0.118) continue;
      const yLo = yr - 0.0048, yHi = yr + 0.0056;
      const off = r * COLS;
      for (let i = 0; i < n; i++) {
        const y = pts[i * 3 + 1];
        if (y < yLo || y > yHi) continue;
        const dx = pts[i * 3] - scx, dz = pts[i * 3 + 2] - scz;
        const dist = Math.hypot(dx, dz);
        const c = angBin(dx, dz);
        const cPrev = (c + COLS - 1) % COLS, cNext = (c + 1) % COLS;
        if (dist > this.shoeRad[off + c]) this.shoeRad[off + c] = dist;
        const dSide = dist * 0.994;
        if (dSide > this.shoeRad[off + cPrev]) this.shoeRad[off + cPrev] = dSide;
        if (dSide > this.shoeRad[off + cNext]) this.shoeRad[off + cNext] = dSide;
      }
    }
    for (let i = 0; i < n; i++) {
      const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
      let r = 0;
      while (r < ROWS - 2 && RING_Y[r + 1] < y) r++;
      const dx = x - scx, dz = z - scz, dist = Math.hypot(dx, dz);
      const c = angBin(dx, dz);
      const cPrev = (c + COLS - 1) % COLS, cNext = (c + 1) % COLS;
      for (const rr of [r, Math.min(ROWS - 1, r + 1)]) {
        const off = rr * COLS;
        if (dist > this.shoeRad[off + c]) this.shoeRad[off + c] = dist;
        if (dist > this.shoeRad[off + cPrev]) this.shoeRad[off + cPrev] = dist;
        if (dist > this.shoeRad[off + cNext]) this.shoeRad[off + cNext] = dist;
      }
    }
  }

  update(leg) {
    const {
      sampleIdx, sockWall, cosA, sinA, cx, cz, rad, req, tmp, sumX, sumZ, cnt,
      shoeRad, extra, pleat, shoeCx, shoeCz, pos, nrm, aS, idx, mtpZ,
    } = this;
    const layer = leg.outer, P = layer.p, S = layer.s;
    const m0 = leg.U.uLeg.value[0].elements, m1 = leg.U.uLeg.value[1].elements;

    sumX.fill(0); sumZ.fill(0); cnt.fill(0);

    // ---- Pass 1: Evaluate live leg samples in shoe-rest space & find live leg centerline per ring ----
    const nS = sampleIdx.length;
    if (!this._live || this._live.length < nS * 3) this._live = new Float32Array(nS * 3);
    const live = this._live;

    for (let j = 0; j < nS; j++) {
      const vi = sampleIdx[j], k = vi * 3;
      let x = P[k], y = P[k + 1], z = P[k + 2];
      const s = S[vi];
      if (s > 1.5) {
        const t = s - 2, it = 1 - t;
        const x0 = m0[0] * x + m0[4] * y + m0[8] * z + m0[12];
        const y0 = m0[1] * x + m0[5] * y + m0[9] * z + m0[13];
        const z0 = m0[2] * x + m0[6] * y + m0[10] * z + m0[14];
        const x1 = m1[0] * x + m1[4] * y + m1[8] * z + m1[12];
        const y1 = m1[1] * x + m1[5] * y + m1[9] * z + m1[13];
        const z1 = m1[2] * x + m1[6] * y + m1[10] * z + m1[14];
        x = t * x0 + it * x1; y = t * y0 + it * y1; z = t * z0 + it * z1;
      }
      live[j * 3] = x; live[j * 3 + 1] = y; live[j * 3 + 2] = z;

      if (y >= RING_Y[0] && y <= TOP_Y + 0.025) {
        let r = 0;
        while (r < ROWS - 1 && RING_Y[r] < y - 0.009) r++;
        for (let rr = r; rr < ROWS && RING_Y[rr] <= y + 0.009; rr++) {
          sumX[rr] += x; sumZ[rr] += z; cnt[rr]++;
        }
      }
    }

    let lastLx = shoeCx, lastLz = 0.052;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (cnt[r] > 3) { lastLx = sumX[r] / cnt[r]; lastLz = sumZ[r] / cnt[r]; }
      const legMix = ss(0.052, 0.110, RING_Y[r]);
      cx[r] = shoeCx * (1 - legMix) + lastLx * legMix;
      cz[r] = shoeCz * (1 - legMix) + lastLz * legMix;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let r = 1; r < ROWS - 1; r++) {
        cx[r] = 0.25 * cx[r - 1] + 0.5 * cx[r] + 0.25 * cx[r + 1];
        cz[r] = 0.25 * cz[r - 1] + 0.5 * cz[r] + 0.25 * cz[r + 1];
      }
    }

    // Shin axis tangent T = normalize(shinTx, 1, shinTz) near the cinch ring so upper rings & band project strictly perpendicular to the leaning calf
    const rA = Math.max(0, CINCH_ROW - 4), rB = Math.min(ROWS - 1, CINCH_ROW + 3);
    const dyS = RING_Y[rB] - RING_Y[rA] || 0.04;
    const shinTx = Math.max(-0.75, Math.min(0.75, (cx[rB] - cx[rA]) / dyS));
    const shinTz = Math.max(-0.75, Math.min(0.75, (cz[rB] - cz[rA]) / dyS));
    const invT2 = 1 / (1 + shinTx * shinTx + shinTz * shinTz);
    const invT = Math.sqrt(invT2);
    const upX = shinTx * invT, upY = invT, upZ = shinTz * invT;

    // ---- Pass 2: Accumulate strict required enclosing radius `req[r, c]` from shoe + live leg + live strap ----
    req.fill(0.012);

    // 2a. Static shoe silhouette (direct copy when centerline matches shoeCx/Cz; re-bin only in transition rows)
    for (let r = 0; r < ROWS; r++) {
      const yr = RING_Y[r];
      if (yr > 0.118) continue;
      const off = r * COLS;
      const dcx = shoeCx - cx[r], dcz = shoeCz - cz[r];
      const pad = 0.0022;
      if (Math.abs(dcx) + Math.abs(dcz) < 1e-4) {
        for (let c = 0; c < COLS; c++) {
          const sr = shoeRad[off + c];
          if (sr <= 1e-4) continue;
          const d = sr + pad;
          const cPrev = c ? c - 1 : COLS - 1, cNext = c + 1 < COLS ? c + 1 : 0;
          if (d > req[off + c]) req[off + c] = d;
          if (d > req[off + cPrev]) req[off + cPrev] = d;
          if (d > req[off + cNext]) req[off + cNext] = d;
        }
      } else {
        for (let c = 0; c < COLS; c++) {
          const sr = shoeRad[off + c];
          if (sr <= 1e-4) continue;
          const px = sinA[c] * sr + dcx;
          const pz = cosA[c] * sr + dcz;
          const d = Math.sqrt(px * px + pz * pz) + pad;
          const tc = angBin(px, pz);
          const tPrev = tc ? tc - 1 : COLS - 1, tNext = tc + 1 < COLS ? tc + 1 : 0;
          if (d > req[off + tc]) req[off + tc] = d;
          if (d > req[off + tPrev]) req[off + tPrev] = d;
          if (d > req[off + tNext]) req[off + tNext] = d;
        }
      }
    }

    // 2b. Live leg outer surface (+ thick-sock shell wall clearance)
    const legMargin = 0.0022 + sockWall;
    for (let j = 0; j < nS; j++) {
      const j3 = j * 3;
      const x = live[j3], y = live[j3 + 1], z = live[j3 + 2];
      if (y < RING_Y[0] - 0.01 || y > TOP_Y + 0.025) continue;
      let r0 = 0;
      while (r0 < ROWS - 2 && RING_Y[r0 + 1] < y) r0++;
      const rLo = r0 > 0 ? r0 - 1 : 0, rHi = r0 + 2 < ROWS ? r0 + 2 : ROWS - 1;
      for (let r = rLo; r <= rHi; r++) {
        if (Math.abs(RING_Y[r] - y) > 0.016) continue;
        const dx = x - cx[r], dz = z - cz[r];
        const d = Math.sqrt(dx * dx + dz * dz) + legMargin;
        const c = angBin(dx, dz);
        const off = r * COLS;
        const cPrev = c ? c - 1 : COLS - 1, cNext = c + 1 < COLS ? c + 1 : 0;
        if (d > req[off + c]) req[off + c] = d;
        if (d > req[off + cPrev]) req[off + cPrev] = d;
        if (d > req[off + cNext]) req[off + cNext] = d;
      }
    }

    // 2c. Live Mary Jane strap + metal buckle
    if (leg.strap?.x) {
      const sxArr = leg.strap.x;
      const strapMargin = 0.0048;
      for (let i = 0; i < sxArr.length; i += 3) {
        const x = sxArr[i], y = sxArr[i + 1], z = sxArr[i + 2];
        let r0 = 0;
        while (r0 < ROWS - 2 && RING_Y[r0 + 1] < y) r0++;
        const rLo = r0 > 0 ? r0 - 1 : 0, rHi = r0 + 2 < ROWS ? r0 + 2 : ROWS - 1;
        for (let r = rLo; r <= rHi; r++) {
          if (Math.abs(RING_Y[r] - y) > 0.016) continue;
          const dx = x - cx[r], dz = z - cz[r];
          const d = Math.sqrt(dx * dx + dz * dz) + strapMargin;
          const c = angBin(dx, dz);
          const off = r * COLS;
          const cPrev = c ? c - 1 : COLS - 1, cNext = c + 1 < COLS ? c + 1 : 0;
          if (d > req[off + c]) req[off + c] = d;
          if (d > req[off + cPrev]) req[off + cPrev] = d;
          if (d > req[off + cNext]) req[off + cNext] = d;
        }
      }
    }

    // ---- Pass 3: Smooth bag silhouette while strictly enforcing `rad >= req` (ZERO clipping!) ----
    for (let r = 0; r < ROWS; r++) {
      const off = r * COLS;
      const ex = extra[r];
      for (let c = 0; c < COLS; c++) rad[off + c] = req[off + c] + ex;
    }

    for (let r = 0; r < ROWS; r++) {
      const off = r * COLS;
      for (let p = 0; p < 3; p++) {
        for (let c = 0; c < COLS; c++) {
          const a = rad[off + (c + COLS - 1) % COLS], b = rad[off + c], d = rad[off + (c + 1) % COLS];
          tmp[c] = Math.max(req[off + c] + 0.0004, 0.25 * a + 0.50 * b + 0.25 * d);
        }
        for (let c = 0; c < COLS; c++) rad[off + c] = tmp[c];
      }
    }

    for (let p = 0; p < 2; p++) {
      for (let r = 2; r < ROWS - 1; r++) {
        if (r === CINCH_ROW) continue;
        const off = r * COLS, prev = (r - 1) * COLS, next = (r + 1) * COLS;
        const wSmooth = Math.abs(r - CINCH_ROW) <= 2 ? 0.30 : 0.50;
        for (let c = 0; c < COLS; c++) {
          const avg = 0.5 * (rad[prev + c] + rad[next + c]);
          rad[off + c] = Math.max(req[off + c] + 0.0004, rad[off + c] * (1 - wSmooth) + avg * wSmooth);
        }
      }
    }

    for (let i = 0; i < ROWS * COLS; i++) rad[i] += pleat[i];
    for (let c = 0; c < COLS; c++) rad[c] = rad[COLS + c] * 0.72;

    // ---- Pass 4: Write seam-free bag vertices (STRIDE = COLS + 1) & matching GPU toe-break weights `aS` ----
    for (let r = 0; r < ROWS; r++) {
      const yBase = RING_Y[r], x0 = cx[r], z0 = cz[r];
      const off = r * COLS, dstOff = r * STRIDE;
      const shinRamp = ss(0.055, 0.088, yBase);
      // Orthogonal projection `d - (d·T) T` onto the plane perpendicular to the leaning shin axis `T`:
      // maps the horizontal elliptical slice of a tilted cylinder back to its exact concentric perpendicular cross-section!
      const tiltW = ss(0.145, 0.240, yBase);
      for (let c = 0; c <= COLS; c++) {
        const cm = c % COLS;
        const R0 = rad[off + cm];
        const dx0 = sinA[cm] * R0, dz0 = cosA[cm] * R0;
        const proj0 = tiltW * (dx0 * shinTx + dz0 * shinTz) * invT2;
        // Compensate gentle upward calf taper where the perpendicular-tilted ring rises above yBase
        const R = R0 + Math.max(0, -proj0) * 0.11;
        const dx = sinA[cm] * R, dz = cosA[cm] * R;
        const proj = tiltW * (dx * shinTx + dz * shinTz) * invT2;
        const x = x0 + dx - proj * shinTx;
        const z = z0 + dz - proj * shinTz;
        const y = Math.max(0.0005, yBase - proj);
        const vi = dstOff + c;
        pos[vi * 3] = x;
        pos[vi * 3 + 1] = y;
        pos[vi * 3 + 2] = z;
        aS[vi] = yBase >= 0.088 ? 1.0 : Math.max(bendWeight(z, mtpZ), shinRamp);
      }
    }
    const capV = ROWS * STRIDE;
    pos[capV * 3] = cx[0];
    pos[capV * 3 + 1] = RING_Y[0];
    pos[capV * 3 + 2] = cz[0];
    aS[capV] = bendWeight(cz[0], mtpZ);

    // Smooth vertex normals (averaging seam column 0 and COLS so lighting across the seam is 100% seamless!)
    nrm.fill(0);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
      const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az;
      const vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      nrm[a] += nx; nrm[a + 1] += ny; nrm[a + 2] += nz;
      nrm[b] += nx; nrm[b + 1] += ny; nrm[b + 2] += nz;
      nrm[c] += nx; nrm[c + 1] += ny; nrm[c + 2] += nz;
    }
    for (let r = 0; r < ROWS; r++) {
      const a = (r * STRIDE) * 3, b = (r * STRIDE + COLS) * 3;
      const nx = nrm[a] + nrm[b], ny = nrm[a + 1] + nrm[b + 1], nz = nrm[a + 2] + nrm[b + 2];
      nrm[a] = nrm[b] = nx; nrm[a + 1] = nrm[b + 1] = ny; nrm[a + 2] = nrm[b + 2] = nz;
    }
    for (let i = 0; i < nrm.length; i += 3) {
      const nx = nrm[i], ny = nrm[i + 1], nz = nrm[i + 2];
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      nrm[i] = nx * l; nrm[i + 1] = ny * l; nrm[i + 2] = nz * l;
    }

    const gA = this.geometry.attributes;
    gA.position.needsUpdate = true;
    gA.normal.needsUpdate = true;
    gA.aS.needsUpdate = true;
    this.geometry.boundingSphere = null;

    // ---- Pass 5: Update conformal elastic rubber band hugging the exact perpendicular cinch ring! ----
    const { bPos, bNrm } = this;
    const bandTubeR = 0.0019;
    const cOff = CINCH_ROW * COLS;
    const bcx = cx[CINCH_ROW], bcz = cz[CINCH_ROW];
    for (let c = 0; c < COLS; c++) {
      const R0 = rad[cOff + c];
      const dx0 = sinA[c] * R0, dz0 = cosA[c] * R0;
      const proj0 = (dx0 * shinTx + dz0 * shinTz) * invT2;
      const R = R0 + Math.max(0, -proj0) * 0.11;
      const dx = sinA[c] * R, dz = cosA[c] * R;
      const proj = (dx * shinTx + dz * shinTz) * invT2;
      const ox = dx - proj * shinTx, oy = -proj, oz = dz - proj * shinTz;
      const oLen = 1 / (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1);
      const rx = ox * oLen, ry = oy * oLen, rz = oz * oLen;
      const px = bcx + ox + rx * (bandTubeR * 0.68);
      const py = CINCH_Y + oy + ry * (bandTubeR * 0.68);
      const pz = bcz + oz + rz * (bandTubeR * 0.68);
      for (let k = 0; k < BAND_SEGS; k++) {
        const phi = (k / BAND_SEGS) * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        const nx = rx * cp + upX * sp;
        const ny = ry * cp + upY * sp;
        const nz = rz * cp + upZ * sp;
        const vi = (c * BAND_SEGS + k) * 3;
        bPos[vi] = px + nx * bandTubeR;
        bPos[vi + 1] = py + ny * bandTubeR;
        bPos[vi + 2] = pz + nz * bandTubeR;
        bNrm[vi] = nx; bNrm[vi + 1] = ny; bNrm[vi + 2] = nz;
      }
    }
    this.bandGeo.attributes.position.needsUpdate = true;
    this.bandGeo.attributes.normal.needsUpdate = true;
    this.bandGeo.boundingSphere = null;
  }
}

export function buildRainBag(leg) {
  return new RainBag(leg);
}
